import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerKeyAsOutput } from "@/domain/answer-key";
import { buildFixtures, DEFAULT_AS_OF } from "@/domain/fixtures";
import { applyGates } from "@/domain/gates";
import { createOpenAiCompatibleSource, isPrivateEndpoint } from "@/server/ai/openai-compatible";

const { clients, documents } = buildFixtures(DEFAULT_AS_OF);
const client = clients.find((c) => c.id === "CL-1302")!;
const docs = documents.filter((d) => d.clientId === client.id);

let server: Server;
let base = "";
let lastBody: Record<string, unknown> = {};
let reply = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      lastBody = JSON.parse(raw);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: reply } }], usage: { prompt_tokens: 4100, completion_tokens: 380 } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("in-house model over an OpenAI-compatible endpoint", () => {
  it("asks for schema-constrained JSON and passes the gates", async () => {
    reply = JSON.stringify(answerKeyAsOutput(client.id, docs));
    const source = createOpenAiCompatibleSource(base, "qwen2.5:7b");
    const result = await source.analyse({ client, documents: docs, asOf: DEFAULT_AS_OF }, new AbortController().signal);

    expect(lastBody.model).toBe("qwen2.5:7b");
    expect((lastBody.response_format as { type: string }).type).toBe("json_schema");
    expect(result.inputTokens).toBe(4100);
    const gate = applyGates(result.output, docs);
    expect(gate.schemaValid && gate.verified.map((f) => f.type)).toEqual(["adverse_media"]);
    expect(source.external).toBe(false);
  });

  it("accepts JSON wrapped in a code fence", async () => {
    reply = "```json\n" + JSON.stringify(answerKeyAsOutput(client.id, docs)) + "\n```";
    const result = await createOpenAiCompatibleSource(base, "m").analyse({ client, documents: docs, asOf: DEFAULT_AS_OF }, new AbortController().signal);
    expect(applyGates(result.output, docs).schemaValid).toBe(true);
  });

  it("hands prose to the schema gate, which refuses it", async () => {
    reply = "The client looks fine to me, low risk.";
    const result = await createOpenAiCompatibleSource(base, "m").analyse({ client, documents: docs, asOf: DEFAULT_AS_OF }, new AbortController().signal);
    expect(applyGates(result.output, docs).schemaValid).toBe(false);
  });

  it("knows which endpoints keep data in-house", () => {
    expect(isPrivateEndpoint("http://localhost:11434/v1")).toBe(true);
    expect(isPrivateEndpoint("http://10.2.3.4:8000/v1")).toBe(true);
    expect(isPrivateEndpoint("https://llm.bank.internal/v1")).toBe(true);
    expect(isPrivateEndpoint("https://api.example.com/v1")).toBe(false);
  });
});
