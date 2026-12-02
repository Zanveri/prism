import type { Connection, Folder } from "@/app/connections/_lib/connections.schema";
import { isMacPlatform } from "@/lib/utils/platform";

import type { ScriptSummary } from "./scripts.schema";
import { folderPathOf } from "./tab-connection";
import { isTableTab, type QueryTab } from "./workbench-model";

export type RecentTableEntry = {
  readonly connectionId: string;
  readonly database?: string;
  readonly schema: string;
  readonly name: string;
  readonly openedAt: number;
};

const maxRecentTables = 30;
const emptyRecent: readonly RecentTableEntry[] = Object.freeze([]);

export function recentTablesKey(userName: string): string {
  return `prism:recent-tables:${userName.trim().toLowerCase()}`;
}

export function parseRecentTables(raw: string | null): readonly RecentTableEntry[] {
  if (raw === null) return emptyRecent;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return emptyRecent;
    const valid: RecentTableEntry[] = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) continue;
      const { connectionId, database, schema, name, openedAt } = item as Record<string, unknown>;
      if (typeof connectionId !== "string" || typeof schema !== "string" || typeof name !== "string" || typeof openedAt !== "number") continue;
      valid.push({
        connectionId,
        ...(typeof database === "string" && database !== "" ? { database } : {}),
        schema,
        name,
        openedAt,
      });
    }
    return Object.freeze(valid.slice(0, maxRecentTables));
  } catch {
    return emptyRecent;
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function createRecentTablesStore(getStorage: () => StorageLike | null) {
  const cache = new Map<string, readonly RecentTableEntry[]>();
  const listeners = new Set<() => void>();

  function storage(): StorageLike | null {
    try {
      return getStorage();
    } catch {
      return null;
    }
  }

  function get(userName: string): readonly RecentTableEntry[] {
    const key = recentTablesKey(userName);
    let list = cache.get(key);
    if (list === undefined) {
      let raw: string | null = null;
      try {
        raw = storage()?.getItem(key) ?? null;
      } catch {
        // Storage unavailable: keep in memory.
      }
      list = parseRecentTables(raw);
      cache.set(key, list);
    }
    return list;
  }

  function record(userName: string, entry: Omit<RecentTableEntry, "openedAt">, now = Date.now()): void {
    const key = recentTablesKey(userName);
    const current = get(userName);
    const normalizedDb = entry.database === undefined || entry.database === "" ? undefined : entry.database;
    const next: RecentTableEntry[] = [
      { connectionId: entry.connectionId, ...(normalizedDb === undefined ? {} : { database: normalizedDb }), schema: entry.schema, name: entry.name, openedAt: now },
      ...current.filter(
        (item) =>
          !(item.connectionId === entry.connectionId && (item.database ?? "") === (normalizedDb ?? "") && item.schema === entry.schema && item.name === entry.name),
      ),
    ].slice(0, maxRecentTables);

    const frozen = Object.freeze(next);
    cache.set(key, frozen);
    try {
      storage()?.setItem(key, JSON.stringify(frozen));
    } catch {
      // Quota or storage denied: keep in memory.
    }
    for (const listener of listeners) listener();
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  return { get, record, subscribe };
}

export const recentTablesStore = createRecentTablesStore(() => (typeof localStorage === "undefined" ? null : localStorage));

type ShortcutEvent = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "defaultPrevented" | "isComposing">;
type ShortcutContext = { onScreen: boolean; modalOpen: boolean; locked: boolean };

/** Ctrl+R / Cmd+R: abre o modal de acesso rápido (estilo VS Code). */
export function quickOpenShortcut(event: ShortcutEvent, { onScreen, modalOpen, locked }: ShortcutContext): boolean {
  if (!onScreen || modalOpen || locked || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) return false;
  return event.key.toLowerCase() === "r";
}

/** Ctrl+N / Cmd+N: abre um novo script genérico (sem conexão). */
export function newGenericScriptShortcut(event: ShortcutEvent, { onScreen, modalOpen, locked }: ShortcutContext): boolean {
  if (!onScreen || modalOpen || locked || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) return false;
  return event.key.toLowerCase() === "n";
}

export function quickOpenShortcutLabel(platform: string): { open: string; newGeneric: string } {
  const mod = isMacPlatform(platform) ? "Cmd" : "Ctrl";
  return { open: `${mod}+R`, newGeneric: `${mod}+N` };
}

export type QuickOpenItem =
  | { id: string; kind: "tab"; tab: QueryTab; connection: Connection | null; searchText: string }
  | { id: string; kind: "script"; script: ScriptSummary; connection: Connection | null; searchText: string }
  | { id: string; kind: "table"; entry: RecentTableEntry; connection: Connection; searchText: string }
  | { id: string; kind: "connection"; connection: Connection; path: string; connected: boolean; searchText: string }
  | { id: string; kind: "newGeneric"; searchText: string };

export type QuickOpenGroupKey = "openTabs" | "recentScripts" | "recentTables" | "connections" | "actions";

export type QuickOpenGroup = {
  key: QuickOpenGroupKey;
  items: QuickOpenItem[];
};

function fold(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function matchesTokens(haystack: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const folded = fold(haystack);
  return tokens.every((token) => folded.includes(token));
}

export function buildQuickOpenGroups({
  query,
  tabs,
  activeTabId,
  scripts,
  recentTables,
  connections,
  folders,
  connectedIds,
  actionTerms,
}: {
  query: string;
  tabs: readonly QueryTab[];
  activeTabId: string | null;
  scripts: readonly ScriptSummary[];
  recentTables: readonly RecentTableEntry[];
  connections: readonly Connection[];
  folders: readonly Folder[];
  connectedIds: ReadonlySet<string>;
  actionTerms: string;
}): QuickOpenGroup[] {
  const byId = new Map(connections.map((connection) => [connection.id, connection]));
  const tokens = fold(query).trim().split(/\s+/).filter(Boolean);

  const openTabItems: QuickOpenItem[] = tabs
    .filter((tab) => tokens.length > 0 || tab.id !== activeTabId)
    .map((tab) => {
      const connection = tab.connectionId === null ? null : (byId.get(tab.connectionId) ?? null);
      const tablePart = isTableTab(tab) ? `${tab.table.schema}.${tab.table.name}` : "";
      const searchText = [tab.title, tablePart, tab.database ?? "", connection?.name ?? "", connection?.environmentName ?? ""].join(" ");
      return { id: `tab:${tab.id}`, kind: "tab" as const, tab, connection, searchText };
    })
    .filter((item) => matchesTokens(item.searchText, tokens));

  const sortedScripts = [...scripts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const scriptItems: QuickOpenItem[] = sortedScripts
    .map((script) => {
      const connection = script.connectionID === null ? null : (byId.get(script.connectionID) ?? null);
      const searchText = [script.name, script.database ?? "", connection?.name ?? "", connection?.environmentName ?? "", script.connectionID === null ? "generico generic" : ""].join(" ");
      return { id: `script:${script.id}`, kind: "script" as const, script, connection, searchText };
    })
    .filter((item) => matchesTokens(item.searchText, tokens))
    .slice(0, tokens.length === 0 ? 8 : 20);

  const tableItems: QuickOpenItem[] = recentTables
    .flatMap((entry) => {
      const connection = byId.get(entry.connectionId);
      if (connection === undefined) return [];
      const searchText = [`${entry.schema}.${entry.name}`, entry.database ?? connection.database, connection.name, connection.environmentName ?? ""].join(" ");
      if (!matchesTokens(searchText, tokens)) return [];
      return [{ id: `table:${entry.connectionId}:${entry.database ?? ""}:${entry.schema}.${entry.name}`, kind: "table" as const, entry, connection, searchText }];
    })
    .slice(0, tokens.length === 0 ? 8 : 20);

  const collator = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
  const connectionItems: QuickOpenItem[] = [...connections]
    .sort((a, b) => Number(connectedIds.has(b.id)) - Number(connectedIds.has(a.id)) || collator.compare(a.name, b.name))
    .map((connection) => {
      const path = folderPathOf(connection.folderID, folders);
      const searchText = [connection.name, connection.database, connection.host, connection.environmentName ?? "", path].join(" ");
      return { id: `conn:${connection.id}`, kind: "connection" as const, connection, path, connected: connectedIds.has(connection.id), searchText };
    })
    .filter((item) => matchesTokens(item.searchText, tokens))
    .slice(0, tokens.length === 0 ? 6 : 20);

  const actions: QuickOpenItem[] = matchesTokens(actionTerms, tokens)
    ? [{ id: "action:new-generic", kind: "newGeneric", searchText: actionTerms }]
    : [];

  const groups: QuickOpenGroup[] = [
    { key: "recentScripts", items: scriptItems },
    { key: "recentTables", items: tableItems },
    { key: "openTabs", items: openTabItems },
    { key: "connections", items: connectionItems },
    { key: "actions", items: actions },
  ];

  return groups.filter((group) => group.items.length > 0);
}
