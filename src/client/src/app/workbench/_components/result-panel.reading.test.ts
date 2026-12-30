import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GridEditing } from "../_lib/grid-editing";
import type { RowsState } from "../_lib/use-query-runner";

// A leitura do resultado na área dele (seção 48): a barra de localizar em cima da grade, a visão de registro no lugar dela, o painel de cálculo ao lado, os botões
// e as teclas. A área é chamada como função, com os ganchos do React simulados: o que se confere é o que ela entrega às peças e o que as teclas pedem à edição.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  return createHookRuntime();
});
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@/app/settings/_lib/use-preferences", async () => {
  const { defaultPreferences } = await import("@/app/settings/_lib/preferences");
  return { usePreferences: () => ({ preferences: defaultPreferences, update: () => {} }) };
});

import { elementsOf } from "@/lib/testing/react-tree";

import { gridCalcCopy } from "../_lib/grid-calc.copy";
import { gridSelectionCopy } from "../_lib/grid-selection.copy";
import { recordViewCopy } from "../_lib/record-view.copy";
import { workbenchCopy } from "../_lib/workbench.copy";
import { GridCalcPanel } from "./grid-calc-panel";
import { GridFindBar } from "./grid-find-bar";
import { RecordView } from "./record-view";
import { ResultGrid } from "./result-grid";
import { ResultPanel } from "./result-panel";

const noop = () => {};
const rows: RowsState = { status: "rows", id: 1, target: { sql: "select * from loja.pedido", offset: 0 }, columns: [{ name: "id", type: "int4", kind: "number" }, { name: "nome", type: "text", kind: "text" }], rows: [["1", "a"], ["2", "b"]], truncated: new Map(), hasMore: true, totalRows: null, elapsedMs: 3, pages: 1, loadingMore: false, counting: false, cancelling: false, total: null, cursorClosed: false } as unknown as RowsState;

const find = { open: false, rows: null as { shown: number; of: number } | null, onOpen: vi.fn(), onClose: vi.fn(), onNext: vi.fn(), onPrevious: vi.fn() };
const view = { shown: [1, 0], hidden: new Set<number>(), reordered: false, reorder: vi.fn(), resetOrder: vi.fn() };
const calls = { onToggleRecord: vi.fn(), onToggleCalc: vi.fn(), onChooseColumns: vi.fn(), onGoToColumn: vi.fn(), onLoadAll: vi.fn(), onUndo: vi.fn() };
type Over = { find?: Partial<typeof find>; view?: Partial<typeof view>; record?: boolean; calc?: boolean; busy?: boolean; loadAll?: null } & Partial<Omit<GridEditing, "find" | "calc" | "loadAll">>;

function editingOf({ find: finding, view: columns, record = false, calc = false, busy = false, ...over }: Over = {}): GridEditing {
  return {
    bar: { buttons: [], onAction: noop },
    status: null,
    editor: null,
    pending: 0,
    layout: { read: 2, added: [], columns: 2 },
    onUndo: calls.onUndo,
    columnsView: { ...view, ...columns },
    find: { ...find, ...finding },
    recordView: { open: record, onToggle: calls.onToggleRecord },
    calc: { open: calc, onToggle: calls.onToggleCalc },
    loadAll: { busy, onLoad: calls.onLoadAll },
    onLoadAll: calls.onLoadAll,
    onChooseColumns: calls.onChooseColumns,
    onGoToColumn: calls.onGoToColumn,
    ...over,
  } as unknown as GridEditing;
}

const panel = (over: Over = {}, props: Partial<Parameters<typeof ResultPanel>[0]> = {}) => {
  const tree = rt.render(() => ResultPanel({ state: rows, connected: true, onLoadMore: noop, onCount: noop, onRerun: noop, autoLoadMore: true, editing: editingOf(over), ...props } as Parameters<typeof ResultPanel>[0]));
  const all = elementsOf(tree);
  return { all, section: all[0], of: (type: unknown) => all.find((element) => element.type === type), toggle: (label: string) => all.find((element) => element.props.label === label), labeled: (label: string) => all.find((element) => element.props.children === label && typeof element.props.onClick === "function") };
};

/** Uma tecla na área do resultado, com o foco na grade; devolve se a área a tratou. */
function press(section: { props: Record<string, unknown> }, key: string, { code = key, target = { tagName: "DIV" }, ...mods }: { code?: string; target?: unknown; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean; defaultPrevented?: boolean } = {}) {
  const event = { key, code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, defaultPrevented: false, preventDefault: vi.fn(), target, ...mods };
  (section.props.onKeyDown as (event: unknown) => void)(event);
  return event.preventDefault.mock.calls.length > 0;
}

beforeEach(() => {
  vi.clearAllMocks();
  rt.unmount();
});

describe("as teclas da área do resultado (seção 48)", () => {
  it("Ctrl+F localiza, Ctrl+Shift+G vai para a coluna, F8 troca a visão, Alt+End carrega todas", () => {
    const { section } = panel();

    expect(press(section, "f", { code: "KeyF", ctrlKey: true })).toBe(true);
    expect(find.onOpen).toHaveBeenCalledTimes(1);
    expect(press(section, "G", { code: "KeyG", ctrlKey: true, shiftKey: true })).toBe(true);
    expect(calls.onGoToColumn).toHaveBeenCalledTimes(1);
    expect(press(section, "F8")).toBe(true);
    expect(calls.onToggleRecord).toHaveBeenCalledTimes(1);
    expect(press(section, "End", { altKey: true })).toBe(true);
    expect(calls.onLoadAll).toHaveBeenCalledTimes(1);
  });

  it("F3 e Esc só valem com a barra aberta; End e F8 com outra tecla junta não são destes atalhos", () => {
    const closed = panel().section;
    expect(press(closed, "F3")).toBe(false);
    expect(press(closed, "Escape")).toBe(false);
    expect(press(closed, "End", { ctrlKey: true })).toBe(false);
    expect(press(closed, "F8", { shiftKey: true })).toBe(false);

    const { section } = panel({ find: { open: true } });
    press(section, "F3");
    press(section, "F3", { shiftKey: true });
    press(section, "Escape");
    expect([find.onNext, find.onPrevious, find.onClose].map((call) => call.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("no campo de localizar, F8 e Ctrl+Shift+G valem; nos outros campos da área, não", () => {
    const field = (search: boolean) => ({ nodeType: 1, tagName: "INPUT", closest: (selector: string) => (search && selector === '[role="search"]' ? {} : null) });
    const { section } = panel({ find: { open: true } });
    expect(press(section, "F8", { target: field(true) })).toBe(true);
    expect(calls.onToggleRecord).toHaveBeenCalledTimes(1);
    expect(press(section, "G", { code: "KeyG", ctrlKey: true, shiftKey: true, target: field(true) })).toBe(true);
    expect(calls.onGoToColumn).toHaveBeenCalledTimes(1);
    expect(press(section, "F8", { target: field(false) })).toBe(false);
  });

  it("com o campo de edição aberto, ou com a tecla já tratada pela grade, nada acontece", () => {
    expect(press(panel({ editor: { row: 0, column: 0, draft: "x" } }).section, "F8")).toBe(false);
    expect(press(panel().section, "F8", { defaultPrevented: true })).toBe(false);
    expect(press(panel({}, { collapsed: true }).section, "F8")).toBe(false);
  });
});

describe("as peças da leitura na área do resultado (seção 48)", () => {
  it("a grade recebe as colunas à vista e o arraste delas", () => {
    const grid = panel().of(ResultGrid)!;
    expect(grid.props.columnOrder).toEqual([1, 0]);
    expect(grid.props.onReorderColumns).toBe(view.reorder);
  });

  it("a visão de registro toma o lugar da grade, e o botão fica apertado", () => {
    const shown = panel({ record: true });
    expect(shown.of(ResultGrid)).toBeUndefined();
    expect(shown.of(RecordView)!.props.rows).toBe(rows.rows);
    expect(shown.toggle(recordViewCopy.button)!.props).toMatchObject({ pressed: true, compact: false });
  });

  it("trocar a grade pela visão, e sair a barra de localizar, passa pela caixa que devolve o foco", () => {
    // A caixa vigiada é outra a cada troca (`key`): a que sai da página com o foco o entrega à que entra.
    const watchedOver = (over: Over, type: unknown) => panel(over).all.find((element) => typeof element.props.ref === "function" && elementsOf(element.props.children as ReactNode).some((inner) => inner.type === type))!;
    const grid = watchedOver({}, ResultGrid);
    const record = watchedOver({ record: true }, RecordView);
    expect(grid.key).not.toBe(record.key);
    expect(watchedOver({ find: { open: true } }, GridFindBar).props.ref).toBe(watchedOver({ find: { open: true } }, ResultGrid).props.ref);
  });

  it("a barra de localizar só com ela aberta; o cálculo ao lado da grade, com o \"Carregar todas\"", () => {
    expect(panel().of(GridFindBar)).toBeUndefined();
    expect(panel({ find: { open: true } }).of(GridFindBar)).toBeDefined();
    const { of, toggle } = panel({ calc: true });
    expect(of(GridCalcPanel)!.props).toMatchObject({ hasMore: true, onLoadAll: calls.onLoadAll });
    expect(toggle(gridCalcCopy.button)!.props.pressed).toBe(true);
  });

  it("com linhas ocultas a página seguinte não vem sozinha ao rolar (RN-CONFIG-005)", () => {
    expect(panel().of(ResultGrid)!.props.onReachEnd).toBeDefined();
    expect(panel({ find: { open: true, rows: { shown: 1, of: 2 } } }).of(ResultGrid)!.props.onReachEnd).toBeUndefined();

    const says = (over: Over, text: string) => panel(over).all.some((element) => element.props.children === text);
    expect(says({}, workbenchCopy.result.loadedHintAuto(2))).toBe(true);
    expect(says({ record: true }, workbenchCopy.result.loadedHint(2))).toBe(true);
    expect(says({ find: { open: true, rows: { shown: 1, of: 2 } } }, workbenchCopy.result.loadedHint(2))).toBe(true);
  });

  it("o botão das colunas ocultas diz quantas são e abre a escolha; sem nenhuma, não aparece", () => {
    expect(panel().labeled("1 coluna oculta")).toBeUndefined();
    const button = panel({ view: { shown: [0], hidden: new Set([1]) } }).labeled("1 coluna oculta")!;
    (button.props.onClick as () => void)();
    expect(calls.onChooseColumns).toHaveBeenCalledTimes(1);
  });

  it("com as abas do script na barra, os botões são só o ícone, com o nome para o leitor de tela: as abas precisam do espaço", () => {
    const tabs = { items: [], selected: "1", onSelect: noop } as unknown as Parameters<typeof ResultPanel>[0]["tabs"];
    const { all, toggle } = panel({ view: { shown: [0], hidden: new Set([1]) } }, { tabs });
    expect(toggle(recordViewCopy.button)!.props.compact).toBe(true);
    expect(toggle(gridCalcCopy.button)!.props.compact).toBe(true);
    expect(all.find((element) => element.props["aria-label"] === "1 coluna oculta")!.props.children).not.toBe("1 coluna oculta");
  });

  it("\"Carregar todas\" ao lado do \"Carregar mais\", nos dois rodapés; carregando, desabilitado; sem o que carregar, some", () => {
    const records = { name: "loja.pedido", onRefresh: noop, onCancel: noop, onExport: noop, waiting: false, disconnected: false };
    const label = gridSelectionCopy.loadAll.button;
    for (const props of [{}, { records }]) {
      expect(panel({}, props).labeled(label)!.props.disabled).toBe(false);
      expect(panel({ busy: true }, props).labeled(label)!.props.disabled).toBe(true);
      expect(panel({ loadAll: null }, props).labeled(label)).toBeUndefined();
    }
  });
});
