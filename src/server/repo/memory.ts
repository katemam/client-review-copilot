import type { AiRun, Completion, Decision, Finding } from "@/domain/types";
import { ConflictError, NotFoundError, type Repository } from "./types";

interface Workspace {
  runs: AiRun[];
  findings: Finding[];
  decisions: Decision[];
  completions: Completion[];
}

/**
 * In-memory backend for local development and tests: zero setup, same contract as Postgres.
 * Not for production (state lives in one process and is lost on restart).
 */
export function createMemoryRepository(): Repository {
  const workspaces = new Map<string, Workspace>();
  const ws = (id: string): Workspace => {
    let w = workspaces.get(id);
    if (!w) {
      w = { runs: [], findings: [], decisions: [], completions: [] };
      workspaces.set(id, w);
    }
    return w;
  };
  const freeze = <T>(v: T): T => structuredClone(v);

  return {
    kind: "memory",
    async ensureWorkspace(id) {
      ws(id);
    },
    async countRunsSince(id, since) {
      return ws(id).runs.filter((r) => r.createdAt >= since).length;
    },
    async countLiveRunsSince(since) {
      return [...workspaces.values()].flatMap((w) => w.runs).filter((r) => r.llmMode === "live" && r.createdAt >= since).length;
    },
    async saveRun(id, run, drafts) {
      const w = ws(id);
      const saved: AiRun = { ...run, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      const findings: Finding[] = drafts.map((d) => ({
        type: d.type, severity: d.severity, title: d.title, explanation: d.explanation, documentId: d.documentId,
        page: d.page, quote: d.quote, detectedBy: [...d.detectedBy],
        id: crypto.randomUUID(), runId: saved.id, clientId: run.clientId, createdAt: saved.createdAt,
      }));
      w.runs.push(saved);
      w.findings.push(...findings);
      return freeze({ run: saved, findings });
    },
    async listRuns(id) {
      return freeze(ws(id).runs);
    },
    async listFindings(id) {
      return freeze(ws(id).findings);
    },
    async listDecisions(id) {
      return freeze(ws(id).decisions);
    },
    async listCompletions(id) {
      return freeze(ws(id).completions);
    },
    async recordDecision(id, input) {
      const w = ws(id);
      const finding = w.findings.find((f) => f.id === input.findingId);
      if (!finding) throw new NotFoundError("Finding not found in this workspace.");
      if (w.decisions.some((d) => d.findingId === input.findingId)) {
        throw new ConflictError("This finding already has a decision. Decisions cannot be changed.");
      }
      const decision: Decision = {
        id: crypto.randomUUID(), findingId: finding.id, clientId: finding.clientId,
        outcome: input.outcome, finalText: input.finalText, decidedAt: new Date().toISOString(),
      };
      w.decisions.push(decision);
      return freeze(decision);
    },
    async completeReview(id, input) {
      const w = ws(id);
      if (!w.runs.some((r) => r.id === input.runId && r.clientId === input.clientId)) {
        throw new NotFoundError("Analysis not found in this workspace.");
      }
      if (w.completions.some((c) => c.runId === input.runId)) throw new ConflictError("This review is already signed off.");
      const completion: Completion = { ...input, completedAt: new Date().toISOString() };
      w.completions.push(completion);
      return freeze(completion);
    },
  };
}
