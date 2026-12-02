import { z } from "zod";
import { referenceData } from "@/server/reference-data";
import { env } from "@/server/env";
import { documentPdf } from "@/server/pdf";

const DocumentIdSchema = z.string().regex(/^CL-\d{4}-[A-Z]{2,5}$/);

/** The original document as a PDF, rendered from the same text the analysers read. */
export async function GET(_req: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const parsed = DocumentIdSchema.safeParse((await params).documentId);
  const doc = parsed.success ? referenceData(env.demoAsOf).documents.find((d) => d.id === parsed.data) : undefined;
  if (!doc) return new Response("Not found", { status: 404 });
  const bytes = await documentPdf(doc);
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${doc.id}.pdf"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
