import Anthropic from "@anthropic-ai/sdk";
import type { LlmSource } from "./provider";
import { PROMPT_VERSION, SYSTEM_PROMPT, TOOL_NAME, toolInputSchema, userMessage } from "./prompt";

/** Claude behind the same contract as every other source. The tool call forces structured output. */
export function createClaudeSource(apiKey: string, model: string): LlmSource {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 45_000 });

  return {
    mode: "live",
    provider: "anthropic",
    model,
    promptVersion: PROMPT_VERSION,
    external: true,
    label: `Claude, live (${model})`,
    async analyse({ client: c, documents, asOf }, signal) {
      const response = await client.messages.create(
        {
          model,
          max_tokens: 3000,
          system: SYSTEM_PROMPT,
          tools: [{ name: TOOL_NAME, description: "Report the findings of the periodic review.", input_schema: toolInputSchema() }],
          tool_choice: { type: "tool", name: TOOL_NAME },
          messages: [{ role: "user", content: userMessage(c, documents, asOf) }],
        },
        { signal },
      );
      const call = response.content.find((block) => block.type === "tool_use");
      return {
        output: call && call.type === "tool_use" ? call.input : null,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    },
  };
}
