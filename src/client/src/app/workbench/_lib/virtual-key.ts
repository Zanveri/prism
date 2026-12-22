import type { QueryColumn } from "./query.schema";
import type { EditTarget, VirtualTableKey } from "./record-edits.schema";
import { virtualKeyCopy } from "./virtual-key.copy";

const rememberedKeys = new Map<string, readonly string[]>();

function memoryKey(connectionId: string | null, database: string | undefined, schema: string, table: string): string | null {
  if (connectionId === null) return null;
  return `${connectionId}::${database ?? ""}::${schema}::${table}`;
}

export function rememberVirtualKey(connectionId: string | null, database: string | undefined, schema: string, table: string, columnNames: readonly string[]): void {
  const key = memoryKey(connectionId, database, schema, table);
  if (key === null) return;
  if (columnNames.length === 0) rememberedKeys.delete(key);
  else rememberedKeys.set(key, [...columnNames]);
}

export function recallVirtualKey(connectionId: string | null, database: string | undefined, schema: string, table: string): readonly string[] | null {
  const key = memoryKey(connectionId, database, schema, table);
  if (key === null) return null;
  return rememberedKeys.get(key) ?? null;
}

export function forgetAllVirtualKeys(): void {
  rememberedKeys.clear();
}

/** Retorna o índice da tabela que está bloqueada apenas por falta de chave real e aceita chave virtual, ou nulo. */
export function virtualKeyNeededFor(target: EditTarget | null, column?: number): number | null {
  if (target === null) return null;
  if (column !== undefined) {
    const tableIndex = target.tables.length === 1 ? 0 : (target.columns[column]?.table ?? null);
    if (tableIndex === null) return null;
    const table = target.tables[tableIndex];
    return table !== undefined && !table.editable && (table.virtualKeyCandidates?.length ?? 0) > 0 ? tableIndex : null;
  }
  const index = target.tables.findIndex((table) => !table.editable && (table.virtualKeyCandidates?.length ?? 0) > 0);
  return index >= 0 ? index : null;
}

/** Retorna o índice da primeira tabela que usa chave virtual ou pode configurar uma chave virtual. */
export function virtualKeyConfigurableTable(target: EditTarget | null): number | null {
  if (target === null) return null;
  const active = target.tables.findIndex((table) => table.virtualKey === true);
  if (active >= 0) return active;
  return virtualKeyNeededFor(target);
}

/** Resolve chaves virtuais lembradas na sessão para as tabelas sem chave real deste alvo. */
export function rememberedVirtualKeysFor(target: EditTarget, connectionId: string | null, database: string | undefined): VirtualTableKey[] | null {
  const keys: VirtualTableKey[] = [];
  for (let tableIndex = 0; tableIndex < target.tables.length; tableIndex++) {
    const table = target.tables[tableIndex];
    if (table.editable || (table.virtualKeyCandidates?.length ?? 0) === 0) continue;
    const remembered = recallVirtualKey(connectionId, database, table.schema, table.name);
    if (remembered === null || remembered.length === 0) continue;
    const candidateByName = new Map<string, number>();
    for (const colIndex of table.virtualKeyCandidates ?? []) {
      const base = target.columns[colIndex]?.baseColumn;
      if (base != null && !candidateByName.has(base)) candidateByName.set(base, colIndex);
    }
    const matched = remembered.map((name) => candidateByName.get(name)).filter((position): position is number => position !== undefined);
    if (matched.length === remembered.length) {
      keys.push({ table: tableIndex, columns: matched });
    }
  }
  return keys.length > 0 ? keys : null;
}

/** Para cada coluna do resultado, devolve a dica de chave virtual (`Unique key: VIRTUAL PRIMARY KEY ...`) quando ela faz parte da chave virtual ativa; nulo nas demais. */
export function virtualKeyHeadersOf(target: EditTarget | null, columns: readonly QueryColumn[]): readonly (string | null)[] | null {
  if (target === null || !target.tables.some((table) => table.virtualKey === true)) return null;
  const hints: (string | null)[] = Array.from({ length: columns.length }, () => null);
  for (const table of target.tables) {
    if (table.virtualKey !== true || table.key.length === 0) continue;
    const names = table.key.map((colIndex) => target.columns[colIndex]?.baseColumn ?? columns[colIndex]?.name ?? "");
    const tooltip = virtualKeyCopy.headerTooltip(names);
    for (const colIndex of table.key) {
      if (colIndex >= 0 && colIndex < hints.length) hints[colIndex] = tooltip;
    }
  }
  return hints;
}
