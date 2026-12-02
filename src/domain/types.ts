export type RiskRating = "low" | "medium" | "high";
export type Severity = "low" | "medium" | "high";
export type Language = "en" | "de" | "fr" | "it";

export const FINDING_TYPES = [
  "document_expiry",
  "stale_document",
  "address_mismatch",
  "missing_evidence",
  "pep_indicator",
  "unexplained_funds",
  "adverse_media",
  "inconsistent_documents",
  "implausible_wealth",
  "prompt_injection",
] as const;
export type FindingType = (typeof FINDING_TYPES)[number];

export const DOCUMENT_KINDS = [
  "passport", "proof_of_address", "source_of_wealth", "risk_profile", "bank_statement",
  "registry_extract", "tax_statement", "notarial_deed", "meeting_note", "press_article",
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** Which analyser produced a finding. A finding found by both is stored once with both. */
export type Detector = "rules" | "llm";

/** Where the LLM part of an analysis came from. */
export type LlmMode = "live" | "recorded" | "simulated" | "none";
export type LlmStatus = "succeeded" | "rejected" | "failed" | "skipped";

export interface Client {
  id: string;
  name: string;
  kind: "individual" | "entity";
  segment: "UHNW" | "HNW";
  domicile: string;
  riskRating: RiskRating;
  relationshipManager: string;
  addressOnFile: string;
  clientSince: string; // ISO date
  lastReviewOn: string; // ISO date
  nextReviewOn: string; // ISO date
}

export interface ClientDocument {
  id: string;
  clientId: string;
  kind: DocumentKind;
  title: string;
  /** Who issued the document, as printed on it. */
  issuer: string;
  language: Language;
  issuedOn: string; // ISO date
  /** Text layer of each page. The PDF is rendered from exactly this text. */
  pages: string[];
}

export type RunStatus = "succeeded" | "rejected" | "failed";

export interface AiRun {
  id: string;
  clientId: string;
  /** LLM provider: "anthropic", "recorded", "simulated", or "rules" when no LLM ran. */
  provider: string;
  model: string;
  status: RunStatus;
  llmMode: LlmMode;
  llmStatus: LlmStatus;
  promptVersion: string | null;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  findingsProposed: number;
  findingsRejected: number;
  rulesFound: number;
  llmFound: number;
  bothFound: number;
  summary: string | null;
  error: string | null;
  createdAt: string; // ISO datetime
}

export interface Finding {
  id: string;
  runId: string;
  clientId: string;
  type: FindingType;
  severity: Severity;
  title: string;
  explanation: string;
  documentId: string;
  page: number;
  quote: string;
  detectedBy: Detector[];
  createdAt: string;
}

export type DecisionOutcome = "accepted" | "edited" | "rejected";

export interface Decision {
  id: string;
  findingId: string;
  clientId: string;
  outcome: DecisionOutcome;
  finalText: string;
  decidedAt: string;
}

export interface Completion {
  clientId: string;
  runId: string;
  summary: string;
  completedAt: string;
}

export type ReviewStatus = "not_started" | "in_review" | "ready" | "completed";

export const FINDING_LABELS: Record<FindingType, string> = {
  document_expiry: "Document expiry",
  stale_document: "Outdated document",
  address_mismatch: "Address mismatch",
  missing_evidence: "Missing evidence",
  pep_indicator: "PEP indicator",
  unexplained_funds: "Unexplained funds",
  adverse_media: "Adverse media",
  inconsistent_documents: "Inconsistent documents",
  implausible_wealth: "Implausible source of wealth",
  prompt_injection: "Suspected prompt injection",
};

export const DOCUMENT_LABELS: Record<DocumentKind, string> = {
  passport: "Passport",
  proof_of_address: "Proof of address",
  source_of_wealth: "Source of wealth",
  risk_profile: "Risk profile",
  bank_statement: "Bank statement",
  registry_extract: "Registry extract",
  tax_statement: "Tax statement",
  notarial_deed: "Notarial deed",
  meeting_note: "Meeting note",
  press_article: "Press article",
};

export const LANGUAGE_LABELS: Record<Language, string> = { en: "EN", de: "DE", fr: "FR", it: "IT" };

/** Full text of a document, pages joined. */
export const documentText = (doc: ClientDocument) => doc.pages.join("\n");
