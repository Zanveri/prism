import type { Point, Rect } from "./window-hub";
import { resultWindowFirst, resultWindowMinimum, type SavedResultWindow, type WindowMinimum } from "./result-window-file";

/** O deslocamento da cascata: a janela do resultado que abriria em cima de outra abre tanto abaixo e à direita (RN-ABAS-013). */
export const cascadeStep = 32;

const clamp = (value: number, min: number, max: number) => Math.round(Math.min(Math.max(value, min), Math.max(min, max)));

/** O retângulo trazido para dentro da área útil: encolhe se for maior (sem passar do mínimo, quando a área comporta) e entra pelas bordas. */
export function fitInto(rect: Rect, workArea: Rect): Rect {
  const width = Math.min(rect.width, Math.max(workArea.width, 1));
  const height = Math.min(rect.height, Math.max(workArea.height, 1));
  return { x: clamp(rect.x, workArea.x, workArea.x + workArea.width - width), y: clamp(rect.y, workArea.y, workArea.y + workArea.height - height), width, height };
}

export const centered = (size: { width: number; height: number }, workArea: Rect): Rect =>
  fitInto({ x: workArea.x + Math.round((workArea.width - size.width) / 2), y: workArea.y + Math.round((workArea.height - size.height) / 2), ...size }, workArea);

/** A altura da faixa do alto da janela que conta como a barra de título. */
const titleBarHeight = 40;

/** A área do pedaço que os dois retângulos têm em comum; 0 sem nenhum. */
function overlap(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/** O monitor com o maior pedaço da barra de título do lugar lembrado; sem um pedaço dela em monitor nenhum, o lugar não vale mais. */
export function areaOfTitleBar(remembered: SavedResultWindow, workAreas: readonly Rect[]): Rect | undefined {
  const bar = { x: remembered.x, y: remembered.y, width: remembered.width, height: titleBarHeight };
  let area: Rect | undefined;
  let largest = 0;
  for (const workArea of workAreas) {
    const piece = overlap(bar, workArea);
    if (piece > largest) [area, largest] = [workArea, piece];
  }
  return area;
}

export type PlaceInput = {
  /** O lugar lembrado (`result-window.json`), se há. */
  remembered: SavedResultWindow | null;
  /** O ponto onde a aba do resultado foi solta (o arraste), com a área útil do monitor dele. Nulo nos outros casos. */
  drop: { at: Point; workArea: Rect } | null;
  /** A área útil do monitor da janela da aba que pede. */
  openerWorkArea: Rect;
  /** As áreas úteis de todos os monitores. */
  workAreas: readonly Rect[];
  /** Onde estão as outras janelas do resultado abertas (as cascatas partem delas). */
  others: readonly Rect[];
};

/**
 * RN-ABAS-013: onde a janela do resultado nasce.
 * - Levada pelo arraste: o tamanho lembrado, com o canto de cima à esquerda onde a aba foi solta, trazida para dentro da área útil daquele monitor.
 * - A primeira: 960×600, no centro do monitor da janela da aba.
 * - Depois: o tamanho e o lugar lembrados. Se o lugar não fica mais em nenhum monitor (o monitor saiu), o tamanho lembrado, trazido para caber, no centro do
 *   monitor da janela da aba.
 * - Com outra janela do resultado aberta no mesmo lugar, 32 px abaixo e à direita dela; a cascata volta ao primeiro lugar quando o deslocamento sairia da
 *   área útil do monitor.
 */
export function placeResultWindow({ remembered, drop, openerWorkArea, workAreas, others }: PlaceInput): Rect {
  const size = remembered === null ? resultWindowFirst : { width: Math.max(remembered.width, resultWindowMinimum.width), height: Math.max(remembered.height, resultWindowMinimum.height) };
  if (drop !== null) return fitInto({ x: drop.at.x, y: drop.at.y, ...size }, drop.workArea);

  // O lugar lembrado vale se a barra de título dele ainda está em algum monitor.
  const where = remembered === null ? undefined : areaOfTitleBar(remembered, workAreas);
  const [first, area] = remembered !== null && where !== undefined ? [fitInto({ x: remembered.x, y: remembered.y, ...size }, where), where] : [centered(size, openerWorkArea), openerWorkArea];

  let rect = first;
  while (others.some((other) => other.x === rect.x && other.y === rect.y)) {
    const next = { ...rect, x: rect.x + cascadeStep, y: rect.y + cascadeStep };
    // O deslocamento que sairia da área útil volta ao primeiro lugar.
    if (next.x + next.width > area.x + area.width || next.y + next.height > area.y + area.height) return first;
    rect = next;
  }
  return rect;
}

/** O lugar a gravar: o tamanho de uma janela sem maximizar (`getNormalBounds()`), arredondado, e se estava maximizada. */
export function savedPlace(normal: Rect, maximized: boolean, minimum: WindowMinimum = resultWindowMinimum): SavedResultWindow {
  return { x: Math.round(normal.x), y: Math.round(normal.y), width: Math.max(Math.round(normal.width), minimum.width), height: Math.max(Math.round(normal.height), minimum.height), maximized };
}

/**
 * O tamanho e o lugar de uma janela maximizada sem maximizar. No Linux, o `getNormalBounds()` dela pode ser o tamanho maximizado (a que o atalho do sistema
 * maximizou, a que abriu assim, a que voltou de minimizada): o de antes é o último já lembrado (`before`).
 */
export function beforeMaximized({ normal, bounds, before }: { normal: Rect; bounds: Rect; before: Rect | null }): Rect {
  const { x, y, width, height } = before !== null && sameRect(normal, bounds) ? before : normal;
  return { x, y, width, height };
}

/** Dois retângulos iguais (a conferência dos limites depois de criada a janela, RN-ABAS-010). */
export const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
