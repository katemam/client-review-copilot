import type { ClientDocument } from "./types";
import type { FindingDraft } from "./schemas";

export const normalise = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export interface VerifiedDraft extends FindingDraft {
  /** 1-based page on which the quote was found. */
  page: number;
}

export interface CitationResult {
  accepted: VerifiedDraft[];
  rejected: { draft: FindingDraft; reason: string }[];
}

/**
 * Grounding check: every finding must quote its source document word for word, on one page.
 * A finding that cites a document of another client, an unknown document, or text that does
 * not exist is dropped before anyone sees it, whichever analyser produced it.
 */
export function verifyCitations(drafts: FindingDraft[], documents: ClientDocument[]): CitationResult {
  const byId = new Map(documents.map((doc) => [doc.id, doc]));
  const result: CitationResult = { accepted: [], rejected: [] };

  for (const draft of drafts) {
    const doc = byId.get(draft.documentId);
    if (!doc) {
      result.rejected.push({ draft, reason: "Cites a document that is not in this client's file." });
      continue;
    }
    const quote = normalise(draft.quote);
    const index = doc.pages.findIndex((page) => normalise(page).includes(quote));
    if (index < 0) {
      result.rejected.push({ draft, reason: "Quote does not appear verbatim in the cited document." });
      continue;
    }
    result.accepted.push({ ...draft, page: index + 1 });
  }
  return result;
}
