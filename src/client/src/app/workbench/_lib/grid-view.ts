import { columnsKey } from "./grid-columns";
import { identityOrder, isReordered, isValidOrder } from "./grid-column-order";
import type { QueryColumn, QueryRow } from "./query.schema";

/*
 * O que a grade mostra das colunas do resultado (RN-GRADE-024 a 026), em funções puras: a ordem em que a pessoa as arrastou e as que ela ocultou. A posição de
 * uma coluna é sempre a dela no resultado; a ordem e o oculto são só o que se desenha. Quem guarda o estado é `use-grid-view.ts`.
 */

/**
 * As escolhas da pessoa para uma lista de colunas (`key`, `columnsKey`): a ordem de todas, também das ocultas (`order[lugar] = coluna`), as que ela ocultou
 * (`hidden`) e as que "Ocultar as colunas vazias" tirou (`emptied`), que voltam sozinhas quando chega um valor nelas (RN-GRADE-026).
 */
export type ColumnsView = { key: string; order: readonly number[]; hidden: readonly number[]; emptied: readonly number[] };

/** Quantos resultados de colunas diferentes a aba lembra: trocar de aba de resultado do script e voltar não perde as escolhas. */
export const viewsKept = 20;

/** As escolhas para estas colunas, ou todas à vista, na ordem do resultado. O mesmo objeto enquanto nada muda. */
export function columnsViewFor(views: readonly ColumnsView[], columns: readonly QueryColumn[]): ColumnsView {
  const key = columnsKey(columns);
  const held = views.find((view) => view.key === key && isValidOrder(view.order, columns.length));
  return held ?? { key, order: identityOrder(columns.length), hidden: [], emptied: [] };
}

/** As escolhas com a mudada na frente, até `viewsKept`. A que voltou ao padrão não precisa ser lembrada. */
export function withColumnsView(views: readonly ColumnsView[], view: ColumnsView): readonly ColumnsView[] {
  const others = views.filter((held) => held.key !== view.key);
  const untouched = view.hidden.length === 0 && view.emptied.length === 0 && !isReordered(view.order);
  return untouched ? others : [view, ...others].slice(0, viewsKept);
}

/**
 * As colunas ocultas agora: as que a pessoa ocultou e, das tiradas por estarem vazias, as que continuam vazias. Nunca todas: quando a que tinha voltado fica
 * vazia de novo e a pessoa já ocultou o resto, a primeira da grade volta, e não conta como oculta.
 */
export function hiddenNow(view: ColumnsView, stillEmpty: (column: number) => boolean): ReadonlySet<number> {
  const hidden = new Set([...view.hidden, ...view.emptied.filter(stillEmpty)]);
  if (view.order.length > 0 && hidden.size >= view.order.length) hidden.delete(view.order[0]);
  return hidden;
}

/** As colunas à vista, na ordem da grade. Nunca nenhuma: com todas ocultas, a primeira. */
export function shownOrder(view: ColumnsView, hidden: ReadonlySet<number>): readonly number[] {
  if (hidden.size === 0) return view.order;
  const shown = view.order.filter((column) => !hidden.has(column));
  return shown.length > 0 ? shown : view.order.slice(0, 1);
}

/** A ordem de todas as colunas depois de arrastar as que estão à vista: cada oculta fica no lugar em que estava, e as outras preenchem os lugares delas. */
export function reorderShown(order: readonly number[], shown: readonly number[]): readonly number[] {
  const moved = new Set(shown);
  let next = 0;
  return order.map((column) => (moved.has(column) ? shown[next++] : column));
}

/**
 * As escolhas com só estas colunas à vista (o "Aplicar" do diálogo). `hidden`: as ocultas de agora (`hiddenNow`). A que já estava oculta por estar vazia e
 * continua desmarcada não passa a ser uma ocultada pela pessoa: ela ainda volta sozinha quando chega um valor (RN-GRADE-026).
 */
export function withShownColumns(view: ColumnsView, shown: ReadonlySet<number>, hidden: ReadonlySet<number>): ColumnsView {
  const chosen = new Set(view.hidden);
  return {
    ...view,
    hidden: view.order.filter((column) => !shown.has(column) && (chosen.has(column) || !hidden.has(column))),
    emptied: view.emptied.filter((column) => !shown.has(column) && hidden.has(column)),
  };
}

const nullUntil = new WeakMap<readonly QueryRow[], Map<number, number>>();

/**
 * A coluna é nula em todas estas linhas (RN-GRADE-026)? O texto vazio é um valor. Até onde cada coluna já foi conferida fica guardado pela lista de linhas:
 * a cada página do "Carregar mais", que cresce a mesma lista, só as linhas novas são lidas.
 */
export function isNullColumn(rows: readonly QueryRow[], column: number): boolean {
  let checked = nullUntil.get(rows);
  if (checked === undefined) nullUntil.set(rows, (checked = new Map()));
  let row = checked.get(column) ?? 0;
  while (row < rows.length && (rows[row][column] ?? null) === null) row += 1;
  checked.set(column, row);
  return row >= rows.length;
}
