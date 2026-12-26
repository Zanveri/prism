import { describe, expect, it } from "vitest";

import { draggedColumnsForHeader, dropSlotAtX, formatDraggedColumnName, formatDraggedColumns, identityOrder, isReordered, isValidOrder, moveColumns, noOrdering, orderingFor, visualIndexOf } from "./grid-column-order";
import { emptySelection, selectAll, selectColumn, selectRow } from "./grid-selection";
import type { QueryColumn } from "./query.schema";

const sampleColumns: QueryColumn[] = [
  { name: "ID", type: "int4", kind: "number" },
  { name: "Description", type: "text", kind: "text" },
  { name: "PlcAddress", type: "varchar", kind: "text" },
  { name: "PlcID", type: "int4", kind: "number" },
];

describe("reordenação visual de colunas na grade", () => {
  it("cria ordem identidade, valida permutação e detecta reordenação", () => {
    expect(identityOrder(4)).toEqual([0, 1, 2, 3]);
    expect(isValidOrder([3, 0, 1, 2], 4)).toBe(true);
    expect(isValidOrder([0, 0, 1, 2], 4)).toBe(false);
    expect(isValidOrder([0, 1, 2], 4)).toBe(false);
    expect(isReordered([0, 1, 2, 3])).toBe(false);
    expect(isReordered([3, 0, 1, 2])).toBe(true);
  });

  it("move PlcID (índice 3) para a primeira posição (slot 0)", () => {
    const next = moveColumns([0, 1, 2, 3], [3], 0);
    expect(next).toEqual([3, 0, 1, 2]);
    expect(visualIndexOf(next, 3)).toBe(0);
    expect(visualIndexOf(next, 0)).toBe(1);
  });

  it("move uma coluna para a direita e mantém a referência quando a posição não muda", () => {
    const start = [0, 1, 2, 3];
    expect(moveColumns(start, [0], 3)).toEqual([1, 2, 0, 3]);
    expect(moveColumns(start, [0], 4)).toEqual([1, 2, 3, 0]);
    expect(moveColumns(start, [1], 1)).toBe(start);
    expect(moveColumns(start, [1], 2)).toBe(start);
  });

  it("move múltiplas colunas selecionadas juntas preservando a ordem visual relativa entre elas", () => {
    const start = [0, 1, 2, 3];
    expect(moveColumns(start, [1, 3], 0)).toEqual([1, 3, 0, 2]);
    expect(moveColumns([3, 0, 1, 2], [0, 3], 4)).toEqual([1, 2, 3, 0]);
  });

  it("calcula o slot de destino pelo ponto médio de cada coluna", () => {
    const starts = [0, 100, 200, 300];
    const widths = [100, 100, 100, 100];
    expect(dropSlotAtX(-10, starts, widths)).toBe(0);
    expect(dropSlotAtX(49, starts, widths)).toBe(0);
    expect(dropSlotAtX(51, starts, widths)).toBe(1);
    expect(dropSlotAtX(150, starts, widths)).toBe(2);
    expect(dropSlotAtX(360, starts, widths)).toBe(4);
  });

  it("preserva a ordem enquanto as colunas forem as mesmas e volta ao padrão quando mudam", () => {
    const initial = orderingFor(noOrdering, sampleColumns);
    expect(initial.order).toEqual([0, 1, 2, 3]);

    const moved = { ...initial, order: [3, 0, 1, 2] };
    expect(orderingFor(moved, sampleColumns)).toBe(moved);

    const otherColumns: QueryColumn[] = [{ name: "codigo", type: "int4", kind: "number" }];
    expect(orderingFor(moved, otherColumns).order).toEqual([0]);
  });
});

describe("arrastar colunas selecionadas para o editor SQL", () => {
  it("formata nomes simples sem aspas extras e coloca aspas quando há espaço ou símbolo", () => {
    expect(formatDraggedColumnName("PlcID", 1)).toBe("PlcID");
    expect(formatDraggedColumnName("ped_nroped", 1)).toBe("ped_nroped");
    expect(formatDraggedColumnName("nome completo", 1)).toBe('"nome completo"');
  });

  it("no MySQL e no MariaDB o nome que pede delimitador vai entre crases", () => {
    for (const engine of [5, 6] as const) {
      expect(formatDraggedColumnName("nome completo", engine)).toBe("`nome completo`");
      expect(formatDraggedColumns([{ name: "id" }, { name: "nome completo" }], engine, [0, 1])).toBe("id, `nome completo`");
    }
  });

  it("junta as colunas selecionadas separadas por vírgula na ordem visual atual", () => {
    expect(formatDraggedColumns(sampleColumns, 1, [0, 2, 3])).toBe("ID, PlcAddress, PlcID");
    // Com PlcID movida para primeiro: [3, 0, 1, 2]
    expect(formatDraggedColumns(sampleColumns, 1, [0, 3], [3, 0, 1, 2])).toBe("PlcID, ID");
    expect(formatDraggedColumns(sampleColumns, 1, [])).toBe("");
  });

  it("arrastar qualquer cabeçalho após selecionar tudo (# / Ctrl+A) leva todas as colunas separadas por vírgula", () => {
    const layout = { read: 5, added: [], columns: 4 };
    const all = selectAll(emptySelection, layout);

    const res = draggedColumnsForHeader(all, layout, 1);
    expect(res).toEqual({ dragged: [0, 1, 2, 3], multi: true });
    expect(formatDraggedColumns(sampleColumns, 1, res.dragged)).toBe("ID, Description, PlcAddress, PlcID");

    // Com apenas uma linha selecionada, arrastar cabeçalho continua arrastando só aquela coluna
    const oneRow = selectRow(emptySelection, 0, layout);
    expect(draggedColumnsForHeader(oneRow, layout, 2)).toEqual({ dragged: [2], multi: false });

    // Com apenas uma coluna selecionada, arrasta só ela
    const oneCol = selectColumn(emptySelection, 1, layout);
    expect(draggedColumnsForHeader(oneCol, layout, 1)).toEqual({ dragged: [1], multi: false });
  });
});
