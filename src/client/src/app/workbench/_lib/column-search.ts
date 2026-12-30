import { fold, foldLabel } from "./navigator-search";
import type { QueryColumn } from "./query.schema";

/*
 * As listas de colunas do "Escolher colunas…" (RN-GRADE-025) e do "Ir para a coluna…" (RN-GRADE-027): quais aparecem para o texto do campo, e quais linhas a
 * lista desenha. Um resultado pode ter milhares de colunas: a lista tem a altura de todas, e só as que estão à vista (e umas poucas em volta) viram elementos.
 */

/**
 * As colunas cujo nome tem o texto, sem diferenciar maiúsculas nem acentos, na ordem de `order` (a posição no resultado de cada uma). Com `startsFirst`, as que
 * começam pelo texto vêm antes das que só o têm no meio, cada grupo na ordem da grade. Sem texto, todas.
 */
export function searchColumns(columns: readonly QueryColumn[], order: readonly number[], text: string, startsFirst: boolean): number[] {
  const wanted = fold(text.trim());
  if (wanted === "") return [...order];

  const starting: number[] = [];
  const inside: number[] = [];
  for (const column of order) {
    const at = foldLabel(columns[column].name).indexOf(wanted);
    if (at >= 0) (at === 0 && startsFirst ? starting : inside).push(column);
  }
  return [...starting, ...inside];
}

/** A altura de uma linha da lista, em pixels (a classe `h-7`), e quantas cabem à vista. */
export const columnRowHeight = 28;
export const columnRowsShown = 11;

/** Quantas linhas a mais se desenham de cada lado: a rolagem não mostra um vazio, e o Tab acha a caixa seguinte. */
const around = 8;

/** Os lugares da lista que se desenham, com ela rolada até `scrollTop`; `keep` (a linha com o foco ou a marcada) entra também fora da vista. */
export function drawnRows(count: number, scrollTop: number, keep: number): number[] {
  const top = Math.max(0, Math.min(Math.floor(scrollTop / columnRowHeight), count - columnRowsShown));
  const first = Math.max(0, top - around);
  const end = Math.min(count, top + columnRowsShown + 1 + around);
  const drawn = Array.from({ length: Math.max(0, end - first) }, (_, index) => first + index);
  if (keep < 0 || keep >= count || (keep >= first && keep < end)) return drawn;
  return keep < first ? [keep, ...drawn] : [...drawn, keep];
}

/** Até onde rolar para a linha ficar à vista, andando o mínimo; a que já está à vista não move a lista. */
export function scrollToRow(place: number, scrollTop: number): number {
  const top = place * columnRowHeight;
  const lowest = top - (columnRowsShown - 1) * columnRowHeight;
  return top < scrollTop ? top : lowest > scrollTop ? lowest : scrollTop;
}

/** A rolagem com que a lista abre: a linha no meio dela. */
export function scrollAround(place: number): number {
  return Math.max(0, (place - Math.floor(columnRowsShown / 2)) * columnRowHeight);
}
