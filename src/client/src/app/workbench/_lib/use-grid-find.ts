import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { formatCellValue, type DataFormatPreferences } from "@/app/settings/_lib/data-format";

import type { GridCell } from "./grid-cursor";
import { findCells, foundIn, nothingFound, placeInFound, stepInFound, type FoundCells, type GridFind } from "./grid-find";
import { chosenColumnSet, choseWholeColumns, rowChosen, type GridLayout, type GridSelection } from "./grid-selection";
import type { QueryColumn, QueryRow } from "./query.schema";
import type { EditValue } from "./record-edits";
import { defaultFindOptions, textMatcher, type FindOptions } from "./sql-editor-vscode";
import { recall, remember } from "./tab-memory";

type Params = {
  tabId: string;
  /** A execução das linhas na tela (a chave da seleção): outra execução desliga o "Só na seleção" e refaz as linhas à vista. */
  scope: string | null;
  /** As linhas lidas; nulas sem linhas na tela. */
  rows: readonly QueryRow[] | null;
  /** A linha do resultado de cada linha da grade, depois de um "Salvar" que tirou ou acrescentou linhas (`RowsState.sourceRows`). */
  sourceRows: readonly (number | null)[] | undefined;
  hasMore: boolean;
  /** As colunas como a grade as formata, por posição no resultado. */
  columns: readonly QueryColumn[] | null;
  /** O valor que a grade mostra (com as pendências), e as pendências de que ele veio: o mesmo objeto enquanto nenhuma muda. */
  valueAt: (row: number, column: number) => EditValue;
  changes: object;
  /** As colunas à vista, na ordem da grade. */
  order: readonly number[];
  /** Os ids das linhas novas: elas ficam sempre à vista, depois das lidas. */
  added: readonly number[];
  /** A linha que o último "Salvar" recusou: também sempre à vista. */
  failedRow: number | null;
  selection: GridSelection;
  /** Mais de uma célula escolhida agora. */
  several: boolean;
  /** A seleção de agora foi posta por esta busca (`jump`), e não por um gesto da pessoa. */
  jumped: boolean;
  dataFormat: DataFormatPreferences;
  /** Leva a célula ativa à que `pick` devolve, a partir da de agora; com `within`, a escolha dele continua à mostra. Identidade estável. */
  jump: (pick: (from: GridCell | null) => GridCell | null, within: GridSelection | null) => void;
  /** A grade rola até a célula ativa. Identidade estável. */
  reveal: () => void;
};

/** Aonde a célula ativa vai quando o que se procura muda: quem chama anda depois que as linhas à vista do resultado novo estão na tela. */
export type FindLanding = { pick: (from: GridCell | null) => GridCell | null; within: GridSelection | null };

/** Um resultado da busca, com o que ele procurou. `kept`: as linhas lidas à vista com "Só as linhas que casam". */
type Result = {
  /** De que linhas ele é (`place`, abaixo). */
  place: number;
  asked: object;
  changes: object;
  order: readonly number[];
  columns: readonly QueryColumn[];
  dataFormat: DataFormatPreferences;
  upTo: number;
  found: FoundCells;
  kept: readonly number[];
  landing: FindLanding | null;
};

/** Quanto a busca espera depois da última tecla. */
const typingPauseMs = 150;

type SourceRows = readonly (number | null)[] | undefined;

/** As primeiras `count` linhas continuam onde estavam? O "Carregar mais" e a linha nova entram no fim; a linha que um "Salvar" tirou sobe as de baixo. */
function samePlaces(before: SourceRows, now: SourceRows, count: number): boolean {
  if (before === now) return true;
  for (let row = 0; row < count; row += 1) {
    if ((before === undefined ? row : before[row]) !== (now === undefined ? row : now[row])) return false;
  }
  return true;
}

/**
 * Localizar na grade e mostrar só as linhas que casam (RN-GRADE-028 e 029): o texto, as opções e o andamento da busca. A busca corre fora da renderização, em
 * partes (`findCells`); a de antes fica à mostra até a nova terminar. As linhas à vista (`shownRows`) são postas quando a busca muda, e não a cada edição:
 * `kept` só ganha as linhas que chegaram depois.
 */
export function useGridFind({ tabId, scope, rows, sourceRows, hasMore, columns, valueAt, changes, order, added, failedRow, selection, several, jumped, dataFormat, jump, reveal }: Params) {
  const [bar, setBar] = useState(() => ({ open: false, focusSeq: 0, onlyMatching: false, ...(recall(tabId, "find") ?? { query: "", options: defaultFindOptions }) }));
  const { open, query, options } = bar;
  useEffect(() => remember(tabId, "find", { query, options }), [tabId, query, options]);

  // `place` só muda quando uma linha da busca pode ter mudado de lugar: outra execução, ou um "Salvar" que tirou linhas. Alterar uma linha não a tira do lugar.
  const read = rows?.length ?? 0;
  const [lines, setLines] = useState({ scope, sourceRows, read, place: 0 });
  if (lines.scope !== scope || lines.sourceRows !== sourceRows || lines.read !== read) {
    const kept = lines.scope === scope && lines.read <= read && samePlaces(lines.sourceRows, sourceRows, lines.read);
    setLines({ scope, sourceRows, read, place: kept ? lines.place : lines.place + 1 });
  }
  const { place } = lines;

  // "Só na seleção": a escolha de quando foi ligada. A busca digitada antes disso já levou a seleção à célula achada: vale a última com mais de uma célula, até
  // a pessoa escolher uma célula só.
  const [within, setWithin] = useState<{ place: number; selection: GridSelection } | null>(null);
  const [lastSeveral, setSeveral] = useState<{ place: number; selection: GridSelection } | null>(null);
  if (open && several && (lastSeveral === null || lastSeveral.selection !== selection || lastSeveral.place !== place)) setSeveral({ place, selection });
  if (!several && !jumped && lastSeveral !== null) setSeveral(null);
  const candidate = several ? selection : open && lastSeveral?.place === place ? lastSeveral.selection : null;
  const scoped = within !== null && within.place === place ? within.selection : null;

  const matches = useMemo(() => (query === "" ? null : textMatcher(query, options)), [query, options]);
  const invalidRegex = query !== "" && matches === null;
  // O que a pessoa pediu (o texto, as opções, a escolha), e isso com as colunas à vista: dois objetos que só mudam com eles. O primeiro leva a célula ativa à
  // achada; o segundo refaz as linhas à vista.
  const wanted = useMemo(() => ({ query, options, scoped }), [query, options, scoped]);
  const columnsKey = [...order].sort((left, right) => left - right).join(",");
  const asked = useMemo(() => ({ wanted, columnsKey }), [wanted, columnsKey]);

  const [result, setResult] = useState<Result | null>(null);
  const last = useRef<Result | null>(null);
  const jumpedTo = useRef<object | null>(null);
  const newRows = added.length;
  const searchable = open && matches !== null && rows !== null && columns !== null;

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const before = last.current;
    const held = before !== null && before.place === place && before.upTo <= read ? before : null;
    const same = held !== null && held.asked === asked;
    // Só chegaram linhas: procura nelas, e junta às achadas.
    const grows = same && held.changes === changes && newRows === 0 && held.order === order && held.columns === columns && held.dataFormat === dataFormat;
    if (grows && held.upTo === read) return;

    const run = async () => {
      const inScope = scoped === null ? undefined : withinOf(scoped, { read, added, columns: columns.length, order });
      const textOf = (row: number, column: number) => {
        const value = valueAt(row, column);
        const shape = columns[column];
        return value === null || shape === undefined ? null : formatCellValue(value, shape, dataFormat);
      };
      const found = await findCells({ from: grows ? held.upTo : 0, to: read + newRows, columns: order, textOf, matches, within: inScope }, { signal: controller.signal, base: grows ? held.found : nothingFound });
      if (found === null || controller.signal.aborted) return;
      const kept = same ? [...held.kept, ...arrivals(found, held.upTo, read, sourceRows)] : found.order.filter((row) => row < read);
      const landing: FindLanding | null = jumpedTo.current === wanted ? null : { pick: (from) => stepInFound(found, from, 1, order, true), within: scoped };
      jumpedTo.current = wanted;
      const next: Result = { place, asked, changes, order, columns, dataFormat, upTo: read, found, kept, landing };
      last.current = next;
      setResult(next);
    };
    const timer = setTimeout(() => void run(), same || before === null ? 0 : typingPauseMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchable, place, rows, sourceRows, read, columns, valueAt, changes, order, added, newRows, dataFormat, matches, scoped, wanted, asked]);

  // O resultado vale enquanto as linhas são as que ele leu; o do texto de antes fica à mostra até o novo.
  const current = searchable && result !== null && result.place === place && result.upTo <= read ? result : null;
  const filtering = current !== null && bar.onlyMatching;
  const shownRows = useMemo<readonly number[] | undefined>(() => {
    if (!filtering || current === null) return undefined;
    const kept = failedRow === null || failedRow >= read || current.kept.includes(failedRow) ? current.kept : [...current.kept, failedRow].sort((left, right) => left - right);
    return [...kept, ...Array.from({ length: newRows }, (_, index) => read + index)];
  }, [filtering, current, failedRow, read, newRows]);
  const found = useMemo(() => {
    if (current === null) return nothingFound;
    if (shownRows === undefined) return current.found;
    const visible = new Set(shownRows);
    return foundIn(current.found, (row) => visible.has(row));
  }, [current, shownRows]);

  // Quem lê as linhas à vista logo depois de uma execução (o "Exportar CSV", que espera a atualização automática) espera a busca refazê-las.
  const settling = searchable && bar.onlyMatching && current === null;
  const waiting = useRef<(() => void)[]>([]);
  const [, drawAgain] = useState(0);
  useEffect(() => {
    if (!settling) for (const done of waiting.current.splice(0)) done();
  });
  useEffect(() => {
    const held = waiting;
    return () => {
      for (const done of held.current.splice(0)) done();
    };
  }, []);
  const settled = useCallback(
    () =>
      new Promise<void>((resolve) => {
        waiting.current.push(resolve);
        drawAgain((count) => count + 1);
      }),
    [],
  );

  const focusTaken = useRef(0);
  const takeFocus = useCallback((seq: number) => {
    const asked = seq !== focusTaken.current;
    focusTaken.current = seq;
    return asked;
  }, []);

  const close = useCallback(() => {
    // O Esc deixa a pessoa na célula achada, também quando a grade tinha rolado para longe dela.
    if (last.current !== null && last.current.found.total > 0) reveal();
    setBar((held) => ({ ...held, open: false, onlyMatching: false }));
    setWithin(null);
    setSeveral(null);
    last.current = null;
    setResult(null);
  }, [reveal]);
  const actions = useMemo(
    () => ({
      onQuery: (text: string) => setBar((held) => ({ ...held, query: text })),
      onOptions: (next: FindOptions) => setBar((held) => ({ ...held, options: next })),
      onOnlyMatching: (on: boolean) => {
        // Ligar de novo confere as linhas pelo que elas mostram agora.
        if (on && last.current !== null) {
          const { found: now, upTo } = last.current;
          last.current = { ...last.current, kept: now.order.filter((row) => row < upTo) };
          setResult(last.current);
        }
        setBar((held) => ({ ...held, onlyMatching: on }));
      },
      onOpen: () => setBar((held) => ({ ...held, open: true, focusSeq: held.focusSeq + 1 })),
      onClose: close,
    }),
    [close],
  );

  /** A barra, com o lugar da célula ativa entre as achadas. */
  const barFor = (active: GridCell | null): GridFind => ({
    open,
    focusSeq: bar.focusSeq,
    takeFocus,
    query,
    options,
    invalidRegex,
    inSelection: scoped !== null,
    selectionAvailable: scoped !== null || candidate !== null,
    onlyMatching: bar.onlyMatching,
    searching: searchable && current?.asked !== asked,
    total: found.total,
    current: placeInFound(found, active),
    rows: shownRows === undefined ? null : { shown: shownRows.length, of: read + newRows },
    loadedOnly: hasMore ? read : null,
    ...actions,
    onInSelection: (on) => setWithin(on && candidate !== null ? { place, selection: candidate } : null),
    onNext: () => jump((from) => stepInFound(found, from, 1, order), scoped),
    onPrevious: () => jump((from) => stepInFound(found, from, -1, order), scoped),
  });

  return { barFor, openBar: actions.onOpen, open, shownRows, found: found.total === 0 ? undefined : found.rows, landing: current?.landing ?? null, place, settled };
}

/** Das linhas que chegaram (de `from` até antes de `to`), as que ficam à vista: as que casam e a linha nova que acabou de ser salva, que já estava à vista. */
function arrivals(found: FoundCells, from: number, to: number, sourceRows: SourceRows): number[] {
  const rows: number[] = [];
  for (let row = from; row < to; row += 1) if (found.rows.has(row) || sourceRows?.[row] === null) rows.push(row);
  return rows;
}

/** A célula está nesta escolha? As linhas ocultas agora também contam: a escolha é a de quando o "Só na seleção" foi ligado. */
function withinOf(selection: GridSelection, layout: GridLayout): (row: number, column: number) => boolean {
  const columns = chosenColumnSet(selection, layout);
  const everyRow = choseWholeColumns(selection);
  let asked = -1;
  let chosen = false;
  return (row, column) => {
    if (!columns.has(column)) return false;
    if (everyRow) return true;
    if (row !== asked) {
      asked = row;
      chosen = rowChosen(selection, layout, row);
    }
    return chosen;
  };
}
