import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { formatShort } from "@/domain/dates";
import { DOCUMENT_LABELS, FINDING_LABELS, type ClientDocument } from "@/domain/types";
import type { ReviewMemo } from "./review-service";

const A4 = { w: 595.28, h: 841.89 };
const M = 56;
const INK = rgb(0.11, 0.11, 0.12);
const MUTED = rgb(0.43, 0.43, 0.45);
const LINE = rgb(0.88, 0.88, 0.86);
const BRAND = rgb(0.09, 0.25, 0.17);

// Standard PDF fonts use WinAnsi: replace anything outside it rather than fail.
const WINANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const safe = (s: string) => [...s].map((c) => (c.charCodeAt(0) <= 0xff || WINANSI_EXTRA.includes(c) ? c : "?")).join("");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of safe(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else {
        if (line) out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(private pdf: PDFDocument, private top = A4.h - M) { this.addPage(); }
  addPage() {
    this.page = this.pdf.addPage([A4.w, A4.h]);
    this.pages.push(this.page);
    this.y = this.top;
  }
  ensure(h: number) { if (this.y - h < M + 30) this.addPage(); }
  text(t: string, font: PDFFont, size: number, opts: { x?: number; width?: number; color?: ReturnType<typeof rgb>; gap?: number } = {}) {
    const x = opts.x ?? M;
    const lines = wrap(t, font, size, opts.width ?? A4.w - x - M);
    for (const l of lines) {
      this.ensure(size * 1.45);
      this.page.drawText(l, { x, y: this.y - size, size, font, color: opts.color ?? INK });
      this.y -= size * 1.45;
    }
    this.y -= opts.gap ?? 0;
  }
  rule(gap = 10) {
    this.ensure(gap * 2);
    this.y -= gap / 2;
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: A4.w - M, y: this.y }, thickness: 0.6, color: LINE });
    this.y -= gap / 2;
  }
}

function footer(pages: PDFPage[], font: PDFFont, left: string) {
  pages.forEach((p, i) => {
    p.drawText(safe(left), { x: M, y: 32, size: 7.5, font, color: MUTED });
    const right = `Page ${i + 1} of ${pages.length}`;
    p.drawText(right, { x: A4.w - M - font.widthOfTextAtSize(right, 7.5), y: 32, size: 7.5, font, color: MUTED });
  });
}

/** Renders a fictional client document from exactly the text the analysers read. */
export async function documentPdf(doc: ClientDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${doc.title} (${doc.id})`);
  pdf.setProducer("Client Review Copilot (fictional demo data)");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(pdf);
  const cols = [0, 58, 140, 285, 385]; // statement columns

  doc.pages.forEach((page, index) => {
    if (index > 0) w.addPage();
    w.text(doc.issuer.toUpperCase(), bold, 7.5, { color: MUTED, gap: 6 });
    page.split("\n").forEach((line, i) => {
      if (i === 0) {
        w.text(line, bold, 12, { gap: 8 });
        w.rule(8);
        return;
      }
      if (line.includes(" | ")) {
        const cells = line.split(" | ");
        const header = i === page.split("\n").findIndex((l) => l.includes(" | "));
        const font = header ? bold : regular;
        const wrapped = cells.map((c, ci) => wrap(c, font, 8, (ci < 4 ? cols[ci + 1]! - cols[ci]! : A4.w - 2 * M - cols[4]!) - 8));
        const h = Math.max(...wrapped.map((l) => l.length)) * 11 + 6;
        w.ensure(h);
        wrapped.forEach((ls, ci) => ls.forEach((l, li) => {
          const right = ci === 4;
          const x = right ? A4.w - M - font.widthOfTextAtSize(l, 8) : M + cols[ci]!;
          w.page.drawText(l, { x, y: w.y - 8 - li * 11, size: 8, font, color: INK });
        }));
        w.y -= h;
        w.page.drawLine({ start: { x: M, y: w.y + 3 }, end: { x: A4.w - M, y: w.y + 3 }, thickness: 0.4, color: LINE });
        return;
      }
      const colon = line.indexOf(": ");
      if (colon > 0 && colon < 40) {
        const label = line.slice(0, colon + 1);
        const lw = bold.widthOfTextAtSize(safe(label), 9.5);
        w.ensure(14);
        w.page.drawText(safe(label), { x: M, y: w.y - 9.5, size: 9.5, font: bold, color: INK });
        const rest = wrap(line.slice(colon + 2), regular, 9.5, A4.w - 2 * M - lw - 4);
        rest.forEach((r, ri) => {
          if (ri > 0) w.ensure(14);
          w.page.drawText(r, { x: M + (ri === 0 ? lw + 4 : 0), y: w.y - 9.5, size: 9.5, font: regular, color: INK });
          w.y -= 14;
        });
        w.y -= 2;
        return;
      }
      w.text(line, regular, 9.5, { gap: 4 });
    });
  });

  footer(w.pages, regular, `${doc.id} · ${DOCUMENT_LABELS[doc.kind]} · Fictional document for a software demo. Not a real record.`);
  return pdf.save();
}

/** The signed-off periodic review memo, built from human decisions only. */
export async function memoPdf(memo: ReviewMemo): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Periodic review memo ${memo.client.id}`);
  pdf.setProducer("Client Review Copilot (fictional demo data)");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const w = new Writer(pdf);
  const { client, run, completion } = memo;
  const signed = new Date(completion.completedAt);

  w.text("PERIODIC KYC REVIEW MEMO", bold, 8, { color: BRAND, gap: 4 });
  w.text(client.name, bold, 20, { gap: 2 });
  w.text(`${client.id} · ${client.segment} · ${client.kind === "entity" ? "Legal entity" : "Private individual"} · ${client.domicile}`, regular, 9.5, { color: MUTED, gap: 10 });

  const meta: [string, string][] = [
    ["Review as of", formatShort(memo.asOf)],
    ["Relationship manager", client.relationshipManager],
    ["Risk rating", `${client.riskRating[0]!.toUpperCase()}${client.riskRating.slice(1)} (unchanged; set by Compliance, not by this tool)`],
    ["Address on file", client.addressOnFile],
    ["Signed off", `${signed.toISOString().slice(0, 16).replace("T", " ")} UTC by the demo reviewer`],
    ["Outcome", completion.summary],
  ];
  for (const [k, v] of meta) {
    const start = w.y;
    w.text(k, regular, 9, { color: MUTED });
    const after = w.y;
    w.y = start;
    w.text(v, regular, 9, { x: M + 140 });
    w.y = Math.min(after, w.y) - 2;
  }
  w.rule(18);

  w.text(`Required actions (${memo.actions.length})`, bold, 12, { gap: 6 });
  if (memo.actions.length === 0) w.text("None. The file is complete and current.", regular, 9.5, { color: MUTED, gap: 6 });
  memo.actions.forEach((a, i) => {
    w.ensure(70);
    w.text(`${i + 1}. ${a.wording}`, bold, 10, { gap: 1 });
    w.text(`${a.severity.toUpperCase()} · ${FINDING_LABELS[a.type]} · ${a.decision.outcome === "edited" ? "edited by reviewer" : "accepted"} · found by ${a.detectedBy.map((x) => (x === "llm" ? "LLM" : "rules")).join(" and ")}`, regular, 8, { x: M + 12, color: MUTED, gap: 2 });
    w.text(a.explanation, regular, 9, { x: M + 12, gap: 2 });
    w.text(`Evidence: ${a.documentTitle} (${a.documentId}), page ${a.page}`, regular, 8, { x: M + 12, color: MUTED, gap: 1 });
    w.text(`"${a.quote}"`, mono, 8, { x: M + 12, gap: 8 });
  });

  if (memo.dismissed.length) {
    w.rule(14);
    w.text(`Dismissed by the reviewer (${memo.dismissed.length})`, bold, 11, { gap: 4 });
    memo.dismissed.forEach((d) => w.text(`· ${d.title} (${FINDING_LABELS[d.type]}, ${d.documentId})`, regular, 9, { color: MUTED, gap: 1 }));
    w.y -= 6;
  }

  w.rule(14);
  w.text("Documents examined", bold, 11, { gap: 4 });
  memo.documents.forEach((d) => w.text(`· ${d.title}, ${d.issuer} (${d.language.toUpperCase()}, ${d.pages.length} p., ${formatShort(d.issuedOn)})`, regular, 9, { gap: 1 }));
  w.y -= 6;

  w.rule(14);
  w.text("Audit references", bold, 11, { gap: 4 });
  const llm = run.llmMode === "none" ? "rules only" : `${run.llmMode} ${run.model}${run.promptVersion ? `, prompt ${run.promptVersion}` : ""}`;
  w.text(`Analysis ${run.id} · LLM: ${llm} · findings: rules ${run.rulesFound}, LLM ${run.llmFound}, both ${run.bothFound} · citations rejected: ${run.findingsRejected}`, regular, 8, { color: MUTED, gap: 4 });
  w.text("This memo is assembled from recorded reviewer decisions. No model output enters it without a human decision; the model cannot set the risk rating or sign off.", regular, 8, { color: MUTED });

  footer(w.pages, regular, `${client.id} · Periodic review memo · Fictional data for a software demo. Not affiliated with any bank.`);
  return pdf.save();
}
