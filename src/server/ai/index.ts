import "server-only";
import { RECORDED_RUNS } from "@/data/llm-runs";
import { env } from "../env";
import { createClaudeSource } from "./claude";
import { createOpenAiCompatibleSource } from "./openai-compatible";
import type { LlmChain } from "./provider";
import { createRecordedSource, latestRecordedFor } from "./recorded";
import { simulatedSource } from "./simulated";

/**
 * Where the LLM part of an analysis comes from, in order of preference:
 *   1. a live model: an in-house model (AI_PROVIDER=local) or Claude when an API key is configured;
 *      falls back to 2 when over budget or unreachable
 *   2. a recorded Claude run on these exact documents
 *   3. the simulated answer key, in development only
 *   4. nothing: the rules run alone
 */
export function llmChain(clientId: string): LlmChain {
  if (env.aiProvider === "off") return { primary: null, fallback: null };
  const recordedRun = latestRecordedFor(RECORDED_RUNS, clientId, env.demoAsOf);
  const recorded = recordedRun ? createRecordedSource(recordedRun) : null;
  const simulated = env.llmSimulation ? simulatedSource : null;

  if (env.aiProvider === "simulated") return { primary: simulated ?? simulatedSource, fallback: null };
  if (env.aiProvider === "local" && env.llmBaseUrl && env.llmModel) {
    return { primary: createOpenAiCompatibleSource(env.llmBaseUrl, env.llmModel, env.llmApiKey || undefined), fallback: recorded };
  }
  if (env.anthropicKey && (env.aiProvider === "auto" || env.aiProvider === "anthropic")) {
    return { primary: createClaudeSource(env.anthropicKey, env.anthropicModel), fallback: recorded };
  }
  return { primary: recorded ?? simulated, fallback: null };
}

/** What the sidebar and the "how it works" page show about the current configuration. */
export function llmDescription() {
  const anyRecorded = RECORDED_RUNS.some((r) => r.asOf === env.demoAsOf);
  if (env.aiProvider === "off") return { label: "Rules only", detail: "LLM disabled" };
  if (env.aiProvider === "local" && env.llmBaseUrl && env.llmModel) return { label: "In-house model", detail: env.llmModel };
  if (env.aiProvider !== "simulated" && env.anthropicKey && env.aiProvider !== "recorded") {
    return { label: "Claude, live", detail: env.anthropicModel };
  }
  if (anyRecorded && env.aiProvider !== "simulated") return { label: "Recorded run", detail: "replay of a real model run" };
  if (env.llmSimulation || env.aiProvider === "simulated") return { label: "Simulated LLM", detail: "development only" };
  return { label: "Rules only", detail: "no model configured" };
}
