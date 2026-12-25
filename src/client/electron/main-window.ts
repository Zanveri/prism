import { readResultWindow, type SavedResultWindow } from "./result-window-file";
import { areaOfTitleBar, centered, fitInto, sameRect, savedPlace } from "./result-window-place";
import { appWindowMinimum, type Rect } from "./window-hub";

/**
 * O lugar da janela principal (RN-JANELA-002 a 004), sem depender do Electron: `main-window.json`, ao lado do `result-window.json`, na mesma forma e com a
 * mesma leitura tolerante, a mesma troca de arquivo e o mesmo ritmo de gravação (`result-window-file.ts`). Só o mínimo é outro: o da janela do app. É desta
 * instalação, e não de um usuário (a janela abre antes de se saber quem entra), e é contrato (RN-VERSAO-002).
 */
export const mainWindowFileName = "main-window.json";

/** O lugar lembrado, ou `null` sem arquivo ou com ele estragado: a janela abre como na primeira vez. */
export const readMainWindow = (file: string): SavedResultWindow | null => readResultWindow(file, appWindowMinimum);

/**
 * Onde a janela da abertura reabre: no lugar lembrado, trazido para dentro do monitor com a maior parte da barra de título dele; sem monitor para ela (ele
 * saiu), o tamanho lembrado no centro do monitor principal. Encolhe para caber, mas não abaixo do mínimo da janela, como a janela nova (`newWindowBounds`).
 */
export function placeMainWindow({ remembered, workAreas, primaryWorkArea }: { remembered: SavedResultWindow; workAreas: readonly Rect[]; primaryWorkArea: Rect }): Rect {
  const { x, y, width, height } = remembered;
  const where = areaOfTitleBar(remembered, workAreas);
  const rect = where === undefined ? centered({ width, height }, primaryWorkArea) : fitInto({ x, y, width, height }, where);
  return { ...rect, width: Math.max(rect.width, appWindowMinimum.width), height: Math.max(rect.height, appWindowMinimum.height) };
}

/** Como a janela está agora: os limites dela (`getNormalBounds()` e `getBounds()`), o estado, o monitor onde ela está e o que já se lembrava dela (`before`). */
export type WindowNow = { normal: Rect; bounds: Rect; maximized: boolean; minimized: boolean; fullScreen: boolean; display: { bounds: Rect; workArea: Rect }; before: SavedResultWindow | null };

const covers = (outer: Rect, inner: Rect) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;

/**
 * O que lembrar da janela como ela está, ou `null` quando vale o que já se lembrava: minimizada ou em tela cheia. O sistema pode mudar o tamanho antes de
 * dizer que ela está em tela cheia: sem maximizar, a que cobre o monitor inteiro (também a barra de tarefas) já é isso.
 *
 * Maximizada num monitor, o lugar de antes pode ter ficado em outro (o atalho do sistema que leva a janela de um para o outro). O sistema maximiza a janela no
 * monitor onde ela nasce: o lugar lembrado entra, então, no monitor onde ela está agora.
 *
 * No Linux, o `getNormalBounds()` da janela maximizada pode ser o tamanho maximizado (a que o atalho do sistema maximizou, a que abriu assim, a que voltou de
 * minimizada): o lugar de antes é o já lembrado.
 */
export function placeToRemember({ normal, bounds, maximized, minimized, fullScreen, display, before }: WindowNow): SavedResultWindow | null {
  if (minimized || fullScreen || (!maximized && covers(bounds, display.bounds))) return null;
  if (!maximized) return savedPlace(normal, false, appWindowMinimum);

  const restored = before !== null && sameRect(normal, bounds) ? before : normal;
  return savedPlace(fitInto({ x: restored.x, y: restored.y, width: restored.width, height: restored.height }, display.workArea), true, appWindowMinimum);
}
