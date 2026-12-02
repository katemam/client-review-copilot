import type { Client, ClientDocument, LlmMode } from "@/domain/types";

export interface AnalysisRequest {
  client: Client;
  documents: ClientDocument[];
  asOf: string;
}

export interface ProviderResult {
  /** Raw, untrusted output. The caller validates it before anything is stored. */
  output: unknown;
  inputTokens: number | null;
  outputTokens: number | null;
}

/** One place the LLM part of an analysis can come from. All of them return raw output for the same gates. */
export interface LlmSource {
  readonly mode: Exclude<LlmMode, "none">;
  readonly provider: "anthropic" | "openai-compatible" | "recorded" | "simulated";
  readonly model: string;
  readonly promptVersion: string | null;
  /** True when data leaves this server. */
  readonly external: boolean;
  /** Human-readable origin, e.g. "Recorded run, 2 Dec 2026". */
  readonly label: string;
  analyse(request: AnalysisRequest, signal: AbortSignal): Promise<ProviderResult>;
}

/** The source to use, and what to fall back to if the live model is over budget or unreachable. */
export interface LlmChain {
  primary: LlmSource | null;
  fallback: LlmSource | null;
}

export async function pause(ms: number, signal: AbortSignal) {
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); reject(new Error("aborted")); }, { once: true });
  });
}
