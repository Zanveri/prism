import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { controlClassName, Dialog } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { columnRowHeight, columnRowsShown, drawnRows, scrollAround, scrollToRow, searchColumns } from "../_lib/column-search";
import { gridViewCopy } from "../_lib/grid-view.copy";
import type { QueryColumn } from "../_lib/query.schema";
import { choiceKeyTarget } from "../_lib/tab-connection";
import type { GridColumnsView } from "../_lib/use-grid-view";

const copy = gridViewCopy.goTo;

export type GoToColumnDialogProps = {
  columns: readonly QueryColumn[];
  view: GridColumnsView;
  /** A coluna da célula ativa, em que a lista começa; nula sem célula ativa. */
  active: number | null;
  /** A coluna escolhida, já com o diálogo fechado. Quem recebe mostra a oculta, move a célula ativa e rola a grade. */
  onGo: (column: number) => void;
  onClose: () => void;
};

/**
 * O "Ir para a coluna…" (Ctrl+Shift+G, RN-GRADE-027): um campo com a lista das colunas do resultado, na ordem da grade, que começa na da célula ativa. Digitar
 * filtra pelo nome, com as que começam pelo texto antes das que só o têm no meio. O foco fica no campo: as setas escolhem, o Enter e o clique vão, e o Esc fecha.
 * A coluna oculta aparece com a marca dela. A tela é a do `Dialog`, e não a do acesso rápido: a grade pode estar na janela do resultado (RN-ABAS-017).
 */
export function GoToColumnDialog({ columns, view, active, onGo, onClose }: GoToColumnDialogProps) {
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  /** A coluna marcada na lista; nula, ou fora do filtro, vale a primeira. */
  const [picked, setPicked] = useState(active);
  const [start] = useState(() => (active === null ? 0 : scrollAround(view.all.indexOf(active))));
  const [scrollTop, setScrollTop] = useState(start);

  const listed = searchColumns(columns, view.all, search, true);
  const place = listed.length === 0 ? -1 : Math.max(0, picked === null ? 0 : listed.indexOf(picked));

  // A lista abre já rolada até a coluna ativa, antes de aparecer.
  useLayoutEffect(() => {
    if (list.current !== null) list.current.scrollTop = start;
  }, [start]);

  function scrollList(top: number) {
    setScrollTop(top);
    if (list.current !== null) list.current.scrollTop = top;
  }

  function filter(text: string) {
    // Apagado o texto, a lista volta a começar na coluna ativa; com texto, na primeira que casa.
    const empty = text.trim() === "";
    setSearch(text);
    setPicked(empty ? active : null);
    scrollList(empty ? start : 0);
  }

  function go(column: number | undefined) {
    if (column === undefined) return;
    onClose();
    onGo(column);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // O Enter e as setas de quem ainda compõe um caractere são do teclado, e não da lista.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      go(listed[place]);
      return;
    }
    const target = choiceKeyTarget(event.key, place, listed.length);
    if (target === null) return;
    event.preventDefault();
    setPicked(listed[target]);
    scrollList(scrollToRow(target, list.current?.scrollTop ?? scrollTop));
  }

  return (
    <Dialog open size="sm" title={copy.title} onClose={onClose}>
      {/* O `pt-px` é o lugar do anel do foco do campo: a área que rola do diálogo o cortaria. */}
      <div className="flex flex-col gap-2 pt-px">
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label={copy.search}
          aria-autocomplete="list"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={place < 0 ? undefined : `${listId}-${listed[place]}`}
          placeholder={copy.searchPlaceholder}
          value={search}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => filter(event.target.value)}
          onKeyDown={handleKeyDown}
          className={cn(controlClassName, "h-8 bg-background px-2.5 text-sm")}
        />

        {/* A altura é a da lista inteira: filtrar não muda o tamanho do diálogo. */}
        <div className="relative overflow-hidden rounded-md border border-border bg-background">
          {listed.length === 0 ? (
            <p role="status" className="absolute inset-x-0 top-0 flex h-7 items-center px-3 text-sm text-muted">
              {copy.noMatch}
            </p>
          ) : null}
          {/* O clique numa opção não tira o foco do campo. */}
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label={copy.list}
            onMouseDown={(event) => event.preventDefault()}
            onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
            className="overflow-y-auto"
            style={{ height: Math.min(view.all.length, columnRowsShown) * columnRowHeight }}
          >
            <div role="presentation" className="relative" style={{ height: listed.length * columnRowHeight }}>
              {drawnRows(listed.length, scrollTop, place).map((row) => {
                const column = listed[row];
                const { name, type } = columns[column];
                return (
                  <div
                    key={column}
                    id={`${listId}-${column}`}
                    role="option"
                    aria-selected={row === place}
                    aria-posinset={row + 1}
                    aria-setsize={listed.length}
                    title={`${name} · ${type}`}
                    // O mover, e não o entrar: a lista que rola pelas setas debaixo do ponteiro parado não muda a coluna marcada.
                    onPointerMove={() => setPicked(column)}
                    onClick={() => go(column)}
                    className={cn("absolute inset-x-0 flex h-7 cursor-pointer items-center gap-2 px-3 text-sm", row === place ? "bg-selected text-ink" : "text-body")}
                    style={{ top: row * columnRowHeight }}
                  >
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {view.hidden.has(column) ? <span className="flex-none rounded border border-border bg-raised px-1.5 text-[10px] text-muted">{copy.hidden}</span> : null}
                    <span className="max-w-[45%] flex-none truncate font-mono text-xs text-muted">{type}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
