# Working on this repository

Client Review Copilot: KYC periodic reviews prepared by rules and an LLM side by side, scored against an answer key, decided by a human, with an append-only audit trail. Fictional data only.

## Commands
- `npm run dev`: local app (in-memory data; simulated answer key as the LLM in development)
- `npm run lint && npm run typecheck && npm test && npm run eval`: run before every commit
- `TEST_DATABASE_URL=... npm run test:db`: PostgreSQL contract and database guarantees
- `npm run db:setup`: apply SQL migrations (needs `DATABASE_URL`)
- `ANTHROPIC_API_KEY=... npm run eval:record`: record a real Claude run over all files (costs money; commit the JSON)
- `LLM_BASE_URL=... LLM_MODEL=... npm run eval:record -- --provider local`: the same with an in-house model (Ollama, vLLM)
- `AI_PROVIDER=local LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=qwen2.5:7b npm run dev`: run the app on a local model

## Rules
- Analysers only propose. Never add a schema field that lets a model set a risk rating, approve, or sign off.
- Every finding keeps a verbatim `quote` on one page; do not weaken `verifyCitations`.
- Product and evals share `applyGates`. Do not score anything that has not passed the gates.
- Never present simulated or hand-written output as a model result. Only `npm run eval:record` writes to `src/data/llm-runs/`.
- The guided tour runs on `tourScriptSource` (scripted answer key). Keep it labelled as scripted in the UI, the audit log and the tour text.
- Changing documents in `fixtures.ts` invalidates recorded runs: update `answer-key.ts`, bump `ANSWER_KEY_VERSION`, and re-record (or change `DEFAULT_AS_OF`).
- Changing the prompt: bump `PROMPT_VERSION` in `src/server/ai/prompt.ts` and record a new run to compare.
- Audit tables are append-only. Schema changes go in a new file in `db/migrations/` (never edit an applied migration).
- All browser input goes through a Server Action that parses with Zod. Keep `src/domain` free of I/O and secrets server-side (`src/server/env.ts`).
- Both repositories (memory, postgres) must pass `tests/contract.ts`.
- The guided tour (`src/components/tour/steps.ts`) points at elements marked `data-tour="..."`. Keep the markers when changing the UI, and keep the "How it is built" text true to the code.
- Use only fictional data. No real names of clients, banks or logos.
- UI: the app sits in a rounded frame with a pine-to-mist gradient and grain (`.app-frame`); content on light glass (`.glass`), the assistant's voice and navigation on dark glass (`.glass-dark`), documents as white paper (`.paper`). Geist Sans, light weight for large type; Geist Mono only for verbatim document text. Dark green accent (`brand` tokens). No em dashes in copy.
