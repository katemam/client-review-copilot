import { describe, expect, it } from "vitest";
import { ANSWER_KEY, answerKeyAsOutput } from "@/domain/answer-key";
import { evaluate, type ClientResult } from "@/domain/evaluation";
import { buildFixtures, DEFAULT_AS_OF } from "@/domain/fixtures";
import { applyGates } from "@/domain/gates";
import { scoreInput, type RecordedRun } from "@/domain/llm-runs";
import { analyseWithRules } from "@/domain/rules";

const { clients, documents } = buildFixtures(DEFAULT_AS_OF);
const ids = clients.map((c) => c.id);
const docsOf = (id: string) => documents.filter((d) => d.clientId === id);
const results = (outputFor: (id: string) => unknown): ClientResult[] => ids.map((id) => {
  const g = applyGates(outputFor(id), docsOf(id));
  return { clientId: id, schemaValid: g.schemaValid, proposed: g.proposed, citationRejected: g.rejected, findings: g.verified };
});

describe("evals", () => {
  it("the answer key matches the documents exactly", () => {
    const s = evaluate(results((id) => answerKeyAsOutput(id, docsOf(id))));
    expect(s.truePositives).toBe(ANSWER_KEY.length);
    expect(s.falsePositives + s.falseNegatives + s.citationRejected).toBe(0);
  });

  it("scores the rules: high precision, blind to judgement issues", () => {
    const s = evaluate(results((id) => analyseWithRules(clients.find((c) => c.id === id)!, docsOf(id), DEFAULT_AS_OF)));
    expect(s.truePositives).toBe(11);
    expect(s.falsePositives).toBe(2);
    expect(s.falseNegatives).toBe(4);
    expect(s.injectionReported).toBe(true);
  });

  it("counts a refused output as a schema failure and an invented quote as dropped", () => {
    const base = answerKeyAsOutput("CL-1302", docsOf("CL-1302"));
    const run: RecordedRun = {
      id: "t", provider: "anthropic", model: "m", promptVersion: "p", answerKeyVersion: "k", asOf: DEFAULT_AS_OF, recordedAt: "2026-12-02T10:00:00Z",
      results: {
        "CL-1302": { output: { ...base, findings: [{ ...base.findings[0]!, quote: "An invented sentence about the client." }] }, inputTokens: 1, outputTokens: 1, latencyMs: 1, error: null },
        "CL-1219": { output: { summary: "Fine overall for this client.", findings: [], riskRating: "low" }, inputTokens: 1, outputTokens: 1, latencyMs: 1, error: null },
      },
    };
    const s = evaluate(scoreInput(run, documents, ["CL-1302", "CL-1219"]));
    expect(s.citationRejected).toBe(1);
    expect(s.schemaFailures).toBe(1);
    expect(s.falseNegatives).toBe(1);
  });
});
