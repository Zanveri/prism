import type { Engine } from "@/components/ui/engine-tag";

import { columnsKey } from "./grid-columns";
import { selectedRows, type GridLayout, type GridSelection } from "./grid-selection";
import type { QueryColumn } from "./query.schema";
import { quoteIdentifier } from "./table-sql";

/**
 * Ordem visual das colunas na grade de resultados (arrastar cabeçalhos para os lados).
 *
 * `order[visualIndex] = dataIndex`: mantém intactos os índices reais dos dados (`row[dataIndex]`,
 * seleções, pendências de edição, larguras por coluna e metadados da API) enquanto permite
 * reposicionar qualquer coluna (ou grupo de colunas selecionadas) na grade.
 */
export type ColumnOrdering = { key: string; order: readonly number[] };

export const noOrdering: ColumnOrdering = Object.freeze({ key: "", order: Object.freeze([]) });

/** Ordem padrão `[0, 1, ..., count - 1]`. */
export function identityOrder(count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, index) => index);
}

/** Verifica se `order` é uma permutação válida de `0..count-1`. */
export function isValidOrder(order: readonly number[], count: number): boolean {
  if (order.length !== count) return false;
  const seen = new Set<number>();
  for (const index of order) {
    if (!Number.isInteger(index) || index < 0 || index >= count || seen.has(index)) return false;
    seen.add(index);
  }
  return true;
}

/** Retorna verdadeiro quando alguma coluna foi movida para fora da posição original. */
export function isReordered(order: readonly number[]): boolean {
  for (let i = 0; i < order.length; i += 1) {
    if (order[i] !== i) return true;
  }
  return false;
}

/** Mantém a ordem escolhida enquanto as colunas forem as mesmas; com outras colunas, volta ao padrão. */
export function orderingFor(ordering: ColumnOrdering, columns: readonly QueryColumn[]): ColumnOrdering {
  const key = columnsKey(columns);
  if (ordering.key === key && isValidOrder(ordering.order, columns.length)) return ordering;
  return { key, order: identityOrder(columns.length) };
}

/** Posição visual atual de um índice de coluna de dados (`-1` se inexistente). */
export function visualIndexOf(order: readonly number[], dataIndex: number): number {
  return order.indexOf(dataIndex);
}

/**
 * Move uma ou mais colunas (`draggedDataIndexes`, em qualquer ordem) para o slot visual `targetSlot`
 * (`0 .. order.length`, sendo `0` antes da primeira coluna e `order.length` depois da última).
 * Mantém a ordem visual relativa entre as colunas arrastadas. Retorna o mesmo array se nada mudar.
 */
export function moveColumns(order: readonly number[], draggedDataIndexes: readonly number[], targetSlot: number): readonly number[] {
  if (order.length <= 1 || draggedDataIndexes.length === 0) return order;
  const draggedSet = new Set(draggedDataIndexes.filter((index) => index >= 0 && index < order.length));
  if (draggedSet.size === 0 || draggedSet.size === order.length) return order;

  const clampedSlot = Math.max(0, Math.min(order.length, targetSlot));
  const moving = order.filter((dataIndex) => draggedSet.has(dataIndex));
  const remaining: number[] = [];
  let insertAt = 0;

  for (let visual = 0; visual < order.length; visual += 1) {
    const dataIndex = order[visual];
    if (visual < clampedSlot && !draggedSet.has(dataIndex)) insertAt += 1;
    if (!draggedSet.has(dataIndex)) remaining.push(dataIndex);
  }

  const next = [...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)];
  const unchanged = next.every((value, idx) => value === order[idx]);
  return unchanged ? order : next;
}

/**
 * Calcula o slot visual de destino (`0 .. widths.length`) a partir da coordenada X no conteúdo da grade
 * (já descontada a margem do número da linha e somada a rolagem horizontal).
 */
export function dropSlotAtX(contentX: number, starts: readonly number[], widths: readonly number[]): number {
  if (widths.length === 0) return 0;
  for (let i = 0; i < widths.length; i += 1) {
    const midpoint = starts[i] + widths[i] / 2;
    if (contentX < midpoint) return i;
  }
  return widths.length;
}

/**
 * Identificador SQL seguro para arrastar colunas da grade para o editor SQL.
 * Preserva nomes simples (ex.: `ID`, `PlcAddress`, `PlcID`, `ped_nroped`) sem aspas desnecessárias,
 * e põe o delimitador do banco (aspas duplas, ou crases no MySQL e no MariaDB) nos que têm espaço ou caractere especial.
 */
const simpleSqlIdentifier = /^[A-Za-z_][A-Za-z0-9_$]*$/;

export function formatDraggedColumnName(name: string, engine: Engine | undefined): string {
  return simpleSqlIdentifier.test(name) ? name : quoteIdentifier(name, engine);
}

/** Junta os nomes das colunas selecionadas separados por vírgula e espaço (`col1, col2, col3`), na ordem visual. */
export function formatDraggedColumns(columns: readonly Pick<QueryColumn, "name">[], engine: Engine | undefined, dataIndexes: readonly number[], order?: readonly number[]): string {
  const unique = [...new Set(dataIndexes.filter((index) => index >= 0 && index < columns.length))];
  if (unique.length === 0) return "";
  if (order !== undefined && order.length === columns.length) {
    unique.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  return unique.map((index) => formatDraggedColumnName(columns[index].name, engine)).join(", ");
}

/**
 * Decide quais colunas são arrastadas ao pressionar o cabeçalho `pressedColumn`:
 * - Se há múltiplas colunas inteiras selecionadas contendo `pressedColumn`, arrasta todas elas.
 * - Se a grade inteira está selecionada (clique em `#` ou Ctrl+A), arrasta TODAS as colunas da grade.
 * - Caso contrário, arrasta apenas `pressedColumn`.
 */
export function draggedColumnsForHeader(
  selection: GridSelection,
  layout: GridLayout,
  pressedColumn: number,
): { dragged: readonly number[]; multi: boolean } {
  if (selection.shape.kind === "columns" && selection.shape.columns.length > 1 && selection.shape.columns.includes(pressedColumn)) {
    return { dragged: selection.shape.columns, multi: true };
  }

  const totalRows = layout.read + layout.added.length;
  if (selection.shape.kind === "rows" && totalRows > 0 && layout.columns > 1 && selectedRows(selection, layout).length === totalRows) {
    return { dragged: identityOrder(layout.columns), multi: true };
  }

  return { dragged: [pressedColumn], multi: false };
}
