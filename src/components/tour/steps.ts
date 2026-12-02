/**
 * The guided tour: what each part of the app does, and how it is built.
 * Steps point at elements marked with data-tour="...". An action runs before the step is shown.
 */
export type TourAction = "run-analysis" | "show-source" | "accept-all-and-sign-off";

export interface TourStep {
  route: string;
  target?: string;
  action?: TourAction;
  title: string;
  what: string;
  built: string[];
  /** Shown instead of `what` when the target is not on the page (for example, no model connected). */
  fallback?: string;
  /**
   * Pin the caption to one side of the screen for the whole step. Used on steps where the pointer
   * clicks several controls, so the caption stays still while the spotlight moves.
   */
  side?: "left" | "right";
}

const CLIENT = "/reviews/CL-1318";

export const TOUR_STEPS: TourStep[] = [
  {
    route: "/reviews",
    title: "Client Review Copilot",
    what: "A tool for KYC periodic reviews in private banking. Deterministic rules and an LLM read each client file and cite their sources; a person decides on every finding. All clients and documents are fictional.",
    built: [
      "Next.js 16 and TypeScript in strict mode, rendered on the server.",
      "Every visitor gets an isolated, anonymous workspace in a signed HttpOnly cookie. Nobody sees anyone else's decisions.",
    ],
  },
  {
    route: "/reviews",
    target: "queue",
    title: "Review queue",
    what: "Ten clients due for their periodic review, soonest first, with risk rating, due date and review status.",
    built: [
      "Client files are read-only reference data. Your activity is stored in PostgreSQL.",
      "Every row carries its workspace, tied by composite foreign keys, so the database itself refuses access across workspaces.",
    ],
  },
  {
    route: "/reviews",
    target: "env",
    title: "Which model is running",
    what: "The model that prepares the analysis, and the version of the rules.",
    built: [
      "The model sits behind one interface: Claude, a recorded run, or an open model the bank hosts itself.",
      "If the live model is over budget or unreachable, the app falls back to a recorded run. The rules always run.",
    ],
  },
  {
    route: CLIENT,
    target: "documents", side: "right",
    title: "The client file",
    what: "Valentina Rossi-Brandt's documents in English, German and Italian, page by page. Each one opens as a PDF.",
    built: [
      "The PDF is rendered on the server from exactly the text the analysers read, so what you see is what was checked.",
      "Documents are read-only: nothing in the app can change the source of truth.",
    ],
  },
  {
    route: CLIENT,
    target: "analysis", side: "left",
    action: "run-analysis",
    title: "Run the analysis",
    what: "The tour clicked Run analysis for you. Both analysers read the whole file: rules, as a classic KYC engine would, and an LLM that reads for meaning. In the tour the LLM's answer is scripted, so it is instant and the same for everyone. Outside the tour this button calls the live model.",
    built: [
      "A server action validates the input with Zod and applies a per-session rate limit and a timeout. The scripted tour answer goes through the same gates, merge and audit log as a live one, and is labelled as scripted.",
      "Document text goes to the model as data inside tags, never as instructions. One file in the demo contains an injection attempt; it is reported, not obeyed.",
    ],
  },
  {
    route: CLIENT,
    target: "split", side: "left",
    title: "Rules vs LLM",
    what: "Who found what: both analysers, the rules only, or the LLM only.",
    built: [
      "Schema gate: the output must match a strict schema with no field for a risk rating or an approval. Anything else refuses the whole answer.",
      "Citation gate: every quote must appear word for word in its document, or the finding is dropped.",
    ],
  },
  {
    route: CLIENT,
    target: "finding-llm", side: "left",
    title: "What only the LLM found",
    what: "The German declaration says her family stake was sold in 2020. The Italian registry, extracted this month, still lists her as a 34% shareholder. No rule can see a contradiction across two documents in two languages. On the evals page, recorded model runs are scored on issues like this one.",
    fallback: "No model is connected in this deployment, so only the rules ran. The contradiction in this file (a stake declared as sold, still in the registry) is exactly what rules miss.",
    built: [
      "Findings from both analysers are merged by type and document, stored once, and labelled with who found them.",
    ],
  },
  {
    route: CLIENT,
    target: "evidence", side: "right",
    action: "show-source",
    title: "The evidence",
    what: "Each finding carries its source. Clicking it opens the document at the exact line, here on page 2 of the Italian registry extract.",
    built: [
      "Quotes are verified on a single page before anything is shown.",
      "Invented quotes are dropped automatically and counted on the dashboard and the evals page.",
    ],
  },
  {
    route: CLIENT,
    target: "decide", side: "left",
    title: "A person decides",
    what: "Accept the finding, edit its wording, or reject it. Nothing is final until a reviewer decides.",
    built: [
      "Decisions are append-only: database triggers refuse updates and deletes.",
      "Each finding can have exactly one decision, enforced by a unique constraint.",
    ],
  },
  {
    route: CLIENT,
    target: "signed-off", side: "left",
    action: "accept-all-and-sign-off",
    title: "Sign-off",
    what: "Once every finding is decided, the review is signed off. The tour accepted the findings to show the flow; in real use a reviewer decides each one.",
    built: [
      "The server refuses sign-off while any finding is open, and allows it only once per analysis.",
    ],
  },
  {
    route: `${CLIENT}/memo`,
    target: "memo",
    title: "The review memo",
    what: "Required actions in the reviewer's wording, evidence with page numbers, dismissed findings and documents examined. It downloads as a PDF.",
    built: [
      "Built only from recorded human decisions. No model writes into it.",
      "The risk rating stays with Compliance: no part of the app can change it.",
    ],
  },
  {
    route: "/evals",
    target: "evals",
    title: "Evals",
    what: "How well each analyser finds what a careful reviewer should find, against a hand-labelled answer key of 15 issues in 10 files.",
    built: [
      "Model outputs are scored after the same gates as in the product, so invented quotes and refused answers are measured, not hidden.",
      "CI fails if the rules fall below their baseline. Each recorded model run keeps its model and prompt version for comparison.",
    ],
  },
  {
    route: "/audit",
    target: "audit",
    title: "Audit log",
    what: "Everything you just did, in order: the analysis with its model and timing, each decision, and the sign-off.",
    built: [
      "Append-only at database level. Only the scheduled purge of expired demo sessions may delete, through one function.",
      "Row level security is on and the browser has no database access at all.",
    ],
  },
  {
    route: "/how-it-works",
    target: "guardrails",
    title: "How it is built",
    what: "The architecture and every guardrail on one page.",
    built: [
      "Strict Content Security Policy, HSTS and frame protection. Every input is validated on the server; errors never expose internals.",
      "42 unit tests and 18 database tests run in CI on every push, together with the evals and a dependency audit.",
    ],
  },
];
