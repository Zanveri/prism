import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ResultPlace } from "./workbench-model";

// O gancho com o React simulado (o vitest deste projeto não tem DOM): confere a LIGAÇÃO das teclas com a área de trabalho, a janela, o foco e o bloqueio. A conta
// de para onde cada tecla vai está em `tab-walk.test.ts`.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  return createHookRuntime();
});
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));

const world = vi.hoisted(() => ({
  tabs: [] as { id: string; resultPlace?: string }[],
  activeTabId: null as string | null,
  resultActive: false,
  showEntry: vi.fn<(tabId: string, view: "query" | "result") => void>(),
}));
vi.mock("./workbench-state", () => ({ useWorkbench: () => world }));
vi.mock("../_components/tab-strip", () => ({ tabElementId: (id: string) => `tab-${id}` }));

import { vaultLock } from "@/lib/api/vault-lock";
import { staticPage } from "@/lib/testing/static-page";

import { tabFocus } from "./tab-focus";
import { useTabWalk } from "./use-tab-walk";

type Listener = (event: unknown) => void;

/** A janela: a captura antes, os componentes da página (`page.onKey`) no meio e a bolha depois, como no navegador. */
function fakeWindow() {
  const listeners = new Map<string, { listener: Listener; capture: boolean }[]>();
  const heard = (type: string, capture: boolean) => (listeners.get(type) ?? []).filter((held) => held.capture === capture);
  return {
    addEventListener: (type: string, listener: Listener, capture?: boolean) => void listeners.set(type, [...(listeners.get(type) ?? []), { listener, capture: capture === true }]),
    removeEventListener: (type: string, listener: Listener) => void listeners.set(type, (listeners.get(type) ?? []).filter((held) => held.listener !== listener)),
    fire(type: string, init: Record<string, unknown> = {}) {
      const event = { defaultPrevented: false, preventDefault: vi.fn(() => void (event.defaultPrevented = true)), ...init };
      for (const { listener } of heard(type, true)) listener(event);
      page.onKey(event);
      for (const { listener } of heard(type, false)) listener(event);
      return event;
    },
    count: () => [...listeners.values()].reduce((sum, held) => sum + held.length, 0),
  };
}

const page: { popup: boolean; editorList: boolean; onKey: (event: { preventDefault: () => void }) => void } = { popup: false, editorList: false, onKey: () => {} };
/** Um elemento com o foco, na faixa das abas ou no conteúdo de uma. */
const elementIn = (region: "strip" | "content") => ({ tagName: "BUTTON", closest: (selector: string) => (selector === `[data-tab-${region}]` ? {} : null) }) as unknown as Element;
const focused: string[] = [];
let fake: ReturnType<typeof fakeWindow>;

beforeEach(() => {
  fake = fakeWindow();
  Object.assign(page, { popup: false, editorList: false, onKey: () => {} });
  focused.length = 0;
  vi.stubGlobal("window", fake);
  vi.stubGlobal("document", {
    querySelectorAll: (selector: string) => (page.popup || (page.editorList && selector.includes(".cm-tooltip")) ? [{}] : []),
    getElementById: (id: string) => ({ focus: () => void focused.push(id) }),
    activeElement: elementIn("strip"),
  });
  Object.assign(world, { tabs: [], activeTabId: null, resultActive: false });
  vi.clearAllMocks();
  world.showEntry.mockImplementation((tabId, view) => {
    Object.assign(world, { activeTabId: tabId, resultActive: view === "result" });
    render();
  });
});

afterEach(() => {
  rt.unmount();
  vi.unstubAllGlobals();
  vaultLock.reset();
});

function render(onScreen = true) {
  rt.render(() => useTabWalk(onScreen));
}

/** As abas dadas (o resultado de cada uma no lugar dado), com a ativa dada. */
function show(ids: string[], active: string | null, places: Record<string, ResultPlace> = {}) {
  Object.assign(world, { tabs: ids.map((id) => ({ id, resultPlace: places[id] })), activeTabId: active, resultActive: false });
  render();
}

const press = (key: string, extra: Record<string, unknown> = {}) => fake.fire("keydown", { key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...extra });
const releaseCtrl = () => fake.fire("keyup", { key: "Control" });

describe("Ctrl+PageDown e Ctrl+PageUp (RN-ABAS-020)", () => {
  it("vão à aba seguinte e à anterior na ordem da faixa, dando a volta, e com o foco na faixa ele fica na faixa", () => {
    show(["a", "b", "c"], "b");

    const event = press("PageDown");
    expect(world.showEntry).toHaveBeenLastCalledWith("c", "query");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(focused).toEqual(["tab-c"]);

    press("PageDown");
    expect(world.showEntry).toHaveBeenLastCalledWith("a", "query");
    press("PageUp");
    expect(world.showEntry).toHaveBeenLastCalledWith("c", "query");
  });

  it("fora da faixa, pedem o foco dentro da aba (RN-ABAS-019), para seguir digitando nela", () => {
    const editor = elementIn("content");
    Object.assign(document, { activeElement: editor });
    show(["a", "b"], "a");

    press("PageDown");

    expect(focused).toEqual([]);
    expect(tabFocus.take("b")).toEqual({ tabId: "b", from: editor, fromPopup: false });
  });

  it("passam pela aba do resultado, que é uma entrada da faixa (RN-ABAS-012)", () => {
    show(["a", "b"], "a", { a: "tab" });

    press("PageDown");
    expect(world.showEntry).toHaveBeenLastCalledWith("a", "result");
    expect(focused).toEqual(["workbench-result-tab-a"]);

    press("PageDown");
    expect(world.showEntry).toHaveBeenLastCalledWith("b", "query");
  });

  it("com o Shift, movem a aba (RN-ABAS-001), e aqui não fazem nada", () => {
    show(["a", "b"], "a");

    const event = press("PageDown", { shiftKey: true });

    expect(world.showEntry).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});

describe("Ctrl+Tab (RN-ABAS-021)", () => {
  beforeEach(() => {
    show(["a", "b", "c"], "a");
    show(["a", "b", "c"], "b");
    show(["a", "b", "c"], "c");
  });

  it("vai à última usada e, depois de soltar o Ctrl, volta: alterna entre duas", () => {
    press("Tab");
    releaseCtrl();
    press("Tab");
    releaseCtrl();
    press("Tab");

    expect(world.showEntry.mock.calls.map(([tabId]) => tabId)).toEqual(["b", "c", "b"]);
    expect(focused).toEqual(["tab-b", "tab-c", "tab-b"]);
  });

  it("com o Ctrl segurado, vai cada vez à usada antes daquela; com o Shift, no sentido contrário", () => {
    press("Tab");
    press("Tab");
    press("Tab", { shiftKey: true });

    expect(world.showEntry.mock.calls.map(([tabId]) => tabId)).toEqual(["b", "a", "b"]);
  });

  it("soltar outra tecla não encerra a volta, e a janela que perde o foco encerra (o Ctrl foi solto em outro lugar)", () => {
    press("Tab");
    fake.fire("keyup", { key: "Tab" });
    press("Tab");
    expect(world.showEntry).toHaveBeenLastCalledWith("a", "query");

    fake.fire("blur");
    press("Tab");
    expect(world.showEntry).toHaveBeenLastCalledWith("c", "query");
  });
});

describe("quando a tecla não troca de aba (RN-ABAS-020 e 021)", () => {
  const keys = [["Ctrl+PageDown", "PageDown"], ["Ctrl+Tab", "Tab"]] as const;

  it.each(keys)("%s com uma aba só não faz nada", (_name, key) => {
    show(["a"], "a");
    const event = press(key);

    expect(world.showEntry).not.toHaveBeenCalled();
    expect(focused).toEqual([]);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it.each(keys)("%s com um diálogo, um menu ou uma lista aberta, ou com o cofre bloqueado, não faz nada", (_name, key) => {
    show(["a", "b"], "a");
    page.popup = true;
    press(key);

    page.popup = false;
    vaultLock.lock();
    press(key);

    expect(world.showEntry).not.toHaveBeenCalled();
  });

  it("a lista que se fecha com a própria tecla (o Tab num seletor aberto) também a segura: vale o que estava aberto quando a tecla desceu", () => {
    show(["a", "b"], "a");
    page.popup = true;
    page.onKey = () => void (page.popup = false);

    press("Tab");
    expect(world.showEntry).not.toHaveBeenCalled();

    // Com a lista já fechada, a tecla seguinte troca.
    press("Tab");
    expect(world.showEntry).toHaveBeenCalledExactlyOnceWith("b", "query");
  });

  it.each(keys)("%s com a lista de sugestões do editor aberta troca de aba, como o Ctrl+W a fecha: a lista é do editor, e some com ele", (_name, key) => {
    show(["a", "b"], "a");
    page.editorList = true;

    press(key);

    expect(world.showEntry).toHaveBeenCalledExactlyOnceWith("b", "query");
  });

  it.each(keys)("%s com uma lista que faz parte da tela (os papéis das Permissões, também atrás de outra aba) e um menu fechado que ficou na página troca de aba", (_name, key) => {
    show(["a", "b"], "a");
    const html = '<div data-tab-content="" hidden=""><div role="listbox"></div></div><div data-tab-content=""><div role="listbox"></div><div role="menu" hidden=""></div></div>';
    Object.assign(document, staticPage(html));

    press(key);

    expect(world.showEntry).toHaveBeenCalledExactlyOnceWith("b", "query");
  });

  it("a tecla que um componente já tratou fica com ele", () => {
    show(["a", "b"], "a");
    page.onKey = (event) => event.preventDefault();

    press("PageDown");

    expect(world.showEntry).not.toHaveBeenCalled();
  });

  it("com outra tela à mostra (Configurações), nenhum ouvinte fica na janela", () => {
    show(["a", "b"], "a");
    expect(fake.count()).toBeGreaterThan(0);

    render(false);

    expect(fake.count()).toBe(0);
  });
});
