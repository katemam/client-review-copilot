import { ClientIdSchema } from "@/domain/schemas";
import { requestContext } from "@/server/context";
import { UserFacingError } from "@/server/errors";
import { memoPdf } from "@/server/pdf";
import { reviewMemo } from "@/server/review-service";

export const dynamic = "force-dynamic";

/** The signed-off memo of this visitor's workspace. Other workspaces cannot see it. */
export async function GET(_req: Request, { params }: { params: Promise<{ clientId: string }> }) {
  const parsed = ClientIdSchema.safeParse((await params).clientId);
  if (!parsed.success) return new Response("Not found", { status: 404 });
  try {
    const memo = await reviewMemo(await requestContext(), parsed.data);
    return new Response(Buffer.from(await memoPdf(memo)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="review-memo-${memo.client.id}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof UserFacingError) return new Response(error.message, { status: 404 });
    console.error(error);
    return new Response("Something went wrong.", { status: 500 });
  }
}
