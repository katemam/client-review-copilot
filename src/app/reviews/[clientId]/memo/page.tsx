import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, Download, FileText, Lock, ScrollText } from "lucide-react";
import { Badge, Card, DetectorBadge, OutcomeBadge, RiskBadge, SeverityBadge, buttonClass, llmSourceLabel } from "@/components/ui";
import { formatShort } from "@/domain/dates";
import { ClientIdSchema } from "@/domain/schemas";
import { FINDING_LABELS, LANGUAGE_LABELS } from "@/domain/types";
import { requestContext } from "@/server/context";
import { UserFacingError } from "@/server/errors";
import { clientReview, reviewMemo } from "@/server/review-service";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ clientId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Memo ${(await params).clientId}` };
}

export default async function MemoPage({ params }: Props) {
  const parsed = ClientIdSchema.safeParse((await params).clientId);
  if (!parsed.success) notFound();
  const ctx = await requestContext();

  const memo = await reviewMemo(ctx, parsed.data).catch((e) => (e instanceof UserFacingError ? null : Promise.reject(e)));
  if (!memo) {
    const view = await clientReview(ctx, parsed.data).catch(() => notFound());
    return (
      <div className="glass animate-in mx-auto max-w-xl rounded-[24px] px-8 py-12 text-center">
        <div className="mx-auto mb-4 grid size-11 place-items-center rounded-xl bg-hover text-muted"><Lock className="size-5" /></div>
        <h1 className="text-[22px] font-semibold tracking-tight">The memo is created at sign-off</h1>
        <p className="mt-2 text-[14px] text-muted">
          Decide on every finding for {view.client.name} and sign off the review. The memo is then assembled from your decisions only.
        </p>
        <Link href={`/reviews/${parsed.data}`} className={`${buttonClass("primary")} mt-6`}>Back to the review</Link>
      </div>
    );
  }

  const { client, run, completion } = memo;
  const signed = new Date(completion.completedAt);

  return (
    <div className="animate-in">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/reviews/${client.id}`} className="glass-dark flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] text-white/80 hover:text-white">
          <ArrowLeft className="size-4" /> Back to the review
        </Link>
        <div className="flex gap-2">
          <PrintButton />
          <a href={`/files/memo/${client.id}`} target="_blank" rel="noopener" className={buttonClass("primary", "sm")}>
            <Download className="size-3.5" /> Download PDF
          </a>
        </div>
      </div>

      <Card tour="memo" className="mx-auto max-w-[820px] !bg-white px-5 py-8 sm:px-14 sm:py-12 print:border-0 print:shadow-none">
        <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-brand">
          <ScrollText className="size-4" /> Periodic KYC review memo
        </div>
        <h1 className="mt-3 text-[24px] font-semibold sm:text-[30px] leading-tight tracking-[-0.02em]">{client.name}</h1>
        <p className="mt-1 text-[14px] text-muted">
          {client.id} · {client.segment} · {client.kind === "entity" ? "Legal entity" : "Private individual"} · {client.domicile}
        </p>

        <dl className="mt-7 grid grid-cols-1 gap-x-6 gap-y-1 border-y border-line py-5 text-[13.5px] sm:grid-cols-[170px_1fr] sm:gap-y-2.5 [&>dd]:mb-2 sm:[&>dd]:mb-0">
          <dt className="text-muted">Review as of</dt><dd>{formatShort(memo.asOf)}</dd>
          <dt className="text-muted">Relationship manager</dt><dd>{client.relationshipManager}</dd>
          <dt className="text-muted">Risk rating</dt>
          <dd className="flex flex-wrap items-center gap-2"><RiskBadge rating={client.riskRating} /><span className="text-[12.5px] text-muted">unchanged; set by Compliance, never by this tool</span></dd>
          <dt className="text-muted">Address on file</dt><dd>{client.addressOnFile}</dd>
          <dt className="text-muted">Signed off</dt>
          <dd>{signed.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })} · demo reviewer</dd>
          <dt className="text-muted">Outcome</dt><dd>{completion.summary}</dd>
        </dl>

        <section className="mt-8">
          <h2 className="text-[17px] font-semibold tracking-tight">Required actions <span className="text-muted">({memo.actions.length})</span></h2>
          {memo.actions.length === 0 && <p className="mt-2 text-[14px] text-muted">None. The file is complete and current.</p>}
          <ol className="mt-4 space-y-5">
            {memo.actions.map((a, i) => (
              <li key={a.id} className="grid grid-cols-[22px_1fr] gap-2 sm:grid-cols-[28px_1fr]">
                <span className="pt-0.5 text-[14px] font-semibold text-faint">{i + 1}.</span>
                <div>
                  <div className="text-[15px] font-medium leading-snug">{a.wording}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <SeverityBadge severity={a.severity} />
                    <Badge tone="outline">{FINDING_LABELS[a.type]}</Badge>
                    <OutcomeBadge outcome={a.decision.outcome} />
                    <DetectorBadge detectedBy={a.detectedBy} />
                  </div>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{a.explanation}</p>
                  <div className="mt-2 rounded-lg border border-line bg-surface px-3 py-2">
                    <div className="mb-0.5 text-[11.5px] text-muted">{a.documentTitle} · {a.documentId} · page {a.page}</div>
                    <div className="break-words font-mono text-[12px] text-ink-2">{a.quote}</div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {memo.dismissed.length > 0 && (
          <section className="mt-8 border-t border-line pt-6">
            <h2 className="text-[15px] font-semibold tracking-tight">Dismissed by the reviewer <span className="text-muted">({memo.dismissed.length})</span></h2>
            <ul className="mt-2 space-y-1 text-[13.5px] text-muted">
              {memo.dismissed.map((d) => <li key={d.id}>· {d.title} <span className="text-faint">({FINDING_LABELS[d.type]}, {d.documentId})</span></li>)}
            </ul>
          </section>
        )}

        <section className="mt-8 border-t border-line pt-6">
          <h2 className="text-[15px] font-semibold tracking-tight">Documents examined</h2>
          <ul className="mt-2 grid grid-cols-1 gap-1 text-[13.5px] sm:grid-cols-2">
            {memo.documents.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-ink-2">
                <FileText className="size-3.5 text-faint" /> {d.title}
                <span className="text-[12px] text-faint">{LANGUAGE_LABELS[d.language]} · {d.pages.length} p. · {formatShort(d.issuedOn)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-8 border-t border-line pt-6 text-[12.5px] leading-relaxed text-muted">
          <h2 className="mb-1.5 text-[13px] font-semibold text-ink-2">Audit references</h2>
          <p>
            Analysis <span className="font-mono">{run.id}</span> · {llmSourceLabel(run)}{run.promptVersion ? ` · prompt ${run.promptVersion}` : ""} ·
            findings: rules {run.rulesFound}, LLM {run.llmFound}, both {run.bothFound} · citations dropped: {run.findingsRejected}
          </p>
          <p className="mt-2">
            This memo is assembled from recorded reviewer decisions. No model output enters it without a human decision, and
            no model can set the risk rating or sign off. Fictional data; not affiliated with any bank.
          </p>
        </section>
      </Card>
    </div>
  );
}
