import { describe, expect, it, vi } from "vitest";

import type { GridCell } from "./grid-cursor";
import { activeCell, contextCell, contextColumn, emptySelection, extend, extendRows, select, selectAll, selectedColumns, selectedRows, selectRow, toggleRow, type GridLayout, type GridSelection } from "./grid-selection";
import { chosenRecords, currentRecord, extendInRecords, moveInRecords, neighborRecord, pageField, recordMovement, recordPositions, recordsShown, recordsSideBySide, type Records } from "./record-view";

const layout: GridLayout = { read: 6, added: [], columns: 4 };
const at = (row: number, column: number, grid = layout) => select(emptySelection, { row, column }, grid);
const rect = (from: GridCell, to: GridCell, grid = layout) => extend(select(emptySelection, from, grid), to, grid);

/** O que a visão mostra (as posições na grade) e o aviso (`total`), a partir do que ela mostrava. */
function show(selection: GridSelection, grid: GridLayout = layout, held: Records | null = null) {
  const records = recordsShown(held, chosenRecords(selection.shape, grid), selection, grid);
  return { records, rows: recordPositions(records, grid), total: records.total };
}

describe("quais linhas a visão de registro mostra (RN-GRADE-031)", () => {
  it("a da célula ativa; sem célula ativa, a primeira à vista; sem linhas, nenhuma", () => {
    expect(show(at(3, 1)).rows).toEqual([3]);
    expect(show(emptySelection).rows).toEqual([0]);
    expect(show(emptySelection, { ...layout, shown: [2, 5] }).rows).toEqual([2]);
    expect(show(emptySelection, { read: 0, added: [], columns: 4 })).toMatchObject({ rows: [], total: 0 });
    expect(show(emptySelection, { ...layout, shown: [] }).rows).toEqual([]);
  });

  it("com mais de uma linha escolhida, elas lado a lado: as do retângulo ou as inteiras, também salteadas, só as à vista", () => {
    expect(show(rect({ row: 1, column: 0 }, { row: 3, column: 0 })).rows).toEqual([1, 2, 3]);
    const apart = toggleRow(toggleRow(selectRow(emptySelection, 5, layout), 0, layout), 3, layout);
    expect(show(apart).rows).toEqual([0, 3, 5]);
    expect(show(apart, { ...layout, shown: [0, 1, 5] }).rows).toEqual([0, 5]);
  });

  it("vários campos de uma linha só e a coluna inteira não são várias linhas: fica a da célula ativa", () => {
    expect(show(rect({ row: 2, column: 0 }, { row: 2, column: 3 })).rows).toEqual([2]);
    expect(show(contextColumn(at(4, 0), 2, layout)).rows).toEqual([4]);
  });

  it("acima de 20, as 20 primeiras e quantas foram escolhidas, também com a célula ativa na última", () => {
    const large: GridLayout = { read: 300, added: [], columns: 2 };
    const dragged = extendRows(selectRow(emptySelection, 0, large), 299, large);
    const { rows, total } = show(dragged, large);

    expect(activeCell(dragged, large)?.row).toBe(299);
    expect(rows).toEqual(Array.from({ length: recordsSideBySide }, (_, row) => row));
    expect(total).toBe(300);
  });

  it("exatamente 20 cabem, sem sobrar nenhuma", () => {
    const { rows, total } = show(selectAll(emptySelection, { read: 20, added: [], columns: 2 }), { read: 20, added: [], columns: 2 });

    expect(rows).toHaveLength(20);
    expect(total).toBe(20);
  });
});

describe("as linhas lado a lado continuam enquanto se anda por elas (RN-GRADE-031)", () => {
  const three = rect({ row: 1, column: 0 }, { row: 3, column: 0 });
  const opened = show(three).records;

  it("é o mesmo objeto enquanto nada muda, e com a célula ativa só andando", () => {
    expect(show(three, layout, opened).records).toBe(opened);
    expect(show(contextCell(three, { row: 1, column: 0 }, layout), layout, opened).records).toBe(opened);
  });

  it("clicar num valor, escolher campos de uma delas ou só parte delas não desfaz a comparação", () => {
    for (const next of [at(2, 3), rect({ row: 2, column: 0 }, { row: 2, column: 2 }), rect({ row: 1, column: 1 }, { row: 2, column: 1 }), contextColumn(at(2, 0), 1, layout)]) expect(show(next, layout, opened).rows).toEqual([1, 2, 3]);
  });

  it("a célula ativa que vai a outra linha leva a visão a ela, e uma escolha de fora troca as mostradas", () => {
    expect(show(at(5, 0), layout, opened).rows).toEqual([5]);
    expect(show(rect({ row: 3, column: 0 }, { row: 5, column: 0 }), layout, opened).rows).toEqual([3, 4, 5]);
  });

  it("o campo de edição que abre numa linha que não está ali a traz, e ela fica depois de ele fechar", () => {
    const layout: GridLayout = { read: 300, added: [], columns: 4 };
    const many = extendRows(selectRow(emptySelection, 0, layout), 299, layout);
    const chosen = chosenRecords(many.shape, layout);
    const first = recordsShown(null, chosen, many, layout);
    expect(recordPositions(first, layout)).toHaveLength(20);

    const editing = recordsShown(first, chosen, many, layout, 299);
    expect(recordPositions(editing, layout)).toEqual([299]);
    expect(recordsShown(editing, chosen, many, layout, 299)).toBe(editing);
    expect(recordPositions(recordsShown(editing, chosen, many, layout), layout)).toEqual([299]);
    // Numa linha que está à mostra, nada muda.
    expect(recordsShown(first, chosen, many, layout, 3)).toBe(first);
  });

  it("uma execução nova, sem célula ativa, mostra a primeira linha", () => {
    expect(show(emptySelection, layout, opened).rows).toEqual([0]);
  });

  it("a linha ocultada sai, e volta quando é mostrada; sobrando uma só, fica a da célula ativa", () => {
    expect(show(three, { ...layout, shown: [1, 3, 4] }, opened).rows).toEqual([1, 3]);
    const hidden = show(three, { ...layout, shown: [0, 3] }, opened);
    expect(hidden.rows).toEqual([3]);
    expect(show(three, layout, hidden.records).rows).toEqual([1, 2, 3]);
  });

  it("com as 20 primeiras de muitas, a ativa que anda para uma escolhida que não está ali (a próxima achada) é mostrada sozinha", () => {
    const large: GridLayout = { read: 300, added: [], columns: 2 };
    const all = extendRows(selectRow(emptySelection, 0, large), 299, large);
    const first = show(all, large).records;

    // A escolha continua a mesma: só a célula ativa anda.
    expect(show(all, large, first).records).toBe(first);
    const found = contextCell(all, { row: 150, column: 1 }, large);
    const alone = show(found, large, first);
    expect(alone.rows).toEqual([150]);
    expect(show(found, large, alone.records).records).toBe(alone.records);
    expect(show(contextCell(found, { row: 4, column: 1 }, large), large, alone.records).rows).toHaveLength(20);
  });

  it("uma escolha nova de mais de 20, com a visão já numa linha só, mostra as 20 primeiras, e não só a da célula ativa", () => {
    const large: GridLayout = { read: 300, added: [], columns: 2 };
    const one = show(at(4, 0, large), large).records;
    const all = extendRows(selectRow(emptySelection, 0, large), 299, large);
    const opened = show(all, large, one);

    expect(opened.rows).toHaveLength(recordsSideBySide);
    expect(show(all, large, opened.records).records).toBe(opened.records);
    // Também depois de a célula ativa ter ido a uma linha de fora das 20 na escolha de antes.
    const alone = show(contextCell(all, { row: 150, column: 1 }, large), large, opened.records).records;
    const again = extendRows(selectRow(emptySelection, 10, large), 299, large);
    expect(show(again, large, alone).rows[0]).toBe(10);
    expect(show(again, large, alone).rows).toHaveLength(recordsSideBySide);
  });

  it("as linhas novas continuam as mesmas quando o 'Carregar mais' as empurra, e a que foi descartada sai", () => {
    const before: GridLayout = { read: 3, added: [7, 8], columns: 2 };
    const both = extendRows(selectRow(emptySelection, 3, before), 4, before);
    const { records } = show(both, before);

    expect(show(both, { ...before, read: 200 }, records).rows).toEqual([200, 201]);
    expect(show(both, { ...before, added: [8] }, records).rows).toEqual([3]);
  });
});

describe("a linha anterior e a próxima (RN-GRADE-031)", () => {
  it("com uma linha, a vizinha à vista na grade, pulando as ocultas; nula nas pontas", () => {
    const some: GridLayout = { ...layout, shown: [1, 4, 5] };

    expect(neighborRecord([4], 4, -1, some)).toBe(1);
    expect(neighborRecord([4], 4, 1, some)).toBe(5);
    expect(neighborRecord([1], 1, -1, some)).toBeNull();
    expect(neighborRecord([5], 5, 1, some)).toBeNull();
  });

  it("com várias lado a lado, só entre elas", () => {
    expect(neighborRecord([0, 3, 5], 3, 1, layout)).toBe(5);
    expect(neighborRecord([0, 3, 5], 0, -1, layout)).toBeNull();
    expect(neighborRecord([0, 3, 5], 5, 1, layout)).toBeNull();
  });

  it("a linha de que a faixa fala é a da célula ativa, e a primeira das mostradas sem ela ali", () => {
    expect(currentRecord([0, 3], { row: 3, column: 1 })).toBe(3);
    expect(currentRecord([0, 3], { row: 5, column: 1 })).toBe(0);
    expect(currentRecord([0], null)).toBe(0);
    expect(currentRecord([], null)).toBeNull();
  });
});

describe("para onde vai cada tecla (RN-GRADE-031)", () => {
  // As colunas arrastadas e com a 1 oculta: a ordem dos campos é a da grade.
  const grid: GridLayout = { ...layout, order: [2, 0, 3] };
  const page = vi.fn((place: number, direction: 1 | -1) => place + 2 * direction);
  const move = (active: GridCell | null, key: string, rows: readonly number[] = [active?.row ?? 0]) => moveInRecords(active, key, { rows, layout: grid, page });

  it("as setas verticais andam entre os campos à vista, na ordem da grade, e param nas pontas", () => {
    expect(move({ row: 1, column: 2 }, "ArrowDown")).toEqual({ row: 1, column: 0 });
    expect(move({ row: 1, column: 3 }, "ArrowUp")).toEqual({ row: 1, column: 0 });
    expect(move({ row: 1, column: 2 }, "ArrowUp")).toEqual({ row: 1, column: 2 });
    expect(move({ row: 1, column: 3 }, "ArrowDown")).toEqual({ row: 1, column: 3 });
  });

  it("Home e End vão ao primeiro e ao último campo, e PageUp e PageDown andam uma altura, sem passar da ponta", () => {
    expect(move({ row: 1, column: 0 }, "Home")).toEqual({ row: 1, column: 2 });
    expect(move({ row: 1, column: 2 }, "End")).toEqual({ row: 1, column: 3 });
    expect(move({ row: 1, column: 2 }, "PageDown")).toEqual({ row: 1, column: 3 });
    expect(move({ row: 1, column: 0 }, "PageUp")).toEqual({ row: 1, column: 2 });
    expect(page.mock.calls).toEqual([
      [0, 1],
      [1, -1],
    ]);
  });

  it("as setas para os lados andam entre as linhas, no mesmo campo, e param nas pontas", () => {
    expect(move({ row: 1, column: 3 }, "ArrowRight")).toEqual({ row: 2, column: 3 });
    expect(move({ row: 0, column: 3 }, "ArrowLeft")).toEqual({ row: 0, column: 3 });
    expect(move({ row: 1, column: 3 }, "ArrowRight", [1, 4])).toEqual({ row: 4, column: 3 });
    expect(move({ row: 4, column: 3 }, "ArrowRight", [1, 4])).toEqual({ row: 4, column: 3 });
  });

  it("sem célula ativa, a primeira tecla ativa o primeiro campo; com ela numa linha que não está à mostra, vai ao mesmo campo da primeira", () => {
    expect(move(null, "ArrowDown", [4])).toEqual({ row: 4, column: 2 });
    expect(move({ row: 5, column: 3 }, "ArrowDown", [0, 1])).toEqual({ row: 0, column: 3 });
    expect(move(null, "ArrowDown", [])).toBeNull();
  });

  it("o Shift com as setas para os lados não é da visão, nem o Alt+End (carregar todas) e o Ctrl+PageUp (as abas)", () => {
    const event = (key: string, over = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...over });

    expect(recordMovement(event("ArrowDown", { shiftKey: true }))).toEqual({ key: "ArrowDown", extend: true });
    expect(recordMovement(event("ArrowRight"))).toEqual({ key: "ArrowRight", extend: false });
    expect(recordMovement(event("End", { shiftKey: true }))).toEqual({ key: "End", extend: true });
    for (const ignored of [event("ArrowRight", { shiftKey: true }), event("End", { altKey: true }), event("PageUp", { ctrlKey: true }), event("F8"), event("a")]) expect(recordMovement(ignored)).toBeNull();
  });
});

describe("uma altura de campos (RN-GRADE-031)", () => {
  const pageOf = (sizes: readonly number[], at: number, direction: 1 | -1, height: number) => pageField(at, direction, { count: sizes.length, height, sizeOf: (field) => sizes[field] });

  it("anda até o último campo que cabe inteiro junto com o de agora, contando a altura de cada um", () => {
    expect(pageOf([30, 30, 30, 30, 30], 0, 1, 100)).toBe(2);
    expect(pageOf([30, 110, 30, 30, 30], 4, -1, 100)).toBe(2);
    expect(pageOf([30, 30, 110, 30], 0, 1, 100)).toBe(1);
  });

  it("anda ao menos um campo, também quando nem ele cabe ou sem altura nenhuma, e para na ponta", () => {
    expect(pageOf([30, 500, 30], 0, 1, 100)).toBe(1);
    expect(pageOf([30, 30, 30], 2, -1, 0)).toBe(1);
    expect(pageOf([30, 30, 30], 2, 1, 100)).toBe(2);
    expect(pageOf([30, 30, 30], 1, -1, 1000)).toBe(0);
  });
});

describe("a seleção ao andar e com o Shift (RN-GRADE-031)", () => {
  it("o Shift escolhe os campos do começo até este, na mesma linha, e encolhe quando volta", () => {
    const two = extendInRecords(at(1, 1), { row: 1, column: 2 }, layout);
    const three = extendInRecords(two, { row: 1, column: 3 }, layout);

    expect(selectedColumns(three, layout)).toEqual([1, 2, 3]);
    expect(selectedRows(three, layout)).toEqual([1]);
    expect(selectedColumns(extendInRecords(three, { row: 1, column: 2 }, layout), layout)).toEqual([1, 2]);
  });

  it("com linhas inteiras ou um retângulo de várias linhas, o Shift recomeça na célula ativa: os campos são de uma linha só", () => {
    const rows = contextCell(extendRows(selectRow(emptySelection, 1, layout), 3, layout), { row: 2, column: 1 }, layout);
    const block = contextCell(rect({ row: 1, column: 0 }, { row: 3, column: 1 }), { row: 1, column: 1 }, layout);

    for (const [from, row] of [[rows, 2], [block, 1]] as const) {
      const next = extendInRecords(from, { row, column: 2 }, layout);
      expect(selectedRows(next, layout)).toEqual([row]);
      expect(selectedColumns(next, layout)).toEqual([1, 2]);
    }
  });

  it("com a célula ativa fora das linhas à mostra, o Shift não escolhe as linhas do meio: só a célula", () => {
    const next = extendInRecords(at(5, 1), { row: 0, column: 1 }, layout);

    expect(selectedRows(next, layout)).toEqual([0]);
    expect(next.shape.kind).toBe("cell");
  });
});
