import { movementOf, type GridCell } from "./grid-cursor";
import { activeCell, extend, indexOfRow, positionOf, refAt, rowAtIndex, select, selectedRows, selectionSize, shownColumns, type GridLayout, type GridSelection, type RowRef, type SelectionShape } from "./grid-selection";

/*
 * A visão de registro (RN-GRADE-031), sem React e sem DOM: quais linhas ela mostra e para onde vai cada tecla. Quem a desenha é `record-view.tsx`; a célula ativa
 * e a seleção são as da grade (`grid-selection.ts`), e nada aqui passa pelas linhas e pelas colunas ocultas (RN-GRADE-024).
 */

/** Quantas linhas aparecem lado a lado, no máximo. */
export const recordsSideBySide = 20;

/** As linhas que a pessoa escolheu: as primeiras, até `recordsSideBySide`, e quantas são ao todo. */
export type ChosenRecords = { rows: readonly RowRef[]; total: number };

/**
 * O que a visão mostra: as linhas, pela identidade (o "Carregar mais" empurra as novas), e quantas foram escolhidas (mais que as linhas daqui: há o aviso).
 * `away` é a linha da célula ativa que já estava fora das primeiras quando elas foram escolhidas (as 300 linhas do Shift, com a ativa na última),
 * e `from`, a escolha de várias linhas de que isto saiu: é por ela que se sabe se a célula ativa só andou ou se a pessoa escolheu de novo.
 */
export type Records = ChosenRecords & { away: RowRef | null; from: SelectionShape | null };

/** Nenhuma linha escolhida: a visão fica na da célula ativa. */
export const nothingChosen: ChosenRecords = { rows: [], total: 0 };

/**
 * As linhas de um retângulo ou das linhas inteiras escolhidas. As colunas inteiras não escolhem linha nenhuma: a visão continua na da célula ativa. Custa o
 * tamanho da seleção: quem chama guarda a conta enquanto a forma e a grade são as mesmas.
 */
export function chosenRecords(shape: SelectionShape, layout: GridLayout): ChosenRecords {
  if (shape.kind === "cell" || shape.kind === "columns") return nothingChosen;
  const rows = selectedRows({ active: null, anchor: null, shape }, layout);
  return { rows: rows.slice(0, recordsSideBySide).flatMap((row) => refAt(layout, row) ?? []), total: rows.length };
}

const sameRow = (left: RowRef, right: RowRef): boolean => (left.kind === "read" ? right.kind === "read" && left.row === right.row : right.kind === "new" && left.id === right.id);
const includesRow = (rows: readonly RowRef[], row: RowRef): boolean => rows.some((one) => sameRow(one, row));

/** A posição na grade da linha, quando está à vista. */
function shownPosition(layout: GridLayout, ref: RowRef): number | null {
  const row = positionOf(layout, ref);
  return row === null || indexOfRow(layout, row) === null ? null : row;
}

/** As posições na grade, agora, das linhas que a visão mostra: a que foi ocultada ou saiu da grade não aparece. */
export function recordPositions(records: ChosenRecords, layout: GridLayout): number[] {
  return records.rows.flatMap((ref) => shownPosition(layout, ref) ?? []);
}

/**
 * As linhas que a visão mostra agora, a partir das que ela mostrava (`held`, nulo ao abrir). O MESMO objeto enquanto nada muda.
 *
 * - Com mais de uma linha escolhida, as escolhidas, até 20; senão, a da célula ativa; sem célula ativa, a primeira à vista; sem linhas, nenhuma.
 * - As que estão lado a lado continuam enquanto a célula ativa e a escolha são de linhas delas: clicar num valor, ou andar para um campo de fora do retângulo,
 *   muda a seleção e não desfaz a comparação.
 * - A célula ativa que vai a uma linha que não está ali (a próxima achada da busca) leva a visão a ela; uma escolha nova volta a mostrar as escolhidas.
 * - O campo de edição (`editorRow`, a linha dele) que abre numa linha que não está ali também a traz: aberto sem aparecer, ele prenderia o teclado.
 */
export function recordsShown(held: Records | null, chosen: ChosenRecords, selection: GridSelection, layout: GridLayout, editorRow: number | null = null): Records {
  const shown = recordsOf(held, chosen, selection, layout);
  const edited = editorRow === null ? null : refAt(layout, editorRow);
  return edited === null || includesRow(shown.rows, edited) ? shown : keep(held, { rows: [edited], total: 1, away: null, from: selection.shape });
}

function recordsOf(held: Records | null, chosen: ChosenRecords, selection: GridSelection, layout: GridLayout): Records {
  const active = activeCell(selection, layout) === null ? null : selection.active!.row;

  if (held !== null && active !== null && includesRow(held.rows, active) && recordPositions(held, layout).length > 1 && chosen.total <= held.rows.length && chosen.rows.every((row) => includesRow(held.rows, row))) return held;

  if (chosen.total > 1) {
    const away = active === null || includesRow(chosen.rows, active) ? null : active;
    if (away === null || held?.from !== selection.shape || (held.away !== null && sameRow(held.away, away))) return keep(held, { ...chosen, away, from: selection.shape });
  }

  const first = rowAtIndex(layout, 0);
  const only = active ?? chosen.rows[0] ?? (first === null ? null : refAt(layout, first));
  const from = chosen.total > 1 ? selection.shape : null;
  return keep(held, only === null ? { ...nothingChosen, away: null, from } : { rows: [only], total: 1, away: null, from });
}

function keep(held: Records | null, next: Records): Records {
  if (held === null || held.from !== next.from || held.total !== next.total || held.rows.length !== next.rows.length) return next;
  const sameAway = held.away === null || next.away === null ? held.away === next.away : sameRow(held.away, next.away);
  return sameAway && held.rows.every((row, index) => sameRow(row, next.rows[index])) ? held : next;
}

/** A linha de que a faixa fala, e de onde os botões andam: a da célula ativa, ou a primeira das mostradas quando a ativa não está entre elas. */
export function currentRecord(rows: readonly number[], active: GridCell | null): number | null {
  return active !== null && rows.includes(active.row) ? active.row : (rows[0] ?? null);
}

/** A linha anterior (`-1`) ou a próxima (`1`): entre as que estão lado a lado ou, com uma só, a vizinha à vista na grade. Nula na ponta. */
export function neighborRecord(rows: readonly number[], row: number, direction: 1 | -1, layout: GridLayout): number | null {
  if (rows.length > 1) {
    const at = rows.indexOf(row);
    return at < 0 ? null : (rows[at + direction] ?? null);
  }
  const place = indexOfRow(layout, row);
  return place === null ? null : rowAtIndex(layout, place + direction);
}

/**
 * A tecla de movimento da visão: as da grade (`movementOf`), menos o Shift com as setas para os lados, que não escolhe nada aqui: `extend` é o Shift com as que
 * andam entre os campos.
 */
export function recordMovement(event: Parameters<typeof movementOf>[0]): { key: string; extend: boolean } | null {
  const movement = movementOf(event);
  if (movement === null) return null;
  if (movement.extend && (movement.key === "ArrowLeft" || movement.key === "ArrowRight")) return null;
  return { key: movement.key, extend: movement.extend };
}

/**
 * O campo a uma altura deste (PageDown, `1`; PageUp, `-1`): o último que cabe inteiro na área à vista junto com ele, e ao menos o seguinte. Os campos têm alturas
 * diferentes (`sizeOf`): o de várias linhas conta pelo que ocupa.
 */
export function pageField(at: number, direction: 1 | -1, { count, height, sizeOf }: { count: number; height: number; sizeOf: (field: number) => number }): number {
  let place = at;
  let used = sizeOf(at);
  for (let next = at + direction; next >= 0 && next < count; next += direction) {
    used += sizeOf(next);
    if (used > height && place !== at) break;
    place = next;
  }
  return place;
}

/**
 * A célula depois de uma tecla de movimento. As setas para cima e para baixo, Home, End, PageUp e PageDown (`page`, os lugares de `pageField`) andam entre os
 * campos à vista, na ordem da grade; as para os lados, entre as linhas, e todas param na ponta. Sem célula ativa, ou com ela numa linha que não está à mostra, a
 * primeira tecla só a põe na primeira linha. Nula sem linhas ou sem campos.
 */
export function moveInRecords(active: GridCell | null, key: string, { rows, layout, page }: { rows: readonly number[]; layout: GridLayout; page: (at: number, direction: 1 | -1) => number }): GridCell | null {
  const fields = shownColumns(layout);
  if (rows.length === 0 || fields.length === 0) return null;
  if (active === null || !rows.includes(active.row)) return { row: rows[0], column: active?.column ?? fields[0] };

  const at = fields.indexOf(active.column);
  const field = (place: number): GridCell => ({ row: active.row, column: fields[Math.min(Math.max(place, 0), fields.length - 1)] });
  switch (key) {
    case "ArrowUp":
      return field(at - 1);
    case "ArrowDown":
      return field(at + 1);
    case "ArrowLeft":
    case "ArrowRight":
      return { row: neighborRecord(rows, active.row, key === "ArrowLeft" ? -1 : 1, layout) ?? active.row, column: active.column };
    case "PageUp":
      return field(page(at, -1));
    case "PageDown":
      return field(page(at, 1));
    case "Home":
      return field(0);
    default:
      return field(fields.length - 1);
  }
}

/**
 * Shift com as teclas que andam entre os campos: vários campos da mesma linha, da célula em que a escolha começou até esta. A escolha que não é de campos de uma
 * linha só (as linhas ou as colunas inteiras, o retângulo de várias linhas) recomeça na célula ativa.
 */
export function extendInRecords(selection: GridSelection, cell: GridCell, layout: GridLayout): GridSelection {
  const active = activeCell(selection, layout);
  if (active === null || active.row !== cell.row) return select(selection, cell, layout);
  const { kind } = selection.shape;
  const growing = kind === "cell" || (kind === "cells" && selectionSize(selection, layout).rows === 1);
  return extend(growing ? selection : select(selection, active, layout), cell, layout);
}
