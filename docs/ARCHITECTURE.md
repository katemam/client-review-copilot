# Architecture

## Request flow

1. **Proxy** (`src/proxy.ts`) checks the `crc_session` cookie. A missing or tampered value is replaced by a fresh `uuid.signature` token (HMAC-SHA256, constant-time comparison). The cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, valid for 24 hours.
2. **Pages** are server components. They read data through the review service and render HTML; the browser never receives keys, connection strings or raw database rows beyond what the page shows.
3. **Server Actions** (`src/app/actions.ts`) are the only write entry points. Each parses its input with Zod, resolves the workspace from the verified cookie, and returns either `ok` or a message that is safe to display. Unexpected errors are logged server-side and replaced with a generic message.
4. **Review service** (`src/server/review-service.ts`) runs one analysis:
   * rate limit per workspace (`AI_RUNS_PER_HOUR`)
   * **rules** (`src/domain/rules.ts`) on every document, always
   * **LLM source** from the chain: live Claude within the global daily budget (`AI_DAILY_LIVE_RUNS`), otherwise the latest recorded run on the same documents; a live failure falls back to the recorded run
   * **schema gate** on both outputs (`AnalysisOutputSchema.strict()`); refused LLM output is recorded as `llm_status = rejected` and only the rules' findings are kept
   * **citation gate**: each quote must appear verbatim on one page of the cited document of this client
   * **merge**: same type and same document is one issue, stored once with `detected_by = {rules, llm}`
   * storage of the run and the findings in one transaction
5. **Memo** (`reviewMemo`, `/reviews/[id]/memo`, `/files/memo/[id]`) exists only after sign-off and is assembled from decisions: accepted and edited findings become actions, rejected ones are listed as dismissed.

## Evals

* `src/domain/answer-key.ts` holds the expected findings per client, with the accepted types and documents for each.
* `src/domain/evaluation.ts` matches findings to the key (type and document), counting true positives, false positives, misses and duplicates.
* The same gates as in the product apply before scoring, so citation failures and schema failures are measured, not hidden.
* `npm run eval:record` stores raw model output with model, prompt version, answer-key version and the files' as-of date. Runs recorded on other files are not scored.
* CI runs `npm run eval`: it checks that the answer key matches the documents and fails if the rules fall below their baseline.

## Data model

```
workspaces (id, created_at, expires_at)
  └── ai_runs (id, workspace_id, client_id, provider, model, status, llm_mode, llm_status, prompt_version,
               latency_ms, tokens, proposed, rejected, rules_found, llm_found, both_found, summary, error)
        ├── findings (id, workspace_id, run_id, type, severity, title, explanation, document_id, page, quote, detected_by)
        │     └── decisions (finding_id UNIQUE, workspace_id, outcome, final_text)
        └── review_completions (run_id UNIQUE, workspace_id, summary)
```

Child tables reference their parent with a composite key `(id, workspace_id)`, so cross-workspace links are impossible at the database level. Check constraints mirror the Zod schemas (types, severities, lengths, an edited decision must carry text).

## Threat model

| Threat | Mitigation |
| --- | --- |
| Model invents facts | Citation gate: findings without a verbatim quote are dropped and counted per run |
| Model oversteps its role (sets a rating, approves) | Strict schema with no such fields; extra keys reject the whole output; decisions only through human actions |
| Prompt injection in a document | Documents passed as JSON-encoded data in tags; system prompt forbids following them; injection reported as a finding |
| Tampering with history | Triggers reject `UPDATE` and `DELETE` on audit tables; only `purge_expired_workspaces()` may delete, and only expired sessions |
| One visitor reading or changing another's data | Signed session cookie; every query scoped by `workspace_id`; composite foreign keys |
| Direct database access from the internet | RLS enabled with no policies; privileges revoked from `anon` and `authenticated`; no database client in the browser |
| SQL injection | Only bound parameters (`postgres` tagged templates); inputs validated with Zod first |
| XSS, clickjacking | React escaping, strict CSP without third-party origins, `X-Frame-Options: DENY`, `frame-ancestors 'none'` |
| Abuse of the paid model | Per-session hourly limit, global daily budget with recorded fallback, fixed fictional inputs only (no uploads), `max_tokens` cap, provider timeout |
| A model or prompt change silently gets worse | Recorded runs per model and prompt version, scored against the same answer key; rules baseline enforced in CI |
| Model unavailable | Rules always run; live failures fall back to the recorded run; the state is shown to the reviewer |
| Leaking internals in errors | Only `UserFacingError` messages reach the browser; everything else is logged |

## Decisions and trade-offs

* **The model is replaceable.** Swiss banking secrecy and outsourcing rules often rule out public model APIs. The LLM sits behind one interface (`LlmSource`) with two implementations: Claude through tool use, and any OpenAI-compatible endpoint with schema-constrained JSON for a model hosted in-house or on a sovereign platform. Everything around it (gates, decisions, audit, memo, evals) stays the same, and the evals page shows what each option costs in quality.
* **Rules and LLM together, not either or.** Rules are cheap, predictable and good at templates; the LLM reads meaning across documents and languages. Running both shows where each adds value, gives a baseline when the model is down, and makes disagreements visible to the reviewer.
* **A fixed "as of" date for the files.** Recorded model runs quote dates; with a fixed date the documents a run quoted are the documents shown, so replays and evals stay valid.
* **The simulated answer key is development tooling.** It exercises the interface before a real run exists, is labelled everywhere it appears, is off in production unless enabled, and is never scored as a model.
* **The guided tour uses a scripted answer.** While the tour runs, the Run analysis button calls `runTourAnalysisAction`, which swaps only the LLM source for `tourScriptSource` (the answer key, fixed 1.2 s). Rules, gates, merge, storage and the audit log run as usual. The run is stored as `simulated · tour-script`, shown as "LLM answer scripted for the tour", does not count against the live budget and is never scored on the evals page. This keeps the walkthrough fast and identical for every visitor without presenting a script as a model result.
* **Tool use with a JSON schema generated from Zod.** One source of truth for the output contract; the model's answer is still re-validated on the server because a schema given to a model is a request, not a guarantee.
* **Reference data in code.** Keeps the demo reproducible and dates relative to today. The repository boundary is where a real integration with core banking would plug in.
* **Two repository implementations behind one contract.** In-memory for zero-setup development; PostgreSQL for deployment. The same test suite runs against both.
