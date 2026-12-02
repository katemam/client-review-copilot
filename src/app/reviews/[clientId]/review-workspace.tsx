"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import {
  AlertTriangle, ArrowUpRight, Check, CheckCircle2, FileText, Lock, Pencil, Quote, RotateCcw, ScrollText, ShieldCheck, Sparkles, X,
} from "lucide-react";
import { decideAction, runAnalysisAction, runTourAnalysisAction, signOffAction, type ActionResult } from "@/app/actions";
import { tourActive } from "@/components/tour/state";
import { Badge, Card, CardHeader, DetectorBadge, OutcomeBadge, SeverityBadge, Spinner, buttonClass, llmSourceLabel } from "@/components/ui";
import { formatShort } from "@/domain/dates";
import {
  DOCUMENT_LABELS, FINDING_LABELS, LANGUAGE_LABELS, type AiRun, type ClientDocument, type Completion, type ReviewStatus,
} from "@/domain/types";
import type { FindingView } from "@/server/review-service";

interface Props {
  clientId: string;
  documents: ClientDocument[];
  latestRun: AiRun | null;
  runCount: number;
  findings: FindingView[];
  completion: Completion | null;
  status: ReviewStatus;
  llm: { label: string; detail: string; external: boolean };
}

type Filter = "all" | "rules" | "llm";
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export function ReviewWorkspace(props: Props) {
  const { clientId, documents, latestRun, findings, completion, status } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeDoc, setActiveDoc] = useState(documents[0]?.id ?? "");
  const [highlight, setHighlight] = useState<{ quote: string; page: number } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const run = (key: string, action: () => Promise<ActionResult>) => {
    setBusy(key);
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
      router.refresh();
      setBusy(null);
    });
  };

  // While the guided tour runs, the LLM answer is scripted so the walkthrough is instant and the same for everyone.
  const analyse = () => run("analyse", () => (tourActive() ? runTourAnalysisAction(clientId) : runAnalysisAction(clientId)));

  const showSource = (f: FindingView) => {
    setActiveDoc(f.documentId);
    setHighlight({ quote: f.quote, page: f.page });
    requestAnimationFrame(() =>
      document.getElementById(`page-${f.documentId}-${f.page}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const decided = findings.filter((f) => f.decision).length;
  const analysing = busy === "analyse" && pending;
  const doc = documents.find((d) => d.id === activeDoc) ?? documents[0];
  const flagged = useMemo(() => new Set(findings.map((f) => f.documentId)), [findings]);
  const split = useMemo(() => ({
    both: findings.filter((f) => f.detectedBy.length === 2).length,
    rules: findings.filter((f) => f.detectedBy.length === 1 && f.detectedBy[0] === "rules").length,
    llm: findings.filter((f) => f.detectedBy.length === 1 && f.detectedBy[0] === "llm").length,
  }), [findings]);
  const visible = findings.filter((f) => filter === "all" || f.detectedBy.includes(filter));
  const firstLlmOnly = findings.find((f) => f.detectedBy.length === 1 && f.detectedBy[0] === "llm")?.id;

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
      {/* Documents */}
      <Card className="overflow-hidden" tour="documents">
        <CardHeader
          title="Client file"
          subtitle={`${documents.length} documents · ${new Set(documents.map((d) => d.language)).size} languages · read-only`}
          right={<Badge tone="outline"><Lock className="size-3" /> Source of truth</Badge>}
        />
        <div className="flex gap-1 overflow-x-auto border-b border-line/80 px-3 py-2">
          {documents.map((d) => (
            <button
              key={d.id}
              onClick={() => { setActiveDoc(d.id); setHighlight(null); }}
              className={clsx(
                "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] transition-colors",
                d.id === doc?.id ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(6,24,16,0.08),0_0_0_1px_var(--color-line)]" : "text-muted hover:bg-white/60 hover:text-ink",
              )}
            >
              <FileText className="size-3.5" strokeWidth={1.8} />
              {DOCUMENT_LABELS[d.kind]}
              <span className="text-[10.5px] font-medium tracking-wide text-faint">{LANGUAGE_LABELS[d.language]}</span>
              {flagged.has(d.id) && <span className="size-1.5 rounded-full bg-medium" aria-label="Has findings" />}
            </button>
          ))}
        </div>
        {doc && (
          <div className="px-4 py-5 sm:px-7 sm:py-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[17px] font-semibold tracking-tight text-ink">{doc.title}</div>
                <div className="text-[12.5px] text-muted">
                  {doc.issuer} · {doc.id} · issued {formatShort(doc.issuedOn)} · {doc.pages.length} {doc.pages.length > 1 ? "pages" : "page"}
                </div>
              </div>
              <a href={`/files/doc/${doc.id}`} target="_blank" rel="noopener" className={clsx(buttonClass("secondary", "sm"), "shrink-0")}>
                PDF <ArrowUpRight className="size-3.5" />
              </a>
            </div>
            <div className="space-y-4">
              {doc.pages.map((page, pi) => (
                <div key={pi} id={`page-${doc.id}-${pi + 1}`} data-tour={highlight?.page === pi + 1 ? "evidence" : undefined} className="paper scroll-mt-6 rounded-[14px] px-4 py-4 sm:px-6 sm:py-5">
                  <div className="mb-3 flex items-center justify-between text-[11.5px] text-faint">
                    <span>Page {pi + 1} of {doc.pages.length}</span>
                    <span>{LANGUAGE_LABELS[doc.language]}</span>
                  </div>
                  <div className="space-y-0.5 font-mono text-[12.5px] leading-[1.7] text-ink-2">
                    {page.split("\n").map((line, i) => {
                      const q = highlight && highlight.page === pi + 1 ? norm(highlight.quote) : null;
                      const l = norm(line);
                      const hit = q && l && (l.includes(q) || (l.length > 12 && q.includes(l)));
                      return (
                        <div
                          key={i}
                          className={clsx(
                            "rounded-md px-2 transition-colors",
                            i === 0 && "mb-2 font-sans text-[12.5px] font-semibold text-ink",
                            hit && "bg-brand-soft text-ink shadow-[inset_3px_0_0_var(--color-brand)]",
                          )}
                        >
                          {line}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* AI review */}
      <div className="order-first space-y-4 xl:sticky xl:top-6 xl:order-none">
        {error && (
          <div className="animate-in flex items-start gap-2 rounded-xl border border-high/20 bg-high-soft px-4 py-3 text-[13px] text-high">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
          </div>
        )}

        {!latestRun && (
          <Card className="p-6">
            <div className="mb-4 grid size-11 place-items-center rounded-full bg-brand text-white">
              <Sparkles className="size-5" strokeWidth={1.8} />
            </div>
            <div className="text-[22px] font-light tracking-[-0.02em]">Prepare this review</div>
            <p className="mt-1.5 text-[13.5px] text-muted">
              Two analysers read all {documents.length} documents: deterministic rules, as a classic KYC engine would, and an
              LLM that reads for meaning across languages. Every finding quotes its source. Neither can change the risk rating
              or approve anything: you decide on every finding.
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-2 text-[12.5px] text-ink-2">
              {["Rules vs LLM, side by side", "Every claim cited", "Human approval", "Append-only audit log"].map((t) => (
                <li key={t} className="flex items-center gap-1.5"><Check className="size-3.5 text-brand" /> {t}</li>
              ))}
            </ul>
            <button
              data-tour="run"
              className={clsx(buttonClass("primary"), "mt-5 w-full")}
              disabled={pending}
              onClick={analyse}
            >
              {analysing ? <><Spinner /> Reading documents</> : <><Sparkles className="size-4" /> Run analysis</>}
            </button>
            <p className="mt-2.5 text-center text-[11.5px] text-faint">
              LLM: {props.llm.label} ({props.llm.detail}).{" "}
              {props.llm.external ? "Fictional documents are sent to the model provider." : "No data leaves the server."}
            </p>
          </Card>
        )}

        {latestRun && (
          <>
            <section data-tour="analysis" data-run-id={latestRun.id} data-run-model={latestRun.model} data-decided={decided} className="glass-dark animate-in rounded-[24px] p-5" aria-label="Analysis">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[13px] font-medium text-white/70">
                  <Sparkles className="size-4 text-[#9fe3bb]" /> Analysis
                </div>
                <span className="text-[12px] text-white/45">{new Date(latestRun.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              <p className="text-[15px] leading-relaxed text-white/92">{latestRun.summary}</p>

              {latestRun.llmStatus === "rejected" && (
                <div className="mt-3 rounded-xl bg-[#f6d48a]/15 px-3 py-2 text-[12.5px] text-[#f6dfa8]">
                  <span className="font-medium">LLM output refused by the schema gate.</span> {latestRun.error} Only the findings from the rules are shown.
                </div>
              )}
              {latestRun.llmStatus === "failed" && (
                <div className="mt-3 rounded-xl bg-[#f6d48a]/15 px-3 py-2 text-[12.5px] text-[#f6dfa8]">
                  <span className="font-medium">LLM unavailable.</span> {latestRun.error} Only the findings from the rules are shown.
                </div>
              )}

              <div data-tour="split" className="mt-4 grid grid-cols-3 gap-2">
                {([["Both", split.both, "Found by rules and LLM"], ["Rules only", split.rules, "Missed by the LLM"], ["LLM only", split.llm, "Rules cannot see these"]] as const).map(([label, n, hint]) => {
                  const lit = label === "LLM only" && n > 0;
                  return (
                    <div key={label} className={clsx("rounded-2xl px-3 py-2.5", lit ? "bg-[#d9efe1] text-pine" : "bg-white/[0.07] text-white")}>
                      <div className="text-[24px] font-light leading-none tracking-tight">{n}</div>
                      <div className={clsx("mt-1.5 text-[12px] font-medium", lit ? "text-pine" : "text-white/85")}>{label}</div>
                      <div className={clsx("text-[11px] leading-snug", lit ? "text-pine/70" : "text-white/45")}>{hint}</div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 text-[12px]">
                {[
                  llmSourceLabel(latestRun),
                  `${(latestRun.latencyMs / 1000).toFixed(1)} s`,
                  latestRun.inputTokens != null ? `${(latestRun.inputTokens + (latestRun.outputTokens ?? 0)).toLocaleString("en-GB")} tokens` : null,
                  latestRun.llmStatus === "succeeded" ? "Schema valid" : null,
                  `${latestRun.findingsProposed - latestRun.findingsRejected}/${latestRun.findingsProposed} citations verified`,
                ].filter(Boolean).map((t) => (
                  <span key={t} className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-white/75">
                    {t === "Schema valid" && <ShieldCheck className="size-3 text-[#9fe3bb]" />}{t}
                  </span>
                ))}
              </div>
            </section>

            {findings.length > 0 && (
              <div className="glass-dark flex items-center justify-between gap-3 rounded-full p-1 pr-4">
                <div className="flex text-[12.5px]">
                  {(["all", "rules", "llm"] as const).map((f) => (
                    <button key={f} onClick={() => setFilter(f)}
                      className={clsx("whitespace-nowrap rounded-full px-3 py-1.5 font-medium transition-colors", filter === f ? "bg-white text-pine" : "text-white/70 hover:text-white")}>
                      {f === "all" ? `All ${findings.length}` : f === "rules" ? `Rules ${split.rules + split.both}` : `LLM ${split.llm + split.both}`}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 whitespace-nowrap text-[12.5px] text-white/70">
                  {decided} of {findings.length} decided
                  <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-white/15 sm:block">
                    <div className="h-full rounded-full bg-[#9fe3bb] transition-all" style={{ width: `${(decided / findings.length) * 100}%` }} />
                  </div>
                </div>
              </div>
            )}

            {findings.length === 0 && (
              <Card className="p-5 text-[13px] text-muted">No findings. Both analysers consider the file complete and consistent; sign off to record your review.</Card>
            )}

            <div className="space-y-3">
              {visible.map((f) => (
                <FindingCard
                  key={f.id}
                  tour={f.id === firstLlmOnly}
                  finding={f}
                  documentLabel={DOCUMENT_LABELS[documents.find((d) => d.id === f.documentId)?.kind ?? "passport"]}
                  disabled={pending}
                  busyKey={busy}
                  onSource={() => showSource(f)}
                  onDecide={(outcome, finalText) =>
                    run(`${f.id}:${outcome}`, () => decideAction({ findingId: f.id, outcome, finalText }))}
                />
              ))}
            </div>

            {completion ? (
              <Card className="animate-in border-brand-line bg-brand-soft p-5" tour="signed-off">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brand" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-brand-ink">Review signed off</div>
                    <p className="mt-1 text-[13px] text-ink-2">{completion.summary}</p>
                    <p className="mt-1 text-[12px] text-muted">
                      {new Date(completion.completedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · recorded in the audit log
                    </p>
                    <Link href={`/reviews/${clientId}/memo`} className={clsx(buttonClass("primary", "sm"), "mt-3")}>
                      <ScrollText className="size-3.5" /> Open review memo
                    </Link>
                  </div>
                </div>
              </Card>
            ) : (
              <button
                data-tour="signoff"
                className={clsx(buttonClass(status === "ready" ? "primary" : "secondary"), "w-full")}
                disabled={pending || status !== "ready"}
                onClick={() => run("signoff", () => signOffAction(clientId))}
              >
                {busy === "signoff" && pending ? <><Spinner /> Signing off</> : <><Check className="size-4" /> Sign off review</>}
              </button>
            )}

            <button data-tour="rerun" className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full text-[12.5px] font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50" disabled={pending}
              onClick={analyse}>
              {analysing ? <><Spinner /> Running</> : <><RotateCcw className="size-3.5" /> Run a fresh analysis</>}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function FindingCard({ finding: f, documentLabel, disabled, busyKey, onSource, onDecide, tour }: {
  tour?: boolean;
  finding: FindingView;
  documentLabel: string;
  disabled: boolean;
  busyKey: string | null;
  onSource: () => void;
  onDecide: (outcome: "accepted" | "edited" | "rejected", finalText?: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(f.title);
  const isBusy = (o: string) => busyKey === `${f.id}:${o}`;

  return (
    <Card className={clsx("animate-in p-4 transition-colors", f.decision && "opacity-[0.92]")} tour={tour ? "finding-llm" : undefined}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <SeverityBadge severity={f.severity} />
        <span className="text-[12px] text-muted">{FINDING_LABELS[f.type]}</span>
        <span className="ml-auto flex items-center gap-1.5">
          <DetectorBadge detectedBy={f.detectedBy} />
          {f.decision && <OutcomeBadge outcome={f.decision.outcome} />}
        </span>
      </div>

      <div className={clsx("text-[14px] font-medium leading-snug", f.decision?.outcome === "rejected" ? "text-muted line-through decoration-faint" : "text-ink")}>
        {f.title}
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-muted">{f.explanation}</p>

      <button onClick={onSource} data-tour={tour ? "quote" : undefined} className="group mt-3 block w-full rounded-xl border border-line bg-white px-3 py-2 text-left transition-colors hover:border-brand-line hover:bg-brand-soft">
        <div className="mb-0.5 flex items-center gap-1.5 text-[11.5px] font-medium text-muted group-hover:text-brand-ink">
          <Quote className="size-3" /> {documentLabel} · p. {f.page} · show in document
        </div>
        <div className="font-mono text-[12px] leading-relaxed text-ink-2">{f.quote}</div>
      </button>

      {f.decision ? (
        <div className="mt-3 space-y-1.5">
          {f.decision.outcome === "edited" && (
            <div className="rounded-lg bg-info-soft px-3 py-2 text-[12.5px] text-ink-2">
              <div className="mb-0.5 text-[11.5px] font-medium text-info">Reviewer wording</div>
              {f.decision.finalText}
            </div>
          )}
          <div className="flex items-center gap-1.5 text-[12px] text-muted">
            <Lock className="size-3" /> Decision recorded and locked
          </div>
        </div>
      ) : editing ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={400}
            rows={2}
            className="w-full resize-none rounded-xl border border-line-strong bg-white px-3 py-2 text-[13px] outline-none focus:border-brand"
          />
          <div className="flex gap-2">
            <button className={buttonClass("primary", "sm")} disabled={disabled || text.trim().length < 3}
              onClick={() => onDecide("edited", text.trim())}>
              {isBusy("edited") ? <Spinner /> : <Check className="size-3.5" />} Save edit
            </button>
            <button className={buttonClass("ghost", "sm")} onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex gap-2" data-tour={tour ? "decide" : undefined}>
          <button data-tour-accept className={buttonClass("primary", "sm")} disabled={disabled} onClick={() => onDecide("accepted")}>
            {isBusy("accepted") ? <Spinner /> : <Check className="size-3.5" />} Accept
          </button>
          <button className={buttonClass("secondary", "sm")} disabled={disabled} onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" /> Edit
          </button>
          <button className={buttonClass("ghost", "sm")} disabled={disabled} onClick={() => onDecide("rejected")}>
            {isBusy("rejected") ? <Spinner /> : <X className="size-3.5" />} Reject
          </button>
        </div>
      )}
    </Card>
  );
}
