import type { DecisionInput } from "@/domain/schemas";
import { applyGates } from "@/domain/gates";
import { mergeFindings } from "@/domain/merge";
import { analyseWithRules, RULES_VERSION } from "@/domain/rules";
import { daysBetween } from "@/domain/dates";
import type { AiRun, Client, ClientDocument, Completion, Decision, Finding, LlmStatus, ReviewStatus } from "@/domain/types";
import type { LlmChain, LlmSource } from "./ai/provider";
import { UserFacingError } from "./errors";
import { findClient, referenceData } from "./reference-data";
import { ConflictError, NotFoundError, type Repository } from "./repo/types";

interface Deps {
  repo: Repository;
  workspaceId: string;
  today: string;
}

export interface Limits {
  perHour: number;
  dailyLive: number;
}

const ANALYSIS_TIMEOUT_MS = 45_000;

/* ------------------------------------------------------------------ commands */

/**
 * One analysis = the rules and the LLM read the same file; both outputs pass the schema and
 * citation gates; the verified findings are merged and stored once, each marked with which
 * analyser found it. The rules always run, so a reviewer always has a baseline, even when the
 * model is unavailable or its output is refused.
 */
export async function analyseClient(
  { repo, workspaceId, today }: Deps,
  llm: LlmChain,
  clientId: string,
  limits: Limits,
): Promise<AiRun> {
  const { client, documents } = findClient(today, clientId);
  if (!client) throw new UserFacingError("Client not found.");

  await repo.ensureWorkspace(workspaceId);
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  if ((await repo.countRunsSince(workspaceId, hourAgo)) >= limits.perHour) {
    throw new UserFacingError(`Demo limit reached: ${limits.perHour} analyses per hour. Please try again later.`);
  }

  const started = Date.now();
  const rules = applyGates(analyseWithRules(client, documents, today), documents);
  if (!rules.schemaValid) throw new Error("Rules produced invalid output"); // a bug, never a user error

  // Choose the LLM source: live within the daily budget, otherwise the recorded run.
  let source: LlmSource | null = llm.primary;
  let note: string | null = null;
  if (source?.mode === "live") {
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    if ((await repo.countLiveRunsSince(dayAgo)) >= limits.dailyLive) {
      source = llm.fallback;
      note = source ? "Daily live budget reached; showing a recorded Claude run instead." : "Daily live budget reached; rules only.";
    }
  }

  let llmStatus: LlmStatus = "skipped";
  let llmError: string | null = null;
  let llmSummary: string | null = null;
  let llmVerified: typeof rules.verified = [];
  let llmProposed = 0, llmRejected = 0;
  let inputTokens: number | null = null, outputTokens: number | null = null;

  const attempt = async (s: LlmSource) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ANALYSIS_TIMEOUT_MS);
    try {
      const result = await s.analyse({ client, documents, asOf: today }, controller.signal);
      inputTokens = result.inputTokens;
      outputTokens = result.outputTokens;
      const gate = applyGates(result.output, documents);
      if (!gate.schemaValid) {
        llmStatus = "rejected";
        llmError = gate.error;
        return;
      }
      llmStatus = "succeeded";
      llmSummary = gate.summary;
      llmVerified = gate.verified;
      llmProposed = gate.proposed;
      llmRejected = gate.rejected;
    } catch (error) {
      console.error("llm analysis failed", { clientId, source: s.label, error });
      llmStatus = "failed";
      llmError = controller.signal.aborted ? "The model did not answer in time." : "The model could not be reached.";
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };

  if (source) {
    try {
      await attempt(source);
    } catch {
      if (source.mode === "live" && llm.fallback) {
        source = llm.fallback;
        note = "The live model was unavailable; showing a recorded Claude run instead.";
        try { await attempt(source); } catch { /* status and error already set */ }
      }
    }
  }

  const merged = mergeFindings(rules.verified, llmVerified);
  const summary = [llmSummary ?? rules.summary, note].filter(Boolean).join(" ");

  const { run } = await repo.saveRun(workspaceId, {
    clientId,
    provider: source?.provider ?? "rules",
    model: source?.model ?? RULES_VERSION,
    status: "succeeded",
    llmMode: source?.mode ?? "none",
    llmStatus,
    promptVersion: source?.promptVersion ?? null,
    latencyMs: Date.now() - started,
    inputTokens, outputTokens,
    findingsProposed: rules.proposed + llmProposed,
    findingsRejected: rules.rejected + llmRejected,
    rulesFound: merged.counts.rules,
    llmFound: merged.counts.llm,
    bothFound: merged.counts.both,
    summary,
    error: llmError,
  }, merged.findings);
  return run;
}

export async function decideFinding({ repo, workspaceId }: Deps, input: DecisionInput): Promise<Decision> {
  const findings = await repo.listFindings(workspaceId);
  const finding = findings.find((f) => f.id === input.findingId);
  if (!finding) throw new UserFacingError("Finding not found.");

  const finalText = input.outcome === "edited" ? input.finalText! : finding.title;
  try {
    return await repo.recordDecision(workspaceId, { findingId: finding.id, outcome: input.outcome, finalText });
  } catch (error) {
    if (error instanceof ConflictError || error instanceof NotFoundError) throw new UserFacingError(error.message);
    throw error;
  }
}

export async function signOffReview({ repo, workspaceId, today }: Deps, clientId: string): Promise<Completion> {
  const view = await clientReview({ repo, workspaceId, today }, clientId);
  if (!view.latestRun || view.latestRun.status !== "succeeded") throw new UserFacingError("Run the analysis first.");
  if (view.completion) throw new UserFacingError("This review is already signed off.");
  const open = view.findings.filter((f) => !f.decision);
  if (open.length > 0) throw new UserFacingError(`Decide on all findings first (${open.length} open).`);

  const count = (o: Decision["outcome"]) => view.findings.filter((f) => f.decision?.outcome === o).length;
  const summary = view.findings.length === 0
    ? "Signed off with no findings. File complete and current."
    : `Signed off with ${view.findings.length} findings: ${count("accepted")} accepted, ${count("edited")} edited, ${count("rejected")} rejected by the reviewer.`;

  try {
    return await repo.completeReview(workspaceId, { clientId, runId: view.latestRun.id, summary });
  } catch (error) {
    if (error instanceof ConflictError || error instanceof NotFoundError) throw new UserFacingError(error.message);
    throw error;
  }
}

/* ------------------------------------------------------------------ queries */

export interface FindingView extends Finding {
  decision: Decision | null;
}

export interface ClientReviewView {
  client: Client;
  documents: ClientDocument[];
  latestRun: AiRun | null;
  runCount: number;
  findings: FindingView[];
  completion: Completion | null;
  status: ReviewStatus;
}

function statusOf(run: AiRun | null, findings: FindingView[], completion: Completion | null): ReviewStatus {
  if (completion) return "completed";
  if (!run || run.status !== "succeeded") return "not_started";
  return findings.every((f) => f.decision) ? "ready" : "in_review";
}

function latestByClient(runs: AiRun[]) {
  const map = new Map<string, AiRun>();
  for (const run of runs) {
    const prev = map.get(run.clientId);
    if (!prev || run.createdAt >= prev.createdAt) map.set(run.clientId, run);
  }
  return map;
}

export async function clientReview({ repo, workspaceId, today }: Deps, clientId: string): Promise<ClientReviewView> {
  const { client, documents } = findClient(today, clientId);
  if (!client) throw new UserFacingError("Client not found.");

  const [runs, findings, decisions, completions] = await Promise.all([
    repo.listRuns(workspaceId), repo.listFindings(workspaceId), repo.listDecisions(workspaceId), repo.listCompletions(workspaceId),
  ]);
  const clientRuns = runs.filter((r) => r.clientId === clientId);
  const latestRun = latestByClient(clientRuns).get(clientId) ?? null;
  const byFinding = new Map(decisions.map((d) => [d.findingId, d]));
  const views: FindingView[] = latestRun
    ? findings.filter((f) => f.runId === latestRun.id).map((f) => ({ ...f, decision: byFinding.get(f.id) ?? null }))
    : [];
  const completion = latestRun ? completions.find((c) => c.runId === latestRun.id) ?? null : null;

  return {
    client, documents, latestRun, runCount: clientRuns.length, findings: views, completion,
    status: statusOf(latestRun, views, completion),
  };
}

export interface QueueRow {
  client: Client;
  dueInDays: number;
  status: ReviewStatus;
  openFindings: number;
  highFindings: number;
}

export async function reviewQueue({ repo, workspaceId, today }: Deps): Promise<QueueRow[]> {
  const { clients } = referenceData(today);
  const [runs, findings, decisions, completions] = await Promise.all([
    repo.listRuns(workspaceId), repo.listFindings(workspaceId), repo.listDecisions(workspaceId), repo.listCompletions(workspaceId),
  ]);
  const latest = latestByClient(runs);
  const decided = new Set(decisions.map((d) => d.findingId));

  return clients
    .map((client) => {
      const run = latest.get(client.id) ?? null;
      const runFindings: FindingView[] = run
        ? findings.filter((f) => f.runId === run.id).map((f) => ({ ...f, decision: decided.has(f.id) ? ({} as Decision) : null }))
        : [];
      const completion = run ? completions.find((c) => c.runId === run.id) ?? null : null;
      const open = runFindings.filter((f) => !f.decision);
      return {
        client,
        dueInDays: daysBetween(today, client.nextReviewOn),
        status: statusOf(run, runFindings, completion),
        openFindings: open.length,
        highFindings: open.filter((f) => f.severity === "high").length,
      };
    })
    .sort((a, b) => a.dueInDays - b.dueInDays);
}

export interface DashboardView {
  clientsInScope: number;
  overdue: number;
  dueIn30: number;
  completed: number;
  openFindings: number;
  findingsByType: { type: Finding["type"]; count: number }[];
  findingsBySeverity: { severity: Finding["severity"]; count: number }[];
  outcomes: { outcome: Decision["outcome"]; count: number }[];
  overrideRate: number | null;
  runs: { total: number; succeeded: number; rejected: number; failed: number; avgLatencyMs: number | null; citationsRejected: number };
  detectors: { both: number; rulesOnly: number; llmOnly: number };
  statuses: { status: ReviewStatus; count: number }[];
}

export async function dashboard(deps: Deps): Promise<DashboardView> {
  const queue = await reviewQueue(deps);
  const [runs, findings, decisions] = await Promise.all([
    deps.repo.listRuns(deps.workspaceId), deps.repo.listFindings(deps.workspaceId), deps.repo.listDecisions(deps.workspaceId),
  ]);
  const latestIds = new Set([...latestByClient(runs).values()].map((r) => r.id));
  const current = findings.filter((f) => latestIds.has(f.runId));

  const countBy = <T extends string>(items: T[]) => {
    const m = new Map<T, number>();
    for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
    return m;
  };
  const types = countBy(current.map((f) => f.type));
  const severities = countBy(current.map((f) => f.severity));
  const outcomes = countBy(decisions.map((d) => d.outcome));
  const statuses = countBy(queue.map((q) => q.status));
  const done = runs.filter((r) => r.status === "succeeded");

  return {
    clientsInScope: queue.length,
    overdue: queue.filter((q) => q.dueInDays < 0 && q.status !== "completed").length,
    dueIn30: queue.filter((q) => q.dueInDays >= 0 && q.dueInDays <= 30 && q.status !== "completed").length,
    completed: queue.filter((q) => q.status === "completed").length,
    openFindings: queue.reduce((s, q) => s + q.openFindings, 0),
    findingsByType: [...types].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    findingsBySeverity: (["high", "medium", "low"] as const).map((severity) => ({ severity, count: severities.get(severity) ?? 0 })),
    outcomes: (["accepted", "edited", "rejected"] as const).map((outcome) => ({ outcome, count: outcomes.get(outcome) ?? 0 })),
    overrideRate: decisions.length ? (decisions.length - (outcomes.get("accepted") ?? 0)) / decisions.length : null,
    runs: {
      total: runs.length,
      succeeded: done.length,
      rejected: runs.filter((r) => r.llmStatus === "rejected").length,
      failed: runs.filter((r) => r.llmStatus === "failed").length,
      avgLatencyMs: done.length ? Math.round(done.reduce((s, r) => s + r.latencyMs, 0) / done.length) : null,
      citationsRejected: runs.reduce((s, r) => s + r.findingsRejected, 0),
    },
    detectors: {
      both: current.filter((f) => f.detectedBy.length === 2).length,
      rulesOnly: current.filter((f) => f.detectedBy.length === 1 && f.detectedBy[0] === "rules").length,
      llmOnly: current.filter((f) => f.detectedBy.length === 1 && f.detectedBy[0] === "llm").length,
    },
    statuses: (["not_started", "in_review", "ready", "completed"] as const).map((status) => ({ status, count: statuses.get(status) ?? 0 })),
  };
}

export type AuditEvent =
  | { kind: "run"; at: string; clientId: string; clientName: string; run: AiRun }
  | { kind: "decision"; at: string; clientId: string; clientName: string; decision: Decision; finding: Finding | null }
  | { kind: "completion"; at: string; clientId: string; clientName: string; completion: Completion };

export async function auditLog({ repo, workspaceId, today }: Deps): Promise<AuditEvent[]> {
  const { clients } = referenceData(today);
  const name = (id: string) => clients.find((c) => c.id === id)?.name ?? id;
  const [runs, findings, decisions, completions] = await Promise.all([
    repo.listRuns(workspaceId), repo.listFindings(workspaceId), repo.listDecisions(workspaceId), repo.listCompletions(workspaceId),
  ]);
  const findingById = new Map(findings.map((f) => [f.id, f]));
  const events: AuditEvent[] = [
    ...runs.map((run) => ({ kind: "run" as const, at: run.createdAt, clientId: run.clientId, clientName: name(run.clientId), run })),
    ...decisions.map((decision) => ({
      kind: "decision" as const, at: decision.decidedAt, clientId: decision.clientId, clientName: name(decision.clientId),
      decision, finding: findingById.get(decision.findingId) ?? null,
    })),
    ...completions.map((completion) => ({
      kind: "completion" as const, at: completion.completedAt, clientId: completion.clientId, clientName: name(completion.clientId), completion,
    })),
  ];
  return events.sort((a, b) => (a.at < b.at ? 1 : -1));
}

/* ------------------------------------------------------------------ memo */

export interface MemoItem extends FindingView {
  decision: Decision;
  /** The wording that goes into the memo: the reviewer's edit, or the finding as accepted. */
  wording: string;
  documentTitle: string;
}

export interface ReviewMemo {
  client: Client;
  asOf: string;
  documents: ClientDocument[];
  run: AiRun;
  completion: Completion;
  actions: MemoItem[];
  dismissed: MemoItem[];
}

/**
 * The periodic review memo. It is assembled only from recorded human decisions: accepted and
 * edited findings become the required actions, rejected ones are listed as dismissed for the
 * audit trail. No model writes into the memo, and it exists only after sign-off.
 */
export async function reviewMemo(deps: Deps, clientId: string): Promise<ReviewMemo> {
  const view = await clientReview(deps, clientId);
  if (!view.completion || !view.latestRun) throw new UserFacingError("The memo is available after sign-off.");
  const items: MemoItem[] = view.findings.map((f) => ({
    ...f,
    decision: f.decision!,
    wording: f.decision!.outcome === "edited" ? f.decision!.finalText : f.title,
    documentTitle: view.documents.find((d) => d.id === f.documentId)?.title ?? f.documentId,
  }));
  return {
    client: view.client, asOf: deps.today, documents: view.documents, run: view.latestRun, completion: view.completion,
    actions: items.filter((i) => i.decision.outcome !== "rejected"),
    dismissed: items.filter((i) => i.decision.outcome === "rejected"),
  };
}
