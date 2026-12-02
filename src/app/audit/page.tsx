import Link from "next/link";
import type { Metadata } from "next";
import { CheckCircle2, Lock, Sparkles, UserRoundCheck } from "lucide-react";
import { Badge, OutcomeBadge, PageHeader } from "@/components/ui";
import { requestContext } from "@/server/context";
import { auditLog, type AuditEvent } from "@/server/review-service";

export const metadata: Metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const events = await auditLog(await requestContext());

  return (
    <div className="animate-in">
      <PageHeader
        eyebrow="Governance"
        title="Audit log"
        description="Every AI run and every human decision, in order. Records are append-only: the database refuses updates and deletes."
        actions={<Badge tone="brand"><Lock className="size-3" /> Append-only</Badge>}
      />

      {events.length === 0 ? (
        <div data-tour="audit" className="glass rounded-[22px] px-6 py-16 text-center">
          <div className="text-[15px] font-medium">No activity yet</div>
          <p className="mt-1 text-[13px] text-muted">
            Open a client from the <Link href="/reviews" className="text-brand-ink underline-offset-2 hover:underline">review queue</Link> and run an analysis.
          </p>
        </div>
      ) : (
        <ol data-tour="audit" className="glass relative space-y-0 rounded-[24px] px-6 py-6">
          {events.map((e, i) => (
            <li key={i} className="relative flex gap-4 pb-6 last:pb-0">
              {i < events.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-24px)] w-px bg-line-strong" />}
              <EventIcon e={e} />
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px]">
                  <EventTitle e={e} />
                  <span className="text-faint">·</span>
                  <Link href={`/reviews/${e.clientId}`} className="text-muted hover:text-ink">{e.clientName}</Link>
                  <span className="ml-auto text-[12px] tabular-nums text-faint">
                    {new Date(e.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                </div>
                <EventDetail e={e} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function EventIcon({ e }: { e: AuditEvent }) {
  const base = "relative z-10 grid size-8 shrink-0 place-items-center rounded-full border";
  if (e.kind === "run") return <span className={`${base} border-line bg-surface text-brand`}><Sparkles className="size-4" /></span>;
  if (e.kind === "decision") return <span className={`${base} border-line bg-canvas text-ink-2`}><UserRoundCheck className="size-4" /></span>;
  return <span className={`${base} border-brand-line bg-brand-soft text-brand`}><CheckCircle2 className="size-4" /></span>;
}

function EventTitle({ e }: { e: AuditEvent }) {
  if (e.kind === "run") {
    const label = e.run.llmStatus === "rejected" ? "Analysis completed, LLM output refused by schema"
      : e.run.llmStatus === "failed" ? "Analysis completed, LLM unavailable" : "Analysis completed";
    return <span className="font-medium text-ink">{label}</span>;
  }
  if (e.kind === "decision") return <span className="flex items-center gap-2 font-medium text-ink">Reviewer decision <OutcomeBadge outcome={e.decision.outcome} /></span>;
  return <span className="font-medium text-ink">Review signed off</span>;
}

function EventDetail({ e }: { e: AuditEvent }) {
  const box = "mt-1.5 text-[13px] text-muted";
  if (e.kind === "run") {
    const r = e.run;
    return (
      <div className={box}>
        <span className="font-mono text-[12px]">{r.llmMode} · {r.model}{r.promptVersion ? ` · ${r.promptVersion}` : ""}</span> · {(r.latencyMs / 1000).toFixed(1)} s
        {" "}· rules {r.rulesFound}, LLM {r.llmFound}, both {r.bothFound} · {r.findingsRejected} dropped by the citation check
        {r.error && <> · {r.error}</>}
      </div>
    );
  }
  if (e.kind === "decision") {
    return (
      <div className={box}>
        {e.finding?.title}
        {e.decision.outcome === "edited" && <> → <span className="text-ink-2">{e.decision.finalText}</span></>}
        <span className="text-faint"> · by the reviewer (demo session)</span>
      </div>
    );
  }
  return <div className={box}>{e.completion.summary}</div>;
}
