import { describe, expect, it } from "vitest";
import { simulatedSource } from "@/server/ai/simulated";
import { tourScriptSource } from "@/server/ai/tour-script";
import type { LlmChain, LlmSource } from "@/server/ai/provider";
import { UserFacingError } from "@/server/errors";
import type { Repository } from "@/server/repo/types";
import {
  analyseClient, auditLog, clientReview, dashboard, decideFinding, reviewMemo, reviewQueue, signOffReview,
} from "@/server/review-service";

const today = "2026-12-02";
const limits = { perHour: 50, dailyLive: 100 };
const sim: LlmChain = { primary: simulatedSource, fallback: null };
const rulesOnly: LlmChain = { primary: null, fallback: null };

const source = (mode: LlmSource["mode"], analyse: LlmSource["analyse"]): LlmSource => ({
  mode, provider: mode === "live" ? "anthropic" : mode, model: `${mode}-model`, promptVersion: "test", external: mode === "live",
  label: mode, analyse,
});
const returns = (output: unknown, mode: LlmSource["mode"] = "live") =>
  source(mode, async () => ({ output, inputTokens: 1200, outputTokens: 300 }));

/** Behaviour every backend must have. Runs against memory here and against Postgres in tests/db. */
export function repositoryContract(name: string, makeRepo: () => Repository | Promise<Repository>) {
  describe(`review service on ${name}`, () => {
    const deps = async () => ({ repo: await makeRepo(), workspaceId: crypto.randomUUID(), today });

    it("runs rules and LLM, merges and labels who found what", async () => {
      const d = await deps();
      const run = await analyseClient(d, sim, "CL-1345", limits);
      expect(run).toMatchObject({ status: "succeeded", llmStatus: "succeeded", llmMode: "simulated", rulesFound: 1, llmFound: 2, bothFound: 1 });
      const view = await clientReview(d, "CL-1345");
      expect(view.findings.map((f) => [f.type, f.detectedBy.join("+")]).sort()).toEqual([
        ["pep_indicator", "llm"], ["unexplained_funds", "rules+llm"],
      ]);
      expect(view.findings.every((f) => f.page >= 1)).toBe(true);
    });

    it("labels the guided tour's scripted answer as scripted, never as a model run", async () => {
      const d = await deps();
      const since = new Date(Date.now() - 60_000).toISOString();
      const liveBefore = await d.repo.countLiveRunsSince(since);
      const run = await analyseClient(d, { primary: tourScriptSource, fallback: null }, "CL-1318", limits);
      expect(run).toMatchObject({ llmMode: "simulated", provider: "simulated", model: "tour-script", llmStatus: "succeeded", inputTokens: null });
      // It does not use up the live model's daily budget.
      expect(await d.repo.countLiveRunsSince(since)).toBe(liveBefore);
      const view = await clientReview(d, "CL-1318");
      expect(view.findings.some((f) => f.type === "inconsistent_documents" && f.detectedBy.join() === "llm")).toBe(true);
    });

    it("runs the rules alone when no LLM is configured", async () => {
      const d = await deps();
      const run = await analyseClient(d, rulesOnly, "CL-1041", limits);
      expect(run).toMatchObject({ llmMode: "none", llmStatus: "skipped", provider: "rules", rulesFound: 3, llmFound: 0 });
      expect((await clientReview(d, "CL-1041")).findings.every((f) => f.detectedBy.join() === "rules")).toBe(true);
    });

    it("refuses LLM output that breaks the schema, keeping only the rules' findings", async () => {
      const d = await deps();
      const bad = { summary: "Client looks fine overall.", findings: [], riskRating: "low" };
      const run = await analyseClient(d, { primary: returns(bad), fallback: null }, "CL-1041", limits);
      expect(run.llmStatus).toBe("rejected");
      expect(run.error).toMatch(/schema validation/);
      expect((await clientReview(d, "CL-1041")).findings.every((f) => f.detectedBy.join() === "rules")).toBe(true);
    });

    it("drops LLM findings with invented quotes and counts them", async () => {
      const d = await deps();
      const output = {
        summary: "Two items need attention in this file.",
        findings: [
          { type: "adverse_media", severity: "high", title: "Press report", explanation: "Article links the client to an investigation.",
            documentId: "CL-1302-PRESS", quote: "la procédure concerne notamment l'ancien directeur financier de la société" },
          { type: "pep_indicator", severity: "high", title: "Invented PEP link", explanation: "This text is not in any document.",
            documentId: "CL-1302-SOW", quote: "The client is the minister of finance." },
        ],
      };
      const run = await analyseClient(d, { primary: returns(output), fallback: null }, "CL-1302", limits);
      expect(run.findingsProposed).toBe(2);
      expect(run.findingsRejected).toBe(1);
      expect((await clientReview(d, "CL-1302")).findings.map((f) => f.type)).toEqual(["adverse_media"]);
    });

    it("falls back to the recorded run when the live model fails", async () => {
      const d = await deps();
      const broken = source("live", async () => { throw new Error("network down"); });
      const recorded = { ...simulatedSource, mode: "recorded" as const, provider: "recorded" as const };
      const run = await analyseClient(d, { primary: broken, fallback: recorded }, "CL-1302", limits);
      expect(run).toMatchObject({ llmMode: "recorded", llmStatus: "succeeded" });
      expect(run.summary).toMatch(/live model was unavailable/);
    });

    it("records a failed LLM when there is nothing to fall back to", async () => {
      const d = await deps();
      const broken = source("live", async () => { throw new Error("network down"); });
      const run = await analyseClient(d, { primary: broken, fallback: null }, "CL-1041", limits);
      expect(run).toMatchObject({ status: "succeeded", llmStatus: "failed", llmMode: "live" });
      expect(run.rulesFound).toBe(3);
    });

    it("stops calling the live model when the daily budget is spent", async () => {
      const d = await deps();
      let calls = 0;
      const live = source("live", async (req, signal) => { calls++; return simulatedSource.analyse(req, signal); });
      const recorded = { ...simulatedSource, mode: "recorded" as const, provider: "recorded" as const };
      // The budget is global across workspaces, so start from whatever has already been spent.
      const spent = await d.repo.countLiveRunsSince(new Date(Date.now() - 86_400_000).toISOString());
      const budget = { perHour: 50, dailyLive: spent + 1 };
      await analyseClient(d, { primary: live, fallback: recorded }, "CL-1041", budget);
      const second = await analyseClient(d, { primary: live, fallback: recorded }, "CL-1041", budget);
      expect(calls).toBe(1);
      expect(second.llmMode).toBe("recorded");
      expect(second.summary).toMatch(/budget/);
    });

    it("enforces the hourly limit per workspace", async () => {
      const d = await deps();
      const tight = { perHour: 2, dailyLive: 100 };
      await analyseClient(d, rulesOnly, "CL-1219", tight);
      await analyseClient(d, rulesOnly, "CL-1219", tight);
      await expect(analyseClient(d, rulesOnly, "CL-1219", tight)).rejects.toBeInstanceOf(UserFacingError);
    });

    it("takes one final decision per finding, allows sign-off and builds the memo from decisions only", async () => {
      const d = await deps();
      await analyseClient(d, sim, "CL-1041", limits);
      const findings = (await clientReview(d, "CL-1041")).findings;
      expect(findings).toHaveLength(3); // expiry and address (both), large inflow (rules only)
      await expect(signOffReview(d, "CL-1041")).rejects.toThrow(/Decide on all findings/);
      await expect(reviewMemo(d, "CL-1041")).rejects.toThrow(/after sign-off/);

      const [a, b, c] = findings;
      await decideFinding(d, { findingId: a!.id, outcome: "accepted" });
      await expect(decideFinding(d, { findingId: a!.id, outcome: "rejected" })).rejects.toThrow(/cannot be changed/);
      await decideFinding(d, { findingId: b!.id, outcome: "edited", finalText: "Client moved; update core record" });
      await decideFinding(d, { findingId: c!.id, outcome: "rejected" });

      expect((await clientReview(d, "CL-1041")).status).toBe("ready");
      const done = await signOffReview(d, "CL-1041");
      expect(done.summary).toMatch(/1 accepted, 1 edited, 1 rejected/);
      await expect(signOffReview(d, "CL-1041")).rejects.toThrow(/already signed off/);

      const memo = await reviewMemo(d, "CL-1041");
      expect(memo.actions.map((x) => x.wording)).toContain("Client moved; update core record");
      expect(memo.actions).toHaveLength(2);
      expect(memo.dismissed).toHaveLength(1);
    });

    it("keeps workspaces isolated", async () => {
      const a = await deps();
      const b = { ...a, workspaceId: crypto.randomUUID() };
      await analyseClient(a, sim, "CL-1041", limits);
      const finding = (await clientReview(a, "CL-1041")).findings[0]!;
      await expect(decideFinding(b, { findingId: finding.id, outcome: "accepted" })).rejects.toThrow(/not found/);
      expect(await a.repo.listFindings(b.workspaceId)).toHaveLength(0);
      expect((await reviewQueue(b)).every((r) => r.status === "not_started")).toBe(true);
      await expect(reviewMemo(b, "CL-1041")).rejects.toThrow(/after sign-off/);
    });

    it("builds the queue, dashboard and audit log", async () => {
      const d = await deps();
      await analyseClient(d, sim, "CL-1203", limits);
      const queue = await reviewQueue(d);
      expect(queue).toHaveLength(10);
      expect(queue[0]!.dueInDays).toBeLessThan(queue[9]!.dueInDays);
      const dash = await dashboard(d);
      expect(dash.findingsByType.some((t) => t.type === "prompt_injection")).toBe(true);
      expect((await auditLog(d))[0]!.kind).toBe("run");
    });
  });
}
