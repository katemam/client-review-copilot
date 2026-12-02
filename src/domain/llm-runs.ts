import type { ClientDocument } from "./types";
import { applyGates } from "./gates";
import type { ClientResult } from "./evaluation";

/**
 * A recorded model run over every client file, written by `npm run eval:record`.
 * The raw model output is stored untouched; it goes through the same gates on replay.
 */
export interface RecordedRun {
  id: string;
  /** Where the recorded output came from: Claude, or an open model behind an OpenAI-compatible endpoint. */
  provider: "anthropic" | "openai-compatible";
  model: string;
  promptVersion: string;
  answerKeyVersion: string;
  asOf: string;
  recordedAt: string;
  results: Record<string, {
    output: unknown;
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
    error: string | null;
  }>;
}

export function scoreInput(run: RecordedRun, documents: ClientDocument[], clientIds: string[]): ClientResult[] {
  return clientIds.map((clientId) => {
    const r = run.results[clientId];
    const docs = documents.filter((d) => d.clientId === clientId);
    if (!r || r.error) {
      return { clientId, schemaValid: false, proposed: 0, citationRejected: 0, findings: [], error: r?.error ?? "Not recorded" };
    }
    const gate = applyGates(r.output, docs);
    return {
      clientId, schemaValid: gate.schemaValid, proposed: gate.proposed, citationRejected: gate.rejected,
      findings: gate.verified, error: gate.error,
    };
  });
}

export function runTotals(run: RecordedRun) {
  const rows = Object.values(run.results);
  const sum = (f: (r: (typeof rows)[number]) => number | null) => rows.reduce((s, r) => s + (f(r) ?? 0), 0);
  return {
    inputTokens: sum((r) => r.inputTokens),
    outputTokens: sum((r) => r.outputTokens),
    avgLatencyMs: rows.length ? Math.round(sum((r) => r.latencyMs) / rows.length) : null,
  };
}
