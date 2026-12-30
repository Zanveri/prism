import { useId, useRef, useState } from "react";

import { Button, controlClassName, Dialog } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { columnRowHeight, columnRowsShown, drawnRows, searchColumns } from "../_lib/column-search";
import { gridViewCopy } from "../_lib/grid-view.copy";
import type { QueryColumn } from "../_lib/query.schema";
import type { GridColumnsView } from "../_lib/use-grid-view";

const copy = gridViewCopy.choose;

export type ChooseColumnsDialogProps = { columns: readonly QueryColumn[]; view: GridColumnsView; onClose: () => void };

/**
 * O "Escolher colunas…" (RN-GRADE-025): todas as colunas do resultado, na ordem da grade, com a caixa de marcar, o nome e o tipo, e um campo que filtra a lista
 * pelo nome. "Marcar todas" e "Desmarcar todas" agem nas que a lista mostra, também nas que estão abaixo da rolagem. "Aplicar" mostra as marcadas e oculta as
 * outras; sem nenhuma marcada ele não vale, com o motivo ao lado.
 */
export function ChooseColumnsDialog({ columns, view, onClose }: ChooseColumnsDialogProps) {
  const [search, setSearch] = useState("");
  // Só o que a pessoa mudou aqui: a coluna vazia que volta sozinha com o diálogo aberto (RN-GRADE-026) aparece marcada, e o "Aplicar" não a oculta.
  const [changed, setChanged] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  const [scrollTop, setScrollTop] = useState(0);
  // A caixa com o foco continua desenhada quando a lista rola para longe dela: sem isto, o foco cairia no corpo da página, e o Esc não fecharia o diálogo.
  const [focused, setFocused] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const shown = new Set(view.shown);
  const isMarked = (column: number) => changed.get(column) ?? shown.has(column);
  const marked = view.all.filter(isMarked);
  const listed = searchColumns(columns, view.all, search, false);

  const mark = (targets: readonly number[], on: boolean) => setChanged((held) => new Map([...held, ...targets.map((column) => [column, on] as const)]));

  function filter(text: string) {
    setSearch(text);
    setScrollTop(0);
    if (list.current !== null) list.current.scrollTop = 0;
  }

  function apply() {
    if (marked.length === 0) return;
    view.showOnly(marked);
    onClose();
  }

  return (
    <Dialog
      open
      size="md"
      title={copy.title}
      description={copy.description}
      onClose={onClose}
      footer={
        <>
          <span id={`${id}-status`} className="min-w-0 flex-1 self-center text-xs text-muted" role="status">
            {marked.length === 0 ? `${copy.marked(0, view.all.length)} ${gridViewCopy.reasons.lastColumn}` : copy.marked(marked.length, view.all.length)}
          </span>
          <Button type="button" variant="secondary" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button type="button" onClick={apply} disabled={marked.length === 0} title={marked.length === 0 ? gridViewCopy.reasons.lastColumn : undefined} aria-describedby={`${id}-status`}>
            {copy.apply}
          </Button>
        </>
      }
    >
      {/* O `pt-px` é o lugar do anel do foco do campo: a área que rola do diálogo o cortaria. */}
      <div className="flex flex-col gap-2 pt-px">
        <div className="flex items-center gap-2">
          <input
            // O foco entra no filtro: digitar já encurta a lista.
            autoFocus
            type="search"
            value={search}
            onChange={(event) => filter(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                apply();
              }
            }}
            aria-label={copy.search}
            aria-controls={`${id}-list`}
            placeholder={copy.searchPlaceholder}
            spellCheck={false}
            autoComplete="off"
            className={cn(controlClassName, "h-8 min-w-0 flex-1 bg-background px-2.5 text-sm")}
          />
          <Button type="button" variant="secondary" size="compact" className="h-8 px-2.5 text-xs" disabled={listed.length === 0} onClick={() => mark(listed, true)}>
            {copy.selectAll}
          </Button>
          <Button type="button" variant="secondary" size="compact" className="h-8 px-2.5 text-xs" disabled={listed.length === 0} onClick={() => mark(listed, false)}>
            {copy.selectNone}
          </Button>
        </div>

        <div className="overflow-hidden rounded-md border border-border bg-background">
          {/* A altura é a da lista inteira: filtrar não muda o tamanho do diálogo. */}
          <div ref={list} onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)} className="overflow-y-auto" style={{ height: Math.min(view.all.length, columnRowsShown) * columnRowHeight }}>
            {listed.length === 0 ? <p className="flex h-7 items-center px-3 text-sm text-muted">{copy.noMatch}</p> : null}
            <ul id={`${id}-list`} aria-label={copy.list} className="relative" style={{ height: listed.length * columnRowHeight }}>
              {drawnRows(listed.length, scrollTop, focused === null ? -1 : listed.indexOf(focused)).map((place) => {
                const column = listed[place];
                const { name, type } = columns[column];
                return (
                  <li key={column} aria-posinset={place + 1} aria-setsize={listed.length} className="absolute inset-x-0" style={{ top: place * columnRowHeight }}>
                    <label title={`${name} · ${type}`} className="flex h-7 cursor-pointer items-center gap-2 px-3 text-sm hover:bg-selected">
                      <input
                        type="checkbox"
                        checked={isMarked(column)}
                        onChange={(event) => mark([column], event.target.checked)}
                        onFocus={() => setFocused(column)}
                        onBlur={() => setFocused(null)}
                        className="size-3.5 flex-none accent-accent"
                      />
                      <span className="min-w-0 flex-1 truncate text-ink">{name}</span>
                      <span className="max-w-[45%] flex-none truncate font-mono text-xs text-muted">{type}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
