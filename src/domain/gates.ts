import { AnalysisOutputSchema } from "./schemas";
import { verifyCitations, type VerifiedDraft } from "./citations";
import type { ClientDocument } from "./types";

export type GateResult =
  | { schemaValid: false; error: string; proposed: 0; verified: []; rejected: 0; summary: null }
  | { schemaValid: true; error: null; proposed: number; verified: VerifiedDraft[]; rejected: number; summary: string };

/**
 * The two gates every analyser output passes before anything is stored or scored:
 * 1. Schema gate: the output must match the strict contract, or it is refused as a whole.
 * 2. Citation gate: each finding must quote its cited document word for word, or it is dropped.
 */
export function applyGates(output: unknown, documents: ClientDocument[]): GateResult {
  const parsed = AnalysisOutputSchema.safeParse(output);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      schemaValid: false, proposed: 0, verified: [], rejected: 0, summary: null,
      error: `Output rejected by schema validation${issue ? `: ${issue.path.join(".") || "root"} ${issue.message}` : ""}.`,
    };
  }
  const { accepted, rejected } = verifyCitations(parsed.data.findings, documents);
  return {
    schemaValid: true, error: null, proposed: parsed.data.findings.length,
    verified: accepted, rejected: rejected.length, summary: parsed.data.summary,
  };
}
