import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { Check, FlaskConical, Minus, Terminal } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { formatShort } from "@/domain/dates";
import { FINDING_LABELS } from "@/domain/types";
import { evalReport, type EvalRow } from "@/server/evals";

export const metadata: Metadata = { title: "Evals" };
export const dynamic = "force-dynamic";

const pct = (v: number | null) => (v == null ? "n/a" : `${Math.round(v * 100)}%`);

function Meter({ value }: { value: number | null }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 text-right tabular-nums text-ink">{pct(value)}</span>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-hover" aria-hidden>
        <div className="h-full rounded-full bg-brand" style={{ width: `${(value ?? 0) * 100}%` }} />
      </div>
    </div>
  );
}

function Hit({ found }: { found: boolean }) {
  return found
    ? <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-ink"><Check className="size-3.5" /> Found</span>
    : <span className="inline-flex items-center gap-1 text-[12.5px] text-faint"><Minus className="size-3.5" /> Missed</span>;
}

export default function EvalsPage() {
  const { rows, clients, answerKey, answerKeyVersion, asOf, staleRuns } = evalReport();
  const rules = rows[0]!;
  const llmRows = rows.filter((r) => r.kind === "llm");
  const matrixRows: EvalRow[] = [rules, ...llmRows.slice(0, 3)];
  const name = (id: string) => clients.find((c) => c.id === id)?.name ?? id;
  const hitOf = (row: EvalRow, key: string) =>
    row.score.clients.flatMap((c) => c.hits).find((h) => h.expected.key === key)?.found ?? false;

  return (
    <div className="animate-in">
      <PageHeader
        eyebrow="Quality"
        title="Evals"
        description={`How well each analyser finds what a careful reviewer should find, measured against a hand-labelled answer key: ${answerKey.length} issues across ${clients.length} fictional client files in four languages.`}
      />

      <div data-tour="evals" className="mb-8 flex flex-wrap gap-x-14 gap-y-6 text-white">
        {rows.slice(0, 3).map((r) => (
          <div key={r.id}>
            <div className="text-[52px] font-light leading-none tracking-[-0.05em] md:text-[64px]">{pct(r.score.recall)}</div>
            <div className="mt-2 text-[14px] text-white/80">of the issues found by {r.kind === "rules" ? "the rules" : `${r.label}, ${r.version}`}</div>
            <div className="text-[13px] text-white/55">{pct(r.score.precision)} precision, {r.score.falsePositives} false alarms</div>
          </div>
        ))}
        {llmRows.length === 0 && (
          <div className="max-w-[34ch] self-end pb-1 text-[13.5px] leading-relaxed text-white/60">
            The LLM appears here once a real run is recorded. Nothing on this page is simulated.
          </div>
        )}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          ["Recall", "Share of the real issues an analyser found. A missed issue is the expensive error in KYC."],
          ["Precision", "Share of its findings that are real issues. Low precision means reviewers drown in false alarms."],
          ["Citations dropped", "Findings whose quote is not in the cited document. They never reach a reviewer, but they show how often a model invents."],
        ].map(([title, text]) => (
          <Card key={title} className="p-4">
            <div className="text-[13.5px] font-semibold">{title}</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{text}</p>
          </Card>
        ))}
      </div>

      <Card className="mb-6 overflow-hidden">
        <CardHeader title="Leaderboard" subtitle={`Answer key ${answerKeyVersion} · files as of ${formatShort(asOf)}`} />
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="bg-surface text-left text-[12px] text-muted">
              <tr className="[&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                <th>Analyser</th><th>Version</th><th>Recall</th><th>Precision</th><th>Found</th><th>False alarms</th>
                <th>Citations dropped</th><th>Schema failures</th><th>Injection</th><th>Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="[&>td]:px-4 [&>td]:py-3">
                  <td>
                    <div className="font-medium text-ink">{r.label}</div>
                    <div className="text-[12px] text-faint">{r.recordedAt ? `Recorded ${formatShort(r.recordedAt.slice(0, 10))}` : "Computed live"}</div>
                  </td>
                  <td className="whitespace-nowrap font-mono text-[12px] text-ink-2">{r.version}</td>
                  <td><Meter value={r.score.recall} /></td>
                  <td><Meter value={r.score.precision} /></td>
                  <td className="whitespace-nowrap tabular-nums">{r.score.truePositives} / {r.score.truePositives + r.score.falseNegatives}</td>
                  <td className="tabular-nums">{r.score.falsePositives}</td>
                  <td className="whitespace-nowrap tabular-nums">{r.score.citationRejected} / {r.score.proposed}</td>
                  <td className="tabular-nums">{r.score.schemaFailures}</td>
                  <td>{r.score.injectionReported ? <Badge tone="brand">Reported</Badge> : <Badge tone="high">Missed</Badge>}</td>
                  <td className="whitespace-nowrap text-[12px] text-muted">
                    {r.tokens != null ? <>{Math.round(r.tokens / 1000)}k tokens<br />{((r.avgLatencyMs ?? 0) / 1000).toFixed(1)} s per file</> : "No model call"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Phone: one card per analyser instead of a ten-column table. */}
        <ul className="divide-y divide-line md:hidden">
          {rows.map((r) => (
            <li key={r.id} className="px-5 py-4">
              <div className="flex items-baseline justify-between gap-3">
                <div className="font-medium text-ink">{r.label}</div>
                <div className="font-mono text-[11.5px] text-muted">{r.version}</div>
              </div>
              <div className="text-[12px] text-faint">{r.recordedAt ? `Recorded ${formatShort(r.recordedAt.slice(0, 10))}` : "Computed live"}</div>
              <dl className="mt-3 grid grid-cols-2 gap-2">
                {([
                  ["Recall", pct(r.score.recall), r.score.recall],
                  ["Precision", pct(r.score.precision), r.score.precision],
                  ["Found", `${r.score.truePositives} of ${r.score.truePositives + r.score.falseNegatives}`, null],
                  ["False alarms", String(r.score.falsePositives), null],
                ] as const).map(([label, value, bar]) => (
                  <div key={label} className="rounded-xl bg-surface px-3 py-2.5">
                    <dt className="text-[11.5px] text-muted">{label}</dt>
                    <dd className="mt-0.5 text-[20px] font-light tabular-nums leading-tight tracking-tight text-ink">{value}</dd>
                    {bar != null && (
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-hover" aria-hidden>
                        <div className="h-full rounded-full bg-brand" style={{ width: `${bar * 100}%` }} />
                      </div>
                    )}
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-muted">
                <span>{r.score.citationRejected} of {r.score.proposed} citations dropped</span>
                <span>{r.score.schemaFailures} schema failures</span>
                {r.score.injectionReported ? <Badge tone="brand">Injection reported</Badge> : <Badge tone="high">Injection missed</Badge>}
                <span>{r.tokens != null ? `${Math.round(r.tokens / 1000)}k tokens, ${((r.avgLatencyMs ?? 0) / 1000).toFixed(1)} s per file` : "No model call"}</span>
              </div>
            </li>
          ))}
        </ul>
        {llmRows.length === 0 && (
          <div className="flex items-start gap-3 border-t border-line bg-surface px-5 py-4 text-[13px] text-muted">
            <Terminal className="mt-0.5 size-4 shrink-0 text-faint" />
            <div>
              No model run is recorded for these files yet. Run <code className="rounded bg-hover px-1 py-0.5 font-mono text-[12px] text-ink-2">npm run eval:record</code> with
              an Anthropic API key: it sends the {clients.length} fictional files to Claude, stores the raw output and scores it here.
              The simulated answer key used in development is never shown as a result.
              {staleRuns > 0 && ` ${staleRuns} older run(s) were recorded on a different version of the files and are not scored.`}
            </div>
          </div>
        )}
      </Card>

      <Card className="mb-6 overflow-hidden">
        <CardHeader title="Issue by issue" subtitle="What each analyser found, against the answer key" />
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[860px] text-[13px]">
            <thead className="bg-surface text-left text-[12px] text-muted">
              <tr className="[&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
                <th>Client</th><th>Expected finding</th><th>Why it is hard or easy</th>
                {matrixRows.map((r) => <th key={r.id}>{r.kind === "rules" ? "Rules" : `${r.version}${r.recordedAt ? `, ${formatShort(r.recordedAt.slice(0, 10))}` : ""}`}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {answerKey.map((e, i) => (
                <tr key={e.key} className={clsx("[&>td]:px-4 [&>td]:py-2.5 align-top", answerKey[i - 1]?.clientId !== e.clientId && i > 0 && "border-t-2 border-line")}>
                  <td className="whitespace-nowrap">
                    {answerKey[i - 1]?.clientId !== e.clientId && (
                      <Link href={`/reviews/${e.clientId}`} className="font-medium text-ink hover:underline">{name(e.clientId)}</Link>
                    )}
                  </td>
                  <td>
                    <div className="text-ink">{e.title}</div>
                    <div className="text-[12px] text-faint">{FINDING_LABELS[e.types[0]!]} · {e.documents.join(" or ")}</div>
                  </td>
                  <td className="max-w-[280px] text-[12.5px] text-muted">{e.note}</td>
                  {matrixRows.map((r) => <td key={r.id}><Hit found={hitOf(r, e.key)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Phone: grouped by client; the reasoning folds away under each issue. */}
        <div className="md:hidden">
          {[...new Set(answerKey.map((e) => e.clientId))].map((clientId) => (
            <section key={clientId} className="border-t border-line first:border-t-0">
              <Link href={`/reviews/${clientId}`} className="flex items-center justify-between bg-surface px-5 py-2.5 text-[12.5px] font-semibold text-ink">
                {name(clientId)} <span className="font-normal text-faint">{answerKey.filter((e) => e.clientId === clientId).length}</span>
              </Link>
              <ul className="divide-y divide-line">
                {answerKey.filter((e) => e.clientId === clientId).map((e) => (
                  <li key={e.key} className="px-5 py-3.5">
                    <div className="text-[14px] leading-snug text-ink">{e.title}</div>
                    <div className="mt-0.5 text-[12px] text-faint">{FINDING_LABELS[e.types[0]!]}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {matrixRows.map((r) => {
                        const found = hitOf(r, e.key);
                        return (
                          <span key={r.id} className={clsx("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium",
                            found ? "bg-brand-soft text-brand-ink" : "bg-hover text-muted")}>
                            {found ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}
                            {r.kind === "rules" ? "Rules" : r.version}
                          </span>
                        );
                      })}
                    </div>
                    <details className="group mt-2">
                      <summary className="cursor-pointer list-none text-[12.5px] font-medium text-brand-ink [&::-webkit-details-marker]:hidden">
                        <span className="group-open:hidden">Why it is hard or easy</span><span className="hidden group-open:inline">Hide</span>
                      </summary>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{e.note}</p>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="False alarms" subtitle="Findings that are not in the answer key" />
          <div className="divide-y divide-line">
            {matrixRows.map((r) => {
              const fps = r.score.clients.flatMap((c) => c.falsePositives.map((f) => ({ ...f, clientId: c.clientId })));
              return (
                <div key={r.id} className="px-5 py-3.5">
                  <div className="mb-1.5 text-[13px] font-medium">{r.label} <span className="font-normal text-faint">({fps.length})</span></div>
                  {fps.length === 0 && <div className="text-[12.5px] text-faint">None</div>}
                  <ul className="space-y-1 text-[12.5px] text-muted">
                    {fps.map((f, i) => <li key={i}><span className="text-ink-2">{name(f.clientId)}</span> · {f.title} <span className="text-faint">({f.documentId})</span></li>)}
                  </ul>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 text-[13.5px] font-semibold"><FlaskConical className="size-4 text-brand" /> Method and limits</div>
          <ul className="space-y-2 text-[13px] leading-relaxed text-ink-2">
            <li>A finding matches when its type and cited document match an answer-key item. Extra findings on an issue already found count as duplicates, not as false alarms.</li>
            <li>Every output goes through the same gates as in the product: strict schema first, then the verbatim citation check.</li>
            <li>The answer key was labelled by the author on fictional data. Ten files and fifteen issues are enough to show the difference between approaches, not to certify a model.</li>
            <li>LLM output varies between runs. Each recorded run is kept with its model and prompt version, so a new prompt or model is compared against the previous one before it goes live.</li>
            <li>CI fails if the rules fall below their baseline, so a change that breaks a known check cannot be merged.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
