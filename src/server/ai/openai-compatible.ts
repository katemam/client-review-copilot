import { AnalysisOutputSchema } from "@/domain/schemas";
import { z } from "zod";
import type { LlmSource } from "./provider";
import { PROMPT_VERSION, SYSTEM_PROMPT_JSON, userMessage } from "./prompt";

/** True when the endpoint is on this machine or a private network, i.e. data stays in-house. */
export function isPrivateEndpoint(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname;
    return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)/.test(host) || host.endsWith(".internal") || host.endsWith(".local");
  } catch {
    return false;
  }
}

/**
 * Any model behind an OpenAI-compatible chat completions endpoint: an open model the bank
 * runs itself (vLLM, Ollama, llama.cpp), a sovereign Swiss platform, or a cloud deployment.
 * Output is constrained with a JSON schema where the server supports it, and validated by the
 * same gates as every other source either way.
 */
export function createOpenAiCompatibleSource(baseUrl: string, model: string, apiKey?: string): LlmSource {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const schema = z.toJSONSchema(AnalysisOutputSchema) as Record<string, unknown>;
  delete schema.$schema;
  const host = (() => { try { return new URL(baseUrl).host; } catch { return baseUrl; } })();

  return {
    mode: "live",
    provider: "openai-compatible",
    model,
    promptVersion: PROMPT_VERSION,
    external: !isPrivateEndpoint(baseUrl),
    label: `${model} via ${host}`,
    async analyse({ client, documents, asOf }, signal) {
      const response = await fetch(endpoint, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 3000,
          response_format: { type: "json_schema", json_schema: { name: "review_findings", strict: true, schema } },
          messages: [
            { role: "system", content: SYSTEM_PROMPT_JSON },
            { role: "user", content: userMessage(client, documents, asOf) },
          ],
        }),
      });
      if (!response.ok) throw new Error(`Model endpoint answered ${response.status}`);
      const body = (await response.json()) as {
        choices?: { message?: { content?: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const content = body.choices?.[0]?.message?.content ?? "";
      let output: unknown = null;
      try {
        // Some servers wrap JSON in a code fence; take the outermost object.
        const start = content.indexOf("{"), end = content.lastIndexOf("}");
        output = start >= 0 && end > start ? JSON.parse(content.slice(start, end + 1)) : null;
      } catch {
        output = null; // refused by the schema gate downstream
      }
      return { output, inputTokens: body.usage?.prompt_tokens ?? null, outputTokens: body.usage?.completion_tokens ?? null };
    },
  };
}
