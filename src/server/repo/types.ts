import type { AiRun, Completion, Decision, DecisionOutcome, Finding } from "@/domain/types";
import type { MergedDraft } from "@/domain/merge";

export type NewRun = Omit<AiRun, "id" | "createdAt">;

/**
 * Persistence for one visitor's workspace. Every method takes the workspace id and every
 * query is scoped by it, so one session can never read or change another session's data.
 * AI runs, findings and decisions are append-only: there is no update or delete.
 */
export interface Repository {
  readonly kind: "memory" | "postgres";
  ensureWorkspace(workspaceId: string): Promise<void>;
  countRunsSince(workspaceId: string, sinceIso: string): Promise<number>;
  /** Global, across workspaces: live model calls since a time. Used for the daily budget. */
  countLiveRunsSince(sinceIso: string): Promise<number>;
  saveRun(workspaceId: string, run: NewRun, findings: MergedDraft[]): Promise<{ run: AiRun; findings: Finding[] }>;
  listRuns(workspaceId: string): Promise<AiRun[]>;
  listFindings(workspaceId: string): Promise<Finding[]>;
  listDecisions(workspaceId: string): Promise<Decision[]>;
  listCompletions(workspaceId: string): Promise<Completion[]>;
  recordDecision(
    workspaceId: string,
    input: { findingId: string; outcome: DecisionOutcome; finalText: string },
  ): Promise<Decision>;
  completeReview(workspaceId: string, input: { clientId: string; runId: string; summary: string }): Promise<Completion>;
}

export class NotFoundError extends Error {}
export class ConflictError extends Error {}
