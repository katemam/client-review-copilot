import type { Metadata } from "next";
import { Card, CardHeader, PageHeader, statusLabel } from "@/components/ui";
import { FINDING_LABELS } from "@/domain/types";
import { requestContext } from "@/server/context";
import { dashboard } from "@/server/review-service";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const d = await dashboard(await requestContext());
  const maxType = Math.max(1, ...d.findingsByType.map((t) => t.count));
  const totalSeverity = d.findingsBySeverity.reduce((s, x) => s + x.count, 0);
  const totalOutcomes = d.outcomes.reduce((s, x) => s + x.count, 0);

  return (
    <div className="animate-in">
      <PageHeader
        eyebrow="Reporting"
        title="Review dashboard"
        description="Portfolio view of periodic reviews and of how the analysers are used: what they find, who found it, how often reviewers override them, and how reliable the output is."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Clients in scope" value={d.clientsInScope} />
        <Kpi label="Overdue reviews" value={d.overdue} tone="high" />
        <Kpi label="Due in 30 days" value={d.dueIn30} tone="medium" />
        <Kpi label="Open findings" value={d.openFindings} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Findings by type" subtitle="Latest analysis per client" />
          <div className="space-y-3 p-5">
            {d.findingsByType.length === 0 && <Empty />}
            {d.findingsByType.map((t) => (
              <div key={t.type}>
                <div className="mb-1 flex justify-between text-[13px]"><span className="text-ink-2">{FINDING_LABELS[t.type]}</span><span className="tabular-nums text-muted">{t.count}</span></div>
                <div className="h-2 rounded-full bg-hover"><div className="h-2 rounded-full bg-brand" style={{ width: `${(t.count / maxType) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Severity" subtitle="Latest analysis per client" />
          <div className="p-5">
            {totalSeverity === 0 ? <Empty /> : (
              <>
                <div className="flex h-3 overflow-hidden rounded-full">
                  {d.findingsBySeverity.map((s) => s.count > 0 && (
                    <div key={s.severity} style={{ width: `${(s.count / totalSeverity) * 100}%` }}
                      className={s.severity === "high" ? "bg-high" : s.severity === "medium" ? "bg-[#c98a1b]" : "bg-[#9aa1ab]"} />
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3">
                  {d.findingsBySeverity.map((s) => (
                    <div key={s.severity}>
                      <div className="text-[28px] font-light tabular-nums tracking-[-0.03em]">{s.count}</div>
                      <div className="text-[12.5px] capitalize text-muted">{s.severity}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Human oversight" subtitle="How reviewers responded to AI findings" />
          <div className="p-5">
            {totalOutcomes === 0 ? <Empty text="No decisions yet." /> : (
              <>
                <div className="mb-4 flex items-baseline gap-2">
                  <span className="text-[30px] font-semibold tabular-nums tracking-tight">{Math.round((d.overrideRate ?? 0) * 100)}%</span>
                  <span className="text-[13px] text-muted">override rate (edited or rejected)</span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {d.outcomes.map((o) => (
                    <div key={o.outcome} className="rounded-xl bg-surface px-3 py-2.5">
                      <div className="text-[24px] font-light tabular-nums tracking-[-0.03em]">{o.count}</div>
                      <div className="text-[12.5px] capitalize text-muted">{o.outcome}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Model reliability" subtitle="Every run, including refused ones" />
          <div className="grid grid-cols-2 gap-px bg-line">
            <Metric label="Analyses run" value={d.runs.total} />
            <Metric label="Average latency" value={d.runs.avgLatencyMs != null ? `${(d.runs.avgLatencyMs / 1000).toFixed(1)} s` : "–"} />
            <Metric label="LLM output refused by schema" value={d.runs.rejected} />
            <Metric label="Citations dropped" value={d.runs.citationsRejected} />
          </div>
        </Card>

        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader title="Rules vs LLM" subtitle="Who found the current findings. LLM-only findings are what a rules engine would have missed." />
          <div className="grid grid-cols-3 gap-px bg-line">
            <Metric label="Found by both" value={d.detectors.both} />
            <Metric label="Rules only" value={d.detectors.rulesOnly} />
            <Metric label="LLM only" value={d.detectors.llmOnly} />
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Review status" />
          <div className="grid grid-cols-2 gap-3 p-5 md:grid-cols-4">
            {d.statuses.map((s) => (
              <div key={s.status} className="rounded-2xl bg-surface px-4 py-3">
                <div className="text-[28px] font-light tabular-nums tracking-[-0.03em]">{s.count}</div>
                <div className="text-[12.5px] text-muted">{statusLabel(s.status)}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "high" | "medium" }) {
  return (
    <div className="glass rounded-[22px] px-5 py-4">
      <div className={`text-[34px] font-light tabular-nums tracking-[-0.03em] ${tone === "high" ? "text-high" : tone === "medium" ? "text-medium" : "text-ink"}`}>{value}</div>
      <div className="text-[13px] text-muted">{label}</div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white/70 px-5 py-4">
      <div className="text-[28px] font-light tabular-nums tracking-[-0.03em]">{value}</div>
      <div className="text-[12.5px] text-muted">{label}</div>
    </div>
  );
}

function Empty({ text = "Run an analysis to see data here." }: { text?: string }) {
  return <p className="py-6 text-center text-[13px] text-faint">{text}</p>;
}
