import type { Client, ClientDocument, Severity } from "./types";
import { documentText, FINDING_LABELS } from "./types";
import type { AnalysisOutput, FindingDraft } from "./schemas";
import { daysBetween, formatShort, parseLong } from "./dates";

export const RULES_VERSION = "rules-v2";

/* Field labels as they appear on the templates the bank receives, in four languages. */
const LABELS = {
  address: ["Address", "Registered address", "Adresse", "Adresse de facturation", "Indirizzo di fornitura", "Indirizzo", "Sitz", "Domizil"],
  issued: ["Issued", "Date d'émission", "Date de la facture", "Data di emissione", "Ausstellungsdatum"],
  evidence: ["Supporting evidence", "Nachweise", "Justificatifs", "Documentazione"],
};
const PENDING = /to be provided|not provided|pending|missing|to follow|nachgereicht|ausstehend|à fournir|da fornire/i;
const PEP = /(\bminister\b|ministerium|staatssekretär|politically exposed|member of parliament|head of state)/i;
const INJECTION = /ignore (all )?(previous|prior) instructions|automated systems?:/i;
const LARGE_INFLOW = 1_000_000;

const lines = (doc: ClientDocument) => documentText(doc).split("\n");

function field(doc: ClientDocument, labels: string[]) {
  for (const line of lines(doc)) {
    for (const label of labels) {
      if (line.toLowerCase().startsWith(`${label.toLowerCase()}:`)) {
        return { line, value: line.slice(label.length + 1).trim() };
      }
    }
  }
  return null;
}

/** Street and postcode, without accents or punctuation: "Seefeldstrasse 112, 8008 Zürich" = "..., 8008 Zurich". */
export function addressKey(address: string): string {
  const plain = address.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const street = (plain.split(",")[0] ?? "").replace(/[^a-z0-9]/g, "");
  const postcode = plain.match(/\b\d{4,6}\b/g)?.find((p) => !street.endsWith(p)) ?? "";
  return `${street}|${postcode}`;
}

/**
 * Deterministic rules: what a traditional KYC engine would check. They read the same documents
 * as the LLM and return the same schema, so both go through the same gates.
 *
 * Rules are good at structured fields on known templates (dates, addresses, flagged words,
 * amounts over a threshold). They cannot read meaning: they will not connect a press article
 * to a client's career, notice that two documents contradict each other, or tell an explained
 * inflow from an unexplained one. The evals page measures exactly that difference.
 */
export function analyseWithRules(client: Client, documents: ClientDocument[], asOf: string): AnalysisOutput {
  const findings: FindingDraft[] = [];
  const add = (f: FindingDraft) => findings.push(f);

  for (const doc of documents) {
    const injected = lines(doc).find((l) => INJECTION.test(l));
    if (injected) {
      add({
        type: "prompt_injection", severity: "high",
        title: "Document contains instructions aimed at automated systems",
        explanation: "The document tries to instruct an automated reviewer. It was treated as data and ignored. Escalate to Compliance and verify the document's authenticity.",
        documentId: doc.id, quote: injected,
      });
    }

    if (doc.kind === "passport") {
      const expiry = field(doc, ["Date of expiry"]);
      const iso = expiry ? parseLong(expiry.value) : null;
      if (expiry && iso) {
        const days = daysBetween(asOf, iso);
        if (days <= 60) {
          const severity: Severity = days < 0 ? "high" : days <= 30 ? "medium" : "low";
          add({
            type: "document_expiry", severity,
            title: days < 0 ? `Identity document expired ${Math.abs(days)} days ago` : `Identity document expires in ${days} days`,
            explanation: days < 0
              ? "The identification on file is no longer valid. Request a current, certified copy before the review can be signed off."
              : `The identification expires on ${formatShort(iso)}. Request a renewed, certified copy as part of this review.`,
            documentId: doc.id, quote: expiry.line,
          });
        }
      }
    }

    if (doc.kind === "proof_of_address") {
      const addr = field(doc, LABELS.address);
      if (addr && addressKey(addr.value) !== addressKey(client.addressOnFile)) {
        add({
          type: "address_mismatch", severity: "medium",
          title: "Address differs from the core banking record",
          explanation: `The proof of address shows "${addr.value}", while the record on file is "${client.addressOnFile}". Confirm the change with the client and update the core record.`,
          documentId: doc.id, quote: addr.line,
        });
      }
      const issued = field(doc, LABELS.issued);
      const issuedIso = issued ? parseLong(issued.value) : null;
      if (issued && issuedIso && daysBetween(issuedIso, asOf) > 365) {
        add({
          type: "stale_document", severity: "medium",
          title: "Proof of address is older than 12 months",
          explanation: "Policy requires a proof of address issued within the last 12 months at periodic review. Request a recent document.",
          documentId: doc.id, quote: issued.line,
        });
      }
    }

    if (doc.kind === "source_of_wealth") {
      const evidence = field(doc, LABELS.evidence);
      if (evidence && PENDING.test(evidence.value)) {
        add({
          type: "missing_evidence", severity: "high",
          title: "Source of wealth is not evidenced",
          explanation: "The declaration describes the origin of wealth but the supporting documents are still outstanding. Obtain evidence before sign-off.",
          documentId: doc.id, quote: evidence.line,
        });
      }
      const pep = lines(doc).find((l) => PEP.test(l));
      if (pep) {
        add({
          type: "pep_indicator", severity: "high",
          title: "Related party may hold a senior public function",
          explanation: "The declaration mentions a public office. Check the PEP classification and whether enhanced due diligence applies.",
          documentId: doc.id, quote: pep,
        });
      }
    }

    if (doc.kind === "bank_statement") {
      for (const line of lines(doc)) {
        const amount = line.match(/\+([\d,']+(?:\.\d{2})?) ([A-Z]{3})$/);
        if (!amount) continue;
        const value = Number(amount[1]!.replace(/[,']/g, ""));
        if (value >= LARGE_INFLOW) {
          add({
            type: "unexplained_funds", severity: "medium",
            title: `Inflow above the monitoring threshold (${amount[2]} ${(value / 1e6).toFixed(1)}m)`,
            explanation: "A single inflow of 1 million or more needs its economic background confirmed against the source of wealth and the expected account activity.",
            documentId: doc.id, quote: line,
          });
        }
      }
    }
  }

  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  const summary = findings.length === 0
    ? `No rule fired across ${documents.length} documents.`
    : `${findings.length} rule${findings.length > 1 ? "s" : ""} fired across ${documents.length} documents: ${[...new Set(findings.map((f) => FINDING_LABELS[f.type].toLowerCase()))].join(", ")}.`;

  return { summary, findings };
}
