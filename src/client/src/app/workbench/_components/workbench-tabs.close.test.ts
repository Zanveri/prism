import { createElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O fechar da janela na área das abas (RN-ABAS-004), com os ganchos do React simulados: o processo principal segura o fechamento e pede à tela
// (`onWindowCloseRequested`), e a janela só fecha quando ela responde (`windows.close`). A área de trabalho, a faixa, os painéis e a ponte são de mentira,
// como no teste do ambiente das abas.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");

  const workbench = { tabs: [] as unknown[], activeTabId: null as string | null, resultActive: false };
  const bridge = { ask: null as ((request: { last: boolean }) => void) | null, close: vi.fn(async () => {}) };
  return { ...createHookRuntime(), workbench, bridge };
});

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-query")>()), useQuery: () => ({ data: [] }), useQueryClient: () => ({}) }));
vi.mock("@/components/ui", () => ({ ConfirmDialog: () => null, useToast: () => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api/bridge", () => ({
  currentWindowId: () => 1,
  onTabWanted: () => () => {},
  onWindowCloseRequested: (listener: (request: { last: boolean }) => void) => {
    rt.bridge.ask = listener;
    return () => (rt.bridge.ask = null);
  },
  sendTabAway: vi.fn(),
  tellWindows: (call: (windows: { close: () => Promise<void> }) => Promise<unknown>) => void call({ close: rt.bridge.close }),
  resultWindowsAvailable: () => false,
  onResultWindowClosed: () => () => {},
  onResultWindowState: () => () => {},
}));
vi.mock("../_lib/data-export/data-exports", () => ({ exportTracker: { count: () => 0, cancelAll: async () => {} } }));
vi.mock("../_lib/data-import/data-imports", () => ({ loadTracker: { cancelAll: async () => {} }, windowTransfers: () => ({ exports: 0, imports: 0, copies: 0 }) }));
vi.mock("../_lib/use-workbench-on-screen", () => ({ useWorkbenchOnScreen: () => true }));
vi.mock("../_lib/workbench-state", () => ({ useWorkbench: () => ({ ...noop, releaseWindow: async () => {}, disconnectLog: { subscribe: () => () => {}, getSnapshot: () => new Set(), forget: () => {}, mark: () => {} }, ...rt.workbench }) }));
vi.mock("./result-host", () => ({ releaseFocusIn: vi.fn(), focusResultIn: vi.fn(), resultHostOf: vi.fn(() => null) }));
vi.mock("./use-script-saving", () => ({ useScriptSaving: () => ({ save: async () => true, dialog: null }) }));
vi.mock("./query-tab", () => ({ QueryTabPanel: () => null }));
vi.mock("./table-tab/table-tab", () => ({ TableTabPanel: () => null }));
vi.mock("./script-dialogs", () => ({ UnsavedScriptsDialog: () => null }));
vi.mock("./unsaved-edits-dialog", () => ({ UnsavedEditsDialog: () => null }));
vi.mock("./workbench-home", () => ({ WorkbenchHome: () => null }));
vi.mock("./tab-strip", () => ({ TabStrip: () => null, panelElementId: (id: string) => `painel-${id}`, tabElementId: (id: string) => `aba-${id}` }));

import { createFakePage } from "@/lib/testing/fake-page";
import { elementsOf } from "@/lib/testing/react-tree";

import { WorkbenchHome } from "./workbench-home";
import { WorkbenchTabs } from "./workbench-tabs";

const noop = Object.fromEntries(["setActiveTab", "updateTab", "setTableView", "openTableTab", "reorderTab", "shiftTab", "markScriptEdited", "switchConnection", "switchDatabase", "holdForWindowClose", "releaseWindowClose", "showEntry", "setResultPlace", "closeTab", "detachTab", "runnerOf"].map((name) => [name, vi.fn()]));

const render = (empty?: ReactElement) => elementsOf(rt.render(() => WorkbenchTabs({ empty }) as ReactElement));

beforeEach(() => {
  vi.clearAllMocks();
  const page = createFakePage();
  vi.stubGlobal("document", page.document);
  vi.stubGlobal("window", page.window);
});

afterEach(() => {
  rt.unmount();
  vi.unstubAllGlobals();
});

describe("fechar a janela sem aba nenhuma (RN-ABAS-004)", () => {
  it("com o primeiro uso à vista, no lugar da tela inicial, o pedido de fechar é respondido e a janela fecha", async () => {
    const found = render(createElement("main", { "data-first-use": "" }));
    expect(found.some((element) => element.props["data-first-use"] === "")).toBe(true);
    expect(found.some((element) => element.type === WorkbenchHome)).toBe(false);

    rt.bridge.ask?.({ last: true });

    await vi.waitFor(() => expect(rt.bridge.close).toHaveBeenCalledTimes(1));
  });

  it("com conexões, a área vazia é a tela inicial, e o pedido de fechar é respondido também", async () => {
    expect(render().some((element) => element.type === WorkbenchHome)).toBe(true);

    rt.bridge.ask?.({ last: true });

    await vi.waitFor(() => expect(rt.bridge.close).toHaveBeenCalledTimes(1));
  });
});
