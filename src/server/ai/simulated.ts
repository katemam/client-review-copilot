import { answerKeyAsOutput } from "@/domain/answer-key";
import { pause, type LlmSource } from "./provider";

/**
 * Development-only stand-in for a model: it returns the hand-written answer key. It exists to
 * exercise the pipeline and the interface before a real run is recorded. It is labelled
 * "simulated" everywhere and is never scored on the evals page as if it were a model.
 */
export const simulatedSource: LlmSource = {
  mode: "simulated",
  provider: "simulated",
  model: "answer-key",
  promptVersion: null,
  external: false,
  label: "Simulated LLM (answer key, development only)",
  async analyse({ client, documents }, signal) {
    await pause(Number(process.env.MOCK_LATENCY_MS ?? 900), signal);
    return { output: answerKeyAsOutput(client.id, documents), inputTokens: null, outputTokens: null };
  },
};
