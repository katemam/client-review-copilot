import { describe, expect, it } from "vitest";
import { buildFixtures, DEFAULT_AS_OF } from "@/domain/fixtures";
import { verifyCitations } from "@/domain/citations";
import { mergeFindings } from "@/domain/merge";
import { AnalysisOutputSchema, DecisionInputSchema } from "@/domain/schemas";

const { documents } = buildFixtures(DEFAULT_AS_OF);
const docs = documents.filter((d) => d.clientId === "CL-1041");
const valid = {
  type: "document_expiry", severity: "medium", title: "Passport expires soon",
  explanation: "Request a renewed copy of the passport.", documentId: "CL-1041-PASS", quote: "Certified true copy by: Client Onboarding, Zurich",
} as const;

describe("schema gate", () => {
  it("rejects any extra field, such as a risk rating", () => {
    const out = { summary: "One item needs attention.", findings: [{ ...valid, riskRating: "low" }] };
    expect(AnalysisOutputSchema.safeParse(out).success).toBe(false);
  });

  it("rejects extra top-level fields, such as an approval", () => {
    expect(AnalysisOutputSchema.safeParse({ summary: "All good here.", findings: [], approve: true }).success).toBe(false);
  });

  it("rejects unknown finding types and severities", () => {
    expect(AnalysisOutputSchema.safeParse({ summary: "One item here.", findings: [{ ...valid, type: "approve_client" }] }).success).toBe(false);
    expect(AnalysisOutputSchema.safeParse({ summary: "One item here.", findings: [{ ...valid, severity: "critical" }] }).success).toBe(false);
  });

  it("caps the number of findings", () => {
    expect(AnalysisOutputSchema.safeParse({ summary: "Many items here.", findings: Array(13).fill(valid) }).success).toBe(false);
  });
});

describe("citation gate", () => {
  it("accepts a verbatim quote and records its page", () => {
    const deed = { ...valid, type: "inconsistent_documents", documentId: "CL-1041-DEED", quote: "Seconda rata: EUR 6.200.000" } as const;
    const r = verifyCitations([valid, deed], docs);
    expect(r.accepted.map((a) => a.page)).toEqual([1, 2]);
  });

  it("ignores differences in whitespace and case", () => {
    expect(verifyCitations([{ ...valid, quote: "certified  TRUE copy by:\nclient onboarding" }], docs).accepted).toHaveLength(1);
  });

  it("drops an invented quote", () => {
    const r = verifyCitations([{ ...valid, quote: "Passport was renewed last week." }], docs);
    expect(r.accepted).toHaveLength(0);
    expect(r.rejected[0]!.reason).toMatch(/verbatim/);
  });

  it("drops a citation of another client's document", () => {
    const r = verifyCitations([{ ...valid, documentId: "CL-1187-SOW" }], docs);
    expect(r.rejected[0]!.reason).toMatch(/not in this client's file/);
  });

  it("drops a quote that spans two pages", () => {
    const r = verifyCitations([{ ...valid, documentId: "CL-1041-DEED", quote: "in due rate. Prima rata" }], docs);
    expect(r.accepted).toHaveLength(1); // same page
    const spanning = verifyCitations([{ ...valid, documentId: "CL-1041-DEED", quote: "versata alla data di sottoscrizione. ATTO DI CESSIONE" }], docs);
    expect(spanning.accepted).toHaveLength(0);
  });
});

describe("merge", () => {
  it("stores an issue found by both analysers once, with the higher severity", () => {
    const rules = [{ ...valid, severity: "high" as const, page: 1 }];
    const llm = [{ ...valid, title: "LLM wording", page: 1 }, { ...valid, type: "adverse_media" as const, page: 1 }];
    const { findings, counts } = mergeFindings(rules, llm);
    expect(counts).toEqual({ rules: 1, llm: 2, both: 1 });
    const both = findings.find((f) => f.detectedBy.length === 2)!;
    expect(both.title).toBe("LLM wording");
    expect(both.severity).toBe("high");
    expect(findings.find((f) => f.type === "adverse_media")!.detectedBy).toEqual(["llm"]);
  });
});

describe("decision input", () => {
  it("requires corrected text for an edit", () => {
    const id = crypto.randomUUID();
    expect(DecisionInputSchema.safeParse({ findingId: id, outcome: "edited" }).success).toBe(false);
    expect(DecisionInputSchema.safeParse({ findingId: id, outcome: "edited", finalText: "Updated wording" }).success).toBe(true);
  });

  it("rejects ids that are not UUIDs", () => {
    expect(DecisionInputSchema.safeParse({ findingId: "1 or 1=1", outcome: "accepted" }).success).toBe(false);
  });
});
