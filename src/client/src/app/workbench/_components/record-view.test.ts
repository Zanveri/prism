import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// A visão de registro montada (RN-GRADE-031), com os ganchos do React simulados e uma lista virtual que não mede: ela desenha os primeiros `rt.fits` campos e os
// que a visão manda ficar. A edição é de mentira, mas a seleção é a de verdade (`grid-selection.ts`): cada tecla muda a seleção, e a visão é desenhada de novo.
const rt = await vi.hoisted(async () => ({ ...(await import("@/lib/testing/react-hooks")).createHookRuntime(), fits: 50, scrolled: [] as number[], sizes: new Map<number, number>(), virtualizer: {} }));
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@tanstack/react-virtual", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-virtual")>()),
  useVirtualizer: ({ count, rangeExtractor, getItemKey }: { count: number; rangeExtractor: (range: object) => number[]; getItemKey: (index: number) => number }) =>
    // O mesmo objeto a cada desenho, como o de verdade: os efeitos que dependem dele não rodam por ele.
    Object.assign(rt.virtualizer, {
      getVirtualItems: () => (count === 0 ? [] : rangeExtractor({ startIndex: 0, endIndex: Math.min(count, rt.fits) - 1, overscan: 0, count }).map((index) => ({ index, key: getItemKey(index), start: index * 33, size: 33, end: (index + 1) * 33, lane: 0 }))),
      getTotalSize: () => count * 33,
      itemSizeCache: rt.sizes,
      measureElement: () => {},
      scrollToIndex: (index: number) => void rt.scrolled.push(index),
    }),
}));

import { elementsOf, type Found } from "@/lib/testing/react-tree";

import type { GridCell } from "../_lib/grid-cursor";
import type { GridEditing, RowMark } from "../_lib/grid-editing";
import { activeCell, contextCell, contextColumn, contextRow, emptySelection, extend, extendRows, select, selectedColumns, selectedRows, selectionInView, selectRow, type GridLayout, type GridSelection } from "../_lib/grid-selection";
import type { QueryColumn, QueryRow } from "../_lib/query.schema";
import { RecordView, type RecordViewProps } from "./record-view";

const columns: QueryColumn[] = [
  { name: "id", type: "int4", kind: "number" },
  { name: "nome", type: "text", kind: "text" },
  { name: "ativo", type: "boolean", kind: "boolean" },
  { name: "nota", type: "text", kind: "text" },
];
const people: QueryRow[] = [
  ["1", "Ana", "true", null],
  ["2", "Bia", "false", "a\nb"],
  ["3", "Caio", "true", "c"],
  ["4", "Davi", "false", "d"],
];
const mark = (over: Partial<RowMark> = {}): RowMark => ({ kind: "read", deleted: false, pending: new Map(), failed: false, ...over });

/** A grade das pessoas: tudo à vista, sem linhas novas. */
const whole: GridLayout = { read: 4, added: [], columns: 4 };

type Options = { selection?: GridSelection; grid?: Partial<GridLayout>; read?: QueryRow[]; added?: QueryRow[]; edits?: Partial<GridEditing>; props?: Partial<RecordViewProps> };
type KeyInit = Partial<{ key: string; altKey: boolean; ctrlKey: boolean; shiftKey: boolean; metaKey: boolean }>;

/** O que se lê num trecho desenhado: os pedaços de fora das marcas, e nunca as marcas tiradas do texto. */
const text = (markup: string) => [...markup.matchAll(/(?:^|>)([^<]*)/g)].map((piece) => piece[1]).join("").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

function mount({ selection: initial = emptySelection, grid = {}, read = people, added = [], edits = {}, props = {} }: Options = {}) {
  rt.unmount();
  rt.scrolled.length = 0;
  rt.sizes.clear();
  const layout: GridLayout = { read: read.length, added: added.map((_, index) => index + 1), columns: columns.length, ...grid };
  let selection = initial;
  let editor: GridEditing["editor"] = null;
  const actions = {
    onSelecting: vi.fn(),
    onDraft: vi.fn(),
    onCommit: vi.fn(() => void (editor = null)),
    onCancel: vi.fn(() => void (editor = null)),
    onToggleBoolean: vi.fn(),
    onCopy: vi.fn(),
    onCopyAdvanced: vi.fn(),
    onDeleteRows: vi.fn(),
    onSave: vi.fn(),
    onUndo: vi.fn(),
    onNewRow: vi.fn(),
    onDuplicateRow: vi.fn(),
    onDeleteRow: vi.fn(),
    onFilter: vi.fn(),
    onToggleValueViewer: vi.fn(),
    // Os gestos que escolhem, como os de `use-record-edits.ts`.
    onSelection: vi.fn((change: (held: GridSelection, now: GridLayout) => GridSelection) => void (selection = change(selection, layout))),
    onActivate: vi.fn((cell: GridCell) => void (selection = select(selection, cell, layout))),
    onEdit: vi.fn((cell: GridCell, typed?: string) => void (editor = { ...cell, draft: typed ?? "valor", touched: typed !== undefined })),
    onMenu: vi.fn((cell: GridCell) => void (selection = contextCell(selection, cell, layout))),
    onRowMenu: vi.fn((row: number) => void (selection = contextRow(selection, row, layout))),
    onColumnMenu: vi.fn((column: number) => void (selection = contextColumn(selection, column, layout))),
  };
  const onBack = vi.fn();

  // O elemento que rola, com o que a visão pergunta à página: o foco, a altura e as células pelo id.
  const page = { activeElement: null as unknown, body: {}, getElementById: vi.fn((id: string) => ({ scrollIntoView: (options: object) => void into.push([id, options]), getBoundingClientRect: () => ({ left: 10, bottom: 20 }) })) };
  const into: [string, object][] = [];
  const box = { contains: () => true, clientHeight: 100, ownerDocument: page, focus: vi.fn(() => void (page.activeElement = box)) };

  let tree: ReactNode = null;
  let markup = "";
  function draw() {
    const editing = { rows: [...read, ...added], layout, status: null, pending: 0, marks: new Map(), columnHints: null, bar: { buttons: [], onAction: () => {} }, ...edits, ...actions, selection, active: activeCell(selection, layout), editor } as GridEditing;
    rt.render(() => {
      tree = (RecordView as unknown as { type: (props: RecordViewProps) => ReactNode }).type({ columns, rows: read, truncated: new Map(), editing, onBack, ...props });
      markup = renderToStaticMarkup(tree);
    });
    (gridOf().props.ref as { current: unknown }).current = box;
  }
  const gridOf = () => elementsOf(tree).find((element): element is Found => element.props.role === "grid")!;
  const fire = (handler: string, event: Record<string, unknown>) => {
    const sent = { button: 0, clientX: 5, clientY: 6, altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, preventDefault: vi.fn(), ...event };
    (gridOf().props[handler] as (event: unknown) => void)(sent);
    draw();
    return sent;
  };
  /** O alvo de um evento do ponteiro: um elemento com estes `data-*`, que responde ao `closest` da visão. */
  const target = (data: Record<string, number>) => ({ nodeType: 1, closest: (selector: string) => (Object.keys(data).some((name) => selector === `[data-${name}]`) ? { dataset: data } : null) });
  draw();

  return {
    actions,
    onBack,
    fire,
    box,
    page,
    into,
    draw,
    markup: () => markup,
    selection: () => selection,
    active: () => activeCell(selection, layout),
    status: () => text(markup.match(/<p role="status"[^>]*>.*?<\/p>/)?.[0] ?? ""),
    /** As linhas mostradas, pelos valores desenhados, e os campos, pelos nomes. */
    rows: () => [...new Set([...markup.matchAll(/role="gridcell"[^>]*data-row="(\d+)"/g)].map(([, row]) => Number(row)))],
    fields: () => [...markup.matchAll(/role="rowheader"[^>]*data-colheader="(\d+)"/g)].map(([, column]) => Number(column)),
    /** A célula desenhada: a marca de abertura e o que há dentro dela. */
    cell: (row: number, column: number) => {
      const found = markup.match(new RegExp(`<div role="gridcell"[^>]*data-row="${row}" data-col="${column}"[^>]*>`));
      if (found === null) throw new Error(`a célula ${row}, ${column} não foi desenhada`);
      // Até a caixa da linha seguinte (a da largura de cada uma) ou o campo seguinte.
      const [inner] = markup.slice(found.index! + found[0].length).split(/<div (?:data-index|class="[^"]*--record-width)/);
      return { tag: found[0], inner };
    },
    key: (init: KeyInit) => {
      const self = {};
      return fire("onKeyDown", { key: "", ...init, target: self, currentTarget: self });
    },
    press: (cell: GridCell, over: object = {}) => fire("onMouseDown", { target: target({ row: cell.row, col: cell.column }), ...over }),
    double: (cell: GridCell) => fire("onDoubleClick", { target: target({ row: cell.row, col: cell.column }) }),
    menu: (data: Record<string, number>) => fire("onContextMenu", { target: target(data), button: 2 }),
    /** Clica em "Linha anterior" ou "Próxima linha", e diz se o botão estava parado (`aria-disabled`). */
    step: (label: string) => {
      const found = elementsOf(tree).find((element) => typeof element.props.onStep === "function" && [element.props.children].flat().includes(label));
      const { blocked, onStep } = found!.props as { blocked: boolean; onStep: () => void };
      if (!blocked) onStep();
      draw();
      return blocked;
    },
  };
}

const chosenRows = (from: number, to: number, layout = whole) => extendRows(selectRow(emptySelection, from, layout), to, layout);
const activeAt = (row: number, column: number, layout = whole) => select(emptySelection, { row, column }, layout);

describe("o que a visão de registro mostra (RN-GRADE-031)", () => {
  it("a linha da célula ativa na vertical, um campo por coluna, com o nome, o tipo e o valor como a grade o mostra", () => {
    const view = mount({ selection: activeAt(1, 1) });

    expect(view.status()).toBe("Linha 2 de 4");
    expect(view.rows()).toEqual([1]);
    expect(view.fields()).toEqual([0, 1, 2, 3]);
    expect(text(view.cell(1, 1).inner)).toBe("Bia");
    expect(text(view.cell(1, 2).inner)).toBe("[ ]");
    expect(text(view.cell(1, 3).inner)).toBe("a\nb");
    expect(view.markup()).toMatch(/role="rowheader"[^>]*aria-label="nome text"/);
    // Com uma linha só não há cabeçalho de linhas: o número está na faixa.
    expect(view.markup()).not.toContain("columnheader");
  });

  it("sem célula ativa mostra a primeira linha, sem ativar nada; a célula ativa leva o contorno e é a que o leitor de tela ouve", () => {
    expect(mount().rows()).toEqual([0]);
    expect(mount().markup()).not.toContain("aria-activedescendant");

    const view = mount({ selection: activeAt(2, 1) });
    const id = view.markup().match(/aria-activedescendant="([^"]*)"/)?.[1];
    expect(view.cell(2, 1).tag).toContain(`id="${id}"`);
    expect(view.cell(2, 1).tag).toContain("outline-2");
    expect(view.cell(2, 1).tag).toContain('aria-selected="true"');
    expect(view.cell(2, 0).tag).not.toContain("outline-2");
  });

  it("as colunas ocultas não aparecem, as arrastadas vêm na ordem da grade, e as setas pulam o oculto", () => {
    const grid = { order: [3, 0, 1], shown: [0, 2, 3] };
    const view = mount({ grid, selection: activeAt(0, 0, { ...whole, ...grid }) });

    expect(view.fields()).toEqual([3, 0, 1]);
    view.key({ key: "ArrowUp" });
    expect(view.active()).toEqual({ row: 0, column: 3 });
    view.key({ key: "ArrowRight" });
    // A linha 2 está oculta: a próxima à vista é a 3, com o número dela.
    expect(view.status()).toBe("Linha 3 de 4");
    expect(view.rows()).toEqual([2]);
  });

  it("o valor entra como texto, em até cinco linhas; o nulo com o texto dele e o cortado com a marca", () => {
    const view = mount({ read: [["1", "<b>x</b>", null, "corta"]], props: { nullText: "∅", truncated: new Map([[0, new Set([3])]]) } });

    expect(view.markup()).not.toContain("<b>");
    expect(text(view.cell(0, 1).inner)).toBe("<b>x</b>");
    expect(view.cell(0, 1).inner).toMatch(/^<div class="[^"]*line-clamp-5[^"]*whitespace-pre-wrap/);
    expect(text(view.cell(0, 2).inner)).toBe("∅");
    expect(text(view.cell(0, 3).inner)).toBe("corta…");
  });

  it("sem linhas diz 'Nenhuma linha.', com os campos, os botões parados e a volta à grade", () => {
    const view = mount({ read: [] });

    expect(view.status()).toBe("Nenhuma linha.");
    expect(view.rows()).toEqual([]);
    expect(view.fields()).toEqual([0, 1, 2, 3]);
    expect(view.step("Linha anterior")).toBe(true);
    expect(view.step("Próxima linha")).toBe(true);
    expect(view.markup()).toContain("Voltar à grade");
    // As teclas de movimento não têm para onde ir; adicionar uma linha continua valendo.
    expect(view.key({ key: "ArrowDown" }).preventDefault).not.toHaveBeenCalled();
    view.key({ key: "Insert", altKey: true });
    expect(view.actions.onNewRow).toHaveBeenCalledOnce();
  });

  it("desenha só os campos que cabem, e o da célula ativa, também longe deles", () => {
    rt.fits = 2;
    const view = mount({ selection: activeAt(0, 3) });
    rt.fits = 50;

    expect(view.fields()).toEqual([0, 1, 3]);
  });
});

describe("as pendências na visão de registro (RN-EDIT-004, 009 e 018)", () => {
  it("o valor alterado aparece com o lido riscado ao lado; o da coluna inteira também, com a marca no nome do campo", () => {
    const view = mount({
      edits: { marks: new Map([[0, mark({ pending: new Map([[1, "Eva"]]) })]]), columnPending: new Map([[3, { value: "z", hint: "Todas as linhas: nota = z", uncertain: false }]]) },
    });

    expect(view.cell(0, 1).inner).toMatch(/<span class="[^"]*line-through[^"]*">Ana<\/span>Eva/);
    expect(view.cell(0, 3).inner).toMatch(/<span class="[^"]*line-through[^"]*">NULL<\/span>z/);
    expect(view.markup().match(/data-column-pending/g)).toHaveLength(1);
    expect(view.markup()).toMatch(/title="nota · text\nTodas as linhas: nota = z"/);
  });

  it("a linha marcada para exclusão fica riscada, e a faixa diz por quê", () => {
    const view = mount({ edits: { marks: new Map([[0, mark({ deleted: true })]]) } });

    expect(view.cell(0, 1).tag).toMatch(/text-danger line-through/);
    expect(view.markup()).toMatch(/<p role="status" class="[^"]*line-through[^"]*">Linha 1 de 4<\/p><span class="text-danger">Marcada para exclusão<\/span>/);
  });

  it("a linha nova diz 'Linha nova', com o que foi preenchido e o resto vazio, e é a próxima depois da última lida", () => {
    const grid: GridLayout = { ...whole, added: [1] };
    const view = mount({ added: [[null, "Rui", null, null]], selection: activeAt(3, 1, grid), edits: { marks: new Map([[4, mark({ kind: "new", pending: new Map([[1, "Rui"]]) })]]) } });

    expect(view.step("Próxima linha")).toBe(false);
    expect(view.status()).toBe("Linha nova");
    expect(text(view.cell(4, 1).inner)).toBe("Rui");
    expect(text(view.cell(4, 0).inner)).toBe("");
    expect(view.step("Próxima linha")).toBe(true);
  });

  it("o motivo de o campo não se editar está na dica do nome, e a chave estrangeira é um link", () => {
    const onFollow = vi.fn();
    const view = mount({
      edits: { columnHints: ["A chave não se edita.", null, null, null], columnReadOnly: [true, false, false, false] },
      props: { links: new Map([[1, { table: { schema: "public", name: "pessoas" }, column: "nome" }]]) as never, onFollow, linkable: () => true },
    });

    expect(view.markup()).toContain('title="id · int4\nA chave não se edita."');
    expect(view.markup()).toContain('aria-label="id int4, somente leitura"');
    expect(view.cell(0, 1).inner).toMatch(/<button[^>]*>Ana<\/button>/);
  });

  it("as células achadas pela busca ficam marcadas, só elas", () => {
    const view = mount({ edits: { found: new Map([[0, [1]], [2, [0]]]) } });

    expect(view.cell(0, 1).tag).toContain('data-found="true"');
    expect(view.markup().match(/data-found/g)).toHaveLength(1);
  });
});

describe("as teclas de movimento na visão de registro (RN-GRADE-031)", () => {
  it("com uma linha, as setas para os lados trocam a linha mostrada, no mesmo campo, e a seleção passa a ser a célula", () => {
    const view = mount({ selection: activeAt(1, 1) });

    expect(view.key({ key: "ArrowRight" }).preventDefault).toHaveBeenCalled();
    expect(view.rows()).toEqual([2]);
    expect(view.active()).toEqual({ row: 2, column: 1 });
    view.key({ key: "ArrowLeft" });
    view.key({ key: "ArrowLeft" });
    view.key({ key: "ArrowLeft" });
    expect(view.status()).toBe("Linha 1 de 4");
    expect(view.selection().shape.kind).toBe("cell");
  });

  it("End e Home vão ao último e ao primeiro campo, e PageDown anda uma altura pelas alturas medidas", () => {
    const view = mount({ selection: activeAt(0, 0) });

    view.key({ key: "End" });
    expect(view.active()).toEqual({ row: 0, column: 3 });
    view.key({ key: "Home" });
    expect(view.active()).toEqual({ row: 0, column: 0 });

    // 100 px à vista: os dois primeiros campos (32 e 60) cabem, o terceiro não.
    rt.sizes.set(1, 60);
    view.key({ key: "PageDown" });
    expect(view.active()).toEqual({ row: 0, column: 1 });
  });

  it("Shift com as verticais escolhe campos da mesma linha e avisa que a seleção está mudando; soltar a tecla avisa que parou", () => {
    const view = mount({ selection: activeAt(1, 0) });

    view.key({ key: "ArrowDown", shiftKey: true });
    view.key({ key: "ArrowDown", shiftKey: true });
    expect(selectedColumns(view.selection(), whole)).toEqual([0, 1, 2]);
    expect(view.rows()).toEqual([1]);
    for (const column of [0, 1, 2]) expect(view.cell(1, column).tag).toContain('aria-selected="true"');
    expect(view.actions.onSelecting.mock.calls).toEqual([[true], [true]]);
  });

  it("a célula ativa que muda fica à vista: o campo dela e a coluna da linha dela", () => {
    const view = mount({ selection: activeAt(0, 0) });
    view.key({ key: "ArrowDown" });

    expect(rt.scrolled.at(-1)).toBe(1);
    expect(view.into.at(-1)).toEqual([expect.stringMatching(/-0-1$/), { block: "nearest", inline: "nearest" }]);
  });

  it("as teclas que não são da visão sobem sem `preventDefault`: F8, Ctrl+F, F3, Ctrl+Shift+G, Alt+End, F5 e o Esc sem nada a desfazer", () => {
    const view = mount({ selection: activeAt(0, 0) });

    for (const init of [{ key: "F8" }, { key: "f", ctrlKey: true }, { key: "F3" }, { key: "F3", shiftKey: true }, { key: "G", ctrlKey: true, shiftKey: true }, { key: "End", altKey: true }, { key: "F5" }, { key: "Escape" }, { key: "Tab" }, { key: "s", ctrlKey: true }]) {
      expect(view.key(init).preventDefault, init.key).not.toHaveBeenCalled();
    }
    expect(view.active()).toEqual({ row: 0, column: 0 });
  });
});

describe("várias linhas lado a lado (RN-GRADE-031)", () => {
  it("uma coluna para cada, com o número dela no cabeçalho, também salteadas", () => {
    const view = mount({ selection: chosenRows(1, 3) });

    expect(view.rows()).toEqual([1, 2, 3]);
    expect([...view.markup().matchAll(/role="columnheader"[^>]*>([^<]*)</g)].map(([, name]) => name)).toEqual(["Campo", "Linha 2", "Linha 3", "Linha 4"]);
    expect(view.markup()).toContain('aria-colcount="4"');
    expect(view.markup()).toContain('aria-rowcount="5"');
  });

  it("os botões e as setas andam entre elas, que continuam lado a lado, e a seleção passa a ser a célula, como na grade", () => {
    const view = mount({ selection: chosenRows(1, 2) });

    // O Shift deixou a célula ativa na última.
    expect(view.status()).toBe("Linha 3 de 4");
    expect(view.step("Próxima linha")).toBe(true);
    expect(view.step("Linha anterior")).toBe(false);
    expect(view.status()).toBe("Linha 2 de 4");
    view.key({ key: "ArrowLeft" });
    expect(view.active()).toEqual({ row: 1, column: 0 });
    view.key({ key: "ArrowDown" });
    view.key({ key: "ArrowRight" });
    expect(view.active()).toEqual({ row: 2, column: 1 });
    // Só ela: a edição que vem a seguir vale para a linha em que a pessoa está, e não para as que estão lado a lado.
    expect(view.selection().shape.kind).toBe("cell");
    expect(view.rows()).toEqual([1, 2]);
  });

  it("depois de um Salvar que tirou linhas, as posições de antes não são mais as escolhidas: fica a da célula ativa", () => {
    const edits = { rowsPlace: 0 };
    const view = mount({ selection: chosenRows(1, 3), edits });
    view.press({ row: 2, column: 1 });
    expect(view.rows()).toEqual([1, 2, 3]);

    edits.rowsPlace = 1;
    view.draw();
    expect(view.rows()).toEqual([2]);
  });

  it("o nome de um campo, com linhas ocultas, escolhe as células à vista da coluna e não põe as linhas lado a lado", () => {
    const grid = { shown: [0, 2, 3] };
    const layout = { ...whole, ...grid };
    const column = selectionInView(contextColumn(activeAt(2, 1, layout), 0, layout), layout);
    expect(selectedRows(column, layout)).toEqual([0, 2, 3]);

    expect(mount({ selection: column, grid, edits: { columnsChosen: true } }).rows()).toEqual([2]);
  });

  it("clicar num valor e andar para um campo fora do retângulo mudam a seleção, e as linhas continuam ali; o Esc deixa só a da célula ativa", () => {
    const view = mount({ selection: extend(activeAt(1, 0), { row: 3, column: 0 }, whole) });

    view.key({ key: "ArrowDown" });
    expect(view.rows()).toEqual([1, 2, 3]);
    view.press({ row: 2, column: 2 });
    expect(view.selection().shape.kind).toBe("cell");
    expect(view.rows()).toEqual([1, 2, 3]);
    expect(view.key({ key: "Escape" }).preventDefault).toHaveBeenCalled();
    expect(view.rows()).toEqual([2]);
    expect(view.key({ key: "Escape" }).preventDefault).not.toHaveBeenCalled();
  });

  it("acima de 20, as 20 primeiras, com o aviso; o que age numa célula que não está à mostra não age, e a primeira tecla a traz", () => {
    const read = Array.from({ length: 1300 }, (_, row): QueryRow => [String(row), `n${row}`, "true", null]);
    const view = mount({ read, selection: chosenRows(0, 1299, { ...whole, read: 1300 }) });

    expect(view.rows()).toHaveLength(20);
    expect(view.markup()).toContain("Mostrando as 20 primeiras de 1.300 linhas escolhidas.");
    view.key({ key: "F2" });
    view.key({ key: "x" });
    expect(view.actions.onEdit).not.toHaveBeenCalled();
    view.key({ key: "c", ctrlKey: true });
    expect(view.actions.onCopy).toHaveBeenCalledOnce();

    view.key({ key: "ArrowDown" });
    expect(view.active()).toEqual({ row: 0, column: 0 });
    expect(view.rows()).toHaveLength(20);
    view.key({ key: "F2" });
    expect(view.actions.onEdit).toHaveBeenCalledExactlyOnceWith({ row: 0, column: 0 });
  });
});

describe("editar, copiar e o menu na visão de registro (RN-EDIT-001 a 004, RN-GRADE-002 a 004)", () => {
  it("F2, Enter e começar a digitar abrem o campo na célula ativa, no lugar do valor; com ele aberto, as teclas são dele", () => {
    const view = mount({ selection: activeAt(1, 1) });

    view.key({ key: "k" });
    expect(view.actions.onEdit).toHaveBeenLastCalledWith({ row: 1, column: 1 }, "k");
    expect(view.cell(1, 1).inner).toMatch(/<textarea[^>]*aria-label="nome, linha 2"[^>]*>k<\/textarea>/);
    expect(view.cell(1, 0).inner).not.toContain("<textarea");
    expect(view.key({ key: "ArrowDown" }).preventDefault).not.toHaveBeenCalled();
    expect(view.active()).toEqual({ row: 1, column: 1 });
  });

  it("fechado o campo, o foco volta à visão; mas não é tirado de quem o levou para outro lugar", () => {
    const view = mount({ selection: activeAt(1, 1) });
    view.key({ key: "F2" });
    view.actions.onCommit();
    view.page.activeElement = view.page.body;
    view.draw();
    expect(view.box.focus).toHaveBeenCalledOnce();

    view.key({ key: "Enter" });
    view.box.contains = () => false;
    view.page.activeElement = { outro: true };
    view.actions.onCancel();
    view.draw();
    expect(view.box.focus).toHaveBeenCalledOnce();
  });

  it("clicar noutro campo da tela com o de edição aberto não devolve o foco à visão", () => {
    const view = mount({ selection: activeAt(1, 1) });
    view.key({ key: "F2" });
    // O campo fecha ainda no meio do `blur`, com o foco no corpo da página.
    const outside = {};
    const box = { contains: (node: unknown) => node !== outside };
    view.fire("onBlurCapture", { currentTarget: box, relatedTarget: outside });
    view.actions.onCommit();
    view.page.activeElement = view.page.body;
    view.draw();
    expect(view.box.focus).not.toHaveBeenCalled();

    // De volta à visão, o Enter que fecha o campo devolve o foco como sempre.
    view.fire("onFocusCapture", {});
    view.key({ key: "F2" });
    view.actions.onCommit();
    view.draw();
    expect(view.box.focus).toHaveBeenCalledOnce();
  });

  it("a busca que vai à célula que já é a ativa a traz à vista de novo", () => {
    const edits = { revealSeq: 0 };
    const view = mount({ selection: activeAt(1, 1), edits });
    view.into.length = 0;
    view.draw();
    expect(view.into).toEqual([]);

    edits.revealSeq = 1;
    view.draw();
    expect(view.into).toHaveLength(1);
  });

  it("o duplo clique abre o campo, e na caixinha booleana alterna o valor, como o Espaço", () => {
    const view = mount({ selection: activeAt(0, 2) });

    view.double({ row: 0, column: 2 });
    expect(view.key({ key: " " }).preventDefault).toHaveBeenCalled();
    expect(view.actions.onToggleBoolean.mock.calls).toEqual([[{ row: 0, column: 2 }], [{ row: 0, column: 2 }]]);
    expect(view.actions.onEdit).not.toHaveBeenCalled();
    view.double({ row: 0, column: 1 });
    expect(view.actions.onEdit).toHaveBeenCalledExactlyOnceWith({ row: 0, column: 1 });
  });

  it("o clique ativa a célula e traz o foco; com Shift, estende da âncora até ela", () => {
    const view = mount({ selection: activeAt(0, 0) });

    expect(view.press({ row: 0, column: 1 }).preventDefault).toHaveBeenCalled();
    expect(view.actions.onActivate).toHaveBeenCalledExactlyOnceWith({ row: 0, column: 1 });
    expect(view.box.focus).toHaveBeenCalled();
    view.press({ row: 0, column: 3 }, { shiftKey: true });
    expect(selectedColumns(view.selection(), whole)).toEqual([1, 2, 3]);
    // O botão direito não é clique: quem escolhe é o menu.
    view.press({ row: 0, column: 0 }, { button: 2 });
    expect(view.actions.onActivate).toHaveBeenCalledOnce();
  });

  it("Ctrl+C, Ctrl+Shift+C, Ctrl+S, Ctrl+Z, F7, F11 e o Delete são os da grade", () => {
    const view = mount({ selection: activeAt(0, 1), edits: { pending: 1 } });

    for (const init of [{ key: "c", ctrlKey: true }, { key: "C", ctrlKey: true, shiftKey: true }, { key: "s", ctrlKey: true }, { key: "z", ctrlKey: true }, { key: "F7" }, { key: "F11" }, { key: "F11", ctrlKey: true }, { key: "Delete" }, { key: "Delete", altKey: true }, { key: "Insert", altKey: true, ctrlKey: true }]) {
      expect(view.key(init).preventDefault, init.key).toHaveBeenCalled();
    }
    const { onCopy, onCopyAdvanced, onSave, onUndo, onToggleValueViewer, onDeleteRows, onDeleteRow, onDuplicateRow, onFilter } = view.actions;
    for (const action of [onCopy, onCopyAdvanced, onSave, onUndo, onToggleValueViewer, onDeleteRows, onDeleteRow, onDuplicateRow]) expect(action).toHaveBeenCalledOnce();
    expect(onFilter.mock.calls).toEqual([
      [{ row: 0, column: 1 }, { x: 10, y: 20 }, "menu"],
      [{ row: 0, column: 1 }, { x: 10, y: 20 }, "values"],
    ]);
  });

  it("sem célula ativa, nem o copiar, nem o editar, nem o Delete agem na linha que está à mostra", () => {
    const view = mount();

    for (const init of [{ key: "c", ctrlKey: true }, { key: "F2" }, { key: "x" }, { key: "Delete" }, { key: "ContextMenu" }]) expect(view.key(init).preventDefault, init.key).not.toHaveBeenCalled();
    expect(view.actions.onEdit).not.toHaveBeenCalled();
    expect(view.actions.onDeleteRows).not.toHaveBeenCalled();
  });

  it("Shift+Espaço e Ctrl+A escolhem todos os campos da linha, sem abrir o campo de edição nem mostrar outras linhas", () => {
    for (const init of [{ key: " ", shiftKey: true }, { key: "a", ctrlKey: true }]) {
      const view = mount({ selection: activeAt(1, 1) });
      view.key(init);

      expect(view.actions.onEdit).not.toHaveBeenCalled();
      expect(view.selection().shape.kind).toBe("rows");
      expect(view.rows()).toEqual([1]);
    }
  });

  it("o botão direito abre o menu no valor, no nome do campo (sem trocar a linha mostrada) e no número da linha; o teclado, no pé da célula", () => {
    const view = mount({ selection: activeAt(2, 1) });

    expect(view.menu({ row: 2, col: 3 }).preventDefault).toHaveBeenCalled();
    expect(view.actions.onMenu).toHaveBeenLastCalledWith({ row: 2, column: 3 }, { x: 5, y: 6 }, false);
    view.menu({ colheader: 1 });
    expect(view.actions.onColumnMenu).toHaveBeenCalledExactlyOnceWith(1, { x: 5, y: 6 });
    expect(view.rows()).toEqual([2]);
    view.key({ key: "F10", shiftKey: true });
    expect(view.actions.onMenu).toHaveBeenLastCalledWith({ row: 2, column: 1 }, { x: 10, y: 20 }, true);

    const several = mount({ selection: chosenRows(0, 1) });
    several.menu({ rowheader: 1 });
    expect(several.actions.onRowMenu).toHaveBeenCalledExactlyOnceWith(1, { x: 5, y: 6 });
  });

  it("fora de um valor e de um nome, o menu do sistema também não abre", () => {
    const view = mount({ selection: activeAt(0, 0) });

    expect(view.menu({}).preventDefault).toHaveBeenCalled();
    expect(view.actions.onMenu).not.toHaveBeenCalled();
  });
});
