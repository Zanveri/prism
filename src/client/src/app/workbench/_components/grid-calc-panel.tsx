import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { formatCellValue, isDecimalColumnType, type DataFormatPreferences } from "@/app/settings/_lib/data-format";
import { Button, CloseIcon, useHost, useToast } from "@/components/ui";
import { hostClipboard } from "@/lib/host/host";
import { cn } from "@/lib/utils/cn";

import { calcCells, calcPlan, type CalcGroup, type CalcSummary, type CalcValue } from "../_lib/grid-calc";
import { gridCalcCopy } from "../_lib/grid-calc.copy";
import type { GridEditing } from "../_lib/grid-editing";
import { choseWholeColumns, selectionInView, type GridSelection } from "../_lib/grid-selection";
import type { QueryColumn } from "../_lib/query.schema";
import { recordsCopy } from "../_lib/records.copy";

const copy = gridCalcCopy;

/** As larguras (em px) do painel, as mesmas do painel "Valor": um abre no lugar do outro, e a grade não muda de tamanho. */
const defaultWidth = 352;
const minWidth = 180;
const maxWidth = 1200;
const resizeKeyStep = 16;

const clampWidth = (width: number) => Math.min(maxWidth, Math.max(minWidth, Math.round(width)));

/** Quanto a conta espera a seleção parar de mudar: o arraste muda a seleção a cada célula por que passa. */
const settleMs = 150;

/** Quantos caracteres de um valor o painel desenha, e quantos põe na dica: o texto de 10.000 caracteres não cabe em nenhum dos dois. */
const shownLimit = 300;
const hintLimit = 1_000;

const shortened = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit)}…` : text);

/**
 * O valor como a grade o mostra, com a formatação de dados da coluna. A média e a mediana de uma coluna de inteiros têm casas que nenhuma célula dela tem: a
 * quantidade de casas escolhida para os decimais não as corta.
 */
function displayed({ text, column: at }: CalcValue, columns: readonly QueryColumn[], format: DataFormatPreferences): string {
  const column = columns[at];
  return formatCellValue(text, column, column.kind === "number" && !isDecimalColumnType(column.type) ? { ...format, decimalPlaces: null } : format);
}

type CopyValue = (text: string) => void;

/** Um valor do resumo: o clique copia o texto sem a formatação. Sem valor, um traço, com o motivo na dica. */
function CalcCell({ shown, raw, reason, onCopy }: { shown: string; raw: string | null; reason?: string; onCopy: CopyValue }) {
  if (raw === null) {
    return (
      <span title={reason} className="px-1 text-subtle">
        <span aria-hidden="true">{copy.none}</span>
        <span className="sr-only">{reason}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onCopy(raw)}
      title={`${raw === "" ? copy.emptyValue : shortened(raw, hintLimit)}\n${copy.copyHint}`}
      className={cn("min-w-0 cursor-pointer truncate rounded-xs px-1 text-right font-editor text-ink hover:bg-raised hover:text-accent focus-visible:outline-2 focus-visible:outline-accent", raw === "" && "text-muted italic")}
    >
      {raw === "" ? copy.emptyValue : shortened(shown, shownLimit)}
    </button>
  );
}

/** Um grupo do resumo: o de uma coluna, com o nome dela, ou o de todas as células. */
function CalcGroupList({ group, columns, dataFormat, onCopy }: { group: CalcGroup; columns: readonly QueryColumn[]; dataFormat: DataFormatPreferences; onCopy: CopyValue }) {
  const column = group.column === null ? null : columns[group.column];
  const { mode, numbers, dates } = group;
  const counted = (label: string, count: number) => ({ label, raw: String(count), shown: copy.count(count) });
  const valued = (label: string, value: CalcValue | null, reason: string = copy.noValue) => ({ label, raw: value?.text ?? null, shown: value === null ? "" : displayed(value, columns, dataFormat), reason });
  const lines: { label: string; raw: string | null; shown: string; reason?: string; beside?: string }[] = [
    counted(copy.cells, group.cells),
    counted(copy.nulls, group.nulls),
    counted(copy.distinct, group.distinct),
    { ...valued(copy.mode, mode, copy.noMode), beside: mode === null ? undefined : copy.times(mode.count) },
    ...(numbers === null ? [] : [valued(copy.sum, numbers.sum), valued(copy.mean, numbers.mean), valued(copy.median, numbers.median), valued(copy.min, numbers.min), valued(copy.max, numbers.max)]),
    ...(dates === null ? [] : [valued(copy.min, dates.min), valued(copy.max, dates.max)]),
  ];

  return (
    <section aria-label={column === null ? copy.allCells : column.name} className="border-b border-border px-2.5 py-2 last:border-b-0">
      {column === null ? null : (
        <h3 title={`${column.name} (${column.type})`} className="m-0 mb-1 truncate text-xs font-semibold text-ink">
          {column.name} <span className="font-normal text-subtle">({column.type})</span>
        </h3>
      )}
      <dl className="m-0 text-xs">
        {lines.map((line) => (
          <div key={line.label} className="flex min-h-6 items-center justify-between gap-3">
            <dt className="flex-none text-muted">{line.label}</dt>
            <dd className="m-0 flex min-w-0 items-center justify-end gap-1">
              <CalcCell shown={line.shown} raw={line.raw} reason={line.reason} onCopy={onCopy} />
              {line.beside === undefined ? null : <span className="flex-none text-muted">{line.beside}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {numbers !== null && numbers.leftOut > 0 ? <p className="m-0 mt-1 text-xs text-muted">{copy.numbersLeftOut(numbers.leftOut)}</p> : null}
      {dates !== null && dates.leftOut > 0 ? <p className="m-0 mt-1 text-xs text-muted">{copy.datesLeftOut(dates.leftOut)}</p> : null}
    </section>
  );
}

export type GridCalcPanelProps = {
  /** As colunas do resultado. */
  columns: QueryColumn[];
  editing: GridEditing;
  /** As células que chegaram cortadas, por linha (RN-SQL-011). */
  truncated: ReadonlyMap<number, ReadonlySet<number>>;
  /** O resultado tem linhas que ainda não vieram. */
  hasMore: boolean;
  /** "Carregar todas" (RN-GRADE-030); sem ele, a nota das linhas carregadas não tem o botão. */
  onLoadAll?: () => void;
  dataFormat: DataFormatPreferences;
  onClose: () => void;
};

/**
 * O painel de cálculo (RN-GRADE-032), ao lado da grade, no lugar do painel "Valor": o resumo das células escolhidas, com um grupo para cada coluna ou um só. A
 * conta (`grid-calc.ts`) é refeita quando a seleção, as linhas ou as pendências mudam, depois de a seleção parar por 150 ms; enquanto isso os números de antes
 * ficam esmaecidos. Os valores do banco entram como texto dos filhos do React, nunca como HTML (RN-SHELL-002).
 */
export function GridCalcPanel({ columns, editing, truncated, hasMore, onLoadAll, dataFormat, onClose }: GridCalcPanelProps) {
  const host = useHost();
  const toast = useToast();
  const panelRef = useRef<HTMLElement | null>(null);
  const [width, setWidth] = useState(defaultWidth);
  const [drag, setDrag] = useState<{ startX: number; startWidth: number } | null>(null);
  const [perColumn, setPerColumn] = useState(true);
  // O resumo pronto, com as colunas de quando foi feito: enquanto o seguinte não vem, é ele que aparece, também depois de o resultado mudar. O pedido fica só
  // pela chave dele: guardar o plano prenderia na memória as linhas do resultado anterior.
  const [done, setDone] = useState<{ key: object; columns: readonly QueryColumn[]; summary: CalcSummary } | null>(null);

  const { selection, layout, valueAt, marks, columnPending } = editing;
  const { shape } = selection;
  // Dentro de um retângulo, de linhas ou de colunas inteiras a célula ativa anda sem mudar as células escolhidas: aí ela não refaz a conta.
  const active = shape.kind === "cell" ? selection.active : null;
  const { key, plan } = useMemo(() => {
    const chosen: GridSelection = { active, anchor: null, shape };
    return { key: {}, plan: calcPlan({ selection: chosen, layout, valueAt, marks, columnPending }, columns, truncated, perColumn) };
  }, [active, shape, layout, valueAt, marks, columnPending, columns, truncated, perColumn]);

  useEffect(() => {
    if (plan === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void calcCells(plan, { signal: controller.signal }).then((summary) => {
        if (summary !== null) setDone({ key, columns: plan.columns, summary });
      });
    }, settleMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, plan]);

  const calculating = plan !== null && done?.key !== key;
  // Com linhas ocultas a escolha é das células à vista, e não da coluna inteira (RN-GRADE-024): carregar mais linhas não a completa.
  const loadedOnly = plan !== null && hasMore && choseWholeColumns(selectionInView(selection, layout));

  function copyValue(text: string) {
    void hostClipboard(host)
      .writeText(text)
      .then(
        () => toast.success(recordsCopy.edit.menu.copied),
        () => toast.warning(recordsCopy.edit.menu.notCopied),
      );
  }

  function startResize(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const measured = panelRef.current?.getBoundingClientRect().width ?? width;
    setDrag({ startX: event.clientX, startWidth: measured > 0 ? measured : width });
  }

  function resize(event: PointerEvent<HTMLDivElement>) {
    // O painel fica à direita da grade: arrastar a borda para a esquerda o alarga.
    if (drag !== null) setWidth(clampWidth(drag.startWidth + (drag.startX - event.clientX)));
  }

  function resizeByKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    setWidth((current) => clampWidth(current + (event.key === "ArrowLeft" ? resizeKeyStep : -resizeKeyStep)));
  }

  return (
    <aside ref={panelRef} tabIndex={-1} aria-label={copy.title} data-testid="grid-calc-panel" style={{ width }} className="relative flex h-full max-w-[85%] shrink-0 flex-col border-l border-border bg-panel select-text">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={copy.resize}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        data-testid="grid-calc-resize-handle"
        data-dragging={drag === null ? undefined : ""}
        tabIndex={0}
        onPointerDown={startResize}
        onPointerMove={resize}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={resizeByKey}
        className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none bg-transparent select-none transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 data-[dragging]:bg-accent"
      />

      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border bg-panel px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-semibold text-ink">{copy.title}</span>
          {/* Sempre montada, para o leitor de tela anunciar a mudança do texto. */}
          <span role="status" aria-live="polite" className="truncate text-xs text-muted">
            {calculating ? copy.calculating : ""}
          </span>
        </div>
        <button type="button" onClick={onClose} title={copy.close} aria-label={copy.close} className="inline-flex h-6 w-6 flex-none items-center justify-center rounded text-muted transition-colors hover:bg-raised hover:text-ink">
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      {plan !== null && plan.chosen.length > 1 ? (
        <label className="flex shrink-0 cursor-pointer items-center gap-2 border-b border-border px-2.5 py-1.5 text-xs text-ink">
          <input type="checkbox" checked={perColumn} onChange={(event) => setPerColumn(event.target.checked)} className="m-0 size-3.5 flex-none cursor-pointer accent-accent" />
          {copy.perColumn}
        </label>
      ) : null}

      {loadedOnly ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-raised px-2.5 py-1.5 text-xs text-muted">
          <span>{copy.loadedOnly(layout.read)}</span>
          {onLoadAll === undefined ? null : (
            <Button type="button" variant="secondary" size="compact" className="h-6 px-2 text-xs" onClick={onLoadAll}>
              {copy.loadAll}
            </Button>
          )}
        </div>
      ) : null}

      {plan === null ? (
        <div className="flex flex-1 items-center justify-center p-4 text-center text-xs text-muted">{copy.noCells}</div>
      ) : (
        <div aria-busy={calculating} className={cn("min-h-0 flex-1 overflow-auto transition-opacity", calculating && "opacity-50")}>
          {done === null ? null : done.summary.groups.map((group) => <CalcGroupList key={group.column ?? "all"} group={group} columns={done.columns} dataFormat={dataFormat} onCopy={copyValue} />)}
          {done === null || done.summary.truncated === 0 ? null : <p className="m-0 border-t border-border px-2.5 py-2 text-xs text-muted">{copy.truncated(done.summary.truncated)}</p>}
        </div>
      )}
    </aside>
  );
}
