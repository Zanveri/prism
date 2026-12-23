import { schemaCompletionSource, type SQLDialect } from "@codemirror/lang-sql";
import type { CompletionSource } from "@codemirror/autocomplete";
import type { QueryClient } from "@tanstack/react-query";

import type { Engine } from "@/components/ui";

import type { ObjectNames } from "./database-sessions.schema";
import type { CachedLevel } from "./navigator-search";
import { linkCatalog, type LinkCatalog } from "./table-links";

type LinkEntry = {
  connectionId: string;
  levels: readonly CachedLevel[];
  names: ObjectNames | undefined;
  catalog: LinkCatalog;
};

type SchemaCompletionEntry = {
  connectionId: string;
  levels: readonly CachedLevel[];
  objectNames: ObjectNames | undefined;
  plain: CompletionSource | null;
  qualified: CompletionSource | null;
};

type ClientCatalogCache = {
  links: Map<string, LinkEntry>;
  completions: Map<string, SchemaCompletionEntry>;
};

const clientCaches = new WeakMap<QueryClient, ClientCatalogCache>();

const sameCachedLevels = (a: readonly CachedLevel[], b: readonly CachedLevel[]) =>
  a.length === b.length && a.every((level, index) => level.key === b[index].key && level.nodes === b[index].nodes);

function cacheOf(queryClient: QueryClient): ClientCatalogCache {
  let cache = clientCaches.get(queryClient);
  if (cache !== undefined) return cache;

  cache = { links: new Map(), completions: new Map() };
  clientCaches.set(queryClient, cache);

  // Qualquer remoção ou atualização da família `["tree", connectionId]` (ex.: Desconectar, Atualizar, bloqueio do cofre)
  // descarta imediatamente os catálogos compilados e as referências antigas a `ObjectNames` / `NavNode[]`.
  if (typeof (queryClient as { getQueryCache?: unknown }).getQueryCache === "function") {
    const queryCache = queryClient.getQueryCache();
    if (typeof queryCache?.subscribe === "function") {
      queryCache.subscribe((event) => {
        if (event.type !== "removed" && event.type !== "updated") return;
        const key = event.query.queryKey;
        if (key[0] !== "tree") return;
        const connectionId = typeof key[1] === "string" ? key[1] : null;
        if (connectionId === null) return;
        evictEntriesForConnection(cache!, connectionId);
      });
    }
  }

  return cache;
}

function evictEntriesForConnection(cache: ClientCatalogCache, connectionId: string): void {
  for (const [key, entry] of cache.links) {
    if (entry.connectionId === connectionId) cache.links.delete(key);
  }
  for (const [key, entry] of cache.completions) {
    if (entry.connectionId === connectionId) cache.completions.delete(key);
  }
}

/** Limpa explicitamente todos os catálogos compartilhados de uma conexão (usado ao desconectar ou esquecer conexão). */
export function evictSharedCatalogForConnection(queryClient: QueryClient, connectionId: string): void {
  const cache = clientCaches.get(queryClient);
  if (cache !== undefined) evictEntriesForConnection(cache, connectionId);
}

/**
 * Catálogo de links compartilhado entre todas as abas abertas da mesma `(connectionId, database)`:
 * evita duplicar até 50.000 nomes por editor e solta a referência assim que a árvore da conexão sai do cache.
 */
export function getSharedLinkCatalog(
  queryClient: QueryClient,
  connectionId: string,
  database: string | undefined,
  levels: readonly CachedLevel[],
  names: ObjectNames | undefined,
): LinkCatalog {
  const cache = cacheOf(queryClient);
  const key = `${connectionId}\0${database ?? ""}`;

  if (levels.length === 0 && names === undefined) {
    cache.links.delete(key);
    return linkCatalog(levels, names);
  }

  const existing = cache.links.get(key);
  if (existing !== undefined && existing.names === names && sameCachedLevels(existing.levels, levels)) {
    return existing.catalog;
  }

  const catalog = linkCatalog(levels, names);
  cache.links.set(key, { connectionId, levels, names, catalog });
  return catalog;
}

/**
 * Fonte de autocompletar do `lang-sql` compartilhada entre todas as abas SQL da mesma `(connectionId, database, engine)`:
 * constrói `plain` / `qualified` uma única vez por banco e libera tudo ao desconectar.
 */
export function getSharedSchemaCompletion(
  queryClient: QueryClient,
  connectionId: string,
  database: string | undefined,
  dialect: SQLDialect,
  engine: Engine | undefined,
  levels: readonly CachedLevel[],
  objectNames: ObjectNames | undefined,
  qualify: boolean,
  buildNamespace: (qualifyTopLevel: boolean) => Parameters<typeof schemaCompletionSource>[0]["schema"],
): CompletionSource {
  const cache = cacheOf(queryClient);
  const key = `${connectionId}\0${database ?? ""}\0${engine ?? 0}`;

  if (levels.length === 0 && objectNames === undefined) {
    cache.completions.delete(key);
    return schemaCompletionSource({ dialect, schema: buildNamespace(qualify) });
  }

  let entry = cache.completions.get(key);
  if (entry === undefined || entry.objectNames !== objectNames || !sameCachedLevels(entry.levels, levels)) {
    entry = { connectionId, levels, objectNames, plain: null, qualified: null };
    cache.completions.set(key, entry);
  }

  return qualify
    ? (entry.qualified ??= schemaCompletionSource({ dialect, schema: buildNamespace(true) }))
    : (entry.plain ??= schemaCompletionSource({ dialect, schema: buildNamespace(false) }));
}
