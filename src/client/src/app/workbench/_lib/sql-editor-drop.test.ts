import { describe, expect, it, vi } from "vitest";

import { createSqlEditorDropRegistry, type SqlEditorDropTarget } from "./sql-editor-drop";

function fakeTarget(rect: { left: number; top: number; width: number; height: number }, ownerDocument: unknown = {}) {
  const previewDrop = vi.fn();
  const clearDrop = vi.fn();
  const dropText = vi.fn(() => true);
  const element = {
    ownerDocument,
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height }),
  } as unknown as HTMLElement;

  const target: SqlEditorDropTarget = {
    dom: () => element,
    previewDrop,
    clearDrop,
    dropText,
  };
  return { target, previewDrop, clearDrop, dropText };
}

describe("registro de alvos de soltura no editor SQL", () => {
  it("encontra o editor visível sob o ponteiro e ignora editores ocultos ou fora da área", () => {
    const registry = createSqlEditorDropRegistry();
    const doc = {};
    const hidden = fakeTarget({ left: 0, top: 0, width: 0, height: 0 }, doc);
    const visible = fakeTarget({ left: 100, top: 50, width: 500, height: 250 }, doc);

    const unregHidden = registry.register(hidden.target);
    const unregVisible = registry.register(visible.target);

    expect(registry.findAt({ x: 200, y: 120 }, doc as Document)).toBe(visible.target);
    expect(registry.findAt({ x: 50, y: 120 }, doc as Document)).toBeNull();
    expect(registry.findAt({ x: 200, y: 120 }, {} as Document)).toBeNull();

    registry.clearAll();
    expect(visible.clearDrop).toHaveBeenCalledTimes(1);

    unregVisible();
    unregHidden();
    expect(registry.findAt({ x: 200, y: 120 }, doc as Document)).toBeNull();
  });
});
