import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPostgresRepository } from "@/server/repo/postgres";
import { repositoryContract } from "../contract";

const url = process.env.TEST_DATABASE_URL;
const sql = url ? postgres(url, { prepare: false, max: 4, onnotice: () => {} }) : null;

afterAll(async () => sql?.end());

describe.skipIf(!sql)("postgres schema", () => {
  beforeAll(async () => {
    await sql!.unsafe("drop schema public cascade; create schema public;");
    for (const file of ["001_init.sql", "002_rules_vs_llm.sql"]) await sql!.unsafe(readFileSync(`db/migrations/${file}`, "utf8"));
  });

  const seedRun = async () => {
    const ws = crypto.randomUUID();
    await sql!`insert into workspaces (id) values (${ws})`;
    const [run] = await sql!`insert into ai_runs (workspace_id, client_id, provider, model, status, latency_ms)
      values (${ws}, 'CL-1041', 'mock', 'm', 'succeeded', 10) returning id`;
    const [finding] = await sql!`insert into findings (workspace_id, run_id, client_id, type, severity, title, explanation, document_id, quote)
      values (${ws}, ${run!.id}, 'CL-1041', 'document_expiry', 'low', 'Title here', 'Explanation text', 'CL-1041-PASS', 'Quote text here')
      returning id`;
    return { ws, runId: run!.id as string, findingId: finding!.id as string };
  };

  it("refuses UPDATE and DELETE on audit tables", async () => {
    const { findingId } = await seedRun();
    await expect(sql!`update findings set title = 'changed' where id = ${findingId}`).rejects.toThrow(/append-only/);
    await expect(sql!`delete from findings where id = ${findingId}`).rejects.toThrow(/append-only/);
  });

  it("refuses a decision that points at another workspace's finding", async () => {
    const { findingId } = await seedRun();
    const other = crypto.randomUUID();
    await sql!`insert into workspaces (id) values (${other})`;
    await expect(sql!`insert into decisions (workspace_id, finding_id, client_id, outcome, final_text)
      values (${other}, ${findingId}, 'CL-1041', 'accepted', 'ok')`).rejects.toThrow(/foreign key/);
  });

  it("allows only one decision per finding", async () => {
    const { ws, findingId } = await seedRun();
    await sql!`insert into decisions (workspace_id, finding_id, client_id, outcome, final_text) values (${ws}, ${findingId}, 'CL-1041', 'accepted', 'ok')`;
    await expect(sql!`insert into decisions (workspace_id, finding_id, client_id, outcome, final_text)
      values (${ws}, ${findingId}, 'CL-1041', 'rejected', 'no')`).rejects.toThrow(/duplicate key/);
  });

  it("purges only expired workspaces, through the purge function", async () => {
    const { ws } = await seedRun();
    await sql!.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update workspaces set expires_at = now() - interval '1 hour' where id = ${ws}`;
    });
    const [{ purge_expired_workspaces: removed }] = (await sql!`select purge_expired_workspaces()`) as unknown as [{ purge_expired_workspaces: number }];
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await sql!`select 1 from ai_runs where workspace_id = ${ws}`).toHaveLength(0);
  });

  it("accepts the new finding types and validates detected_by", async () => {
    const { ws, runId } = await seedRun();
    const insert = (detected: string, type = "adverse_media") => sql!`insert into findings
      (workspace_id, run_id, client_id, type, severity, title, explanation, document_id, quote, page, detected_by)
      values (${ws}, ${runId}, 'CL-1302', ${type}, 'high', 'Title here', 'Explanation text', 'CL-1302-PRESS', 'Quote text here', 1, ${detected}::text[])`;
    await insert("{llm}");
    await insert("{rules,llm}", "inconsistent_documents");
    await expect(insert("{model}")).rejects.toThrow(/check constraint/);
    await expect(insert("{llm}", "approve_client")).rejects.toThrow(/check constraint/);
  });

  it("has row level security enabled on every table", async () => {
    const rows = await sql!`select relname, relrowsecurity from pg_class
      where relname in ('workspaces','ai_runs','findings','decisions','review_completions')`;
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  });
});

if (sql) repositoryContract("postgres backend", () => createPostgresRepository("", sql));
