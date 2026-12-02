import { formatShort } from "@/domain/dates";
import type { RecordedRun } from "@/domain/llm-runs";
import { pause, type LlmSource } from "./provider";

/** Replays a real, recorded model run. Same raw output, same gates; no call, no cost. */
export function createRecordedSource(run: RecordedRun): LlmSource {
  return {
    mode: "recorded",
    provider: "recorded",
    model: run.model,
    promptVersion: run.promptVersion,
    external: false,
    label: `Recorded run of ${run.model}, ${formatShort(run.recordedAt.slice(0, 10))}`,
    async analyse({ client }, signal) {
      const r = run.results[client.id];
      if (!r || r.error) throw new Error(`No recorded result for ${client.id}`);
      await pause(Number(process.env.MOCK_LATENCY_MS ?? 900), signal);
      return { output: r.output, inputTokens: r.inputTokens, outputTokens: r.outputTokens };
    },
  };
}

/** The newest recorded run that covers this client and was recorded on the current documents. */
export function latestRecordedFor(runs: RecordedRun[], clientId: string, asOf: string): RecordedRun | null {
  return [...runs]
    .filter((r) => r.asOf === asOf && r.results[clientId] && !r.results[clientId]!.error)
    .sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : -1))[0] ?? null;
}
