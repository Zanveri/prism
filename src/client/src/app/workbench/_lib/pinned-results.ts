import { commandHead } from "./script-run";
import type { RowsState } from "./use-query-runner";

/**
 * Onde uma aba de resultado fixada ("pinada") permanece visível:
 * - `"script"`: comportamento do DBeaver — fica presa ao script/aba de consulta onde foi fixada e some ao trocar de script.
 * - `"app"`: permanece visível globalmente no programa, independente de trocar de script ou de conexão.
 */
export type PinScope = "script" | "app";

export type PinnedResult = {
  id: string;
  scope: PinScope;
  /** Id da aba de consulta onde o resultado foi fixado (usado no escopo `"script"` e como origem informativa no `"app"`). */
  sourceTabId: string;
  title: string;
  connectionName: string | null;
  database: string | null;
  sourceScriptTitle: string;
  /** Cópia imutável das linhas e colunas no momento em que o resultado foi fixado. */
  rows: RowsState;
  pinnedAt: number;
};

export type PinResultInput = {
  scope: PinScope;
  sourceTabId: string;
  rows: RowsState;
  connectionName?: string | null;
  database?: string | null;
  sourceScriptTitle: string;
  title?: string;
};

/**
 * Extrai o primeiro nome de tabela após `FROM` (ignorando comentários simples e aspas) para nomear a aba fixada como no DBeaver (ex.: `integrations`).
 */
export function extractResultTableName(sql: string): string | null {
  const withoutLineComments = sql.replace(/--[^\n]*/g, " ");
  const withoutBlockComments = withoutLineComments.replace(/\/\*[\s\S]*?\*\//g, " ");
  const match = /\bfrom\s+((?:"[^"]+"|`[^`]+`|[A-Za-z0-9_$]+)(?:\s*\.\s*(?:"[^"]+"|`[^`]+`|[A-Za-z0-9_$]+))?)/i.exec(withoutBlockComments);
  if (match === null) return null;
  const raw = match[1].replace(/\s+/g, "");
  const parts = raw.split(".");
  const last = parts[parts.length - 1] ?? "";
  const cleaned = last.replace(/^["`]|["`]$/g, "").trim();
  return cleaned === "" ? null : cleaned;
}

/**
 * Gera um título legível e único entre as abas já fixadas (ex.: `integrations`, `integrations 2`, `integrations 3`).
 */
export function derivePinnedTitle(rows: RowsState, existing: readonly PinnedResult[], fallback: string): string {
  const base = extractResultTableName(rows.target.sql) ?? (commandHead(rows.target) || fallback);
  const used = new Set(existing.map((item) => item.title.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;

  let index = 2;
  while (used.has(`${base} ${index}`.toLowerCase())) index += 1;
  return `${base} ${index}`;
}

/**
 * Congela o `RowsState` num snapshot independente: novas execuções na mesma aba nunca alteram as linhas,
 * colunas nem o estado do resultado fixado.
 */
export function freezeRowsSnapshot(rows: RowsState, snapshotId: number): RowsState {
  const truncated = new Map<number, ReadonlySet<number>>();
  for (const [rowIndex, cols] of rows.truncated) truncated.set(rowIndex, new Set(cols));

  const generated = rows.generated === undefined ? undefined : new Map<number, ReadonlySet<number>>();
  if (rows.generated !== undefined && generated !== undefined) {
    for (const [rowIndex, cols] of rows.generated) generated.set(rowIndex, new Set(cols));
  }

  return {
    status: "rows",
    id: snapshotId,
    target: { ...rows.target },
    columns: rows.columns.map((column) => ({ ...column })),
    rows: rows.rows.map((row) => [...row]),
    truncated,
    ...(generated === undefined ? {} : { generated }),
    hasMore: false,
    totalRows: rows.totalRows,
    elapsedMs: rows.elapsedMs,
    pages: rows.pages,
    loadingMore: false,
    cancelling: false,
    cursorClosed: false,
    total: rows.total,
    counting: false,
  };
}

/**
 * Filtra os resultados fixados visíveis para a aba de consulta `tabId`:
 * - `"app"` aparece em qualquer script e qualquer conexão.
 * - `"script"` aparece apenas na aba onde foi fixado.
 */
export function visiblePinnedResults(all: readonly PinnedResult[], tabId: string): PinnedResult[] {
  return all.filter((item) => item.scope === "app" || item.sourceTabId === tabId);
}

const emptyList: readonly PinnedResult[] = Object.freeze([]);

export function createPinnedResultsStore() {
  let items: readonly PinnedResult[] = emptyList;
  let nextSnapshotId = 1_000_000;
  let nextItemId = 1;
  const listeners = new Set<() => void>();

  function emit(next: readonly PinnedResult[]) {
    items = next.length === 0 ? emptyList : Object.freeze(next);
    for (const listener of listeners) listener();
  }

  function getAll(): readonly PinnedResult[] {
    return items;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  function pin(input: PinResultInput, fallbackTitle = "Resultado"): PinnedResult {
    const relevantExisting = input.scope === "app" ? items : visiblePinnedResults(items, input.sourceTabId);
    const title = input.title?.trim() || derivePinnedTitle(input.rows, relevantExisting, fallbackTitle);
    const created: PinnedResult = {
      id: `pin-${nextItemId++}`,
      scope: input.scope,
      sourceTabId: input.sourceTabId,
      title,
      connectionName: input.connectionName ?? null,
      database: input.database ?? null,
      sourceScriptTitle: input.sourceScriptTitle,
      rows: freezeRowsSnapshot(input.rows, nextSnapshotId++),
      pinnedAt: Date.now(),
    };
    emit([...items, created]);
    return created;
  }

  function unpin(id: string): void {
    const next = items.filter((item) => item.id !== id);
    if (next.length !== items.length) emit(next);
  }

  function setScope(id: string, scope: PinScope, currentTabId: string): void {
    let changed = false;
    const next = items.map((item) => {
      if (item.id !== id) return item;
      const nextSourceTabId = scope === "script" ? currentTabId : item.sourceTabId;
      if (item.scope === scope && item.sourceTabId === nextSourceTabId) return item;
      changed = true;
      return { ...item, scope, sourceTabId: nextSourceTabId };
    });
    if (changed) emit(next);
  }

  function removeForTab(tabId: string): void {
    const next = items.filter((item) => !(item.scope === "script" && item.sourceTabId === tabId));
    if (next.length !== items.length) emit(next);
  }

  function clearAll(): void {
    if (items.length > 0) emit(emptyList);
  }

  return { getAll, subscribe, pin, unpin, setScope, removeForTab, clearAll };
}

/** Armazém global de resultados fixados da janela (escopo por script e escopo global do programa). */
export const pinnedResultsStore = createPinnedResultsStore();
