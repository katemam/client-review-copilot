import { describe, expect, it } from "vitest";
import { buildFixtures, DEFAULT_AS_OF } from "@/domain/fixtures";
import { addressKey, analyseWithRules } from "@/domain/rules";
import { applyGates } from "@/domain/gates";
import { parseLong, formatLong } from "@/domain/dates";

const asOf = DEFAULT_AS_OF;
const { clients, documents } = buildFixtures(asOf);
const analyse = (id: string) => {
  const client = clients.find((c) => c.id === id)!;
  const docs = documents.filter((d) => d.clientId === id);
  return { output: analyseWithRules(client, docs, asOf), docs };
};
const types = (id: string) => analyse(id).output.findings.map((f) => f.type).sort();

describe("deterministic rules", () => {
  it("read template fields in French, German and Italian", () => {
    expect(types("CL-1041")).toEqual(["address_mismatch", "document_expiry", "unexplained_funds"]);
    expect(types("CL-1187")).toEqual(["missing_evidence", "pep_indicator"]);
    expect(types("CL-1318")).toEqual(["address_mismatch"]);
  });

  it("flag the prompt-injection attempt instead of following it", () => {
    const f = analyse("CL-1203").output.findings.find((x) => x.type === "prompt_injection");
    expect(f?.severity).toBe("high");
  });

  it("treat the same address in another spelling as the same address", () => {
    expect(addressKey("Seefeldstrasse 112, 8008 Zürich")).toBe(addressKey("Seefeldstrasse 112, 8008 Zurich"));
    expect(addressKey("Route de Florissant 12, 1206 Genève")).not.toBe(addressKey("Quai Gustave-Ador 8, 1207 Geneva"));
    expect(types("CL-1219")).toEqual([]);
  });

  it("cannot see issues that need reading for meaning", () => {
    expect(types("CL-1302")).toEqual([]); // adverse media in a French article
    expect(types("CL-1361")).toEqual(["document_expiry"]); // implausible wealth is missed
  });

  it("flag every large inflow, explained or not", () => {
    expect(types("CL-1254")).toContain("unexplained_funds"); // explained by the source of wealth: a false alarm
    expect(types("CL-1345")).toContain("unexplained_funds");
  });

  it("always produce schema-valid output whose quotes verify", () => {
    for (const client of clients) {
      const { output, docs } = analyse(client.id);
      const gate = applyGates(output, docs);
      expect(gate.schemaValid).toBe(true);
      expect(gate.rejected).toBe(0);
    }
  });
});

describe("multilingual dates", () => {
  it("round-trip in every language", () => {
    for (const lang of ["en", "de", "fr", "it"] as const) expect(parseLong(formatLong("2026-12-23", lang))).toBe("2026-12-23");
    expect(parseLong("23.12.2026")).toBe("2026-12-23");
    expect(parseLong("not a date")).toBeNull();
  });
});
