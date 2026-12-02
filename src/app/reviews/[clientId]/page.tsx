import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Building2, CalendarClock, CalendarCheck, ChevronLeft, Flag, Home, UserRound } from "lucide-react";
import { DueChip, PageHeader, Property, RiskBadge, StatusBadge } from "@/components/ui";
import { daysBetween, formatShort } from "@/domain/dates";
import { ClientIdSchema } from "@/domain/schemas";
import { requestContext } from "@/server/context";
import { llmChain, llmDescription } from "@/server/ai";
import { UserFacingError } from "@/server/errors";
import { clientReview } from "@/server/review-service";
import { ReviewWorkspace } from "./review-workspace";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ clientId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await params).clientId };
}

export default async function ClientReviewPage({ params }: Props) {
  const parsed = ClientIdSchema.safeParse((await params).clientId);
  if (!parsed.success) notFound();

  const ctx = await requestContext();
  const view = await clientReview(ctx, parsed.data).catch((error) => {
    if (error instanceof UserFacingError) notFound();
    throw error;
  });
  const { client } = view;
  const due = daysBetween(ctx.today, client.nextReviewOn);

  return (
    <div className="animate-in">
      <PageHeader
        eyebrow={
          <Link href="/reviews" className="glass-dark inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] text-white/80 hover:text-white">
            <ChevronLeft className="size-3.5" /> Periodic reviews
          </Link>
        }
        title={client.name}
        description={`${client.segment} ${client.kind === "entity" ? "entity" : "individual"} in ${client.domicile}, client since ${formatShort(client.clientSince)}. ${client.id}.`}
        actions={<StatusBadge status={view.status} />}
      />

      <div className="glass-dark mb-6 grid grid-cols-2 gap-x-4 gap-y-2 rounded-[22px] px-4 py-3.5 sm:mb-8 md:gap-x-8 md:gap-y-0 md:px-5 xl:grid-cols-3">
        <Property label="Risk rating" icon={<Flag className="size-4" />}><RiskBadge rating={client.riskRating} /></Property>
        <Property label="Next review" icon={<CalendarClock className="size-4" />}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">{formatShort(client.nextReviewOn)} <DueChip days={due} /></span>
        </Property>
        <Property label="Last review" icon={<CalendarCheck className="size-4" />}>{formatShort(client.lastReviewOn)}</Property>
        <Property label="Address on file" icon={<Home className="size-4" />}>{client.addressOnFile}</Property>
        <Property label="Relationship manager" icon={<UserRound className="size-4" />}>{client.relationshipManager}</Property>
        <Property label="Client type" icon={<Building2 className="size-4" />}>
          {client.kind === "entity" ? "Legal entity" : "Private individual"}
        </Property>
      </div>

      <ReviewWorkspace
        clientId={client.id}
        documents={view.documents}
        latestRun={view.latestRun}
        runCount={view.runCount}
        findings={view.findings}
        completion={view.completion}
        status={view.status}
        llm={{ ...llmDescription(), external: llmChain(client.id).primary?.external ?? false }}
      />
    </div>
  );
}
