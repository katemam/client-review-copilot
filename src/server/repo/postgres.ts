import "server-only";
import postgres, { type Sql } from "postgres";
import type { AiRun, Completion, Decision, Finding } from "@/domain/types";
import { ConflictError, NotFoundError, type Repository } from "./types";

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

const toRun = (r: any): AiRun => ({
  id: r.id, clientId: r.client_id, provider: r.provider, model: r.model, status: r.status,
  llmMode: r.llm_mode, llmStatus: r.llm_status, promptVersion: r.prompt_version,
  rulesFound: r.rules_found, llmFound: r.llm_found, bothFound: r.both_found,
  latencyMs: r.latency_ms, inputTokens: r.input_tokens, outputTokens: r.output_tokens,
  findingsProposed: r.findings_proposed, findingsRejected: r.findings_rejected,
  summary: r.summary, error: r.error, createdAt: iso(r.created_at),
});
const toFinding = (r: any): Finding => ({
  id: r.id, runId: r.run_id, clientId: r.client_id, type: r.type, severity: r.severity, title: r.title,
  explanation: r.explanation, documentId: r.document_id, page: r.page, quote: r.quote,
  detectedBy: r.detected_by, createdAt: iso(r.created_at),
});
const toDecision = (r: any): Decision => ({
  id: r.id, findingId: r.finding_id, clientId: r.client_id, outcome: r.outcome,
  finalText: r.final_text, decidedAt: iso(r.decided_at),
});
const toCompletion = (r: any): Completion => ({
  clientId: r.client_id, runId: r.run_id, summary: r.summary, completedAt: iso(r.completed_at),
});

const UNIQUE_VIOLATION = "23505";
const FK_VIOLATION = "23503";

/**
 * Postgres backend (Supabase, Neon or any Postgres 15+). All values are bound parameters;
 * no SQL is ever built from user input.
 */
export function createPostgresRepository(connectionString: string, sqlClient?: Sql): Repository {
  const sql = sqlClient ?? postgres(connectionString, { prepare: false, max: 3, idle_timeout: 20 });

  return {
    kind: "postgres",

    async ensureWorkspace(id) {
      await sql`insert into workspaces (id) values (${id}) on conflict (id) do nothing`;
    },

    async countRunsSince(id, since) {
      const [row] = await sql`
        select count(*)::int as n from ai_runs
        where workspace_id = ${id} and created_at >= ${since}::timestamptz`;
      return row?.n ?? 0;
    },

    async countLiveRunsSince(since) {
      const [row] = await sql`
        select count(*)::int as n from ai_runs where llm_mode = 'live' and created_at >= ${since}::timestamptz`;
      return row?.n ?? 0;
    },

    async saveRun(id, run, drafts) {
      return sql.begin(async (tx) => {
        const [saved] = await tx`
          insert into ai_runs (workspace_id, client_id, provider, model, status, llm_mode, llm_status, prompt_version,
                               latency_ms, input_tokens, output_tokens, findings_proposed, findings_rejected,
                               rules_found, llm_found, both_found, summary, error)
          values (${id}, ${run.clientId}, ${run.provider}, ${run.model}, ${run.status}, ${run.llmMode}, ${run.llmStatus},
                  ${run.promptVersion}, ${run.latencyMs}, ${run.inputTokens}, ${run.outputTokens},
                  ${run.findingsProposed}, ${run.findingsRejected}, ${run.rulesFound}, ${run.llmFound}, ${run.bothFound},
                  ${run.summary}, ${run.error})
          returning *`;
        const findings: Finding[] = [];
        for (const d of drafts) {
          const [f] = await tx`
            insert into findings (workspace_id, run_id, client_id, type, severity, title, explanation, document_id,
                                  page, quote, detected_by)
            values (${id}, ${saved!.id}, ${run.clientId}, ${d.type}, ${d.severity}, ${d.title}, ${d.explanation},
                    ${d.documentId}, ${d.page}, ${d.quote}, ${`{${d.detectedBy.join(",")}}`}::text[])
            returning *`;
          findings.push(toFinding(f));
        }
        return { run: toRun(saved), findings };
      });
    },

    async listRuns(id) {
      return (await sql`select * from ai_runs where workspace_id = ${id} order by created_at`).map(toRun);
    },
    async listFindings(id) {
      return (await sql`select * from findings where workspace_id = ${id} order by created_at, severity`).map(toFinding);
    },
    async listDecisions(id) {
      return (await sql`select * from decisions where workspace_id = ${id} order by decided_at`).map(toDecision);
    },
    async listCompletions(id) {
      return (await sql`select * from review_completions where workspace_id = ${id} order by completed_at`).map(toCompletion);
    },

    async recordDecision(id, input) {
      // The composite foreign key (finding_id, workspace_id) makes the database itself refuse
      // a decision on a finding that belongs to another workspace.
      try {
        const [row] = await sql`
          insert into decisions (workspace_id, finding_id, client_id, outcome, final_text)
          select ${id}, f.id, f.client_id, ${input.outcome}, ${input.finalText}
          from findings f where f.id = ${input.findingId} and f.workspace_id = ${id}
          returning *`;
        if (!row) throw new NotFoundError("Finding not found in this workspace.");
        return toDecision(row);
      } catch (error) {
        if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
          throw new ConflictError("This finding already has a decision. Decisions cannot be changed.");
        }
        throw error;
      }
    },

    async completeReview(id, input) {
      try {
        const [row] = await sql`
          insert into review_completions (workspace_id, run_id, client_id, summary)
          select ${id}, r.id, r.client_id, ${input.summary}
          from ai_runs r where r.id = ${input.runId} and r.workspace_id = ${id} and r.client_id = ${input.clientId}
          returning *`;
        if (!row) throw new NotFoundError("Analysis not found in this workspace.");
        return toCompletion(row);
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === UNIQUE_VIOLATION) throw new ConflictError("This review is already signed off.");
        if (code === FK_VIOLATION) throw new NotFoundError("Analysis not found in this workspace.");
        throw error;
      }
    },
  };
}
