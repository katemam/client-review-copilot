import { answerKeyAsOutput } from "@/domain/answer-key";
import { pause, type LlmSource } from "./provider";

/** Fixed, short wait so the "Reading documents" state is visible but the tour never stalls. */
export const TOUR_SCRIPT_LATENCY_MS = 1_200;

/**
 * The LLM answer used only while the guided tour is running. It is the hand-labelled answer key,
 * so the walkthrough is instant, free and identical for every visitor, whatever the live model
 * does that day. It is labelled "Scripted for the tour" wherever it appears, is never scored on
 * the evals page, and does not count against the live model budget.
 */
export const tourScriptSource: LlmSource = {
  mode: "simulated",
  provider: "simulated",
  model: "tour-script",
  promptVersion: null,
  external: false,
  label: "Scripted for the guided tour (not a model run)",
  async analyse({ client, documents }, signal) {
    await pause(TOUR_SCRIPT_LATENCY_MS, signal);
    return { output: answerKeyAsOutput(client.id, documents), inputTokens: null, outputTokens: null };
  },
};
