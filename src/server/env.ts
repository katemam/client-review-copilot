import "server-only";
import { DEFAULT_AS_OF } from "@/domain/fixtures";

const provider = process.env.AI_PROVIDER ?? "auto";

/** Single place where configuration is read. Nothing here is ever sent to the browser. */
export const env = {
  /** PostgreSQL when asked for, or automatically when a hosting integration provides a database URL. */
  dataBackend: process.env.DATA_BACKEND === "postgres" || (!process.env.DATA_BACKEND && Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL))
    ? "postgres" : "memory",
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || "",
  /** auto | anthropic | local | recorded | simulated | off */
  aiProvider: (["auto", "anthropic", "local", "recorded", "simulated", "off"].includes(provider) ? provider : "auto") as
    "auto" | "anthropic" | "local" | "recorded" | "simulated" | "off",
  /** OpenAI-compatible endpoint for an in-house or sovereign model, e.g. http://localhost:11434/v1 (Ollama). */
  llmBaseUrl: process.env.LLM_BASE_URL ?? "",
  llmModel: process.env.LLM_MODEL ?? "",
  llmApiKey: process.env.LLM_API_KEY ?? "",
  anthropicKey: process.env.ANTHROPIC_API_KEY ?? "",
  anthropicModel: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
  /** The simulated answer key is available in development unless switched off; in production only on request. */
  llmSimulation: process.env.LLM_SIMULATION ? process.env.LLM_SIMULATION === "on" : process.env.NODE_ENV !== "production",
  aiRunsPerHour: Math.max(1, Number(process.env.AI_RUNS_PER_HOUR) || 15),
  /** Live model calls across all visitors per 24 hours, before falling back to the recorded run. */
  aiDailyLiveRuns: Math.max(0, Number(process.env.AI_DAILY_LIVE_RUNS ?? 150)),
  /** The date the fictional files are "as of". Fixed so that recorded runs stay valid. */
  demoAsOf: /^\d{4}-\d{2}-\d{2}$/.test(process.env.DEMO_AS_OF ?? "") ? process.env.DEMO_AS_OF! : DEFAULT_AS_OF,
} as const;
