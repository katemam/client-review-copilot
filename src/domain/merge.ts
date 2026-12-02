import type { Detector, Severity } from "./types";
import type { VerifiedDraft } from "./citations";

export interface MergedDraft extends VerifiedDraft {
  detectedBy: Detector[];
}

const rank: Record<Severity, number> = { high: 3, medium: 2, low: 1 };

/**
 * Combines the verified findings of the rules and of the LLM. Two findings are the same issue
 * when they have the same type and cite the same document; that issue is stored once, marked
 * as found by both, with the LLM's wording (usually more specific) and the higher severity.
 */
export function mergeFindings(rules: VerifiedDraft[], llm: VerifiedDraft[]) {
  const merged: MergedDraft[] = llm.map((f) => ({ ...f, detectedBy: ["llm"] }));
  let both = 0;
  for (const r of rules) {
    const match = merged.find((m) => m.type === r.type && m.documentId === r.documentId && !m.detectedBy.includes("rules"));
    if (match) {
      match.detectedBy = ["rules", "llm"];
      if (rank[r.severity] > rank[match.severity]) match.severity = r.severity;
      both++;
    } else {
      merged.push({ ...r, detectedBy: ["rules"] });
    }
  }
  merged.sort((a, b) => rank[b.severity] - rank[a.severity]);
  return { findings: merged, counts: { rules: rules.length, llm: llm.length, both } };
}
