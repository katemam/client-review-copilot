import { buildFixtures } from "@/domain/fixtures";
import type { Client, ClientDocument } from "@/domain/types";

/**
 * Read-only reference data: the fictional client files. In a bank this would come from the
 * core banking and document management systems through an API; here it ships with the code
 * so the demo is reproducible and its dates always stay relative to today.
 */
export function referenceData(today: string): { clients: Client[]; documents: ClientDocument[] } {
  return buildFixtures(today);
}

export function findClient(today: string, clientId: string) {
  const { clients, documents } = referenceData(today);
  const client = clients.find((c) => c.id === clientId) ?? null;
  return { client, documents: documents.filter((d) => d.clientId === clientId) };
}
