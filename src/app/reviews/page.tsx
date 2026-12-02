import Link from "next/link";
import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { ClientAvatar } from "@/components/avatar";
import { DueChip, RiskBadge, StatusBadge } from "@/components/ui";
import { formatShort, fromISODate } from "@/domain/dates";
import { requestContext } from "@/server/context";
import { reviewQueue } from "@/server/review-service";

export const metadata: Metadata = { title: "Reviews" };
export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  const ctx = await requestContext();
  const rows = await reviewQueue(ctx);
  const open = rows.filter((r) => r.status !== "completed");
  const overdue = open.filter((r) => r.dueInDays < 0).length;
  const dueSoon = open.filter((r) => r.dueInDays >= 0 && r.dueInDays <= 30).length;
  const signedOff = rows.length - open.length;
  const day = fromISODate(ctx.today);

  return (
    <div className="grid grid-cols-1 gap-7 sm:gap-10 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* The day at a glance, set like a clock on a lock screen. */}
      <aside className="animate-in text-white lg:sticky lg:top-6 lg:self-start">
        <div className="text-[42px] font-light leading-[0.98] tracking-[-0.045em] sm:text-[56px]">
          {day.toLocaleDateString("en-GB", { weekday: "short" })}
          <br />
          {day.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
        </div>
        <p className="mt-4 text-[17px] font-light sm:mt-6 sm:text-[19px] leading-snug tracking-[-0.01em] text-white/85">
          {overdue} reviews overdue, {dueSoon} due within 30 days{signedOff > 0 ? `, ${signedOff} signed off today` : ""}.
        </p>
        <p className="mt-4 max-w-[30ch] text-[13.5px] leading-relaxed text-white/60">
          Open a client to let the rules and the LLM read the file. You decide on every finding.
        </p>
      </aside>

      <section data-tour="queue" className="glass animate-in overflow-hidden rounded-[26px]" aria-label="Periodic review queue">
        <div className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
          <h1 className="text-[17px] font-semibold tracking-tight">Periodic reviews</h1>
          <span className="text-[12.5px] text-muted">{rows.length} clients, soonest first</span>
        </div>
        <ul className="px-2 pb-2">
          {rows.map(({ client, dueInDays, status, openFindings, highFindings }) => (
            <li key={client.id}>
              <Link href={`/reviews/${client.id}`}
                className="group grid grid-cols-[minmax(0,1fr)_16px] items-center gap-x-3 gap-y-2 rounded-2xl px-3 py-3 transition-colors hover:bg-white md:grid-cols-[minmax(0,1.9fr)_minmax(0,0.85fr)_100px_minmax(0,1.45fr)_minmax(0,1.15fr)_16px] md:gap-4 md:px-4">
                <div className="flex min-w-0 items-center gap-3">
                  <ClientAvatar client={client} size={38} />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{client.name}</div>
                    <div className="truncate text-[12.5px] text-muted">{client.segment} {client.kind === "entity" ? "entity" : "individual"}, RM {client.relationshipManager}</div>
                  </div>
                </div>
                <ChevronRight className="size-4 text-faint md:order-last transition-transform group-hover:translate-x-0.5 group-hover:text-ink-2" />
                {/* One wrapped line on a phone; separate columns from md up (display: contents). */}
                <div className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 pl-[50px] md:contents">
                  <div className="truncate text-[12.5px] text-muted md:text-[13px] md:text-ink-2">{client.domicile}</div>
                  <div><RiskBadge rating={client.riskRating} /></div>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="hidden tabular-nums text-[13px] text-ink-2 md:inline">{formatShort(client.nextReviewOn)}</span>
                    <DueChip days={dueInDays} />
                  </div>
                  <div className={status === "not_started" && openFindings === 0 ? "hidden flex-wrap items-center gap-1.5 md:flex" : "flex flex-wrap items-center gap-1.5"}>
                    <StatusBadge status={status} />
                    {openFindings > 0 && (
                      <span className="text-[12px] text-muted">{openFindings} open{highFindings > 0 ? `, ${highFindings} high` : ""}</span>
                    )}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
