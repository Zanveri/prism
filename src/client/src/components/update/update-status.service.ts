import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import { apiRequest, unwrap } from "@/lib/api/prism-api";
import { prismEndpoints } from "@/lib/api/prism-endpoints";

export const updateAvailabilitySchema = z.object({
  available: z.boolean(),
  version: z.string().nullable(),
  isBeta: z.boolean(),
  releaseUrl: z.string().nullable(),
  checkedAt: z.string().nullable(),
});

export type UpdateAvailability = z.infer<typeof updateAvailabilitySchema>;

/**
 * Consulta a API local para saber se o job em segundo plano (que verifica novas releases a cada 1 minuto)
 * encontrou uma atualização mais nova compatível com a preferência `receiveBeta`.
 * Enquanto a primeira consulta do job ainda não terminou (`checkedAt === null`), repete em 3 s;
 * depois passa para o intervalo de 1 minuto (e atualiza ao voltar o foco para a janela).
 */
export function availableUpdateQuery(currentVersion: string, receiveBeta: boolean | undefined) {
  return queryOptions({
    queryKey: ["public-updates-available", currentVersion, receiveBeta ?? "stored"] as const,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (currentVersion !== "") params.set("currentVersion", currentVersion);
      if (receiveBeta !== undefined) params.set("receiveBeta", String(receiveBeta));
      return unwrap(await apiRequest(`${prismEndpoints.publicUpdatesAvailable}?${params.toString()}`, { schema: updateAvailabilitySchema, signal }));
    },
    refetchInterval: (query) => (query.state.data?.checkedAt === null || query.state.data === undefined ? 3_000 : 60_000),
    refetchOnWindowFocus: true,
    retry: false,
    meta: { silent: true },
  });
}
