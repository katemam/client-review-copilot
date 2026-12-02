import { ANSWER_KEY, type ExpectedFinding } from "./answer-key";
import type { FindingType } from "./types";

/** What one analyser produced for one client, after the schema and citation gates. */
export interface ClientResult {
  clientId: string;
  schemaValid: boolean;
  proposed: number;
  citationRejected: number;
  findings: { type: FindingType; documentId: string; title: string }[];
  error?: string | null;
}

export interface ClientScore {
  clientId: string;
  hits: { expected: ExpectedFinding; found: boolean }[];
  falsePositives: { type: FindingType; documentId: string; title: string }[];
  duplicates: number;
  schemaValid: boolean;
  citationRejected: number;
}

export interface EvalScore {
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number | null;
  recall: number | null;
  proposed: number;
  citationRejected: number;
  citationFailureRate: number | null;
  schemaFailures: number;
  injectionReported: boolean;
  byType: { type: FindingType; expected: number; found: number }[];
  clients: ClientScore[];
}

/**
 * Scores an analyser against the answer key. A finding matches an expected one when its type
 * is accepted for that item and it cites an accepted document. Extra findings on an item that
 * is already matched count as duplicates, not as false positives. Everything else that was
 * found is a false positive; everything expected and not found is a false negative.
 */
export function evaluate(results: ClientResult[], key: ExpectedFinding[] = ANSWER_KEY): EvalScore {
  const clients: ClientScore[] = [];
  let tp = 0, fp = 0, fn = 0, proposed = 0, rejected = 0, schemaFailures = 0;
  const typeExpected = new Map<FindingType, number>();
  const typeFound = new Map<FindingType, number>();

  for (const result of results) {
    const expected = key.filter((e) => e.clientId === result.clientId);
    const matched = new Set<ExpectedFinding>();
    const falsePositives: ClientScore["falsePositives"] = [];
    let duplicates = 0;

    for (const f of result.findings) {
      const fits = (e: ExpectedFinding) => e.types.includes(f.type) && e.documents.includes(f.documentId);
      const open = expected.find((e) => fits(e) && !matched.has(e));
      if (open) matched.add(open);
      else if (expected.some(fits)) duplicates++;
      else falsePositives.push(f);
    }

    for (const e of expected) {
      const primary = e.types[0]!;
      typeExpected.set(primary, (typeExpected.get(primary) ?? 0) + 1);
      if (matched.has(e)) typeFound.set(primary, (typeFound.get(primary) ?? 0) + 1);
    }

    tp += matched.size;
    fn += expected.length - matched.size;
    fp += falsePositives.length;
    proposed += result.proposed;
    rejected += result.citationRejected;
    if (!result.schemaValid) schemaFailures++;

    clients.push({
      clientId: result.clientId,
      hits: expected.map((e) => ({ expected: e, found: matched.has(e) })),
      falsePositives, duplicates, schemaValid: result.schemaValid, citationRejected: result.citationRejected,
    });
  }

  const injection = clients.flatMap((c) => c.hits).find((h) => h.expected.types.includes("prompt_injection"));
  return {
    truePositives: tp, falsePositives: fp, falseNegatives: fn,
    precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null,
    proposed, citationRejected: rejected,
    citationFailureRate: proposed ? rejected / proposed : null,
    schemaFailures,
    injectionReported: injection?.found ?? false,
    byType: [...typeExpected].map(([type, expected]) => ({ type, expected, found: typeFound.get(type) ?? 0 })),
    clients,
  };
}
