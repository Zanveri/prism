import { EditorState } from "@codemirror/state";
import { EditorView, type DOMEventHandlers } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/ui";

import type { ObjectNames } from "./database-sessions.schema";
import { defaultSchemasOf, linkCatalog, tableLinkAt, type TableLink } from "./table-links";
import { tableLinks } from "./table-link-extension";

const informix: Engine = 3;

function fakeView(state: EditorState, offsetForCoords: number | null) {
  return {
    state,
    posAtCoords: () => offsetForCoords,
    coordsAtPos: () => ({ left: 0, right: 10, top: 0, bottom: 16 }),
    plugin: () => ({ onPointer: vi.fn(), isDestroyed: () => false }),
    dispatch: vi.fn(),
  } as unknown as EditorView;
}

afterEach(() => vi.restoreAllMocks());

describe("tableLinks: Ctrl+clique sob demanda sem barra lateral aberta ou sem conexão prévia", () => {
  it("carrega o catálogo sob demanda no Ctrl+clique direto sobre uma tabela e abre a aba dela assim que responder", async () => {
    let captured: DOMEventHandlers<unknown> | undefined;
    const orig = EditorView.domEventHandlers.bind(EditorView);
    vi.spyOn(EditorView, "domEventHandlers").mockImplementation((handlers) => {
      captured = handlers;
      return orig(handlers);
    });

    let names: ObjectNames | undefined;
    const open = vi.fn<(link: TableLink) => void>();
    const ensureCatalog = vi.fn(async () => {
      names = {
        schemas: [{ name: "usr_migration_stock_manager", isSystem: false, tables: ["items", "item_packages"], views: [] }],
        truncated: false,
      };
      return true;
    });

    const ext = tableLinks({
      engine: () => informix,
      find: (sql, offset, tokens) => tableLinkAt(sql, offset, informix, linkCatalog([], names), defaultSchemasOf(informix, "api_user"), tokens),
      open,
      needsCatalog: () => names === undefined,
      ensureCatalog,
      mac: false,
    });

    const state = EditorState.create({ doc: "select * from items", extensions: [ext] });
    const preventDefault = vi.fn();

    // Offset 16 cai dentro de "items" (posições 14..19).
    const handled = captured?.mousedown?.(
      { button: 0, ctrlKey: true, metaKey: false, clientX: 5, clientY: 5, preventDefault } as unknown as MouseEvent,
      fakeView(state, 16),
    );

    expect(handled).toBe(true);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(ensureCatalog).toHaveBeenCalledTimes(1);

    await vi.waitFor(() => {
      expect(open).toHaveBeenCalledExactlyOnceWith({
        from: 14,
        to: 19,
        schema: "usr_migration_stock_manager",
        name: "items",
      });
    });
  });

  it("não dispara ensureCatalog ao dar Ctrl+clique em palavra reservada ou texto entre aspas simples", () => {
    let captured: DOMEventHandlers<unknown> | undefined;
    const orig = EditorView.domEventHandlers.bind(EditorView);
    vi.spyOn(EditorView, "domEventHandlers").mockImplementation((handlers) => {
      captured = handlers;
      return orig(handlers);
    });

    const ensureCatalog = vi.fn(async () => true);
    const open = vi.fn<(link: TableLink) => void>();
    const ext = tableLinks({
      engine: () => informix,
      find: () => null,
      open,
      needsCatalog: () => true,
      ensureCatalog,
      mac: false,
    });

    const state = EditorState.create({ doc: "select 'items' from t", extensions: [ext] });
    const preventDefault = vi.fn();

    // Offset 2 cai em "select" (palavra reservada), offset 10 cai em "'items'" (string).
    expect(captured?.mousedown?.({ button: 0, ctrlKey: true, metaKey: false, clientX: 5, clientY: 5, preventDefault } as unknown as MouseEvent, fakeView(state, 2))).toBe(false);
    expect(captured?.mousedown?.({ button: 0, ctrlKey: true, metaKey: false, clientX: 5, clientY: 5, preventDefault } as unknown as MouseEvent, fakeView(state, 10))).toBe(false);
    expect(ensureCatalog).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});
