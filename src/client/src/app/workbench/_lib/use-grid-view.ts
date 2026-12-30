import { useCallback, useEffect, useMemo, useState } from "react";

import { isReordered } from "./grid-column-order";
import { columnsViewFor, hiddenNow, isNullColumn, reorderShown, shownOrder, withColumnsView, withShownColumns, type ColumnsView } from "./grid-view";
import type { QueryColumn, QueryRow } from "./query.schema";
import { recall, remember } from "./tab-memory";

/** As colunas da grade (RN-GRADE-024 a 027): o que está à vista, o que está oculto e o que a pessoa faz com elas. As funções têm identidade estável. */
export type GridColumnsView = {
  /** As colunas à vista, na ordem da grade (a posição no resultado de cada uma). */
  shown: readonly number[];
  /** Todas as colunas, na ordem da grade, também as ocultas: a ordem da lista do "Escolher colunas…" e do "Ir para a coluna…". */
  all: readonly number[];
  hidden: ReadonlySet<number>;
  /** A pessoa arrastou alguma coluna: a barra tem o "Restaurar ordem das colunas". */
  reordered: boolean;
  /** As colunas à vista em que todas as linhas carregadas são nulas (RN-GRADE-026); contadas na hora em que se pergunta. */
  emptyColumns: () => number[];
  /** Arrastar o nome de uma coluna: a ordem nova das que estão à vista. */
  reorder: (shown: readonly number[]) => void;
  resetOrder: () => void;
  /** Só estas colunas à vista. Vazio não muda nada: ao menos uma fica. */
  showOnly: (columns: Iterable<number>) => void;
  hide: (columns: Iterable<number>) => void;
  show: (columns: Iterable<number>) => void;
  showAll: () => void;
  /** Oculta as vazias, que voltam sozinhas quando chega um valor nelas. */
  hideEmpty: () => void;
};

type Params = {
  tabId: string;
  /** As colunas do resultado na tela; nulas sem linhas. */
  columns: readonly QueryColumn[] | null;
  /** As linhas lidas (a lista cresce no lugar com o "Carregar mais"). */
  rows: readonly QueryRow[];
  /** As colunas com um valor que ainda não está nas linhas lidas: as células alteradas, as linhas novas e a coluna inteira pendente com um valor. */
  withValue: ReadonlySet<number>;
};

const noColumns: ColumnsView = Object.freeze({ key: "", order: Object.freeze([]), hidden: Object.freeze([]), emptied: Object.freeze([]) });

/**
 * As escolhas das colunas da aba, para os últimos resultados dela, lembradas enquanto a aba existe (`tab-memory.ts`): executar de novo com as mesmas colunas,
 * filtrar, ordenar, carregar mais, trocar de vista e de aba de resultado do script as mantêm (RN-GRADE-025).
 */
export function useGridView({ tabId, columns, rows, withValue }: Params): GridColumnsView {
  const [views, setViews] = useState<readonly ColumnsView[]>(() => recall(tabId, "gridColumns") ?? []);
  useEffect(() => remember(tabId, "gridColumns", views), [tabId, views]);

  const view = useMemo(() => (columns === null ? noColumns : columnsViewFor(views, columns)), [views, columns]);
  const count = rows.length;
  const hidden = useMemo(() => {
    // Sem linhas (um filtro que não traz nada), as vazias continuam ocultas: só um valor as devolve.
    const empty = (column: number) => !withValue.has(column) && (count === 0 || isNullColumn(rows, column));
    return hiddenNow(view, empty);
    // `count`: a lista das linhas lidas é a mesma, e cresce no lugar.
  }, [view, rows, count, withValue]);
  const shown = useMemo(() => shownOrder(view, hidden), [view, hidden]);

  const change = useCallback(
    (next: (held: ColumnsView) => ColumnsView) => {
      if (columns !== null) setViews((held) => withColumnsView(held, next(columnsViewFor(held, columns))));
    },
    [columns],
  );
  const showOnly = useCallback(
    (chosen: Iterable<number>) => {
      const only = new Set(chosen);
      if (only.size > 0) change((held) => withShownColumns(held, only, hidden));
    },
    [change, hidden],
  );

  return useMemo<GridColumnsView>(() => {
    const emptyColumns = () => (count === 0 ? [] : shown.filter((column) => !withValue.has(column) && isNullColumn(rows, column)));
    return {
      shown,
      all: view.order,
      hidden,
      reordered: isReordered(view.order),
      emptyColumns,
      reorder: (next) => change((held) => ({ ...held, order: reorderShown(held.order, next) })),
      resetOrder: () => change((held) => ({ ...held, order: [...held.order].sort((left, right) => left - right) })),
      showOnly,
      hide: (gone) => {
        const removed = new Set(gone);
        const left = shown.filter((column) => !removed.has(column));
        // As que já estavam ocultas por estarem vazias continuam podendo voltar sozinhas.
        if (left.length > 0) change((held) => ({ ...held, hidden: held.order.filter((column) => held.hidden.includes(column) || removed.has(column)) }));
      },
      show: (back) => {
        const returned = new Set(back);
        change((held) => ({ ...held, hidden: held.hidden.filter((column) => !returned.has(column)), emptied: held.emptied.filter((column) => !returned.has(column)) }));
      },
      showAll: () => change((held) => ({ ...held, hidden: [], emptied: [] })),
      hideEmpty: () => {
        const empty = emptyColumns();
        const emptied = empty.length === shown.length ? empty.slice(1) : empty;
        if (emptied.length > 0) change((held) => ({ ...held, emptied: [...new Set([...held.emptied, ...emptied])] }));
      },
    };
  }, [shown, view.order, hidden, count, rows, withValue, change, showOnly]);
}
