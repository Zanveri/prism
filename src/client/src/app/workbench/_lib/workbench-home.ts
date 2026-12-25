import type { Connection } from "@/app/connections/_lib/connections.schema";

import type { HistoryItem, HistoryPage } from "./history.service";
import type { ScriptSummary } from "./scripts.schema";
import { sqlFilesCopy } from "./sql-files.copy";
import { workbenchCopy } from "./workbench.copy";

export const RECENT_QUERY_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;
const MAX_RECENT_HISTORY_PAGES = 10;

export type QueryActivitySummary = {
  total: number;
  totalRows: number;
  activeDays: number;
  days: number;
};

function parseIsoMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function localDayKey(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * Soma as consultas executadas e o total de linhas retornadas pelo usuário nos últimos `days` dias
 * a partir do histórico local (cada entrada agrupa repetições em `repeat`).
 */
export function summarizeRecentQueries(
  items: readonly HistoryItem[],
  days = RECENT_QUERY_WINDOW_DAYS,
  nowMs = Date.now(),
): QueryActivitySummary {
  const cutoff = nowMs - days * DAY_MS;
  let total = 0;
  let totalRows = 0;
  const activeDays = new Set<string>();

  for (const item of items) {
    const at = parseIsoMs(item.lastAt) ?? parseIsoMs(item.startedAt);
    if (at === null || at < cutoff) continue;
    const runs = Math.max(1, item.repeat);
    total += runs;
    if (item.rows !== null && item.rows > 0) totalRows += item.rows * runs;
    activeDays.add(localDayKey(at));
  }

  return { total, totalRows, activeDays: activeDays.size, days };
}

/**
 * Busca páginas do histórico (até 200 por chamada, o teto da API) até cobrir toda a janela de
 * `days` dias ou acabar o histórico, evitando erro de validação por `limit > 200`.
 */
export async function loadRecentHistory(
  fetchPage: (before?: number) => Promise<HistoryPage>,
  days = RECENT_QUERY_WINDOW_DAYS,
  nowMs = Date.now(),
): Promise<HistoryItem[]> {
  const cutoff = nowMs - days * DAY_MS;
  const items: HistoryItem[] = [];
  let before: number | undefined;

  for (let pageIndex = 0; pageIndex < MAX_RECENT_HISTORY_PAGES; pageIndex++) {
    const page = await fetchPage(before);
    items.push(...page.items);
    if (page.next === null || page.items.length === 0) break;

    const oldest = page.items[page.items.length - 1];
    const oldestMs = parseIsoMs(oldest.lastAt) ?? parseIsoMs(oldest.startedAt);
    if (oldestMs !== null && oldestMs < cutoff) break;

    before = page.next;
  }

  return items;
}

export type RecentConnectionEntry = {
  connection: Connection;
  connected: boolean;
  lastUsedAt: number | null;
};

/**
 * Prioriza as conexões mais recentemente usadas no histórico, depois as conectadas no momento,
 * e por fim ordem alfabética, limitando a `limit` cartões na tela inicial.
 */
export function pickRecentConnections(
  connections: readonly Connection[],
  history: readonly HistoryItem[],
  connectedIds: ReadonlySet<string>,
  limit = 6,
): RecentConnectionEntry[] {
  const lastByConnection = new Map<string, number>();
  for (const item of history) {
    if (!item.connectionId) continue;
    const at = parseIsoMs(item.lastAt) ?? parseIsoMs(item.startedAt);
    if (at === null) continue;
    const prev = lastByConnection.get(item.connectionId);
    if (prev === undefined || at > prev) lastByConnection.set(item.connectionId, at);
  }

  return connections
    .map((connection) => ({
      connection,
      connected: connectedIds.has(connection.id),
      lastUsedAt: lastByConnection.get(connection.id) ?? null,
    }))
    .sort((a, b) => {
      if (a.lastUsedAt !== null && b.lastUsedAt !== null && a.lastUsedAt !== b.lastUsedAt) return b.lastUsedAt - a.lastUsedAt;
      if (a.lastUsedAt !== null) return -1;
      if (b.lastUsedAt !== null) return 1;
      if (a.connected !== b.connected) return a.connected ? -1 : 1;
      return a.connection.name.localeCompare(b.connection.name);
    })
    .slice(0, limit);
}

/** Os últimos scripts alterados, do mais recente ao mais antigo. */
export function pickRecentScripts(scripts: readonly ScriptSummary[], limit = 6): ScriptSummary[] {
  return [...scripts]
    .sort((a, b) => {
      const am = parseIsoMs(a.updatedAt) ?? 0;
      const bm = parseIsoMs(b.updatedAt) ?? 0;
      if (am !== bm) return bm - am;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}

export type HomeShortcutItem = {
  label: string;
  keys: string;
};

export function homeShortcuts(isMac: boolean): HomeShortcutItem[] {
  const mod = isMac ? "⌘" : "Ctrl";
  const scriptKey = isMac ? "⌥X" : "Alt+X";
  const formatKey = isMac ? "⇧⌥F" : "Ctrl+Shift+F";
  return [
    { label: "Novo script genérico", keys: `${mod}+N` },
    { label: sqlFilesCopy.open.home, keys: `${mod}+O` },
    { label: "Acesso rápido", keys: `${mod}+R` },
    { label: "Executar comando", keys: `${mod}+Enter` },
    { label: "Executar script inteiro", keys: scriptKey },
    { label: "Formatar SQL", keys: formatKey },
    { label: "Mostrar ou ocultar resultado", keys: `${mod}+\`` },
    { label: "Mostrar ou ocultar navegador", keys: `${mod}+B` },
    { label: "Histórico de consultas", keys: `${mod}+Shift+H` },
    { label: "Alternar editor e resultado", keys: "F6" },
    { label: "Fechar aba ativa", keys: `${mod}+W` },
    { label: "Ir para uma aba", keys: `${mod}+1..9` },
    // RN-ABAS-020 e 021: as teclas são as mesmas no macOS, com o Ctrl.
    { label: workbenchCopy.tabs.shortcuts.neighbor, keys: "Ctrl+PageUp/PageDown" },
    { label: workbenchCopy.tabs.shortcuts.lastUsed, keys: "Ctrl+Tab" },
    { label: "Duplo clique na barra de abas", keys: "Novo script" },
  ];
}

export function formatShortDate(iso: string, nowMs = Date.now()): string {
  const ms = parseIsoMs(iso);
  if (ms === null) return "";
  const diffMin = Math.floor((nowMs - ms) / 60_000);
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "ontem";
  if (diffDays < 7) return `há ${diffDays} dias`;
  return new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}
