import type { GridCell } from "./grid-cursor";
import { yieldToScreen } from "./grid-copy";
import type { FindOptions } from "./sql-editor-vscode";

/*
 * Localizar na grade (RN-GRADE-028 e 029), em funções puras: as células que casam, a próxima, a anterior e o lugar da ativa entre elas. Quem guarda o texto, as
 * opções e o andamento é `use-grid-find.ts`; a barra é `grid-find-bar.tsx`.
 */

/** O que a barra de localizar mostra e faz. As funções têm identidade estável. */
export type GridFind = {
  open: boolean;
  /** Muda a cada pedido de foco (abrir, ou o Ctrl+F com ela aberta): o campo o recebe, com o texto escolhido. */
  focusSeq: number;
  /** O pedido de foco `seq` ainda não foi atendido? A barra que volta à tela com as linhas não o atende de novo, e o foco fica com quem o tem. */
  takeFocus: (seq: number) => boolean;
  query: string;
  options: FindOptions;
  invalidRegex: boolean;
  /** Só nas células escolhidas quando foi ligada; `selectionAvailable`: há mais de uma célula escolhida (ou ela já está ligada, e pode ser desligada). */
  inSelection: boolean;
  selectionAvailable: boolean;
  /** "Só as linhas que casam". */
  onlyMatching: boolean;
  /** Ainda procurando, sem o resultado deste texto. */
  searching: boolean;
  /** Quantas células casam, e o lugar da célula ativa entre elas (de 1 em diante; nulo quando ela não é uma delas). */
  total: number;
  current: number | null;
  /** Com linhas ocultas, quantas estão à vista, de quantas; nulo com todas à vista. */
  rows: { shown: number; of: number } | null;
  /** Quantas linhas carregadas foram procuradas, quando o resultado tem mais; nulo com ele inteiro na grade. */
  loadedOnly: number | null;
  onQuery: (query: string) => void;
  onOptions: (options: FindOptions) => void;
  onInSelection: (on: boolean) => void;
  onOnlyMatching: (on: boolean) => void;
  onNext: () => void;
  onPrevious: () => void;
  onOpen: () => void;
  onClose: () => void;
};

/**
 * As células que casam: por linha (`rows`), as colunas de cada uma na ordem da grade; as linhas em ordem (`order`); e quantas células há antes de cada linha
 * (`before`, no mesmo lugar de `order`), para dizer "3 de 27" sem contar de novo.
 */
export type FoundCells = { rows: ReadonlyMap<number, readonly number[]>; order: readonly number[]; before: readonly number[]; total: number };

export const nothingFound: FoundCells = { rows: new Map(), order: [], before: [], total: 0 };

function foundOf(entries: Iterable<readonly [number, readonly number[]]>): FoundCells {
  const rows = new Map<number, readonly number[]>();
  const order: number[] = [];
  const before: number[] = [];
  let total = 0;
  for (const [row, columns] of entries) {
    rows.set(row, columns);
    order.push(row);
    before.push(total);
    total += columns.length;
  }
  return total === 0 ? nothingFound : { rows, order, before, total };
}

export type FindPlan = {
  /** As linhas a procurar: de `from` até antes de `to`. */
  from: number;
  to: number;
  /** As colunas à vista, na ordem da grade. */
  columns: readonly number[];
  /** O texto que a célula mostra; nulo para o que não se procura (o nulo do banco). */
  textOf: (row: number, column: number) => string | null;
  matches: (text: string) => boolean;
  /** A célula entra na busca? Sem ela, todas ("Só na seleção"). */
  within?: (row: number, column: number) => boolean;
};

/**
 * De quantos em quantos caracteres lidos a busca olha o relógio (cada célula conta também um fixo, `cellCost`), e por quanto tempo ela segura a tela de cada
 * vez. É pelo texto, e não pela quantidade de células: uma expressão regular leva dezenas de milissegundos numa célula de 10.000 caracteres.
 */
const charsPerLook = 8_192;
const cellCost = 16;
const turnMs = 10;

/**
 * As células que casam. Procura em partes, cedendo a vez à tela a cada 10 ms; interrompida (`signal`), devolve nulo. `base` são as já achadas nas linhas de antes
 * de `from` (o "Carregar mais" só procura nas que chegaram).
 */
export async function findCells(plan: FindPlan, { signal, base = nothingFound, pause = yieldToScreen, now = () => performance.now() }: { signal?: AbortSignal; base?: FoundCells; pause?: () => Promise<void>; now?: () => number } = {}): Promise<FoundCells | null> {
  const entries: [number, readonly number[]][] = [];
  let since = now();
  let looked = 0;
  /** Cede a vez à tela quando é hora; devolve falso quando a busca foi interrompida. */
  const turn = async () => {
    looked = 0;
    if (now() - since < turnMs) return true;
    await pause();
    since = now();
    return signal?.aborted !== true;
  };
  for (let row = plan.from; row < plan.to; row += 1) {
    let columns: number[] | null = null;
    for (const column of plan.columns) {
      if (plan.within?.(row, column) === false) continue;
      const text = plan.textOf(row, column);
      if (text !== null && plan.matches(text)) (columns ??= []).push(column);
      looked += cellCost + (text?.length ?? 0);
      if (looked >= charsPerLook && !(await turn())) return null;
    }
    if (columns !== null) entries.push([row, columns]);
    // A linha fora da escolha ("Só na seleção") também custa.
    looked += 1;
    if (looked >= charsPerLook && !(await turn())) return null;
  }
  if (signal?.aborted === true) return null;
  if (base.total === 0) return foundOf(entries);
  return entries.length === 0 ? base : foundOf([...base.rows, ...entries]);
}

/** Só as achadas nas linhas que `keep` aceita (as que estão à vista). */
export function foundIn(found: FoundCells, keep: (row: number) => boolean): FoundCells {
  return found.order.every(keep) ? found : foundOf([...found.rows].filter(([row]) => keep(row)));
}

/** O lugar em `found.order` da linha, ou o da primeira depois dela. */
function rowPlace(found: FoundCells, row: number): number {
  let low = 0;
  let high = found.order.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (found.order[middle] < row) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** O lugar da célula entre as achadas, de 1 em diante; nulo quando ela não é uma delas. */
export function placeInFound(found: FoundCells, cell: GridCell | null): number | null {
  if (cell === null) return null;
  const place = rowPlace(found, cell.row);
  if (found.order[place] !== cell.row) return null;
  const at = found.rows.get(cell.row)!.indexOf(cell.column);
  return at < 0 ? null : found.before[place] + at + 1;
}

/**
 * A célula achada depois (`1`) ou antes (`-1`) de `from`, linha a linha, da esquerda para a direita na ordem da grade (`columns`); do fim, volta ao começo.
 * Com `inclusive`, a própria `from` serve (digitar na busca não sai da célula que ainda casa). Sem `from`, a primeira ou a última. Nula sem nenhuma.
 */
export function stepInFound(found: FoundCells, from: GridCell | null, direction: 1 | -1, columns: readonly number[], inclusive = false): GridCell | null {
  if (found.total === 0) return null;
  const cellAt = (place: number, end: "first" | "last"): GridCell => {
    const row = found.order[(place + found.order.length) % found.order.length];
    const inRow = found.rows.get(row)!;
    return { row, column: end === "first" ? inRow[0] : inRow[inRow.length - 1] };
  };
  if (from === null) return direction === 1 ? cellAt(0, "first") : cellAt(-1, "last");

  const place = rowPlace(found, from.row);
  const here = found.order[place] === from.row;
  if (here) {
    const at = columns.indexOf(from.column);
    const inRow = found.rows.get(from.row)!;
    const ahead = (column: number) => {
      const other = columns.indexOf(column);
      return direction === 1 ? (inclusive ? other >= at : other > at) : inclusive ? other <= at : other < at;
    };
    const next = direction === 1 ? inRow.find(ahead) : inRow.findLast(ahead);
    if (next !== undefined) return { row: from.row, column: next };
  }
  return direction === 1 ? cellAt(here ? place + 1 : place, "first") : cellAt(place - 1, "last");
}
