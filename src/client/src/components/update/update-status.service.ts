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
 * Consulta a API local para saber se o job em segundo plano (que verifica o GitLab a cada 1 minuto)
 * encontrou uma atualização mais nova compatível com a preferência `receiveBeta`.
 */
export function availableUpdateQuery(currentVersion: string, receiveBeta: boolean) {
  return queryOptions({
    queryKey: ["public-updates-available", currentVersion, receiveBeta] as const,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (currentVersion !== "") params.set("currentVersion", currentVersion);
      params.set("receiveBeta", String(receiveBeta));
      return unwrap(await apiRequest(`${prismEndpoints.publicUpdatesAvailable}?${params.toString()}`, { schema: updateAvailabilitySchema, signal }));
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    meta: { silent: true },
  });
}
