-- Rules and LLM side by side, multi-page documents, new finding types.
-- Adding columns does not fire the append-only row triggers; existing rows keep their defaults.

alter table ai_runs add column if not exists llm_mode text not null default 'none'
  check (llm_mode in ('live', 'recorded', 'simulated', 'none'));
alter table ai_runs add column if not exists llm_status text not null default 'skipped'
  check (llm_status in ('succeeded', 'rejected', 'failed', 'skipped'));
alter table ai_runs add column if not exists prompt_version text;
alter table ai_runs add column if not exists rules_found integer not null default 0 check (rules_found >= 0);
alter table ai_runs add column if not exists llm_found integer not null default 0 check (llm_found >= 0);
alter table ai_runs add column if not exists both_found integer not null default 0 check (both_found >= 0);
create index if not exists ai_runs_live_idx on ai_runs (created_at) where llm_mode = 'live';

alter table findings add column if not exists page integer not null default 1 check (page >= 1);
alter table findings add column if not exists detected_by text[] not null default '{llm}'
  check (cardinality(detected_by) between 1 and 2 and detected_by <@ array['rules', 'llm']::text[]);

alter table findings drop constraint if exists findings_type_check;
alter table findings add constraint findings_type_check check (type in (
  'document_expiry', 'stale_document', 'address_mismatch', 'missing_evidence', 'pep_indicator',
  'unexplained_funds', 'adverse_media', 'inconsistent_documents', 'implausible_wealth', 'prompt_injection'));
