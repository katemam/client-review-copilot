-- Client Review Copilot: workspace activity schema.
--
-- Design principles
--   1. Tenant isolation in the schema itself: every child row carries workspace_id and is
--      tied to its parent with a composite foreign key (id, workspace_id), so a decision can
--      never point at a finding from another workspace, even through an application bug.
--   2. Append-only audit trail: AI runs, findings, decisions and sign-offs cannot be updated
--      or deleted. Only the scheduled purge of expired demo workspaces may delete, and only
--      inside purge_expired_workspaces().
--   3. Nothing is reachable from the browser: row level security is enabled with no
--      policies and table privileges are revoked from the public API roles. The app talks to
--      the database from the server only.

create table if not exists workspaces (
  id          uuid primary key,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '24 hours'
);

create table if not exists ai_runs (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references workspaces (id) on delete cascade,
  client_id          text not null check (client_id ~ '^CL-[0-9]{4}$'),
  provider           text not null,
  model              text not null,
  status             text not null check (status in ('succeeded', 'rejected', 'failed')),
  latency_ms         integer not null check (latency_ms >= 0),
  input_tokens       integer,
  output_tokens      integer,
  findings_proposed  integer not null default 0,
  findings_rejected  integer not null default 0,
  summary            text,
  error              text,
  created_at         timestamptz not null default now(),
  unique (id, workspace_id)
);
create index if not exists ai_runs_workspace_client_idx on ai_runs (workspace_id, client_id, created_at desc);

create table if not exists findings (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  run_id        uuid not null,
  client_id     text not null check (client_id ~ '^CL-[0-9]{4}$'),
  type          text not null check (type in ('document_expiry', 'stale_document', 'address_mismatch',
                  'missing_evidence', 'pep_indicator', 'unexplained_funds', 'prompt_injection')),
  severity      text not null check (severity in ('low', 'medium', 'high')),
  title         text not null check (length(title) between 3 and 90),
  explanation   text not null check (length(explanation) between 10 and 400),
  document_id   text not null,
  quote         text not null check (length(quote) between 8 and 400),
  created_at    timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (run_id, workspace_id) references ai_runs (id, workspace_id) on delete cascade
);
create index if not exists findings_run_idx on findings (run_id);

create table if not exists decisions (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  finding_id    uuid not null unique,
  client_id     text not null,
  outcome       text not null check (outcome in ('accepted', 'edited', 'rejected')),
  final_text    text not null check (length(final_text) <= 400),
  decided_at    timestamptz not null default now(),
  foreign key (finding_id, workspace_id) references findings (id, workspace_id) on delete cascade,
  check (outcome <> 'edited' or length(final_text) >= 3)
);
create index if not exists decisions_workspace_idx on decisions (workspace_id, decided_at);

create table if not exists review_completions (
  workspace_id  uuid not null,
  run_id        uuid not null unique,
  client_id     text not null,
  summary       text not null,
  completed_at  timestamptz not null default now(),
  foreign key (run_id, workspace_id) references ai_runs (id, workspace_id) on delete cascade
);

-- Append-only enforcement --------------------------------------------------------------
create or replace function forbid_audit_mutation() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.allow_purge', true), '') = 'on' then
    return old;
  end if;
  raise exception 'Audit records are append-only: % on % is not allowed', tg_op, tg_table_name
    using errcode = '42501';
end $$;

do $$
declare t text;
begin
  foreach t in array array['ai_runs', 'findings', 'decisions', 'review_completions'] loop
    execute format('drop trigger if exists %I_append_only on %I', t, t);
    execute format('create trigger %I_append_only before update or delete on %I
                    for each row execute function forbid_audit_mutation()', t, t);
  end loop;
end $$;

-- Purge of expired demo workspaces (the only path that may delete audit rows).
create or replace function purge_expired_workspaces() returns integer
language plpgsql security definer set search_path = public as $$
declare removed integer;
begin
  perform set_config('app.allow_purge', 'on', true);
  delete from workspaces where expires_at < now();
  get diagnostics removed = row_count;
  perform set_config('app.allow_purge', 'off', true);
  return removed;
end $$;

-- No access from the browser ------------------------------------------------------------
alter table workspaces enable row level security;
alter table ai_runs enable row level security;
alter table findings enable row level security;
alter table decisions enable row level security;
alter table review_completions enable row level security;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on workspaces, ai_runs, findings, decisions, review_completions from %I', r);
      execute format('revoke execute on function purge_expired_workspaces() from %I', r);
    end if;
  end loop;
end $$;
revoke execute on function purge_expired_workspaces() from public;
