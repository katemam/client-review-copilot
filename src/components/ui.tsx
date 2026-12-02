import clsx from "clsx";
import type { ReactNode } from "react";
import type { AiRun, DecisionOutcome, Detector, ReviewStatus, RiskRating, Severity } from "@/domain/types";

/** Page title, set in light large type directly on the atmosphere. */
export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-col items-start justify-between gap-4 text-white sm:mb-9 sm:flex-row sm:items-end sm:gap-6">
      <div className="min-w-0">
        {eyebrow && <div className="mb-3 text-[13px] text-white/60">{eyebrow}</div>}
        <h1 className="text-[34px] font-light leading-[1.05] tracking-[-0.035em] sm:text-[44px]">{title}</h1>
        {description && <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-white/72">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ className, children, tour }: { className?: string; children: ReactNode; tour?: string }) {
  return <section data-tour={tour} className={clsx("glass rounded-[22px]", className)}>{children}</section>;
}

export function CardHeader({ title, subtitle, right }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/80 px-5 py-4">
      <div className="min-w-0">
        <div className="text-[13.5px] font-semibold text-ink">{title}</div>
        {subtitle && <div className="text-[12.5px] text-muted">{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

type Tone = "neutral" | "brand" | "high" | "medium" | "low" | "info" | "outline";
const tones: Record<Tone, string> = {
  neutral: "bg-hover text-ink-2",
  brand: "bg-brand-soft text-brand-ink",
  high: "bg-high-soft text-high",
  medium: "bg-medium-soft text-medium",
  low: "bg-low-soft text-low",
  info: "bg-info-soft text-info",
  outline: "border border-line text-muted",
};

export function Badge({ tone = "neutral", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium", tones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge tone={severity} dot>{severity[0]!.toUpperCase() + severity.slice(1)}</Badge>;
}

export function RiskBadge({ rating }: { rating: RiskRating }) {
  const tone = rating === "high" ? "high" : rating === "medium" ? "medium" : "low";
  return <Badge tone={tone}>{rating[0]!.toUpperCase() + rating.slice(1)} risk</Badge>;
}

const STATUS: Record<ReviewStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "outline" },
  in_review: { label: "In review", tone: "info" },
  ready: { label: "Ready to sign off", tone: "medium" },
  completed: { label: "Signed off", tone: "brand" },
};
export function StatusBadge({ status }: { status: ReviewStatus }) {
  const s = STATUS[status];
  return <Badge tone={s.tone} dot={status !== "not_started"}>{s.label}</Badge>;
}
export const statusLabel = (s: ReviewStatus) => STATUS[s].label;

const OUTCOME: Record<DecisionOutcome, { label: string; tone: Tone }> = {
  accepted: { label: "Accepted", tone: "brand" },
  edited: { label: "Edited", tone: "info" },
  rejected: { label: "Rejected", tone: "neutral" },
};
export function OutcomeBadge({ outcome }: { outcome: DecisionOutcome }) {
  return <Badge tone={OUTCOME[outcome].tone}>{OUTCOME[outcome].label}</Badge>;
}

export function DueChip({ days }: { days: number }) {
  if (days < 0) return <Badge tone="high">Overdue {Math.abs(days)}d</Badge>;
  if (days <= 14) return <Badge tone="medium">Due in {days}d</Badge>;
  if (days <= 30) return <Badge tone="neutral">Due in {days}d</Badge>;
  return <span className="text-[12px] text-muted">in {days}d</span>;
}

export function Property({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[34px] flex-col items-start gap-1 rounded-lg px-1 py-1 text-[14px] md:flex-row md:items-center md:gap-3 md:py-0">
      <div className="flex shrink-0 items-center gap-2 text-[12.5px] text-white/55 md:w-[150px] md:text-[14px]">
        <span className="text-white/40">{icon}</span>
        {label}
      </div>
      <div className="min-w-0 text-white">{children}</div>
    </div>
  );
}

const buttons = {
  primary: "bg-brand text-white hover:bg-brand-hover shadow-[0_1px_2px_rgba(15,46,31,0.3),0_6px_16px_-8px_rgba(15,46,31,0.6)]",
  secondary: "border border-line-strong bg-canvas text-ink hover:bg-hover",
  ghost: "text-muted hover:bg-hover hover:text-ink",
} as const;

export function buttonClass(variant: keyof typeof buttons = "secondary", size: "sm" | "md" = "md") {
  return clsx(
    "inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
    size === "sm" ? "h-8 px-3 text-[12.5px]" : "h-10 px-4 text-[13.5px]",
    buttons[variant],
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={clsx("inline-block size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

export function DetectorBadge({ detectedBy }: { detectedBy: Detector[] }) {
  if (detectedBy.length === 2) return <Badge tone="neutral">Rules + LLM</Badge>;
  return detectedBy[0] === "llm" ? <Badge tone="brand">LLM only</Badge> : <Badge tone="outline">Rules only</Badge>;
}

/** Where the LLM part of a run came from, in words a reviewer understands. */
export function llmSourceLabel(run: Pick<AiRun, "llmMode" | "model" | "llmStatus" | "provider">) {
  switch (run.llmMode) {
    case "live": return run.provider === "anthropic" ? `Claude live · ${run.model}` : `In-house model · ${run.model}`;
    case "recorded": return `Recorded run · ${run.model}`;
    case "simulated": return run.model === "tour-script" ? "LLM answer scripted for the tour" : "Simulated LLM (answer key)";
    default: return "Rules only";
  }
}
