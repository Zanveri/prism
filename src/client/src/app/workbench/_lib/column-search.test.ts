import { describe, expect, it } from "vitest";

import { columnRowHeight, columnRowsShown, drawnRows, scrollAround, scrollToRow, searchColumns } from "./column-search";
import type { QueryColumn } from "./query.schema";

const columnsNamed = (...names: string[]): QueryColumn[] => names.map((name) => ({ name, type: "varchar(20)", kind: "text" }));

describe("searchColumns (RN-GRADE-025 e 027)", () => {
  const columns = columnsNamed("cd_situacao", "Situação", "id", "nr_id_cliente", "IDADE", "");
  const inOrder = columns.map((_, index) => index);

  it("sem texto, ou só com espaços, devolve todas na ordem da grade, e não o próprio array dela", () => {
    const order = [5, 2, 0, 1, 4, 3];
    expect(searchColumns(columns, order, "", true)).toEqual(order);
    expect(searchColumns(columns, order, "   ", false)).toEqual(order);
    expect(searchColumns(columns, order, "", true)).not.toBe(order);
  });

  it("não diferencia maiúsculas nem acentos, no texto e no nome, composto ou decomposto", () => {
    expect(searchColumns(columns, inOrder, "SITUACAO", false)).toEqual([0, 1]);
    expect(searchColumns(columns, inOrder, "situação".normalize("NFD"), false)).toEqual([0, 1]);
    expect(searchColumns(columnsNamed("Descrição".normalize("NFD")), [0], "descricao", false)).toEqual([0]);
  });

  it("com startsFirst, as que começam pelo texto vêm antes, e cada grupo fica na ordem da grade", () => {
    const order = [3, 4, 1, 2, 0, 5];
    expect(searchColumns(columns, order, "id", true)).toEqual([4, 2, 3]);
    expect(searchColumns(columns, order, "id", false)).toEqual([3, 4, 2]);
  });

  it("só procura nas colunas de `order`, e o que não casa com nenhuma devolve a lista vazia", () => {
    expect(searchColumns(columns, [3, 0], "id", true)).toEqual([3]);
    expect(searchColumns(columns, inOrder, "xyz", true)).toEqual([]);
  });

  it("os caracteres de expressão regular são texto, e duas colunas do mesmo nome continuam sendo duas", () => {
    expect(searchColumns(columnsNamed("count(*)", "contagem", "count(*)"), [0, 1, 2], "(*)", true)).toEqual([0, 2]);
    expect(searchColumns(columnsNamed("abc"), [0], ".", true)).toEqual([]);
  });
});

describe("as linhas que a lista desenha", () => {
  /** Os lugares que cabem na altura da lista com ela rolada até `top`. */
  const inView = (top: number, count: number) => Array.from({ length: count }, (_, place) => place).filter((place) => (place + 1) * columnRowHeight > top && place * columnRowHeight < top + columnRowsShown * columnRowHeight);

  it("com poucas colunas, desenha todas, e sem nenhuma, nenhuma", () => {
    expect(drawnRows(3, 0, -1)).toEqual([0, 1, 2]);
    expect(drawnRows(0, 0, -1)).toEqual([]);
    expect(drawnRows(0, 0, 0)).toEqual([]);
  });

  it("com milhares, desenha todas as que estão à vista em qualquer ponto da rolagem, e poucas a mais", () => {
    const count = 5000;
    for (const top of [0, 13, columnRowHeight * 40 + 1, columnRowHeight * 2500, columnRowHeight * (count - columnRowsShown)]) {
      const drawn = drawnRows(count, top, -1);
      expect(drawn).toEqual(expect.arrayContaining(inView(top, count)));
      expect(drawn.length).toBeLessThan(40);
    }
  });

  it("a rolagem que ficou além do fim (a lista encurtou) desenha as últimas, e não um vazio", () => {
    expect(drawnRows(100, 1_000_000, -1)).toEqual(expect.arrayContaining(inView((100 - columnRowsShown) * columnRowHeight, 100)));
    expect(drawnRows(4, 1_000_000, -1)).toEqual([0, 1, 2, 3]);
  });

  it("a linha a manter entra uma vez só, no lugar dela, também fora da vista", () => {
    const far = drawnRows(5000, columnRowHeight * 1000, 3);
    expect(far[0]).toBe(3);
    const below = drawnRows(5000, 0, 4000);
    expect(below.at(-1)).toBe(4000);
    expect(drawnRows(5000, 0, 4).filter((place) => place === 4)).toHaveLength(1);
    expect(drawnRows(10, 0, 10)).not.toContain(10);
  });

  it("scrollToRow anda o mínimo: nada com a linha à vista, até a borda de cima ou a de baixo fora dela", () => {
    const top = 20 * columnRowHeight;
    expect(scrollToRow(20, top)).toBe(top);
    expect(scrollToRow(20 + columnRowsShown - 1, top)).toBe(top);
    expect(scrollToRow(19, top)).toBe(19 * columnRowHeight);
    expect(scrollToRow(20 + columnRowsShown, top)).toBe(21 * columnRowHeight);
    // A linha cortada pela metade fica inteira.
    expect(scrollToRow(20, top + 5)).toBe(top);
  });

  it("scrollAround abre com a linha à vista, e nunca acima do começo", () => {
    expect(scrollAround(0)).toBe(0);
    expect(scrollAround(-1)).toBe(0);
    for (const place of [3, 50, 4000]) expect(inView(scrollAround(place), 5000)).toContain(place);
  });
});
