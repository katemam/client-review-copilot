import "server-only";
import { RECORDED_RUNS } from "@/data/llm-runs";
import { ANSWER_KEY, ANSWER_KEY_VERSION } from "@/domain/answer-key";
import { evaluate, type ClientResult, type EvalScore } from "@/domain/evaluation";
import { applyGates } from "@/domain/gates";
import { runTotals, scoreInput } from "@/domain/llm-runs";
import { analyseWithRules, RULES_VERSION } from "@/domain/rules";
import { env } from "./env";
import { referenceData } from "./reference-data";

export interface EvalRow {
  id: string;
  kind: "rules" | "llm";
  label: string;
  version: string;
  recordedAt: string | null;
  score: EvalScore;
  tokens: number | null;
  avgLatencyMs: number | null;
}

/** Scores the rules (computed now) and every recorded model run on the current files. */
export function evalReport() {
  const { clients, documents } = referenceData(env.demoAsOf);
  const ids = clients.map((c) => c.id);

  const rulesResults: ClientResult[] = clients.map((client) => {
    const docs = documents.filter((d) => d.clientId === client.id);
    const gate = applyGates(analyseWithRules(client, docs, env.demoAsOf), docs);
    return { clientId: client.id, schemaValid: gate.schemaValid, proposed: gate.proposed, citationRejected: gate.rejected, findings: gate.verified };
  });

  const rows: EvalRow[] = [
    { id: "rules", kind: "rules", label: "Deterministic rules", version: RULES_VERSION, recordedAt: null, score: evaluate(rulesResults), tokens: null, avgLatencyMs: null },
    ...RECORDED_RUNS
      .filter((r) => r.asOf === env.demoAsOf)
      .sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : -1))
      .map((run): EvalRow => {
        const totals = runTotals(run);
        return {
          id: run.id, kind: "llm", label: run.provider === "anthropic" ? `Claude · ${run.model}` : `Open model · ${run.model}`, version: run.promptVersion, recordedAt: run.recordedAt,
          score: evaluate(scoreInput(run, documents, ids)),
          tokens: totals.inputTokens + totals.outputTokens, avgLatencyMs: totals.avgLatencyMs,
        };
      }),
  ];

  return { rows, clients, answerKey: ANSWER_KEY, answerKeyVersion: ANSWER_KEY_VERSION, asOf: env.demoAsOf, staleRuns: RECORDED_RUNS.filter((r) => r.asOf !== env.demoAsOf).length };
}
