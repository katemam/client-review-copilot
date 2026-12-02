"use server";

import { revalidatePath } from "next/cache";
import { ClientIdSchema, DecisionInputSchema } from "@/domain/schemas";
import { llmChain } from "@/server/ai";
import { tourScriptSource } from "@/server/ai/tour-script";
import { requestContext } from "@/server/context";
import { env } from "@/server/env";
import { UserFacingError } from "@/server/errors";
import { analyseClient, decideFinding, signOffReview } from "@/server/review-service";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Every action validates its input, runs on the server and returns only safe messages. */
async function guarded(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn();
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function runAnalysisAction(clientId: string): Promise<ActionResult> {
  return guarded(async () => {
    const id = ClientIdSchema.parse(clientId);
    await analyseClient(await requestContext(), llmChain(id), id, { perHour: env.aiRunsPerHour, dailyLive: env.aiDailyLiveRuns });
  });
}

/**
 * The same analysis, with the LLM part replaced by the scripted tour answer, so the guided tour is
 * instant and reliable. The rules, gates, merge, storage and audit log run exactly as usual.
 */
export async function runTourAnalysisAction(clientId: string): Promise<ActionResult> {
  return guarded(async () => {
    const id = ClientIdSchema.parse(clientId);
    await analyseClient(await requestContext(), { primary: tourScriptSource, fallback: null }, id, { perHour: env.aiRunsPerHour, dailyLive: env.aiDailyLiveRuns });
  });
}

export async function decideAction(input: unknown): Promise<ActionResult> {
  const parsed = DecisionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  return guarded(async () => decideFinding(await requestContext(), parsed.data));
}

export async function signOffAction(clientId: string): Promise<ActionResult> {
  return guarded(async () => signOffReview(await requestContext(), ClientIdSchema.parse(clientId)));
}
