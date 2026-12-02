# Client Review Copilot

**KYC periodic reviews for private banking, prepared by deterministic rules and an LLM side by side, measured against an answer key, decided by a human, recorded in an append-only audit trail.**

Ten fictional client files, in English, German, French and Italian, with passports, utility bills, registry extracts, bank statements, a notarial deed, meeting notes and a press article. Some issues are mechanical (an expiring passport, an old utility bill). Others need reading for meaning: a French article linking the client to a money-laundering investigation, a German declaration contradicted by an Italian registry extract, a meeting note that quietly turns the client into a politically exposed person, wealth that a hospital salary cannot explain.

The question the demo answers: **where does an LLM add value over a rules engine, and how do you know?**

> **Live demo:** _add your Vercel URL here_ · Fictional data only. Not affiliated with any bank.

![A contradiction across two languages that only the LLM finds](docs/screenshots/review.png)

## What it shows

**Rules vs LLM, side by side.** Every analysis runs both. Findings found by both are merged; every finding is labelled *Rules + LLM*, *Rules only* or *LLM only*, and the reviewer can filter by analyser.

**Evals.** A hand-labelled answer key (15 issues across 10 files) scores the rules and every recorded model run: recall, precision, false alarms, citations dropped, schema failures, prompt-injection handling and cost. CI fails if the rules regress.

| | Rules (`rules-v2`) |
| --- | --- |
| Recall | 73% (11 of 15) |
| Precision | 85% (2 false alarms: large inflows that other documents explain) |
| Missed | adverse media, cross-document contradiction, PEP in a meeting note, implausible wealth |

The LLM rows appear after `npm run eval:record` (see below). Nothing on that page is invented: it shows only real recorded runs.

**Review memo.** Sign-off produces the periodic review memo, as a page and as a PDF: required actions with the reviewer's wording, evidence with document and page, dismissed findings, documents examined and audit references. It is built from human decisions only; no model writes into it.

**Guided tour.** A two-minute tour drives the real app: it opens a client, runs the analysis, shows the evidence, signs off, then visits the memo, the evals and the audit log. At each step it explains what the screen does and how that part is built. It is offered once and never starts by itself. Inside the tour the LLM part of the analysis is a scripted answer (the hand-labelled answer key), so the walkthrough takes seconds, costs nothing and looks the same for every visitor. It passes through the same gates, merge and audit log as a live answer and is labelled "LLM answer scripted for the tour" wherever it appears. Outside the tour, Run analysis calls the configured model.

**Real documents.** Each document has pages, a language and an issuer, and opens as a PDF rendered from exactly the text the analysers read.

## Guardrails

1. **Strict output contract.** The LLM answers through one tool whose input is a Zod schema with `.strict()`. There is no field for a risk rating or an approval; any extra key refuses the whole output. Rules output goes through the same schema.
2. **Citation check.** Every finding must quote its document word for word, on one page. Unverifiable findings are dropped and counted.
3. **Human in the loop.** Each finding needs a final decision (accept, edit, reject). Sign-off is possible only when everything is decided.
4. **Prompt-injection resistance.** Documents are passed as data inside tags. Client `CL-1203` contains an injection attempt: it is reported, never obeyed.
5. **Append-only audit trail.** Runs (analyser, model, prompt version, LLM mode, tokens, latency, who found what), decisions and sign-offs cannot be updated or deleted. Enforced by database triggers.
6. **Graceful degradation and cost control.** The rules always run. Live model calls have a per-session hourly limit and a global daily budget; over budget or offline, the app replays a recorded run.

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>server-rendered UI<br/>no keys, no DB access"] -->|"Server Actions<br/>Zod-validated"| S
  subgraph S["Next.js server"]
    P["Proxy<br/>signed anonymous session"] --> R["Review service"]
    R --> RU["Rules<br/>rules-v2"]
    R --> L["LLM source<br/>live / recorded"]
    RU --> G["Schema gate + citation gate"]
    L --> G
    G --> M["Merge<br/>detected_by"]
  end
  L -->|"documents as data"| AI["Anthropic API"]
  M --> DB[("PostgreSQL<br/>RLS on, no public access<br/>append-only audit tables")]
```

* **Model-agnostic.** Claude through the Anthropic API, or any OpenAI-compatible endpoint for an in-house model. Same contract, same gates, same evals.
* **LLM source chain.** A live model when configured; otherwise the latest recorded run on these exact documents; in development only, a simulated answer key that is labelled as such everywhere. The guided tour always uses its own scripted answer, labelled as scripted, and never touches the live budget.
* **Isolation by design.** Each visitor gets an anonymous workspace in an HttpOnly cookie signed with HMAC-SHA256. Composite foreign keys `(id, workspace_id)` make the database refuse a decision on another workspace's finding.
* **No browser access to data.** Row level security is on with no policies; privileges are revoked from Supabase's public roles.
* **Hardened web layer.** Strict CSP without third-party origins, HSTS, frame denial, server-side validation of every input, generic error messages.

Details and threat model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Stack

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript (strict) · Tailwind CSS 4 · Geist · Zod 4 · PostgreSQL (Supabase) · Anthropic API (tool use) · pdf-lib · Vitest · GitHub Actions

## Run locally

```bash
npm install
cp .env.example .env.local   # in-memory data; the LLM part uses the simulated answer key in development
npm run dev                  # http://localhost:3000
```

## Run with an in-house model (no data leaves the bank)

Many private banks cannot send client data to a public model API. The LLM sits behind one interface, so any model behind an OpenAI-compatible endpoint can replace Claude: an open model the bank hosts itself (vLLM, Ollama, llama.cpp), a sovereign Swiss platform, or a cloud deployment in Switzerland. Output is constrained with a JSON schema and goes through the same gates, and the evals page compares it with the rules and with Claude on the same answer key.

```bash
# for example with Ollama on a laptop: ollama pull qwen2.5:7b
AI_PROVIDER=local LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=qwen2.5:7b npm run dev
```

The app marks an endpoint on localhost or a private network as in-house, and tells the reviewer that no data leaves the server.

## Record a real model run

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run eval:record
```

This sends the ten fictional files to Claude, stores the raw output in `src/data/llm-runs/`, and prints the score. For an in-house model: `LLM_BASE_URL=... LLM_MODEL=... npm run eval:record -- --provider local`. Commit the file: the evals page scores it, and the app replays it when the live model is over budget or unavailable. Record again after changing the prompt (`PROMPT_VERSION` in `src/server/ai/prompt.ts`) or the model, and compare the rows.

`npm run eval` scores everything without calling a model; CI runs it on every push.

## Deploy (Vercel + Supabase)

1. Create a Supabase project and run `DATABASE_URL=<direct connection> npm run db:setup`.
2. Import the repository in Vercel and set `SESSION_SECRET`, connect a Postgres database from the Storage tab (the build applies the migrations; `DATABASE_URL` is detected automatically), `REPO_URL` (link shown at the end of the tour), and `ANTHROPIC_API_KEY` for live analyses. Set a monthly spend limit in the Anthropic Console as well.
3. Schedule `select purge_expired_workspaces();` daily (Supabase cron) to remove demo sessions older than 24 hours.

## Tests

```bash
npm test                                             # domain, gates, merge, evals, service contract
TEST_DATABASE_URL=postgres://... npm run test:db     # the same contract on PostgreSQL + database guarantees
npm run eval                                         # answer key integrity and rules baseline
```

## Project structure

```
src/
  app/                  pages, server actions, PDF routes (/files/doc, /files/memo)
  components/           UI primitives
  domain/               pure logic, no I/O
    fixtures.ts         the ten fictional client files
    answer-key.ts       hand-labelled ground truth
    rules.ts            deterministic analyser (multilingual templates)
    gates.ts            schema gate + citation gate, shared by product and evals
    merge.ts            rules + LLM into one list, with detected_by
    evaluation.ts       recall, precision, false alarms
  data/llm-runs/        recorded model runs (raw output, model, prompt version)
  server/
    ai/                 prompt, Claude, recorded replay, simulated answer key, tour script, source chain
    repo/               repository contract, in-memory and PostgreSQL implementations
    review-service.ts   analysis, decisions, sign-off, memo, views
    pdf.ts              document and memo PDFs
db/migrations/          SQL schema, triggers, RLS
scripts/                migrations, evals and recording
tests/                  unit tests and a shared contract run against both backends
```

## Limitations and next steps

* Ten files and fifteen labelled issues show the difference between approaches; they do not certify a model. A real evaluation set would be built from historical reviews, with labels from several reviewers.
* Document text is the PDF's text layer. Scanned documents would need OCR before both analysers.
* Reviewer identity is the anonymous demo session. In production: SSO, maker and checker roles, four-eyes sign-off for high-severity findings.
* Next: sanctions and PEP screening through a provider API, run-to-run variance in the evals (several recordings per prompt version), and a reviewer feedback loop that turns rejected findings into new answer-key items.

---

Built by Katarzyna Mamaj. All clients, documents, companies and numbers are fictional.
