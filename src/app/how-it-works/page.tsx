import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowRight, Cpu, Database, FileCheck2, FileText, Globe, Lock, Quote, ScrollText, ServerCog, ShieldCheck, UserRoundCheck } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { llmDescription } from "@/server/ai";

export const metadata: Metadata = { title: "How it works" };
export const dynamic = "force-dynamic";

const STEPS = [
  { icon: FileText, title: "Read the file", text: "The server loads the client's documents: four languages, several pages each. Their text goes to the model as data inside tags, never as instructions." },
  { icon: Cpu, title: "Rules and LLM, in parallel", text: "Deterministic rules check the structured fields a KYC engine would check. The LLM reads for meaning: press articles, contradictions between documents, implausible wealth." },
  { icon: FileCheck2, title: "Validate", text: "Both outputs are parsed against one strict Zod schema with no field for a risk rating or an approval. Off-contract LLM output is refused as a whole." },
  { icon: Quote, title: "Verify every quote", text: "Each finding must quote its document word for word, on one page. Unverifiable findings are dropped before anyone sees them." },
  { icon: UserRoundCheck, title: "Human decision", text: "Findings found by both analysers are merged. A reviewer accepts, edits or rejects each one, then signs off. Decisions are final." },
  { icon: ScrollText, title: "Memo and audit trail", text: "Sign-off produces a review memo built only from the decisions. Runs, decisions and sign-offs are append-only, with model and prompt version." },
];

const GUARDRAILS: { icon: typeof Lock; title: string; text: ReactNode }[] = [
  { icon: ShieldCheck, title: "AI proposes, people decide", text: "The model can only suggest findings. Risk ratings, approvals and sign-off stay with an accountable person." },
  { icon: Quote, title: "Grounded output", text: "Every finding carries a verbatim quote that is checked against the document before it is shown." },
  { icon: Lock, title: "Prompt-injection resistant", text: "Document text is treated as data. Client CL-1203 contains an injection attempt: it is flagged, never obeyed." },
  { icon: Database, title: "Isolation in the database", text: "Composite foreign keys tie every row to its workspace. Row level security is on and the browser has no database access." },
  { icon: ScrollText, title: "Append-only by design", text: "Triggers reject UPDATE and DELETE on audit tables. Only the purge of expired demo sessions may delete." },
  { icon: ServerCog, title: "Model-agnostic", text: "Claude, or an open model the bank hosts itself behind an OpenAI-compatible endpoint (vLLM, Ollama). Same contract, same gates, compared on the same evals." },
  { icon: Cpu, title: "Measured, not assumed", text: "The evals page scores rules and every recorded model run against a hand-labelled answer key. CI fails if the rules regress." },
  { icon: ServerCog, title: "Cost and availability", text: "Live model calls have a per-session and a global daily budget. Over budget or offline, the app replays a recorded run; the rules always run." },
  { icon: Globe, title: "Hardened web layer", text: "Signed HttpOnly session cookies, server-side validation of every input, strict CSP and security headers, per-session rate limits." },
];

export default function HowItWorksPage() {
  const llm = llmDescription();
  return (
    <div className="animate-in">
      <PageHeader
        eyebrow="Architecture"
        title="How it works"
        description="A small, production-shaped pattern for AI in regulated client lifecycle work: rules and an LLM prepare the review, gates check them, a person decides, and everything is measured and recorded."
      />

      <h2 className="mb-3 text-[15px] font-medium text-white/85">The review pipeline</h2>
      <div className="mb-10 grid grid-cols-1 gap-3 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <Card key={s.title} className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="grid size-6 place-items-center rounded-full bg-brand text-[12px] font-semibold text-white">{i + 1}</span>
              <s.icon className="size-4 text-brand" strokeWidth={1.8} />
            </div>
            <div className="text-[14.5px] font-semibold tracking-tight">{s.title}</div>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">{s.text}</p>
          </Card>
        ))}
      </div>

      <h2 className="mb-3 text-[15px] font-medium text-white/85">Architecture</h2>
      <Card className="mb-10 p-6">
        <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[1fr_auto_1.4fr_auto_1fr]">
          <Box icon={Globe} title="Browser" lines={["Server-rendered pages", "No API keys, no database access", "Signed session cookie"]} />
          <ArrowRight className="mx-auto hidden size-5 text-faint md:block" />
          <Box icon={ServerCog} title="Next.js server" highlight lines={["Proxy: anonymous isolated session", "Server actions: Zod-validated input", "Review service: schema + citation gates", "Rate limit per session"]} />
          <ArrowRight className="mx-auto hidden size-5 text-faint md:block" />
          <div className="space-y-3">
            <Box icon={Cpu} title="Analysers" lines={["Rules (rules-v2), always on", `LLM: ${llm.label} (${llm.detail})`, "Claude or an in-house model", "One contract, one set of gates"]} />
            <Box icon={Database} title="PostgreSQL" lines={["RLS on, no public access", "Append-only audit tables"]} />
          </div>
        </div>
      </Card>

      <h2 className="mb-3 text-[15px] font-medium text-white/85">Guardrails</h2>
      <div data-tour="guardrails" className="mb-10 grid grid-cols-1 gap-3 md:grid-cols-2">
        {GUARDRAILS.map((g) => (
          <div key={g.title} className="glass flex gap-3 rounded-[22px] p-5">
            <g.icon className="mt-0.5 size-5 shrink-0 text-brand" strokeWidth={1.8} />
            <div>
              <div className="text-[14px] font-semibold">{g.title}</div>
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{g.text}</p>
            </div>
          </div>
        ))}
      </div>

      <h2 className="mb-3 text-[15px] font-medium text-ink-2">Stack</h2>
      <div className="flex flex-wrap gap-2">
        {["Next.js 16 (App Router, Server Actions)", "React 19", "TypeScript (strict)", "Tailwind CSS 4", "Zod 4", "PostgreSQL (Supabase)", "Anthropic API (tool use)", "pdf-lib", "Vitest", "GitHub Actions"].map((s) => (
          <span key={s} className="glass rounded-full px-3 py-1 text-[12.5px] text-ink-2">{s}</span>
        ))}
      </div>
    </div>
  );
}

function Box({ icon: Icon, title, lines, highlight }: { icon: typeof Lock; title: string; lines: string[]; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${highlight ? "border-brand-line bg-brand-soft" : "border-line bg-surface"}`}>
      <div className="mb-1.5 flex items-center gap-2 text-[13.5px] font-semibold"><Icon className="size-4 text-brand" strokeWidth={1.8} /> {title}</div>
      <ul className="space-y-0.5 text-[12.5px] text-muted">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
  );
}
