import { describe, expect, it } from "vitest";

import { movementOf, moveCell } from "./grid-cursor";
import {
  activeCell,
  activeColumnChoice,
  afterRowsRemoved,
  afterSave,
  chosenWholeColumns,
  choseWholeColumns,
  deleteKeyRows,
  collapse,
  columnChoice,
  chosenColumnSet,
  contextCell,
  contextColumn,
  contextRow,
  dragColumns,
  dragRows,
  emptySelection,
  escapeCollapses,
  extend,
  extendByKey,
  extendColumns,
  extendRows,
  hasSeveralCells,
  indexOfRow,
  isSelected,
  nearestShownRow,
  layoutWith,
  positionOf,
  refAt,
  rowAtIndex,
  rowChosen,
  rowsBetween,
  select,
  selectAll,
  selectColumn,
  selectedCells,
  selectedColumns,
  selectedRows,
  selectionInView,
  selectionSize,
  selectNewRows,
  selectRow,
  shownColumns,
  shownColumnOr,
  sliceOf,
  toggleColumn,
  toggleRow,
  wholeColumns,
  wholeRows,
  type GridLayout,
  type GridSelection,
  type SliceSource,
} from "./grid-selection";
import type { QueryColumn } from "./query.schema";

/** Cinco linhas lidas, duas novas (ids 7 e 9) e quatro colunas. */
const layout: GridLayout = { read: 5, added: [7, 9], columns: 4 };
/** O "carregar mais" trouxe mais três lidas, que entram ANTES das novas. */
const loadedMore: GridLayout = { read: 8, added: [7, 9], columns: 4 };

const at = (row: number, column: number) => ({ row, column });
const clicked = (row: number, column: number, base: GridSelection = emptySelection, grid = layout) => select(base, at(row, column), grid);

/** As colunas escolhidas de uma linha, em ordem; nulo sem nenhuma. */
const chosenAt = (selection: GridSelection, layout: GridLayout, row: number) => (rowChosen(selection, layout, row) ? [...chosenColumnSet(selection, layout)].sort((left, right) => left - right) : null);

describe("a seleção guarda as linhas pela identidade (RN-GRADE-001)", () => {
  it("a lida é a posição no resultado, a nova é o id; a posição volta pela grade de agora", () => {
    expect(refAt(layout, 2)).toEqual({ kind: "read", row: 2 });
    expect(refAt(layout, 6)).toEqual({ kind: "new", id: 9 });
    expect(refAt(layout, 7)).toBeNull();
    expect(positionOf(loadedMore, { kind: "new", id: 9 })).toBe(9);
    expect(positionOf({ ...layout, added: [7] }, { kind: "new", id: 9 })).toBeNull();
  });

  it("a célula ativa numa linha nova continua nela depois do 'carregar mais', que empurra as novas para baixo", () => {
    const selection = clicked(5, 1);

    expect(activeCell(selection, layout)).toEqual(at(5, 1));
    expect(activeCell(selection, loadedMore)).toEqual(at(8, 1));
  });

  it("o retângulo que atravessa as lidas e as novas fica nas mesmas linhas depois do 'carregar mais'", () => {
    const selection = extend(clicked(3, 0), at(5, 2), layout);

    expect(selectedRows(selection, layout)).toEqual([3, 4, 5]);
    // As três lidas que chegaram (5, 6 e 7) não entram: o retângulo é das linhas 3, 4 e da nova 7, agora na posição 8.
    expect(selectedRows(selection, loadedMore)).toEqual([3, 4, 8]);
    expect(activeCell(selection, loadedMore)).toEqual(at(8, 2));
  });

  it("as faixas de linhas são o que é guardado: as posições de uma a outra, em qualquer ordem, e só as que existem", () => {
    expect(rowsBetween(layout, 6, 3)).toEqual({ read: [[3, 4]], added: [7, 9] });
    expect(rowsBetween(layout, 0, 1)).toEqual({ read: [[0, 1]], added: [] });
    expect(rowsBetween(layout, 5, 40)).toEqual({ read: [], added: [7, 9] });
  });
});

describe("os gestos com o ponteiro (RN-GRADE-001)", () => {
  it("o clique numa célula a faz ativa, âncora e seleção", () => {
    const selection = clicked(1, 2);

    expect(activeCell(selection, layout)).toEqual(at(1, 2));
    expect(selectedRows(selection, layout)).toEqual([1]);
    expect(selectedColumns(selection, layout)).toEqual([2]);
    expect(hasSeveralCells(selection, layout)).toBe(false);
  });

  it("Shift+clique estende o retângulo da âncora até a célula, que passa a ser a ativa; sem âncora, é um clique", () => {
    const selection = extend(clicked(1, 2), at(3, 0), layout);

    expect(activeCell(selection, layout)).toEqual(at(3, 0));
    expect(selectedRows(selection, layout)).toEqual([1, 2, 3]);
    expect(selectedColumns(selection, layout)).toEqual([0, 1, 2]);
    expect(selectionSize(selection, layout)).toEqual({ rows: 3, cells: 9, whole: false, columns: 0 });
    expect(extend(emptySelection, at(2, 2), layout)).toEqual(clicked(2, 2));
  });

  it("o arraste de volta à âncora é só a célula; a posição fora da grade não muda nada", () => {
    const start = clicked(1, 2);

    expect(extend(extend(start, at(3, 3), layout), at(1, 2), layout).shape).toEqual({ kind: "cell" });
    expect(extend(start, at(20, 1), layout)).toBe(start);
  });

  it("o clique no número escolhe a linha inteira; a ativa vai para ela, na coluna em que estava (na primeira, sem ativa)", () => {
    const fromCell = selectRow(clicked(0, 3), 2, layout);

    expect(activeCell(fromCell, layout)).toEqual(at(2, 3));
    expect(selectedRows(fromCell, layout)).toEqual([2]);
    expect(selectedColumns(fromCell, layout)).toEqual([0, 1, 2, 3]);
    expect(deleteKeyRows(fromCell, layout)).toEqual([2]);
    expect(activeCell(selectRow(emptySelection, 2, layout), layout)).toEqual(at(2, 0));
  });

  it("Shift+clique no número escolhe as linhas da âncora até a clicada; Ctrl+clique acrescenta e tira", () => {
    const shifted = extendRows(selectRow(emptySelection, 1, layout), 3, layout);
    expect(selectedRows(shifted, layout)).toEqual([1, 2, 3]);

    const added = toggleRow(shifted, 6, layout);
    expect(selectedRows(added, layout)).toEqual([1, 2, 3, 6]);
    expect(activeCell(added, layout)).toEqual(at(6, 0));

    const removed = toggleRow(added, 2, layout);
    expect(selectedRows(removed, layout)).toEqual([1, 3, 6]);
    // A célula ativa foi para a linha que saiu: é o único caso em que ela fica fora da seleção.
    expect(activeCell(removed, layout)).toEqual(at(2, 0));
    expect(isSelected(removed, layout, at(2, 0))).toBe(false);
  });

  it("tirada a última linha pelo Ctrl+clique, a seleção volta a ser a célula ativa", () => {
    const selection = toggleRow(selectRow(emptySelection, 4, layout), 4, layout);

    expect(selection.shape).toEqual({ kind: "cell" });
    expect(activeCell(selection, layout)).toEqual(at(4, 0));
    expect(selectedRows(selection, layout)).toEqual([4]);
  });

  it("com um retângulo (ou só a célula ativa), o Ctrl+clique no número é o clique: vários retângulos ficam para depois", () => {
    const rectangle = extend(clicked(0, 0), at(1, 1), layout);

    expect(toggleRow(rectangle, 3, layout)).toEqual(selectRow(rectangle, 3, layout));
    expect(toggleRow(clicked(0, 1), 3, layout)).toEqual(selectRow(clicked(0, 1), 3, layout));
  });

  it("o arraste no número escolhe as linhas do começo até a do ponteiro; com Ctrl no começo, junta às que já estavam", () => {
    const base = toggleRow(selectRow(emptySelection, 0, layout), 6, layout);

    expect(selectedRows(dragRows(base, 2, 4, layout, false), layout)).toEqual([2, 3, 4]);
    expect(selectedRows(dragRows(base, 4, 2, layout, true), layout)).toEqual([0, 2, 3, 4, 6]);
    expect(activeCell(dragRows(base, 2, 4, layout, false), layout)?.row).toBe(4);
  });

  it("o canto e o Ctrl+A escolhem todas as linhas; sem célula ativa, a primeira passa a ser a ativa", () => {
    const all = selectAll(emptySelection, layout);

    expect(activeCell(all, layout)).toEqual(at(0, 0));
    expect(selectionSize(all, layout)).toEqual({ rows: 7, cells: 28, whole: true, columns: 0 });
    expect(activeCell(selectAll(clicked(3, 2), layout), layout)).toEqual(at(3, 2));
    expect(selectAll(emptySelection, { read: 0, added: [], columns: 4 })).toBe(emptySelection);
  });

  it("as lidas que chegam depois de um Ctrl+A não entram nele, como no DBeaver; as novas que já estavam, sim", () => {
    const all = selectAll(emptySelection, layout);

    expect(selectedRows(all, loadedMore)).toEqual([0, 1, 2, 3, 4, 8, 9]);
    // A nova acrescentada depois também fica de fora.
    expect(selectedRows(all, { ...loadedMore, added: [7, 9, 11] })).toEqual([0, 1, 2, 3, 4, 8, 9]);
  });

  it("o botão direito fora da seleção a escolhe antes; dentro dela, a seleção fica e a célula clicada passa a ser a ativa", () => {
    const rectangle = extend(clicked(0, 0), at(2, 2), layout);

    const inside = contextCell(rectangle, at(1, 1), layout);
    expect(inside.shape).toEqual(rectangle.shape);
    expect(activeCell(inside, layout)).toEqual(at(1, 1));
    expect(contextCell(rectangle, at(4, 3), layout)).toEqual(clicked(4, 3));
  });

  it("o botão direito no número: fora da seleção escolhe a linha inteira, dentro dela deixa como está", () => {
    const rows = extendRows(selectRow(emptySelection, 1, layout), 3, layout);

    expect(contextRow(rows, 2, layout)).toBe(rows);
    expect(contextRow(rows, 4, layout)).toEqual(selectRow(rows, 4, layout));
  });
});

describe("os gestos pelo teclado (RN-GRADE-001)", () => {
  it("com Shift, as teclas estendem o retângulo; com linhas inteiras, a vertical estende as linhas e a horizontal só move a ativa", () => {
    const rectangle = extendByKey(clicked(1, 1), at(2, 2), layout, true);
    expect(selectedColumns(rectangle, layout)).toEqual([1, 2]);

    const rows = selectRow(emptySelection, 1, layout);
    const down = extendByKey(rows, at(3, 0), layout, true);
    expect(selectedRows(down, layout)).toEqual([1, 2, 3]);
    const right = extendByKey(down, at(3, 1), layout, false);
    expect(selectedRows(right, layout)).toEqual([1, 2, 3]);
    expect(activeCell(right, layout)).toEqual(at(3, 1));
  });

  it("Shift+Espaço faz do retângulo as linhas inteiras dele; Esc volta a seleção para a célula ativa", () => {
    const rectangle = extend(clicked(0, 1), at(2, 2), layout);
    const rows = wholeRows(rectangle);

    expect(deleteKeyRows(rectangle, layout)).toEqual([0, 1, 2]);
    expect(deleteKeyRows(rows, layout)).toEqual([0, 1, 2]);
    expect(selectedRows(rows, layout)).toEqual([0, 1, 2]);
    expect(selectedColumns(rows, layout)).toEqual([0, 1, 2, 3]);
    expect(deleteKeyRows(wholeRows(clicked(4, 0)), layout)).toEqual([4]);

    const escaped = collapse(rows);
    expect(escaped.shape).toEqual({ kind: "cell" });
    expect(activeCell(escaped, layout)).toEqual(at(2, 2));
  });

  it("o Esc é da grade sempre que a seleção não é só a célula ativa, também a linha inteira de uma coluna só, que é uma célula e o Delete excluiria", () => {
    const narrow: GridLayout = { read: 3, added: [], columns: 1 };
    const row = selectRow(emptySelection, 1, narrow);

    expect(hasSeveralCells(row, narrow)).toBe(false);
    expect(deleteKeyRows(row, narrow)).toEqual([1]);
    expect(escapeCollapses(row)).toBe(true);
    const escaped = collapse(row);
    expect(escapeCollapses(escaped)).toBe(false);
    expect(deleteKeyRows(escaped, narrow)).toEqual([1]);
    expect(activeCell(escaped, narrow)).toEqual(at(1, 0));

    expect(escapeCollapses(wholeRows(select(emptySelection, at(2, 0), narrow)))).toBe(true);
    expect(escapeCollapses(extend(clicked(0, 1), at(2, 2), layout))).toBe(true);
    expect(escapeCollapses(clicked(0, 1))).toBe(false);
    expect(escapeCollapses(emptySelection)).toBe(false);
  });

  it("o Delete age nas linhas da célula ativa, do retângulo e das linhas inteiras, as mesmas do Alt+Delete; sem nada escolhido, em nenhuma (RN-EDIT-015)", () => {
    const narrow: GridLayout = { read: 3, added: [], columns: 1 };

    expect(deleteKeyRows(select(emptySelection, at(1, 0), narrow), narrow)).toEqual([1]);
    expect(deleteKeyRows(extend(select(emptySelection, at(0, 0), narrow), at(2, 0), narrow), narrow)).toEqual([0, 1, 2]);
    expect(deleteKeyRows(extend(clicked(0, 1), at(2, 2), layout), layout)).toEqual(selectedRows(extend(clicked(0, 1), at(2, 2), layout), layout));
    expect(deleteKeyRows(emptySelection, layout)).toEqual([]);
  });

  it("PageUp e PageDown andam uma altura da área à vista; com Ctrl, Alt ou Cmd a tecla não é da grade (o Ctrl+Shift+PageUp move a aba)", () => {
    expect(moveCell(at(10, 1), "PageDown", { rows: 100, columns: 3, page: 20 })).toEqual(at(30, 1));
    expect(moveCell(at(10, 1), "PageUp", { rows: 100, columns: 3, page: 20 })).toEqual(at(0, 1));
    expect(moveCell(at(95, 1), "PageDown", { rows: 100, columns: 3, page: 20 })).toEqual(at(99, 1));

    const key = (over: Partial<Parameters<typeof movementOf>[0]>) => movementOf({ key: "PageDown", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...over });
    expect(key({})).toEqual({ key: "PageDown", extend: false, vertical: true, ctrl: false });
    expect(key({ shiftKey: true })?.extend).toBe(true);
    expect(key({ ctrlKey: true, shiftKey: true })).toBeNull();
    expect(key({ altKey: true })).toBeNull();
    expect(key({ metaKey: true })).toBeNull();
    expect(key({ key: "Home", ctrlKey: true })?.vertical).toBe(true);
    expect(key({ key: "Home" })?.vertical).toBe(false);
    expect(key({ key: "a" })).toBeNull();
  });
});

describe("o que a grade desenha e o que as ações recebem", () => {
  it("as colunas escolhidas de cada linha à vista e as do cabeçalho", () => {
    const rectangle = extend(clicked(1, 1), at(2, 2), layout);

    expect(chosenAt(rectangle, layout, 0)).toBeNull();
    expect(chosenAt(rectangle, layout, 2)).toEqual([1, 2]);
    expect(chosenColumnSet(rectangle, layout)).toEqual(new Set([1, 2]));
    expect(chosenAt(selectRow(emptySelection, 6, layout), layout, 6)).toEqual([0, 1, 2, 3]);
    expect(chosenColumnSet(emptySelection, layout).size).toBe(0);
  });

  it("as células escolhidas, linha a linha, na ordem da grade", () => {
    expect([...selectedCells(extend(clicked(5, 3), at(4, 2), layout), layout)]).toEqual([at(4, 2), at(4, 3), at(5, 2), at(5, 3)]);
    expect([...selectedCells(emptySelection, layout)]).toEqual([]);
  });

  it("a seleção das cópias do 'Duplicar linhas': as novas inteiras, com a ativa na primeira", () => {
    const copies = selectNewRows([7, 9], 2);

    expect(selectedRows(copies, layout)).toEqual([5, 6]);
    expect(activeCell(copies, layout)).toEqual(at(5, 2));
    expect(deleteKeyRows(copies, layout)).toEqual([5, 6]);
  });

  it("depois do Salvar que tirou as excluídas e pôs as novas como lidas, fica só a célula ativa, quando a linha dela continua", () => {
    const rows = selectAll(clicked(3, 1), layout);

    expect(activeCell(afterSave(rows, { deleted: [1], read: 5, added: [7, 9] }), { read: 6, added: [], columns: 4 })).toEqual(at(2, 1));
    expect(afterSave(clicked(1, 1), { deleted: [1], read: 5, added: [] })).toEqual(emptySelection);
    expect(activeCell(afterSave(clicked(6, 0), { deleted: [0, 2], read: 5, added: [7, 9] }), { read: 5, added: [], columns: 4 })).toEqual(at(4, 0));
    expect(afterSave(rows, { deleted: [], read: 5, added: [] }).shape).toEqual({ kind: "cell" });
  });

  it("o recorte: as linhas e as colunas da seleção, com o que a grade mostra, as cortadas, as 'gerado pelo banco' e as linhas novas", () => {
    const columns: QueryColumn[] = ["a", "b", "c", "d"].map((name) => ({ name, type: "text", kind: "text" }));
    const source: SliceSource = {
      columns,
      valueAt: (row, column) => (row === 5 && column === 3 ? null : `${row}.${column}`),
      truncatedAt: (row, column) => row === 4 && column === 2,
      generatedAt: (row, column) => row === 3 && column === 3,
    };
    const selection = extend(clicked(3, 2), at(5, 3), layout);

    const slice = sliceOf(selection, layout, source);
    expect(slice.columns.map((column) => column.name)).toEqual(["c", "d"]);
    expect(slice.rows).toEqual([
      ["3.2", null],
      ["4.2", "4.3"],
      ["5.2", null],
    ]);
    expect(slice.truncated).toEqual([[1, 0]]);
    expect(slice.generated).toEqual([[0, 1]]);
    expect(slice.newRows).toEqual([2]);
    expect(slice.positions).toEqual([3, 4, 5]);
    expect(slice.columnIndexes).toEqual([2, 3]);
    expect(slice.rowNumbers).toEqual([4, 5, 6]);

    expect(sliceOf(selection, layout, source, "rows").columns).toHaveLength(4);
    expect(sliceOf(selection, layout, source, "loaded").positions).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(sliceOf(emptySelection, layout, source).rows).toEqual([]);
  });
});

describe("desempenho: a seleção grande custa o mesmo que uma célula (RN-GRADE-001)", () => {
  it("o Ctrl+A em 100 mil linhas de 20 colunas é uma faixa, e desenhar e contar não passam pelas células", () => {
    const big: GridLayout = { read: 100_000, added: [1, 2, 3], columns: 20 };
    const started = performance.now();

    const all = selectAll(emptySelection, big);
    expect(all.shape).toEqual({ kind: "rows", rows: { read: [[0, 99_999]], added: [1, 2, 3] } });
    expect(selectionSize(all, big)).toEqual({ rows: 100_003, cells: 2_000_060, whole: true, columns: 0 });
    for (let row = 50_000; row < 50_040; row += 1) expect(chosenAt(all, big, row)).toHaveLength(20);

    // Linhas tiradas uma a uma pelo Ctrl+clique viram faixas, e a pergunta continua sendo uma busca nelas.
    let holes = all;
    for (let row = 0; row < 2_000; row += 2) holes = toggleRow(holes, row, big);
    expect(holes.shape.kind === "rows" ? holes.shape.rows.read.length : 0).toBe(1_000);
    expect(chosenAt(holes, big, 1_000)).toBeNull();
    expect(chosenAt(holes, big, 1_001)).toHaveLength(20);

    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe("as colunas inteiras (RN-GRADE-022)", () => {
  const column = (index: number, base: GridSelection = emptySelection, grid = layout) => selectColumn(base, index, grid);

  it("o clique no nome escolhe a coluna com todas as linhas da grade; a ativa vai para ela, na linha em que estava (na primeira, sem ativa)", () => {
    const chosen = column(2, clicked(3, 0));

    expect(chosen.shape).toEqual({ kind: "columns", columns: [2] });
    expect(activeCell(chosen, layout)).toEqual(at(3, 2));
    expect(chosen.anchor).toEqual(chosen.active);
    expect(activeCell(column(1), layout)).toEqual(at(0, 1));
    expect(selectedRows(chosen, layout)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(selectedColumns(chosen, layout)).toEqual([2]);
    // Sem linha nenhuma, a coluna fica escolhida, e não há célula ativa.
    const empty: GridLayout = { read: 0, added: [], columns: 3 };
    expect(column(1, emptySelection, empty)).toEqual({ active: null, anchor: null, shape: { kind: "columns", columns: [1] } });
    // A coluna fora da grade não muda nada.
    const start = clicked(1, 1);
    expect(column(9, start)).toBe(start);
  });

  it("as linhas que chegam depois pelo 'carregar mais' já chegam escolhidas: a forma não guarda linha nenhuma", () => {
    const chosen = column(1);

    expect(selectedRows(chosen, loadedMore)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(isSelected(chosen, loadedMore, at(7, 1))).toBe(true);
    expect(isSelected(chosen, loadedMore, at(7, 2))).toBe(false);
    expect(selectionSize(chosen, loadedMore)).toEqual({ rows: 10, cells: 10, whole: false, columns: 1 });
  });

  it("Shift+clique escolhe da coluna da âncora até a clicada; Ctrl+clique acrescenta e tira; a última tirada volta à célula ativa", () => {
    const shifted = extendColumns(column(3, clicked(2, 0)), 1, layout);
    expect(shifted.shape).toEqual({ kind: "columns", columns: [1, 2, 3] });
    expect(activeCell(shifted, layout)).toEqual(at(2, 1));

    const added = toggleColumn(column(0), 3, layout);
    expect(added.shape).toEqual({ kind: "columns", columns: [0, 3] });
    expect(activeCell(added, layout)).toEqual(at(0, 3));
    const removed = toggleColumn(added, 0, layout);
    expect(removed.shape).toEqual({ kind: "columns", columns: [3] });
    expect(toggleColumn(removed, 3, layout).shape).toEqual({ kind: "cell" });

    // Com um retângulo ou com linhas inteiras, o Ctrl+clique é o clique: as formas não se misturam. Sem âncora, o Shift+clique também.
    expect(toggleColumn(extend(clicked(0, 0), at(2, 2), layout), 3, layout).shape).toEqual({ kind: "columns", columns: [3] });
    expect(toggleColumn(selectRow(emptySelection, 1, layout), 2, layout).shape).toEqual({ kind: "columns", columns: [2] });
    expect(extendColumns(emptySelection, 2, layout)).toEqual(column(2));
  });

  it("o arraste nos nomes escolhe as do caminho; com Ctrl no começo, junta às que já estavam", () => {
    const base = column(0);

    expect(dragColumns(base, 3, 1, layout, false).shape).toEqual({ kind: "columns", columns: [1, 2, 3] });
    expect(dragColumns(base, 2, 3, layout, true).shape).toEqual({ kind: "columns", columns: [0, 2, 3] });
    expect(activeCell(dragColumns(base, 2, 3, layout, true), layout)).toEqual(at(0, 3));
    expect(dragColumns(base, 2, 9, layout, false)).toBe(base);
  });

  it("Ctrl+Espaço escolhe as colunas do retângulo, a da célula ativa, ou, com linhas inteiras, a da ativa; a ativa e a âncora ficam", () => {
    const rectangle = extend(clicked(1, 1), at(3, 2), layout);
    const fromRectangle = wholeColumns(rectangle, layout);
    expect(fromRectangle.shape).toEqual({ kind: "columns", columns: [1, 2] });
    expect(fromRectangle.active).toBe(rectangle.active);
    expect(fromRectangle.anchor).toBe(rectangle.anchor);

    expect(wholeColumns(clicked(4, 3), layout).shape).toEqual({ kind: "columns", columns: [3] });
    expect(wholeColumns(selectRow(clicked(0, 2), 3, layout), layout).shape).toEqual({ kind: "columns", columns: [2] });
    expect(wholeColumns(emptySelection, layout)).toBe(emptySelection);
  });

  it("com colunas inteiras, o Shift com as teclas na horizontal estende as colunas, e na vertical só move a ativa", () => {
    const chosen = column(1, clicked(2, 0));

    const right = extendByKey(chosen, at(2, 3), layout, false);
    expect(right.shape).toEqual({ kind: "columns", columns: [1, 2, 3] });
    expect(activeCell(right, layout)).toEqual(at(2, 3));
    const down = extendByKey(right, at(4, 3), layout, true);
    expect(down.shape).toEqual(right.shape);
    expect(activeCell(down, layout)).toEqual(at(4, 3));
  });

  it("Shift+Espaço com colunas inteiras escolhe a linha inteira da ativa; Esc volta à ativa; Ctrl+A escolhe todas as linhas", () => {
    const chosen = column(2, clicked(3, 0));

    expect(selectedRows(wholeRows(chosen), layout)).toEqual([3]);
    expect(wholeRows(chosen).shape.kind).toBe("rows");
    expect(escapeCollapses(chosen)).toBe(true);
    expect(collapse(chosen)).toEqual({ active: chosen.active, anchor: chosen.active, shape: { kind: "cell" } });
    expect(selectAll(chosen, layout).shape.kind).toBe("rows");
  });

  it("o botão direito no nome escolhe a coluna quando ela não está entre as escolhidas; entre elas, a seleção fica, e a ativa vai para ela", () => {
    const two = toggleColumn(column(0, clicked(4, 0)), 2, layout);

    const inside = contextColumn(two, 0, layout);
    expect(inside.shape).toBe(two.shape);
    expect(activeCell(inside, layout)).toEqual(at(4, 0));
    expect(contextColumn(two, 1, layout).shape).toEqual({ kind: "columns", columns: [1] });
    // Dentro de um retângulo, a seleção passa a ser a coluna inteira.
    expect(contextColumn(extend(clicked(0, 0), at(2, 2), layout), 1, layout).shape).toEqual({ kind: "columns", columns: [1] });
  });

  it("o botão direito numa célula escolhida deixa as colunas, e no número da linha também: toda linha tem uma célula escolhida", () => {
    const chosen = column(1);

    expect(contextCell(chosen, at(5, 1), layout).shape).toBe(chosen.shape);
    expect(contextCell(chosen, at(5, 2), layout).shape).toEqual({ kind: "cell" });
    expect(contextRow(chosen, 3, layout)).toBe(chosen);
  });

  it("o desenho: as colunas como um conjunto, o cabeçalho delas destacado, e nenhuma faixa por linha (o número da linha não destaca)", () => {
    const chosen = toggleColumn(column(0), 3, layout);

    expect(chosenColumnSet(chosen, layout)).toEqual(new Set([0, 3]));
    expect(chosenColumnSet(extend(clicked(0, 1), at(1, 2), layout), layout)).toEqual(new Set([1, 2]));
    // Com colunas inteiras, nenhuma linha está escolhida por ela: o número dela não fica destacado.
    expect(rowChosen(chosen, layout, 2)).toBe(false);
    expect([...selectedCells(chosen, { read: 2, added: [], columns: 4 })]).toEqual([at(0, 0), at(0, 3), at(1, 0), at(1, 3)]);
  });

  it("conta como várias células também com uma linha só, e o Delete não age com colunas inteiras", () => {
    const one: GridLayout = { read: 1, added: [], columns: 2 };
    const chosen = column(0, emptySelection, one);

    expect(hasSeveralCells(chosen, one)).toBe(true);
    expect(deleteKeyRows(chosen, one)).toEqual([]);
    expect(choseWholeColumns(chosen)).toBe(true);
    expect(choseWholeColumns(clicked(0, 0))).toBe(false);
    expect(chosenWholeColumns(chosen, one)).toEqual([0]);
  });

  it("o recorte das colunas inteiras: todas as linhas da grade, nas colunas escolhidas, mesmo não seguidas", () => {
    const chosen = toggleColumn(column(0), 2, layout);
    const columns: QueryColumn[] = ["a", "b", "c", "d"].map((name) => ({ name, type: "text", kind: "text" }));
    const source: SliceSource = { columns, valueAt: (row, column) => `${row}.${column}`, truncatedAt: () => false, generatedAt: () => false };
    const slice = sliceOf(chosen, { read: 2, added: [], columns: 4 }, source);

    expect(slice.rows).toEqual([
      ["0.0", "0.2"],
      ["1.0", "1.2"],
    ]);
    expect(slice.positions).toEqual([0, 1]);
    expect(slice.columnIndexes).toEqual([0, 2]);
    expect(sliceOf(chosen, { read: 2, added: [], columns: 4 }, source, "rows").columnIndexes).toEqual([0, 1, 2, 3]);
  });

  it("o Salvar e o Descartar que tiram linhas deixam as colunas, com a ativa na linha dela ou na primeira", () => {
    const chosen = column(1, clicked(5, 0));

    const saved = afterSave(chosen, { deleted: [0], read: 5, added: [7, 9] });
    expect(saved.shape).toBe(chosen.shape);
    expect(saved.active).toEqual({ row: { kind: "read", row: 4 }, column: 1 });

    const discarded = afterRowsRemoved(chosen, { read: 5, added: [], columns: 4 });
    expect(discarded.shape).toBe(chosen.shape);
    expect(discarded.active).toEqual({ row: { kind: "read", row: 0 }, column: 1 });
    expect(afterRowsRemoved(extend(clicked(0, 0), at(1, 1), layout), layout).shape).toEqual({ kind: "cell" });
  });

  it("o que a edição de várias células pergunta: as linhas escolhidas da coluna, e se a escolha vale para todas as do resultado (RN-EDIT-017 e 018)", () => {
    const rectangle = extend(clicked(1, 1), at(3, 2), layout);
    expect(columnChoice(rectangle, layout, 2)).toEqual({ column: 2, rows: [1, 2, 3], allRows: false });
    expect(columnChoice(rectangle, layout, 0)).toBeNull();
    expect(activeColumnChoice(rectangle, layout)).toEqual({ column: 2, rows: [1, 2, 3], allRows: false });

    const whole = column(1);
    expect(activeColumnChoice(whole, layout)).toEqual({ column: 1, rows: [0, 1, 2, 3, 4, 5, 6], allRows: true });
    expect(columnChoice(whole, layout, 3)).toBeNull();
    expect(activeColumnChoice(clicked(2, 2), layout)).toEqual({ column: 2, rows: [2], allRows: false });

    // A ativa fora da seleção (o Ctrl+clique que tirou a linha dela): a edição é só dela.
    const rows = toggleRow(toggleRow(selectRow(emptySelection, 1, layout), 2, layout), 2, layout);
    expect(activeColumnChoice(rows, layout)).toBeNull();
  });

  it("desempenho: escolher a coluna de um milhão de linhas custa o mesmo que uma célula", () => {
    const huge: GridLayout = { read: 1_000_000, added: [], columns: 30 };
    const started = performance.now();

    const chosen = toggleColumn(selectColumn(emptySelection, 3, huge), 7, huge);
    for (let row = 500_000; row < 500_100; row += 1) expect(isSelected(chosen, huge, at(row, 7))).toBe(true);
    expect(selectionSize(chosen, huge)).toEqual({ rows: 1_000_000, cells: 2_000_000, whole: false, columns: 2 });
    expect(hasSeveralCells(chosen, huge)).toBe(true);

    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe("o que a grade oculta fica fora da seleção (RN-GRADE-024)", () => {
  /** Seis lidas e uma nova; à vista, as linhas 1, 4 e a nova (6), e as colunas 3, 0 e 2, nesta ordem (a 1 está oculta). */
  const hidden: GridLayout = { read: 6, added: [7], columns: 4, order: [3, 0, 2], shown: [1, 4, 6] };
  const pick = (row: number, column: number) => select(emptySelection, at(row, column), hidden);

  it("a linha tem um lugar entre as que estão à vista, e a oculta não tem", () => {
    expect([0, 1, 2].map((place) => rowAtIndex(hidden, place))).toEqual([1, 4, 6]);
    expect(rowAtIndex(hidden, 3)).toBeNull();
    expect(indexOfRow(hidden, 4)).toBe(1);
    expect(indexOfRow(hidden, 2)).toBeNull();
    expect(nearestShownRow(hidden, 2)).toBe(4);
    expect(nearestShownRow({ ...hidden, shown: [] }, 2)).toBeNull();
  });

  it("o retângulo é o das linhas e das colunas como a grade as mostra: as ocultas do meio não entram", () => {
    const rectangle = extend(pick(1, 3), at(6, 0), hidden);

    expect(selectedRows(rectangle, hidden)).toEqual([1, 4, 6]);
    expect(selectedColumns(rectangle, hidden)).toEqual([3, 0]);
    expect([...selectedCells(rectangle, hidden)]).toHaveLength(6);
    expect(isSelected(rectangle, hidden, at(2, 3))).toBe(false);
    expect(selectionSize(rectangle, hidden)).toMatchObject({ rows: 3, cells: 6 });
  });

  it("o Ctrl+A escolhe só o que se vê, e as colunas saem na ordem da grade", () => {
    const all = selectAll(emptySelection, hidden);

    expect(selectedRows(all, hidden)).toEqual([1, 4, 6]);
    expect(selectedColumns(all, hidden)).toEqual([3, 0, 2]);
  });

  it("a linha escolhida que é ocultada sai da seleção, e volta a ela quando é mostrada", () => {
    const whole: GridLayout = { ...hidden, shown: undefined };
    const three = extendRows(selectRow(emptySelection, 1, whole), 3, whole);

    expect(selectedRows(three, whole)).toEqual([1, 2, 3]);
    expect(selectedRows(three, hidden)).toEqual([1]);
    expect(selectedRows(three, whole)).toEqual([1, 2, 3]);
  });

  it("a célula ativa ocultada, pela linha ou pela coluna, deixa de ser a ativa, e volta com ela", () => {
    const whole: GridLayout = { read: 6, added: [7], columns: 4 };
    expect(activeCell(select(emptySelection, at(2, 0), whole), hidden)).toBeNull();
    expect(activeCell(select(emptySelection, at(1, 1), whole), hidden)).toBeNull();
    expect(activeCell(select(emptySelection, at(1, 1), whole), whole)).toEqual(at(1, 1));
  });

  it("com linhas ocultas a coluna inteira é a das células à vista dela; com todas, volta a ser a coluna inteira", () => {
    const column = selectColumn(emptySelection, 0, hidden);
    const seen = selectionInView(column, hidden);

    expect(choseWholeColumns(seen)).toBe(false);
    expect(selectedRows(seen, hidden)).toEqual([1, 4, 6]);
    expect(selectedColumns(seen, hidden)).toEqual([0]);
    expect(selectionSize(seen, hidden)).toMatchObject({ cells: 3 });
    const whole = { ...hidden, shown: undefined };
    expect(selectionInView(column, whole)).toBe(column);
  });

  it("Shift no nome da coluna estende na ordem da grade, sem a oculta", () => {
    expect(selectedColumns(extendColumns(selectColumn(emptySelection, 3, hidden), 2, hidden), hidden)).toEqual([3, 0, 2]);
  });

  it("a grade com outras linhas novas, ou com mais lidas, mantém as ocultas, e as novas ficam à vista no fim", () => {
    expect(layoutWith(hidden, { added: [7, 8] }).shown).toEqual([1, 4, 6, 7]);
    expect(layoutWith(hidden, { read: 9 })).toMatchObject({ read: 9, shown: [1, 4, 9] });
    expect(layoutWith({ read: 2, added: [], columns: 1 }, { added: [5] })).toEqual({ read: 2, added: [5], columns: 1 });
  });

  it("a coluna que se vê, ou a primeira à vista no lugar da oculta", () => {
    expect(shownColumnOr(hidden, 2)).toBe(2);
    expect(shownColumnOr(hidden, 1)).toBe(3);
    expect(shownColumns({ read: 0, added: [], columns: 2 })).toEqual([0, 1]);
  });

  it("Ctrl+clique que tira a última linha à vista não deixa as ocultas escolhidas para depois", () => {
    const whole: GridLayout = { ...hidden, shown: undefined };
    const three = extendRows(selectRow(emptySelection, 1, whole), 3, whole);
    const left = toggleRow(three, 1, hidden);

    expect(left.shape).toEqual({ kind: "cell" });
    expect(selectedRows(left, whole)).toEqual([1]);
  });

  it("o que se acrescenta com Ctrl parte do que está à vista: as linhas e as colunas ocultas saem da escolha", () => {
    const whole: GridLayout = { read: 6, added: [7], columns: 4 };
    const three = extendRows(selectRow(emptySelection, 1, whole), 3, whole);
    expect(selectedRows(toggleRow(three, 4, hidden), whole)).toEqual([1, 4]);
    expect(selectedRows(dragRows(three, 4, 6, hidden, true), whole)).toEqual([1, 4, 6]);

    const columns = extendColumns(selectColumn(emptySelection, 0, whole), 1, whole);
    expect(toggleColumn(columns, 2, hidden).shape).toEqual({ kind: "columns", columns: [0, 2] });
    expect(dragColumns(columns, 2, 2, hidden, true).shape).toEqual({ kind: "columns", columns: [0, 2] });
  });

  it("a coluna inteira ocultada não conta como escolha de várias células", () => {
    const whole: GridLayout = { read: 6, added: [], columns: 4 };
    const column = selectColumn(emptySelection, 1, whole);
    expect(hasSeveralCells(column, whole)).toBe(true);
    expect(hasSeveralCells(column, { ...whole, order: [3, 0, 2] })).toBe(false);
  });
});
