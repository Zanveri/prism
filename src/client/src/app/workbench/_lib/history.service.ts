import { z } from "zod";
import { apiRequest, unwrap } from "@/lib/api/prism-api";
import { prismEndpoints } from "@/lib/api/prism-endpoints";

export const historyOutcomeSchema = z.enum([
  "ok",
  "succeeded",
  "error",
  "cancelled",
  "interrupted",
  "refused",
  "inProgress",
  "running"
]);

export type HistoryOutcome = z.infer<typeof historyOutcomeSchema>;

export const historyItemSchema = z.object({
  id: z.number(),
  startedAt: z.string(),
  durationMs: z.number().nullable(),
  outcome: historyOutcomeSchema,
  rows: z.number().nullable(),
  connectionId: z.string().nullable(),
  connectionName: z.string().nullable(),
  database: z.string().nullable(),
  environmentName: z.string().nullable(),
  environmentColor: z.string().nullable(),
  text: z.string(),
  errorMessage: z.string().nullable(),
  repeat: z.number(),
  lastAt: z.string()
});

export type HistoryItem = z.infer<typeof historyItemSchema>;

export type HistoryPage = {
  items: HistoryItem[];
  next: number | null;
};

/** Limite máximo por página aceito por `GetHistoryValidator` na API (1..200). */
export const MAX_HISTORY_PAGE_LIMIT = 200;

const historyPageSchema = z.union([
  z.array(historyItemSchema).transform((items): HistoryPage => ({ items, next: null })),
  z
    .object({
      items: z.array(historyItemSchema),
      next: z.number().nullable().optional()
    })
    .transform((page): HistoryPage => ({ items: page.items, next: page.next ?? null }))
]);

export type GetHistoryParams = {
  connectionId?: string | null;
  q?: string;
  before?: number;
  limit?: number;
};

export async function getHistoryPage(params: GetHistoryParams): Promise<HistoryPage> {
  const query = new URLSearchParams();
  if (params.connectionId) {
    query.set("connectionId", params.connectionId);
  }
  if (params.q && params.q.trim().length > 0) {
    query.set("q", params.q.trim());
  }
  if (params.before !== undefined) {
    query.set("before", String(params.before));
  }
  const limit = Math.min(MAX_HISTORY_PAGE_LIMIT, Math.max(1, Math.trunc(params.limit ?? 100)));
  query.set("limit", String(limit));

  const qs = query.toString();
  const path =
    qs.length > 0
      ? `${prismEndpoints.userJournalHistory}?${qs}`
      : prismEndpoints.userJournalHistory;

  return unwrap(
    await apiRequest(path, {
      method: "GET",
      schema: historyPageSchema
    })
  );
}

export async function getHistory(params: GetHistoryParams): Promise<HistoryItem[]> {
  return (await getHistoryPage(params)).items;
}

export async function hideHistoryEntry(id: number): Promise<void> {
  unwrap(
    await apiRequest(prismEndpoints.userJournalHistoryEntry(id), {
      method: "DELETE"
    })
  );
}

export async function hideConnectionHistory(connectionId: string): Promise<void> {
  const path = `${prismEndpoints.userJournalHistory}?connectionId=${encodeURIComponent(connectionId)}`;
  unwrap(
    await apiRequest(path, {
      method: "DELETE"
    })
  );
}
