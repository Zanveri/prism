import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";

import { defaultDataColors, type DataColorsPreferences } from "@/app/settings/_lib/data-colors";
import { defaultDataFormat, isCheckboxBooleanColumn, type DataFormatPreferences } from "@/app/settings/_lib/data-format";
import type { GridZoom } from "@/app/settings/_lib/preferences";
import type { ThemeId } from "@/app/settings/_lib/theme";
import { ArrowLeftIcon, ArrowRightIcon, Button, KeyIcon, useHost } from "@/components/ui";
import { isElement } from "@/lib/host/host";
import { cn } from "@/lib/utils/cn";

import { environmentAccent } from "../_lib/environment-accent";
import type { ColumnLink } from "../_lib/foreign-key-links";
import type { GridCell } from "../_lib/grid-cursor";
import { copiesAdvanced, copiesCell, deletesRows, filterKey, rowMarkClasses, rowShortcut, savesEdits, selectsAll, selectsRows, undoesEdits, valueViewerKey, type GridEditing } from "../_lib/grid-editing";
import { collapse, deleteKeyRows, escapeCollapses, extend, isSelected, select, shownColumns, wholeRows } from "../_lib/grid-selection";
import { gridMetrics } from "../_lib/grid-zoom";
import { multiEditCopy } from "../_lib/multi-edit.copy";
import type { QueryColumn, QueryRow } from "../_lib/query.schema";
import { chosenRecords, currentRecord, extendInRecords, moveInRecords, neighborRecord, nothingChosen, pageField, recordMovement, recordPositions, recordsShown, type Records } from "../_lib/record-view";
import { recordViewCopy as copy } from "../_lib/record-view.copy";
import { recordsCopy } from "../_lib/records.copy";
import { measureRendered, observeRenderedOffset, remeasureRendered } from "../_lib/row-measure";
import { fitsFilter } from "../_lib/table-sql";
import { virtualKeyCopy } from "../_lib/virtual-key.copy";
import { workbenchCopy } from "../_lib/workbench.copy";
import { CellEditor } from "./cell-editor";
import { foundCellClass, gridCellLook } from "./grid-cell";
import { useEditorFocus } from "./use-editor-focus";

const editCopy = recordsCopy.edit;

/** A plataforma, para os atalhos da linha (RN-EDIT-015), os mesmos da grade. */
const platform = typeof navigator === "undefined" ? "" : navigator.platform;

/** A caixa que rola: a da grade (`result-grid.tsx`), com os destaques na cor do ambiente (RN-AMB-002). */
const boxClass = `min-h-0 flex-1 overflow-auto font-sans text-sm -outline-offset-2 ${environmentAccent.focusOutline} ${environmentAccent.scrollbar}`;

/** O lugar de cada linha mostrada, o mesmo no cabeçalho e em cada campo: ao menos 240 px a 100% de zoom, e as linhas dividem o que sobra. */
const recordClass = "min-w-(--record-width) flex-1 basis-0";

/** A coluna dos nomes dos campos, presa à esquerda, com a divisória à direita dela. */
const nameClass = "sticky left-0 w-(--record-name) flex-none border-r border-border bg-raised px-3";

export type RecordViewProps = {
  columns: QueryColumn[];
  /** As linhas lidas; as desenhadas são `editing.rows`, com as novas depois delas, como na grade. */
  rows: readonly QueryRow[];
  truncated: ReadonlyMap<number, ReadonlySet<number>>;
  /** RN-EDIT-009: as colunas de cada linha nova salva que o banco preencheu. */
  generated?: ReadonlyMap<number, ReadonlySet<number>>;
  nullText?: string;
  /** RN-TABELA-007: as colunas que são chave estrangeira, e para onde levam. */
  links?: ReadonlyMap<number, ColumnLink>;
  onFollow?: (columnIndex: number, value: string) => void;
  linkable?: (value: string) => boolean;
  /** O tipo ao lado do nome do campo (`results.showColumnTypes`, RN-CONFIG-006). */
  showTypes?: boolean;
  zoom?: GridZoom;
  dataColors?: DataColorsPreferences;
  dataFormat?: DataFormatPreferences;
  themeId?: ThemeId;
  editing: GridEditing;
  onBack: () => void;
};

type RecordFieldProps = Pick<RecordViewProps, "columns" | "truncated" | "generated" | "links" | "onFollow" | "editing"> &
  Required<Pick<RecordViewProps, "nullText" | "linkable" | "showTypes" | "dataColors" | "dataFormat" | "themeId">> & {
    /** A posição da coluna no resultado, e o lugar dela na visão. */
    dataIndex: number;
    place: number;
    start: number;
    size: number;
    /** Quantas linhas foram lidas: daí em diante são as novas. */
    read: number;
    /** As linhas mostradas, pela posição na grade. */
    records: readonly number[];
    cellIdOf: (row: number, column: number) => string;
    /** Mede a altura do campo, que é a do valor mais alto dele. Identidade estável. */
    measure: (element: HTMLDivElement | null) => void;
  };

/**
 * Um campo da visão: o nome e o tipo da coluna, presos à esquerda, e o valor dela em cada linha mostrada, em até cinco linhas de texto. Memorizado: rolar não
 * redesenha os que já estavam na tela. O valor é o que a grade mostra (`gridCellLook`), à esquerda também nos números, para ficar perto do nome.
 */
const RecordField = memo(function RecordField({ dataIndex, place, start, size, read, records, cellIdOf, measure, columns, truncated, generated, nullText, links, onFollow, linkable, showTypes, dataColors, dataFormat, themeId, editing }: RecordFieldProps) {
  const column = columns[dataIndex];
  const { selection, layout, editor, active, marks } = editing;
  const editorRow = editor !== null && editor.column === dataIndex && records.includes(editor.row) ? editor.row : null;
  const whole = editing.columnPending?.get(dataIndex);
  const virtualKey = editing.columnVirtualKeys?.[dataIndex] ?? null;
  const readOnly = editing.columnReadOnly?.[dataIndex] === true;
  // Como no cabeçalho da grade: a dica diz o tipo também com ele escondido, a descrição da coluna e o motivo de ela não se editar (RN-EDIT-002).
  const about = [`${column.name} · ${column.type}`, virtualKey, editing.columnDescriptions?.[dataIndex]?.trim() || null, editing.columnHints?.[dataIndex] ?? null, whole?.hint ?? null].filter((part) => part !== null).join("\n");
  const name = [showTypes ? `${column.name} ${column.type}` : column.name, virtualKey === null ? null : virtualKeyCopy.headerMark, readOnly ? editCopy.readOnlyMark : null, whole === undefined ? null : multiEditCopy.headerMark].filter((part) => part !== null).join(", ");
  const kind = [showTypes ? column.type : null, readOnly ? editCopy.readOnlyMark : null].filter((part) => part !== null).join(" · ");
  const anyChosen = records.some((row) => isSelected(selection, layout, { row, column: dataIndex }));

  return (
    // Com o campo de edição aberto, a linha fica por cima das outras (a dica dele, RN-EDIT-017, passa por cima da de baixo) e não encolhe: o valor de cinco
    // linhas que vira um campo de uma não puxa os campos seguintes para cima.
    <div
      ref={measure}
      data-index={place}
      role="row"
      aria-rowindex={place + (records.length > 1 ? 2 : 1)}
      className={cn("absolute top-0 left-0 flex min-h-(--grid-row) w-full border-b border-border", editorRow !== null && "z-[15]")}
      style={{ transform: `translateY(${start}px)`, ...(editorRow === null ? {} : { minHeight: size }) }}
    >
      <div role="rowheader" aria-colindex={1} aria-label={name} title={about} data-colheader={dataIndex} className={cn(nameClass, "z-10 flex items-baseline gap-1.5 overflow-hidden py-1.5 font-semibold", anyChosen && "bg-selected text-ink")}>
        {whole === undefined ? null : <span aria-hidden data-column-pending className="size-[calc(6px*var(--grid-zoom))] flex-none self-center rounded-full bg-accent" />}
        {virtualKey === null ? null : <KeyIcon aria-hidden data-virtual-key className="size-[calc(12px*var(--grid-zoom))] flex-none self-center text-amber-500" />}
        <span className="max-w-full shrink-0 truncate">{column.name}</span>
        {kind === "" ? null : <span className="min-w-0 truncate text-[length:calc(11px*var(--grid-zoom))] font-normal text-subtle">{kind}</span>}
      </div>
      {records.map((row, slot) => {
        const mark = marks.get(row);
        const markClasses = rowMarkClasses(mark, false);
        const chosen = isSelected(selection, layout, { row, column: dataIndex });
        const cell = { id: cellIdOf(row, dataIndex), "data-row": row, "data-col": dataIndex, "aria-colindex": slot + 2, "aria-selected": chosen };

        if (editorRow === row && editor !== null) {
          return (
            <div key={slot} className={cn(recordClass, "relative z-30")}>
              <div role="gridcell" {...cell} className="min-h-(--grid-row)">
                <CellEditor
                  key={`${row}:${dataIndex}`}
                  typed={editor.touched === true}
                  label={editCopy.editorLabel(column.name, row < read ? editCopy.rowLabel(row + 1) : editCopy.newRowMark)}
                  draft={editor.draft}
                  hint={editor.hint ?? null}
                  number={false}
                  onDraft={editing.onDraft}
                  onCommit={editing.onCommit}
                  onCancel={editing.onCancel}
                />
              </div>
            </div>
          );
        }

        const look = gridCellLook({
          column,
          dataIndex,
          value: editing.rows[row]?.[dataIndex] ?? null,
          truncated: truncated.get(row)?.has(dataIndex) === true,
          generated: generated?.get(row)?.has(dataIndex) === true,
          nullText,
          link: links?.get(dataIndex),
          onFollow,
          linkable,
          mark,
          whole,
          markCell: markClasses.cell,
          chosen,
          dataColors,
          dataFormat,
          themeId,
        });
        const isFound = editing.found?.get(row)?.includes(dataIndex) === true;
        return (
          // A marca da linha (excluída, a que falhou) pinta a caixa, e a célula escolhida, a alterada e a achada pintam por cima, como na grade.
          <div key={slot} className={cn(recordClass, "flex border-r border-border last:border-r-0", markClasses.row)}>
            <div
              role="gridcell"
              {...cell}
              {...(isFound ? { "data-found": true } : {})}
              title={look.title}
              className={cn(
                "min-w-0 flex-1 px-3 py-1.5",
                look.className,
                "text-left",
                isFound && foundCellClass,
                chosen && (look.pending ? "bg-accent/35" : !isFound && "bg-selected"),
                active?.row === row && active.column === dataIndex && `outline-2 -outline-offset-2 ${environmentAccent.outline}`,
                markClasses.cell,
              )}
              style={isFound ? { ...look.color, backgroundColor: undefined } : look.color}
            >
              <div className="line-clamp-5 min-w-0 break-words whitespace-pre-wrap">{look.children}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
});

/** "Linha anterior" e "Próxima linha": na ponta é `aria-disabled`, e não `disabled`, para o foco não cair ao chegar nela. */
function StepButton({ blocked, onStep, children }: { blocked: boolean; onStep: () => void; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="compact"
      aria-disabled={blocked || undefined}
      onClick={() => {
        if (!blocked) onStep();
      }}
      className="h-6 gap-1.5 text-xs aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
    >
      {children}
    </Button>
  );
}

/**
 * A visão de registro (RN-GRADE-031): uma linha do resultado na vertical, um campo por coluna à vista, na ordem da grade; com mais de uma linha escolhida ao
 * abrir, elas aparecem lado a lado, até 20. É a mesma edição da grade (`GridEditing`): a célula ativa, a seleção, o campo de edição, o copiar, o menu e os atalhos.
 * Quais linhas aparecem e para onde vai cada tecla está em `_lib/record-view.ts`. As teclas que a visão não trata (F8, Ctrl+F, F3) sobem para a área do resultado.
 *
 * Os campos são uma lista virtual, com a altura de cada um medida (o valor tem até cinco linhas): um resultado de centenas de colunas desenha só o que se vê.
 */
export const RecordView = memo(function RecordView({ columns, rows: read, truncated, generated, nullText = workbenchCopy.result.null, links, onFollow, linkable = fitsFilter, showTypes = true, zoom = 100, dataColors = defaultDataColors, dataFormat = defaultDataFormat, themeId = "dark", editing, onBack }: RecordViewProps) {
  const scroll = useRef<HTMLDivElement>(null);
  const gridId = useId();
  const cellIdOf = useCallback((row: number, column: number) => `${gridId}-${row}-${column}`, [gridId]);
  const { selection, layout, active, editor } = editing;
  const fields = useMemo(() => shownColumns(layout).filter((column) => column < columns.length), [layout, columns.length]);

  // As linhas mostradas são lembradas: as que estão lado a lado continuam enquanto a célula ativa é de uma delas (`recordsShown`). O "Salvar" que tira linhas
  // muda as posições (`rowsPlace`), e as lembradas passariam a ser outras.
  const { columnsChosen = false, rowsPlace = 0 } = editing;
  const chosen = useMemo(() => (columnsChosen ? nothingChosen : chosenRecords(selection.shape, layout)), [columnsChosen, selection.shape, layout]);
  const [held, setHeld] = useState<{ records: Records | null; place: number }>({ records: null, place: rowsPlace });
  const shown = recordsShown(held.place === rowsPlace ? held.records : null, chosen, selection, layout, editor?.row ?? null);
  if (shown !== held.records || held.place !== rowsPlace) setHeld({ records: shown, place: rowsPlace });
  const records = useMemo(() => recordPositions(shown, layout), [shown, layout]);
  const several = records.length > 1;
  const current = currentRecord(records, active);
  /** A célula ativa, quando a linha dela está à mostra: as teclas que agem numa célula não agem no que não se vê. */
  const here = active !== null && records.includes(active.row) ? active : null;
  const herePlace = here === null ? -1 : fields.indexOf(here.column);

  const metrics = useMemo(() => gridMetrics(zoom), [zoom]);
  const headerHeight = several ? metrics.rowHeight : 0;
  // A área de resultado muda de página quando vai para a janela do resultado: como na grade, o virtualizador é desligado e ligado de novo para observar pela
  // janela de agora (RN-ABAS-017).
  const hostDocument = useHost().document;
  const [observedDocument, setObservedDocument] = useState(hostDocument);
  const observing = observedDocument === hostDocument;
  useLayoutEffect(() => {
    if (!observing) setObservedDocument(hostDocument);
  }, [observing, hostDocument]);
  const fieldKey = useCallback((index: number) => fields[index] ?? index, [fields]);
  // O campo da célula ativa fica na página também rolado para fora: o `aria-activedescendant` aponta para ele, e o campo de edição aberto não se desfaz.
  const withActive = useCallback((range: Range) => {
    const places = defaultRangeExtractor(range);
    return herePlace < 0 || herePlace >= range.count || places.includes(herePlace) ? places : [...places, herePlace].sort((left, right) => left - right);
  }, [herePlace]);
  // eslint-disable-next-line react-hooks/incompatible-library -- o virtualizador devolve funções que não se memorizam; nada aqui depende disso.
  const virtualizer = useVirtualizer({ enabled: observing, count: fields.length, getScrollElement: () => scroll.current, estimateSize: () => metrics.rowHeight + 1, getItemKey: fieldKey, overscan: 6, paddingStart: headerHeight, scrollPaddingStart: headerHeight, rangeExtractor: withActive, measureElement: measureRendered, observeElementOffset: observeRenderedOffset });

  // O zoom (RN-GRADE-010) muda a altura de todos os campos, também dos que rolaram para fora: as medidas de antes não valem mais.
  const measuredZoom = useRef(zoom);
  useLayoutEffect(() => {
    if (measuredZoom.current === zoom) return;
    measuredZoom.current = zoom;
    remeasureRendered(virtualizer);
  }, [zoom, virtualizer]);

  // A célula ativa fica à vista quando muda, e quando a busca vai a ela, também sem ela mudar (`revealSeq`): o virtualizador rola até o campo dela (medindo os do caminho), e o elemento, até a coluna da linha dela.
  const hereRow = here?.row ?? null;
  const hereColumn = here?.column ?? null;
  const editorOpen = editor !== null;
  const { revealSeq } = editing;
  useEffect(() => {
    if (hereRow === null || hereColumn === null || herePlace < 0) return;
    virtualizer.scrollToIndex(herePlace);
    const element = scroll.current?.ownerDocument.getElementById(cellIdOf(hereRow, hereColumn));
    element?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [hereRow, hereColumn, herePlace, editorOpen, revealSeq, virtualizer, cellIdOf]);

  const editorFocus = useEditorFocus(scroll, editorOpen);

  /** O número que o evento leva num destes atributos (`data-rowheader`, `data-colheader`), ou nulo fora deles. */
  function headerOf(target: EventTarget, kind: "rowheader" | "colheader"): number | null {
    const element = isElement(target) ? target.closest<HTMLElement>(`[data-${kind}]`) : null;
    if (element === null || scroll.current?.contains(element) !== true) return null;
    return Number(element.dataset[kind]);
  }

  /** A célula do evento, pela posição que ela leva (`data-row`, `data-col`), ou nula fora de uma. */
  function cellOf(target: EventTarget): GridCell | null {
    const element = isElement(target) ? target.closest<HTMLElement>("[data-col]") : null;
    if (element === null || scroll.current?.contains(element) !== true) return null;
    return { row: Number(element.dataset.row), column: Number(element.dataset.col) };
  }

  const editingAt = (cell: GridCell) => editor?.row === cell.row && editor.column === cell.column;

  function handleMouseDown(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const cell = cellOf(event.target);
    if (cell === null || editingAt(cell)) return;
    // O clique não escolhe o texto da página; o foco vem para a visão, que o `preventDefault` tiraria.
    event.preventDefault();
    scroll.current?.focus({ preventScroll: true });
    if (event.shiftKey) editing.onSelection((now, grid) => extend(now, cell, grid));
    else editing.onActivate(cell);
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    const cell = cellOf(event.target);
    if (cell === null || editingAt(cell)) return;
    if (isCheckboxBooleanColumn(columns[cell.column], dataFormat) && editing.onToggleBoolean !== undefined) editing.onToggleBoolean(cell);
    else editing.onEdit(cell);
  }

  function handleContextMenu(event: MouseEvent<HTMLDivElement>) {
    // O menu do sistema nunca abre sobre a visão; o da grade, sobre um valor, o nome de um campo ou o número de uma linha.
    event.preventDefault();
    const point = { x: event.clientX, y: event.clientY };
    const row = headerOf(event.target, "rowheader");
    if (row !== null) return editing.onRowMenu(row, point);
    const column = headerOf(event.target, "colheader");
    if (column !== null) return editing.onColumnMenu(column, point);
    const cell = cellOf(event.target);
    if (cell === null || editingAt(cell)) return;
    editing.onMenu(cell, point, false);
  }

  /** O pé da célula, onde o menu aberto pelo teclado aparece; sem ela na página, o canto da visão. */
  function pointOf(cell: GridCell): { x: number; y: number } {
    const rect = (scroll.current?.ownerDocument.getElementById(cellIdOf(cell.row, cell.column)) ?? scroll.current)?.getBoundingClientRect();
    return rect === undefined ? { x: 0, y: 0 } : { x: rect.left, y: rect.bottom };
  }

  /** O campo a uma altura do campo de lugar `at`, pelas alturas medidas (a do que ainda não apareceu é a estimada). */
  function pageFrom(at: number, direction: 1 | -1): number {
    const height = (scroll.current?.clientHeight ?? 0) - headerHeight;
    return pageField(at, direction, { count: fields.length, height, sizeOf: (field) => virtualizer.itemSizeCache.get(fieldKey(field)) ?? metrics.rowHeight });
  }

  /** "Linha anterior" e "Próxima linha": a célula ativa vai à linha vizinha, no mesmo campo. */
  function step(direction: 1 | -1) {
    const row = current === null ? null : neighborRecord(records, current, direction, layout);
    const column = active?.column ?? fields[0];
    if (row !== null && column !== undefined) editing.onSelection((now, grid) => select(now, { row, column }, grid));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (editor !== null || event.target !== event.currentTarget) return;

    // As mesmas teclas da grade, na mesma ordem (`result-grid.tsx`): salvar, desfazer, as ações de linha e o Delete.
    if (savesEdits(event, editing.pending)) {
      event.preventDefault();
      editing.onSave();
      return;
    }
    if (undoesEdits(event, editing.pending) && editing.onUndo !== undefined) {
      event.preventDefault();
      editing.onUndo();
      return;
    }
    const row = rowShortcut(event, platform);
    if (row !== null) {
      event.preventDefault();
      if (row === "newRow") editing.onNewRow();
      else if (row === "duplicateRow") editing.onDuplicateRow();
      else editing.onDeleteRow();
      return;
    }
    if (deletesRows(event, platform)) {
      if (deleteKeyRows(selection, layout).length > 0) {
        event.preventDefault();
        editing.onDeleteRows();
      }
      return;
    }

    const movement = recordMovement(event);
    if (movement !== null) {
      const moved = moveInRecords(active, movement.key, { rows: records, layout, page: pageFrom });
      if (moved === null) return;
      event.preventDefault();
      if (movement.extend) {
        editing.onSelecting(true);
        editing.onSelection((now, grid) => extendInRecords(now, moved, grid));
      } else editing.onSelection((now, grid) => select(now, moved, grid));
      return;
    }
    // Todos os campos da linha: aqui, é o que o Ctrl+A e o Shift+Espaço escolhem (e o espaço não abre o campo de edição).
    if (selectsAll(event) || selectsRows(event)) {
      event.preventDefault();
      editing.onSelection((now) => wholeRows(now));
      return;
    }
    // O Esc deixa só a célula ativa, como na grade; com linhas lado a lado, fica a dela. Sem nada a desfazer, a tecla sobe.
    if (event.key === "Escape" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && (several || escapeCollapses(selection))) {
      event.preventDefault();
      setHeld({ records: null, place: rowsPlace });
      editing.onSelection((now) => collapse(now));
      return;
    }

    if (active === null) return;
    // O que age na seleção vale também com a célula ativa numa linha que não está à mostra.
    if (copiesCell(event)) {
      event.preventDefault();
      editing.onCopy();
      return;
    }
    if (copiesAdvanced(event)) {
      if (editing.onCopyAdvanced === undefined) return;
      event.preventDefault();
      editing.onCopyAdvanced();
      return;
    }
    if (valueViewerKey(event) && editing.onToggleValueViewer !== undefined) {
      event.preventDefault();
      editing.onToggleValueViewer();
      return;
    }

    if (here === null) return;
    if (event.key === "F2" || event.key === "Enter") {
      event.preventDefault();
      editing.onEdit(here);
    } else if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
      event.preventDefault();
      editing.onMenu(here, pointOf(here), true);
    } else if (filterKey(event) !== null && editing.onFilter !== undefined) {
      event.preventDefault();
      editing.onFilter(here, pointOf(here), filterKey(event)!);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      // Na caixinha booleana ([x] / [ ]) o Espaço alterna; nas outras, começar a digitar abre o campo com o que foi digitado.
      if (event.key === " " && isCheckboxBooleanColumn(columns[here.column], dataFormat) && editing.onToggleBoolean !== undefined) editing.onToggleBoolean(here);
      else editing.onEdit(here, event.key);
    }
  }

  // A coluna dos nomes tem a largura do maior deles, entre dois limites; o que não cabe é cortado, e a dica diz o nome inteiro. O tipo é menor que o nome.
  const longest = fields.reduce((most, field) => Math.max(most, columns[field].name.length + (showTypes ? 1 + columns[field].type.length * 0.85 : 0)), 0);
  const nameWidth = `clamp(${metrics.width(140)}px, calc(${Math.ceil(longest)}ch + ${metrics.width(36)}px), ${metrics.width(360)}px)`;
  const zoomStyle = {
    "--grid-row": `${metrics.rowHeight}px`,
    "--grid-zoom": String(metrics.factor),
    "--spacing": `calc(0.25rem * ${metrics.factor})`,
    "--record-name": nameWidth,
    "--record-width": `${metrics.width(240)}px`,
    fontSize: `calc(var(--text-sm) * ${metrics.factor})`,
    lineHeight: `calc(var(--text-sm--line-height) * ${metrics.factor})`,
    // O `scrollIntoView` da célula ativa a deixa depois do cabeçalho e dos nomes, que ficam presos por cima.
    scrollPaddingTop: headerHeight,
    scrollPaddingLeft: "var(--record-name)",
  } as CSSProperties;

  const isNew = (row: number) => row >= read.length;
  const currentMark = current === null ? undefined : editing.marks.get(current);
  const blocked = (direction: 1 | -1) => current === null || neighborRecord(records, current, direction, layout) === null;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-panel px-3 py-1 text-xs">
        <p role="status" className={cn("text-ink tabular-nums", rowMarkClasses(currentMark, false).number)}>
          {current === null ? copy.empty : isNew(current) ? copy.newRow : copy.position(current + 1, read.length)}
        </p>
        {currentMark?.deleted === true ? <span className="text-danger">{editCopy.deletedMark}</span> : null}
        <span className="flex items-center gap-1.5">
          <StepButton blocked={blocked(-1)} onStep={() => step(-1)}>
            <ArrowLeftIcon className="size-3.5" />
            {copy.previous}
          </StepButton>
          <StepButton blocked={blocked(1)} onStep={() => step(1)}>
            {copy.next}
            <ArrowRightIcon className="size-3.5" />
          </StepButton>
        </span>
        {shown.total > shown.rows.length ? <span className="text-muted">{copy.firstOf(shown.rows.length, shown.total)}</span> : null}
        <Button type="button" variant="secondary" size="compact" onClick={onBack} className="ml-auto h-6 text-xs">
          {copy.back}
        </Button>
      </div>

      <div
        ref={scroll}
        role="grid"
        aria-label={copy.label}
        aria-rowcount={fields.length + (several ? 1 : 0)}
        aria-colcount={records.length + 1}
        aria-activedescendant={here === null ? undefined : cellIdOf(here.row, here.column)}
        aria-multiselectable
        tabIndex={0}
        {...editorFocus}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
        onKeyUp={() => editing.onSelecting(false)}
        className={boxClass}
        style={zoomStyle}
      >
        <div className="relative" style={{ height: virtualizer.getTotalSize(), minWidth: `calc(var(--record-name) + ${records.length} * var(--record-width))` }}>
          {several ? (
            <div role="row" aria-rowindex={1} className="sticky top-0 z-20 flex h-(--grid-row) w-full border-b border-border bg-raised leading-(--grid-row) font-semibold">
              <div role="columnheader" aria-colindex={1} className={cn(nameClass, "z-10 truncate font-medium text-subtle")}>
                {copy.field}
              </div>
              {records.map((row, slot) => {
                const mark = editing.marks.get(row);
                return (
                  <div
                    key={slot}
                    role="columnheader"
                    aria-colindex={slot + 2}
                    data-rowheader={row}
                    title={mark?.deleted === true ? editCopy.deletedMark : undefined}
                    className={cn(recordClass, "truncate border-r border-border px-3 text-muted tabular-nums last:border-r-0", rowMarkClasses(mark, row === current).number)}
                  >
                    {isNew(row) ? copy.newRow : copy.row(row + 1)}
                  </div>
                );
              })}
            </div>
          ) : null}
          {virtualizer.getVirtualItems().map((item) => (
            <RecordField
              key={fields[item.index]}
              dataIndex={fields[item.index]}
              place={item.index}
              start={item.start}
              size={item.size}
              read={read.length}
              records={records}
              cellIdOf={cellIdOf}
              measure={virtualizer.measureElement}
              columns={columns}
              truncated={truncated}
              generated={generated}
              nullText={nullText}
              links={links}
              onFollow={onFollow}
              linkable={linkable}
              showTypes={showTypes}
              dataColors={dataColors}
              dataFormat={dataFormat}
              themeId={themeId}
              editing={editing}
            />
          ))}
        </div>
      </div>
    </div>
  );
});
