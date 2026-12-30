import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/ui";

import type { AutoRefreshBlocker, AutoRefreshState } from "./auto-refresh";
import type { QueryRunner, RowsState, RunnerState } from "./use-query-runner";

// A seleção da grade (RN-GRADE-001) e o que age sobre ela (RN-GRADE-002, 004 e 015, RN-EDIT-004 e 013 a 016), pelo gancho da edição com os ganchos do React
// simulados (`createHookRuntime`): o que se confere é o que ele entrega à grade e à área de resultado, e o que ele faz com a área de transferência, com as
// pendências, com a faixa e com o executor. As decisões puras têm teste próprio (`grid-selection.test.ts`, `grid-copy.test.ts`, `cell-menu.test.ts`).
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  return {
    ...createHookRuntime(),
    service: { editTargetOrRefuse: vi.fn(), saveEditsOrRefuse: vi.fn(), previewEditsOrRefuse: vi.fn(), sqlTargetOrRefuse: vi.fn() },
    toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
    cells: { resultCells: vi.fn() },
    // O cache da tela: a lista das conexões diz o somente leitura (RN-PROT-002); sem ela, nada.
    client: { getQueryData: vi.fn<(key: unknown) => unknown>(() => undefined) },
  };
});

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-query")>()), useQueryClient: () => rt.client }));
vi.mock("@/components/ui/toast", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui/toast")>()), useToast: () => rt.toast }));
vi.mock("@/lib/api/mutation-cache", () => ({ throughMutationCache: (_client: unknown, work: () => Promise<unknown>) => work() }));
vi.mock("./record-edits.service", () => rt.service);
vi.mock("./full-values.service", () => rt.cells);

import { selectAll, selectColumn, selectRow } from "./grid-selection";
import { gridSelectionCopy } from "./grid-selection.copy";
import type { EditTarget } from "./record-edits.schema";
import { forgetExcept } from "./tab-memory";
import { loadRestLimit, useRecordEdits } from "./use-record-edits";
import type { LoadMoreOutcome } from "./use-query-runner";

// A Leva 2 (seção 48) pelo gancho da edição: as colunas ocultas, o "Localizar" com as linhas que casam, e o "Carregar todas".

const pg: Engine = 1;
const selection = gridSelectionCopy;

const columns: RowsState["columns"] = [
  { name: "id", type: "int4", kind: "number" },
  { name: "Nome", type: "text", kind: "text" },
];
const target: EditTarget = {
  tables: [{ schema: "loja", name: "pedidos", key: [0], editable: true, reason: null }],
  columns: [
    { table: 0, baseColumn: "id", editable: true, reason: null, nullable: false, generated: null },
    { table: 0, baseColumn: "Nome", editable: true, reason: null, nullable: true, generated: null },
  ],
  rowOperations: true,
  oneAtATime: false,
};

const page = (from: number, count: number) => Array.from({ length: count }, (_, index) => [`${from + index + 1}`, `n${from + index + 1}`]);

function rowsState(over: Partial<RowsState> = {}): RowsState {
  return { status: "rows", id: 1, target: { sql: "select 1", offset: 0 }, columns, rows: page(0, 3), truncated: new Map(), hasMore: false, totalRows: null, elapsedMs: 3, pages: 1, loadingMore: false, cancelling: false, cursorClosed: false, total: null, counting: false, resultId: "r1", ...over };
}

/**
 * O executor de mentira: `pages` é quantas páginas o "Carregar mais" ainda traz, de `size` linhas, até o fim; `fail` faz a próxima falhar com a mensagem do
 * banco. Cada página entra no estado do executor, como no de verdade, e o gancho a lê de lá.
 */
function fakeRunner(initial: RunnerState, { pages = 0, size = 2, fail = null as string | null } = {}) {
  let left = pages;
  const runner = {
    state: initial,
    subscribe: () => () => {},
    getState: (): RunnerState => runner.state,
    sessionOf: () => "s1",
    script: { getState: () => null },
    loadMore: vi.fn(async (): Promise<LoadMoreOutcome> => {
      const now = runner.state;
      if (now.status !== "rows") return { kind: "gone" };
      if (fail !== null) return { kind: "failed", message: fail };
      if (!now.hasMore) return { kind: "end" };
      left -= 1;
      runner.state = { ...now, rows: [...now.rows, ...page(now.rows.length, size)], hasMore: left > 0, pages: now.pages + 1 };
      return { kind: "loaded" };
    }),
    autoRefresh: { subscribe: () => () => {}, getState: (): AutoRefreshState => ({ status: "off", stopped: null }), blocker: (): AutoRefreshBlocker | null => null, start: vi.fn(), stop: vi.fn(), pause: vi.fn() },
  };
  return runner;
}

type Extra = Partial<Parameters<typeof useRecordEdits>[0]>;

function mount(runner: ReturnType<typeof fakeRunner>, extra: Extra = {}) {
  const params = { tabId: "t1", runner: runner as unknown as QueryRunner, connectionId: "c1", engine: pg, onSaved: vi.fn(), ...extra };
  const show = (change: Extra = {}) => {
    Object.assign(params, change);
    return rt.render(() => useRecordEdits({ ...params, state: runner.state }));
  };
  return { show, params };
}

const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const chooseColumn = (view: ReturnType<typeof mount>, column: number) => view.show().editing!.onSelection((held, grid) => selectColumn(held, column, grid));
const items = (view: ReturnType<typeof mount>) => view.show().menu!.groups.flat();

let clipboard: { writeText: ReturnType<typeof vi.fn>; readText: ReturnType<typeof vi.fn> };

beforeEach(() => {
  vi.clearAllMocks();
  forgetExcept(new Set());
  rt.service.editTargetOrRefuse.mockImplementation(async () => ({ ok: true, data: target }));
  rt.client.getQueryData.mockImplementation(() => undefined);
  clipboard = { writeText: vi.fn(async () => {}), readText: vi.fn(async () => "") };
  vi.stubGlobal("navigator", { clipboard, platform: "Win32" });
});
afterEach(() => {
  rt.unmount();
  vi.unstubAllGlobals();
});


const wide: RowsState["columns"] = [
  { name: "id", type: "int4", kind: "number" },
  { name: "nome", type: "text", kind: "text" },
  { name: "obs", type: "text", kind: "text" },
];
const wideTarget: EditTarget = { ...target, columns: [...target.columns, { table: 0, baseColumn: "obs", editable: true, reason: null, nullable: true, generated: null }] };
const people = (over: Partial<RowsState> = {}) =>
  rowsState({ columns: wide, rows: [["1", "Ana", null], ["2", "Bruno", null], ["3", "Mariana", null], ["4", "Caio", null]], ...over });
/** Espera a busca: a pausa da digitação e as partes dela. */
const searched = async (view: ReturnType<typeof mount>) => {
  view.show();
  await new Promise((resolve) => setTimeout(resolve, 200));
  await settle();
  // A primeira volta leva a célula ativa à achada, num efeito; a segunda é o redesenho que o React faria.
  view.show();
  return view.show().editing!;
};
const menuItem = (view: ReturnType<typeof mount>, id: string) =>
  items(view)
    .flatMap((item) => [item, ...(item.submenu?.groups ?? []).flatMap((group) => (Array.isArray(group) ? group : group.items))])
    .find((item) => item.id === id)!;
const openMenuAt = async (view: ReturnType<typeof mount>, row: number, column: number) => {
  view.show().editing!.onMenu({ row, column }, { x: 0, y: 0 }, false);
  await settle();
  view.show();
};

describe("as colunas ocultas (RN-GRADE-024 a 027)", () => {
  beforeEach(() => rt.service.editTargetOrRefuse.mockImplementation(async () => ({ ok: true, data: wideTarget })));

  it("ocultar pelo menu tira a coluna da grade e da seleção, e a célula ativa passa à seguinte na mesma linha", async () => {
    const view = mount(fakeRunner(people()));
    await openMenuAt(view, 2, 1);
    expect(menuItem(view, "columns:hide")).toMatchObject({ label: "Ocultar coluna" });
    view.show().menu!.onChoose("columns:hide");

    const { editing } = view.show();
    expect(editing!.columnsView!.shown).toEqual([0, 2]);
    expect(editing!.layout.order).toEqual([0, 2]);
    expect(editing!.active).toEqual({ row: 2, column: 2 });
    // Voltam todas pelo menu, com o item desabilitado quando não há nenhuma oculta.
    await openMenuAt(view, 0, 0);
    view.show().menu!.onChoose("columns:showAll");
    expect(view.show().editing!.columnsView!.shown).toEqual([0, 1, 2]);
    await openMenuAt(view, 0, 0);
    expect(menuItem(view, "columns:showAll")).toMatchObject({ disabled: true, hint: "Nenhuma coluna está oculta." });
  });

  it("a última coluna, ocultada, leva a célula ativa à anterior; com todas escolhidas, o item diz por que não vale", async () => {
    const view = mount(fakeRunner(people()));
    await openMenuAt(view, 1, 2);
    view.show().menu!.onChoose("columns:hide");
    expect(view.show().editing!.active).toEqual({ row: 1, column: 1 });

    view.show().editing!.onSelection((held, grid) => selectColumn(held, 0, grid));
    view.show().editing!.onSelection((held, grid) => ({ ...selectColumn(held, 0, grid), shape: { kind: "columns", columns: [0, 1] } }));
    await openMenuAt(view, 1, 0);
    expect(menuItem(view, "columns:hide")).toMatchObject({ label: "Ocultar as 2 colunas", disabled: true, hint: "Ao menos uma coluna fica à vista." });
  });

  it("com linhas inteiras escolhidas, oculta a da célula ativa", async () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.onActivate({ row: 0, column: 1 });
    view.show().editing!.onSelection((held, grid) => selectRow(held, 0, grid));
    await openMenuAt(view, 0, 1);
    view.show().menu!.onChoose("columns:hide");
    expect(view.show().editing!.columnsView!.shown).toEqual([0, 2]);
  });

  it("as vazias somem, e a coluna volta sozinha quando a pessoa põe um valor nela", async () => {
    const view = mount(fakeRunner(people()));
    await openMenuAt(view, 0, 0);
    view.show().menu!.onChoose("columns:hideEmpty");
    expect(view.show().editing!.columnsView!.shown).toEqual([0, 1]);
    await openMenuAt(view, 0, 0);
    expect(menuItem(view, "columns:hideEmpty")).toMatchObject({ disabled: true, hint: "Nenhuma coluna à vista está vazia nas linhas carregadas." });
  });

  it("a exportação abre marcadas as que estão à vista, e as inteiras escolhidas valem mais", () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.columnsView!.hide([0]);
    expect(view.show().checkedColumns()).toEqual({ checkedColumns: [1, 2], checkedBy: "shown" });
    chooseColumn(view, 2);
    expect(view.show().checkedColumns()).toEqual({ checkedColumns: [2], checkedBy: "chosen" });
  });

  it("o copiar leva as colunas na ordem da grade, sem a oculta", async () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.columnsView!.reorder([1, 0, 2]);
    view.show().editing!.columnsView!.hide([2]);
    view.show().editing!.onSelection((held, grid) => selectAll(held, grid));
    view.show().editing!.onCopy();
    await settle();
    expect(clipboard.writeText).toHaveBeenCalledWith("Ana\t1\nBruno\t2\nMariana\t3\nCaio\t4");
  });

  it("o Aplicar do Escolher colunas que tira a da célula ativa leva a ativa à seguinte à vista", () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.onActivate({ row: 2, column: 1 });
    view.show().editing!.onChooseColumns!();
    const dialog = view.show().columnsDialog!;
    dialog.view.showOnly([0, 2]);
    dialog.onClose();

    const { editing } = view.show();
    expect(editing!.columnsView!.shown).toEqual([0, 2]);
    expect(editing!.active).toEqual({ row: 2, column: 2 });
  });

  it("ocultar a coluna da célula ativa com linhas inteiras escolhidas mantém as linhas escolhidas", async () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.onActivate({ row: 0, column: 1 });
    view.show().editing!.onSelection((held, grid) => selectRow(held, 1, grid));
    await openMenuAt(view, 1, 1);
    view.show().menu!.onChoose("columns:hide");

    const { editing } = view.show();
    expect(editing!.columnsView!.shown).toEqual([0, 2]);
    expect(editing!.selection.shape).toEqual({ kind: "rows", rows: { read: [[1, 1]], added: [] } });
    expect(editing!.active).toEqual({ row: 1, column: 2 });
  });

  it("ir para uma coluna oculta a mostra, e leva a célula ativa a ela na linha em que estava", () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.columnsView!.hide([1]);
    view.show().editing!.onActivate({ row: 3, column: 0 });
    view.show().editing!.onGoToColumn!();
    const dialog = view.show().columnsDialog!;
    expect(dialog).toMatchObject({ kind: "goTo", active: 0 });
    dialog.onClose();
    dialog.onGo(1);

    const now = view.show();
    expect(now.columnsDialog).toBeNull();
    expect(now.editing!.columnsView!.shown).toEqual([0, 1, 2]);
    expect(now.editing!.active).toEqual({ row: 3, column: 1 });
    expect(now.editing!.columnAsked).toEqual({ column: 1, seq: 1 });
  });

  it("a linha nova escolhe uma coluna que se edita e está à vista", async () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.columnsView!.hide([0]);
    view.show().editing!.bar.onAction("newRow");
    await settle();
    expect(view.show().editing!.active).toEqual({ row: 4, column: 1 });
  });
});

describe("localizar e as linhas que casam (RN-GRADE-028 e 029)", () => {
  const find = async (view: ReturnType<typeof mount>, query: string) => {
    view.show().editing!.find!.onOpen();
    view.show().editing!.find!.onQuery(query);
    return searched(view);
  };

  it("digitar procura no texto da célula, marca as achadas e leva a ativa à primeira a partir dela", async () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.onActivate({ row: 1, column: 0 });
    const editing = await find(view, "ana");

    expect(editing.find).toMatchObject({ open: true, total: 2, current: 2, searching: false, loadedOnly: null });
    expect(editing.active).toEqual({ row: 2, column: 1 });
    expect([...editing.found!.keys()]).toEqual([0, 2]);
    // A próxima dá a volta, e a anterior volta para ela.
    editing.find!.onNext();
    expect(view.show().editing!.active).toEqual({ row: 0, column: 1 });
    view.show().editing!.find!.onPrevious();
    expect(view.show().editing!.active).toEqual({ row: 2, column: 1 });
  });

  it("só as linhas que casam: as outras saem da grade e da seleção, com os números de sempre, e o fechar as devolve", async () => {
    const view = mount(fakeRunner(people()));
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);

    const { editing } = view.show();
    expect(editing!.layout.shown).toEqual([0, 2]);
    expect(editing!.find!.rows).toEqual({ shown: 2, of: 4 });
    editing!.onSelection((held, grid) => selectAll(held, grid));
    view.show().editing!.onCopy();
    await settle();
    expect(clipboard.writeText).toHaveBeenCalledWith("1\tAna\t\n3\tMariana\t");
    expect(view.show().inView(view.params.runner.getState() as RowsState)).toEqual({ rows: [0, 2], columns: [0, 1, 2] });

    view.show().editing!.find!.onClose();
    expect(view.show().editing!.layout.shown).toBeUndefined();
    expect(view.show().editing!.found).toBeUndefined();
  });

  it("com linhas ocultas o nome da coluna escolhe as células à vista; com todas de volta, a coluna inteira", async () => {
    const view = mount(fakeRunner(people()));
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);
    chooseColumn(view, 1);
    expect(view.show().editing!.selection.shape.kind).toBe("cells");
    view.show().editing!.find!.onOnlyMatching(false);
    expect(view.show().editing!.selection.shape).toEqual({ kind: "columns", columns: [1] });
  });

  it("editar a célula que casava não tira a linha da vista; ligar o botão de novo confere", async () => {
    const view = mount(fakeRunner(people()));
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);
    view.show().editing!.onActivate({ row: 2, column: 1 });
    view.show().editing!.onEdit({ row: 2, column: 1 });
    await settle();
    view.show().editing!.onDraft("Outra");
    view.show().editing!.onCommit();
    await settle();

    const after = await searched(view);
    expect(after.find!.total).toBe(1);
    expect(after.layout.shown).toEqual([0, 2]);
    after.find!.onOnlyMatching(false);
    view.show().editing!.find!.onOnlyMatching(true);
    expect(view.show().editing!.layout.shown).toEqual([0]);
  });

  it("as linhas que chegam depois entram na busca, sem mover a célula ativa, e só as que casam aparecem", async () => {
    const runner = fakeRunner(people({ hasMore: true }), { pages: 1, size: 0 });
    const view = mount(runner);
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);
    expect(view.show().editing!.find!.loadedOnly).toBe(4);
    const before = view.show().editing!.active;
    const now = runner.state as RowsState;
    // A lista das lidas cresce no lugar, como no executor de verdade.
    (now.rows as (string | null)[][]).push(["5", "Hanai", null], ["6", "Luana", null]);
    runner.state = { ...now, hasMore: false };

    const editing = await searched(view);
    expect(editing.find).toMatchObject({ total: 4, loadedOnly: null, rows: { shown: 4, of: 6 } });
    expect(editing.layout.shown).toEqual([0, 2, 4, 5]);
    expect(editing.active).toEqual(before);
  });

  it("a coluna oculta não é procurada, e a expressão inválida não acha nada nem oculta linha", async () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.columnsView!.hide([1]);
    expect((await find(view, "ana")).find!.total).toBe(0);
    view.show().editing!.find!.onOnlyMatching(true);
    expect(view.show().editing!.layout.shown).toEqual([]);

    view.show().editing!.find!.onOptions({ matchCase: false, wholeWord: false, regex: true });
    view.show().editing!.find!.onQuery("(");
    const editing = await searched(view);
    expect(editing.find).toMatchObject({ invalidRegex: true, total: 0, rows: null });
    expect(editing.layout.shown).toBeUndefined();
  });

  it("só na seleção: procura nas células de quando foi ligada, que continuam escolhidas ao andar, e uma execução nova a desliga", async () => {
    const runner = fakeRunner(people());
    const view = mount(runner);
    view.show().editing!.onActivate({ row: 1, column: 1 });
    expect(view.show().editing!.find!.selectionAvailable).toBe(false);
    view.show().editing!.onSelection((held, grid) => selectRow(held, 2, grid));
    view.show().editing!.find!.onOpen();
    expect(view.show().editing!.find!.selectionAvailable).toBe(true);
    view.show().editing!.find!.onInSelection(true);
    view.show().editing!.find!.onQuery("ana");

    const editing = await searched(view);
    expect(editing.find).toMatchObject({ inSelection: true, total: 1, current: 1 });
    expect(editing.selection.shape.kind).toBe("rows");
    expect(editing.active).toEqual({ row: 2, column: 1 });

    runner.state = { ...(people() as RowsState), id: 2, resultId: "r2" };
    expect((await searched(view)).find).toMatchObject({ inSelection: false, total: 2 });
  });

  it("só as linhas que casam: trocar o texto leva a célula ativa à primeira achada do texto novo", async () => {
    const view = mount(fakeRunner(people()));
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);
    expect(view.show().editing!.layout.shown).toEqual([0, 2]);

    const editing = await find(view, "bruno");
    expect(editing.layout.shown).toEqual([1]);
    expect(editing.active).toEqual({ row: 1, column: 1 });
    // O fechar mostra todas, e a célula ativa fica na achada.
    editing.find!.onClose();
    expect(view.show().editing!.active).toEqual({ row: 1, column: 1 });
  });

  it("ir à achada que já é a célula ativa, e o Esc nela, pedem à grade que a traga à vista", async () => {
    const view = mount(fakeRunner(people()));
    const editing = await find(view, "bruno");
    expect(editing.find).toMatchObject({ total: 1, current: 1 });
    const seq = editing.revealSeq!;
    expect(seq).toBeGreaterThan(0);

    editing.find!.onNext();
    expect(view.show().editing!.revealSeq).toBe(seq + 1);
    view.show().editing!.find!.onClose();
    expect(view.show().editing!.revealSeq).toBe(seq + 2);
    // Sem nenhuma achada, não há aonde ir.
    const none = await find(view, "zzz");
    const still = none.revealSeq;
    none.find!.onClose();
    expect(view.show().editing!.revealSeq).toBe(still);
  });

  it("o pedido de foco da barra vale uma vez: a que volta à tela com as linhas não o atende de novo", () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.find!.onOpen();
    const { focusSeq, takeFocus } = view.show().editing!.find!;
    expect(takeFocus(focusSeq)).toBe(true);
    expect(view.show().editing!.find!.takeFocus(focusSeq)).toBe(false);
    view.show().editing!.find!.onOpen();
    const again = view.show().editing!.find!;
    expect(again.takeFocus(again.focusSeq)).toBe(true);
  });

  it("com linhas ocultas, a coluna inteira continua sendo a escolha de uma coluna, e o Salvar que tira linhas muda o lugar delas", async () => {
    const runner = fakeRunner(people());
    const view = mount(runner);
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);
    expect(view.show().editing!.columnsChosen).toBe(false);
    chooseColumn(view, 1);
    expect(view.show().editing!).toMatchObject({ columnsChosen: true, selection: { shape: { kind: "cells" } } });

    const before = view.show().editing!.rowsPlace!;
    const now = runner.state as RowsState;
    runner.state = { ...now, rows: now.rows.slice(1), sourceRows: [1, 2, 3] };
    expect(view.show().editing!.rowsPlace).toBeGreaterThan(before);
  });

  it("salvar uma alteração na primeira ou na última linha não mostra as outras nem por um instante", async () => {
    const runner = fakeRunner(people());
    const view = mount(runner);
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);
    const now = runner.state as RowsState;
    runner.state = { ...now, rows: now.rows.map((row, index) => (index === 0 || index === now.rows.length - 1 ? [...row.slice(0, 1), "Outra", ...row.slice(2)] : row)) };

    expect(view.show().editing!.layout.shown).toEqual([0, 2]);
    expect((await searched(view)).layout.shown).toEqual([0, 2]);
  });

  it("salvar uma exclusão refaz a busca nas linhas que ficaram e desliga o Só na seleção", async () => {
    const runner = fakeRunner(people());
    const view = mount(runner);
    view.show().editing!.onSelection((held, grid) => selectRow(held, 2, grid));
    view.show().editing!.find!.onOpen();
    view.show().editing!.find!.onInSelection(true);
    expect((await find(view, "ana")).find).toMatchObject({ inSelection: true, total: 1 });
    const now = runner.state as RowsState;
    runner.state = { ...now, rows: now.rows.slice(1), sourceRows: [1, 2, 3] };

    const editing = await searched(view);
    expect(editing.find).toMatchObject({ inSelection: false, total: 1 });
    expect([...editing.found!.keys()]).toEqual([1]);
  });

  it("escolher uma célula só, depois de várias, tira o Só na seleção; a busca que anda sozinha não tira", async () => {
    const view = mount(fakeRunner(people()));
    view.show().editing!.onSelection((held, grid) => selectRow(held, 2, grid));
    expect((await find(view, "ana")).find!.selectionAvailable).toBe(true);
    view.show().editing!.find!.onNext();
    expect(view.show().editing!.find!.selectionAvailable).toBe(true);

    view.show().editing!.onActivate({ row: 1, column: 0 });
    expect(view.show().editing!.find!.selectionAvailable).toBe(false);
  });

  it("a linha nova fica à vista com as que casam", async () => {
    const view = mount(fakeRunner(people()));
    await find(view, "ana");
    view.show().editing!.find!.onOnlyMatching(true);
    view.show().editing!.bar.onAction("newRow");
    await settle();
    expect(view.show().editing!.layout.shown).toEqual([0, 2, 4]);
    expect(view.show().editing!.active?.row).toBe(4);
  });
});

describe("carregar todas as linhas (RN-GRADE-030)", () => {
  it("traz as páginas até o fim, sem perguntar num resultado pequeno; sem linhas a carregar, nada", async () => {
    const runner = fakeRunner(rowsState({ hasMore: true }), { pages: 3, size: 2 });
    const view = mount(runner);
    view.show().editing!.loadAll!.onLoad();
    await settle();

    expect(runner.loadMore).toHaveBeenCalledTimes(3);
    expect(view.show().loadQuestion).toBeNull();
    expect(view.show().editing!.loadAll).toBeNull();
    view.show().editing!.onLoadAll!();
    await settle();
    expect(runner.loadMore).toHaveBeenCalledTimes(3);
  });

  it("com o total contado acima de 100.000, pergunta uma vez antes de começar; 'Parar aqui' não pede nada", async () => {
    const runner = fakeRunner(rowsState({ hasMore: true, total: loadRestLimit + 1 }), { pages: 2, size: 2 });
    const view = mount(runner);
    view.show().editing!.onLoadAll!();
    await settle();
    expect(view.show().loadQuestion).toMatchObject({ total: loadRestLimit + 1, loaded: 3 });
    view.show().loadQuestion!.answer(false);
    await settle();
    expect(runner.loadMore).not.toHaveBeenCalled();
    expect(view.show().banner.notice).toBeNull();

    view.show().editing!.onLoadAll!();
    await settle();
    view.show().loadQuestion!.answer(true);
    await settle();
    expect(runner.loadMore).toHaveBeenCalledTimes(2);
  });

  it("sem o total, pergunta ao chegar a cada 100.000 linhas lidas, no lugar de recusar", async () => {
    const runner = fakeRunner(rowsState({ hasMore: true, rows: page(0, loadRestLimit - 2) }), { pages: 3, size: 2 });
    const view = mount(runner);
    view.show().editing!.onLoadAll!();
    await settle();
    expect(runner.loadMore).toHaveBeenCalledTimes(1);
    expect(view.show().loadQuestion).toMatchObject({ total: null, loaded: loadRestLimit });
    view.show().loadQuestion!.answer(true);
    await settle();
    expect(runner.loadMore).toHaveBeenCalledTimes(3);
    expect(view.show().loadQuestion).toBeNull();
  });

  it("com o cursor fechado o botão some, e o atalho diz por quê na faixa", async () => {
    const runner = fakeRunner(rowsState({ hasMore: true, cursorClosed: true }), { pages: 2 });
    const view = mount(runner);
    expect(view.show().editing!.loadAll).toBeNull();
    view.show().editing!.onLoadAll!();
    await settle();
    expect(runner.loadMore).not.toHaveBeenCalled();
    expect(view.show().banner.notice).toBe(selection.loadRest.closed("table"));
  });
});
