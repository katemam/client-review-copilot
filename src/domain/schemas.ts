import { z } from "zod";
import { FINDING_TYPES } from "./types";

/**
 * The only shape the AI is allowed to return. `.strict()` rejects any extra key, so a
 * model cannot, for example, slip in a "riskRating" or "approve" field: there is simply
 * nowhere to put it.
 */
export const FindingDraftSchema = z
  .object({
    type: z.enum(FINDING_TYPES),
    severity: z.enum(["low", "medium", "high"]),
    title: z.string().trim().min(3).max(90),
    explanation: z.string().trim().min(10).max(400),
    documentId: z.string().trim().min(1).max(40),
    quote: z.string().trim().min(8).max(400),
  })
  .strict();

export const AnalysisOutputSchema = z
  .object({
    summary: z.string().trim().min(10).max(600),
    findings: z.array(FindingDraftSchema).max(12),
  })
  .strict();

export type FindingDraft = z.infer<typeof FindingDraftSchema>;
export type AnalysisOutput = z.infer<typeof AnalysisOutputSchema>;

/* Inputs coming from the browser. Every server action parses with one of these. */

export const ClientIdSchema = z.string().regex(/^CL-\d{4}$/, "Unknown client");

export const DecisionInputSchema = z
  .object({
    findingId: z.uuid(),
    outcome: z.enum(["accepted", "edited", "rejected"]),
    finalText: z.string().trim().max(400).optional(),
  })
  .strict()
  .refine((v) => v.outcome !== "edited" || (v.finalText && v.finalText.length >= 3), {
    message: "An edited finding needs the corrected text.",
    path: ["finalText"],
  });

export type DecisionInput = z.infer<typeof DecisionInputSchema>;
