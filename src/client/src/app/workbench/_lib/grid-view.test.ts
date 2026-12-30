import { describe, expect, it } from "vitest";

import { columnsViewFor, hiddenNow, isNullColumn, reorderShown, shownOrder, viewsKept, withColumnsView, withShownColumns, type ColumnsView } from "./grid-view";
import type { QueryColumn, QueryRow } from "./query.schema";

const columnsNamed = (...names: string[]): QueryColumn[] => names.map((name) => ({ name, type: "integer", kind: "number" }));
const view = (change: Partial<ColumnsView> = {}): ColumnsView => ({ key: "k", order: [0, 1, 2, 3], hidden: [], emptied: [], ...change });

describe("as escolhas por colunas (RN-GRADE-025)", () => {
  it("sem nada lembrado, todas as colunas à vista, na ordem do resultado", () => {
    expect(columnsViewFor([], columnsNamed("a", "b", "c"))).toMatchObject({ order: [0, 1, 2], hidden: [], emptied: [] });
    expect(columnsViewFor([], []).order).toEqual([]);
  });

  it("acha as escolhas pelas mesmas colunas, o mesmo objeto, e não pelas de outro nome, tipo, ordem ou quantidade", () => {
    const columns = columnsNamed("a", "b");
    const held = { ...columnsViewFor([], columns), hidden: [1] };
    expect(columnsViewFor([held], columnsNamed("a", "b"))).toBe(held);
    for (const other of [columnsNamed("a", "c"), columnsNamed("b", "a"), columnsNamed("a", "b", "c"), [columns[0], { ...columns[1], type: "bigint" }]]) expect(columnsViewFor([held], other).hidden).toEqual([]);
  });

  it("uma ordem que não é a das colunas (memória estranha de outra janela) é ignorada", () => {
    const columns = columnsNamed("a", "b", "c");
    const { key } = columnsViewFor([], columns);
    for (const order of [[0, 1], [0, 1, 1], [0, 1, 3]]) expect(columnsViewFor([{ key, order, hidden: [0], emptied: [] }], columns)).toMatchObject({ order: [0, 1, 2], hidden: [] });
  });

  it("a escolha mudada vai para a frente, no lugar da anterior das mesmas colunas, sem mexer na lista recebida", () => {
    const views = [view({ key: "a", hidden: [0] }), view({ key: "b", hidden: [1] })];
    const next = withColumnsView(views, view({ key: "b", hidden: [2] }));
    expect(next.map((held) => [held.key, held.hidden])).toEqual([["b", [2]], ["a", [0]]]);
    expect(views.map((held) => held.key)).toEqual(["a", "b"]);
  });

  it("lembra as últimas `viewsKept`: a mais antiga sai", () => {
    let views: readonly ColumnsView[] = [];
    for (let index = 0; index <= viewsKept; index += 1) views = withColumnsView(views, view({ key: `k${index}`, hidden: [0] }));
    expect(views).toHaveLength(viewsKept);
    expect(views[0].key).toBe(`k${viewsKept}`);
    expect(views.some((held) => held.key === "k0")).toBe(false);
  });

  it("a que voltou ao padrão sai da lista; a ordem, a oculta e a vazia são, cada uma, uma escolha", () => {
    expect(withColumnsView([view({ hidden: [0] }), view({ key: "x", hidden: [1] })], view()).map((held) => held.key)).toEqual(["x"]);
    expect(withColumnsView([], view({ order: [1, 0, 2, 3] }))).toHaveLength(1);
    expect(withColumnsView([], view({ hidden: [1] }))).toHaveLength(1);
    expect(withColumnsView([], view({ emptied: [1] }))).toHaveLength(1);
  });
});

describe("o que está oculto e à vista (RN-GRADE-024 a 026)", () => {
  it("oculta as que a pessoa ocultou, e das tiradas por vazias só as que continuam vazias", () => {
    expect([...hiddenNow(view({ hidden: [3], emptied: [0, 1] }), (column) => column === 1)].sort()).toEqual([1, 3]);
    expect([...hiddenNow(view({ hidden: [1], emptied: [1] }), () => false)]).toEqual([1]);
  });

  it("a ordem à vista é a da grade sem as ocultas", () => {
    const held = view({ order: [2, 0, 3, 1] });
    expect(shownOrder(held, new Set([0, 1]))).toEqual([2, 3]);
    expect(shownOrder(held, new Set())).toBe(held.order);
  });

  it("nunca nenhuma à vista: a primeira da grade volta, e não consta como oculta", () => {
    // A pessoa ocultou a 3 e a 0, a vazia 1 tinha voltado com um valor, e a nova execução a trouxe toda nula.
    const held = view({ order: [2, 0, 3, 1], hidden: [0, 2, 3], emptied: [1] });
    const hidden = hiddenNow(held, () => true);
    expect(shownOrder(held, hidden)).toEqual([2]);
    expect([...hidden].sort()).toEqual([0, 1, 3]);
    expect(shownOrder(held, new Set([0, 1, 2, 3]))).toEqual([2]);
  });

  it("sem colunas, nada à vista e nada oculto", () => {
    const none = view({ order: [] });
    expect(hiddenNow(none, () => true).size).toBe(0);
    expect(shownOrder(none, new Set())).toEqual([]);
  });
});

describe("arrastar com colunas ocultas (RN-GRADE-025)", () => {
  it("cada oculta fica no lugar em que estava, e as à vista preenchem os outros na ordem nova", () => {
    expect(reorderShown([0, 1, 2, 3, 4], [4, 0, 2])).toEqual([4, 1, 0, 3, 2]);
    expect(reorderShown([3, 1, 0, 2], [2, 3, 0])).toEqual([2, 1, 3, 0]);
  });

  it("sem ocultas é a própria ordem nova, e a ordem recebida não muda", () => {
    const order = [0, 1, 2];
    expect(reorderShown(order, [2, 1, 0])).toEqual([2, 1, 0]);
    expect(order).toEqual([0, 1, 2]);
  });
});

describe("só estas à vista (o \"Aplicar\" do diálogo)", () => {
  it("oculta as outras, na ordem da grade, e guarda a ordem", () => {
    const next = withShownColumns(view({ order: [3, 2, 1, 0], hidden: [1] }), new Set([1, 3]), new Set([1]));
    expect(next).toEqual({ key: "k", order: [3, 2, 1, 0], hidden: [2, 0], emptied: [] });
  });

  it("a oculta por estar vazia que ficou desmarcada continua voltando sozinha; a que já tinha voltado e foi desmarcada, não", () => {
    // A 1 e a 2 foram tiradas por vazias; a 2 já voltou, com um valor. A pessoa deixa só a 0 e a 3.
    const next = withShownColumns(view({ emptied: [1, 2] }), new Set([0, 3]), new Set([1]));
    expect([...hiddenNow(next, (column) => column === 1)].sort()).toEqual([1, 2]);
    expect([...hiddenNow(next, () => false)]).toEqual([2]);
  });

  it("a vazia marcada fica à vista, mesmo continuando vazia", () => {
    const next = withShownColumns(view({ emptied: [1] }), new Set([0, 1]), new Set([1]));
    expect(hiddenNow(next, () => true).has(1)).toBe(false);
  });
});

describe("isNullColumn (RN-GRADE-026)", () => {
  it("é vazia a coluna em que todas as linhas são nulas; o texto vazio é um valor", () => {
    const rows: QueryRow[] = [[null, null, "a"], [null, "", null]];
    expect([0, 1, 2].map((column) => isNullColumn(rows, column))).toEqual([true, false, false]);
  });

  it("a lista que cresce no lugar é conferida de novo a partir das linhas novas", () => {
    const rows: QueryRow[] = [[null, null], [null, null]];
    expect(isNullColumn(rows, 0)).toBe(true);
    expect(isNullColumn(rows, 1)).toBe(true);
    rows.push([null, null], ["", null]);
    expect(isNullColumn(rows, 0)).toBe(false);
    expect(isNullColumn(rows, 1)).toBe(true);
    rows.push([null, "x"]);
    expect(isNullColumn(rows, 0)).toBe(false);
    expect(isNullColumn(rows, 1)).toBe(false);
  });

  it("não lê de novo as linhas já conferidas, e cada lista tem a conta dela", () => {
    let reads = 0;
    const counted = (): QueryRow => new Proxy([null] as QueryRow, { get: (row, key) => ((reads += key === "0" ? 1 : 0), Reflect.get(row, key)) });
    const rows = [counted(), counted(), counted()];
    isNullColumn(rows, 0);
    expect(reads).toBe(3);
    rows.push(counted());
    expect(isNullColumn(rows, 0)).toBe(true);
    expect(reads).toBe(4);
    expect(isNullColumn([["x"]], 0)).toBe(false);
  });

  it("sem linhas não há valor, e a primeira linha com um valor é vista quando chega", () => {
    const rows: QueryRow[] = [];
    expect(isNullColumn(rows, 0)).toBe(true);
    rows.push(["1"]);
    expect(isNullColumn(rows, 0)).toBe(false);
  });
});
