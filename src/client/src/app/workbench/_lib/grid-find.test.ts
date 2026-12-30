import { describe, expect, it, vi } from "vitest";

import type { GridCell } from "./grid-cursor";
import { findCells, foundIn, nothingFound, placeInFound, stepInFound, type FindPlan, type FoundCells } from "./grid-find";

/** Procura "x" nestas linhas; `null` é o nulo do banco. */
const planOf = (rows: readonly (readonly (string | null)[])[], over: Partial<FindPlan> = {}): FindPlan => ({
  from: 0,
  to: rows.length,
  columns: rows[0]?.map((_, column) => column) ?? [],
  textOf: (row, column) => rows[row][column],
  matches: (text) => text.includes("x"),
  ...over,
});
const search = async (plan: FindPlan) => (await findCells(plan, { pause: async () => {} }))!;
const at = (row: number, column: number): GridCell => ({ row, column });

/** Todas as achadas, na ordem em que a próxima anda por elas. */
const cellsOf = (found: FoundCells) => found.order.flatMap((row) => found.rows.get(row)!.map((column) => at(row, column)));

/** Três linhas com achadas e uma sem, com as colunas arrastadas: a grade mostra 2, 0, 1. */
const dragged = [2, 0, 1];
const sample = () =>
  search(
    planOf(
      [
        ["x", "-", "x"],
        ["-", "-", "-"],
        ["-", "x", "-"],
        ["x", "x", "x"],
      ],
      { columns: dragged },
    ),
  );

describe("findCells (RN-GRADE-028)", () => {
  it("acha as células por linha, com as colunas na ordem em que a grade as mostra, e quantas há antes de cada linha", async () => {
    const found = await sample();

    expect([...found.rows]).toEqual([
      [0, [2, 0]],
      [2, [1]],
      [3, [2, 0, 1]],
    ]);
    expect(found).toMatchObject({ order: [0, 2, 3], before: [0, 2, 3], total: 6 });
  });

  it("o nulo não casa, nem com o que casaria com qualquer texto; a coluna oculta não é nem lida", async () => {
    const textOf = vi.fn((row: number, column: number) => [[null, "a", "x"]][row][column]);
    const found = await search(planOf([[null, "a", "x"]], { columns: [0, 1], textOf, matches: () => true }));

    expect(cellsOf(found)).toEqual([at(0, 1)]);
    expect(textOf.mock.calls).toEqual([
      [0, 0],
      [0, 1],
    ]);
  });

  it("com `within`, só as células dele, e o texto das outras não é lido", async () => {
    const textOf = vi.fn(() => "x");
    const found = await search(planOf([[""], [""], [""]], { columns: [0, 1], textOf, within: (row, column) => row > 0 && column === 1 }));

    expect(cellsOf(found)).toEqual([at(1, 1), at(2, 1)]);
    expect(textOf).toHaveBeenCalledTimes(2);
  });

  it("sem nenhuma achada, sem linhas ou sem colunas, o resultado é o vazio", async () => {
    expect(await search(planOf([["a"], [null]]))).toBe(nothingFound);
    expect(await search(planOf([]))).toBe(nothingFound);
    expect(await search(planOf([["x"]], { columns: [] }))).toBe(nothingFound);
  });

  it("com as achadas das linhas de antes, procura só nas que chegaram e junta as duas", async () => {
    const rows = [["x"], ["-"], ["x"], ["-"], ["x"]];
    const base = await search(planOf(rows, { to: 3 }));
    const textOf = vi.fn((row: number, column: number) => rows[row][column]);
    const found = await findCells(planOf(rows, { from: 3, textOf }), { base });

    expect(textOf.mock.calls.map(([row]) => row)).toEqual([3, 4]);
    expect(found).toEqual(await search(planOf(rows)));
    expect(found).toMatchObject({ order: [0, 2, 4], before: [0, 1, 2], total: 3 });
    // A de antes não muda: a busca nova pode ser interrompida.
    expect(base.total).toBe(2);
  });

  it("sem achadas nas linhas que chegaram, devolve as mesmas de antes; sem as de antes, só as novas", async () => {
    const rows = [["x"], ["-"]];
    const base = await search(planOf(rows, { to: 1 }));

    expect(await findCells(planOf(rows, { from: 1 }), { base })).toBe(base);
    expect(await findCells(planOf(rows, { from: 1 }), { base: nothingFound })).toBe(nothingFound);
    expect(cellsOf((await findCells(planOf([["-"], ["x"]], { from: 1 }), { base: nothingFound }))!)).toEqual([at(1, 0)]);
  });

  describe("em partes, sem travar a tela", () => {
    /** 5.000 linhas de uma coluna, com um relógio que anda `perRow` ms a cada célula lida. */
    const slow = (perRow: number) => {
      let clock = 0;
      const plan = planOf([], { to: 5000, columns: [0], textOf: () => ((clock += perRow), "x") });
      return { plan, now: () => clock };
    };

    it("cede a vez a cada 10 ms e acha o mesmo que de uma vez só", async () => {
      const { plan, now } = slow(0.01);
      const turns: number[] = [];
      const found = await findCells(plan, { now, pause: async () => void turns.push(now()) });

      expect(found!.total).toBe(5000);
      expect(turns.length).toBeGreaterThanOrEqual(3);
      for (const [index, turn] of turns.entries()) expect(turn - (turns[index - 1] ?? 0)).toBeGreaterThanOrEqual(10);
    });

    it("rápida, não cede nenhuma vez", async () => {
      const { plan, now } = slow(0.0001);
      const pause = vi.fn(async () => {});

      expect((await findCells(plan, { now, pause }))!.total).toBe(5000);
      expect(pause).not.toHaveBeenCalled();
    });

    it("com textos longos, olha o relógio a cada célula, e não só a cada centenas delas", async () => {
      let clock = 0;
      const text = "a".repeat(10_000);
      const plan = planOf([], { to: 50, columns: [0, 1], textOf: () => text, matches: () => ((clock += 20), false) });
      const turns: number[] = [];
      await findCells(plan, { now: () => clock, pause: async () => void turns.push(clock) });

      expect(turns).toHaveLength(100);
    });

    it("interrompida numa pausa, devolve nulo e não lê mais nenhuma célula", async () => {
      const controller = new AbortController();
      const { plan, now } = slow(1);
      const textOf = vi.fn(plan.textOf);
      let readBefore = 0;
      const found = await findCells({ ...plan, textOf }, {
        signal: controller.signal,
        now,
        pause: async () => {
          readBefore = textOf.mock.calls.length;
          controller.abort();
        },
      });

      expect(found).toBeNull();
      expect(readBefore).toBeLessThan(5000);
      expect(textOf).toHaveBeenCalledTimes(readBefore);
    });

    it("interrompida antes de acabar sem nenhuma pausa, também devolve nulo, e não as achadas de uma busca velha", async () => {
      expect(await findCells(planOf([["x"]]), { signal: AbortSignal.abort() })).toBeNull();
    });
  });
});

describe("foundIn (só as linhas à vista)", () => {
  it("tira as linhas ocultas e refaz a conta de quantas há antes de cada uma", async () => {
    const found = foundIn(await sample(), (row) => row !== 0);

    expect(found).toMatchObject({ order: [2, 3], before: [0, 1], total: 4 });
    expect(placeInFound(found, at(3, 2))).toBe(2);
    expect(found.rows.has(0)).toBe(false);
  });

  it("com todas à vista é o mesmo objeto; sem nenhuma, o vazio", async () => {
    const found = await sample();

    expect(foundIn(found, () => true)).toBe(found);
    expect(foundIn(found, () => false)).toBe(nothingFound);
    expect(foundIn(nothingFound, () => false)).toBe(nothingFound);
  });
});

describe("placeInFound (o '3 de 27')", () => {
  it("conta de 1 em diante, linha a linha, na ordem da grade", async () => {
    const found = await sample();

    expect(cellsOf(found).map((cell) => placeInFound(found, cell))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("é nulo sem célula ativa, numa linha sem achadas, depois da última e na célula que não casa de uma linha com achadas", async () => {
    const found = await sample();

    for (const cell of [null, at(1, 0), at(9, 0), at(0, 1), at(2, 2)]) expect(placeInFound(found, cell)).toBeNull();
    expect(placeInFound(nothingFound, at(0, 0))).toBeNull();
  });
});

describe("stepInFound (Enter e Shift+Enter)", () => {
  it("anda por todas, linha a linha, na ordem em que a grade mostra as colunas, e a volta do fim ao começo é direta", async () => {
    const found = await sample();
    const cells = cellsOf(found);

    for (const [index, cell] of cells.entries()) {
      expect(stepInFound(found, cell, 1, dragged)).toEqual(cells[(index + 1) % cells.length]);
      expect(stepInFound(found, cell, -1, dragged)).toEqual(cells[(index + cells.length - 1) % cells.length]);
    }
  });

  it("sem célula ativa, começa pela primeira, ou pela última para trás; sem nenhuma achada, não vai a lugar nenhum", async () => {
    const found = await sample();

    expect(stepInFound(found, null, 1, dragged)).toEqual(at(0, 2));
    expect(stepInFound(found, null, -1, dragged)).toEqual(at(3, 1));
    for (const from of [null, at(0, 0)]) expect(stepInFound(nothingFound, from, 1, dragged, true)).toBeNull();
  });

  it("digitar (`inclusive`) fica na célula que ainda casa, e sai da que não casa para a seguinte", async () => {
    const found = await sample();

    expect(stepInFound(found, at(3, 0), 1, dragged, true)).toEqual(at(3, 0));
    expect(stepInFound(found, at(3, 0), -1, dragged, true)).toEqual(at(3, 0));
    // A 1 da linha 0 é a última da grade, e não casa: a seguinte está na linha 2.
    expect(stepInFound(found, at(0, 1), 1, dragged, true)).toEqual(at(2, 1));
    expect(stepInFound(found, at(0, 1), -1, dragged, true)).toEqual(at(0, 0));
  });

  it("de uma linha sem achadas, vai à primeira da linha seguinte ou à última da anterior; além da última, volta ao começo", async () => {
    const found = await sample();

    expect(stepInFound(found, at(1, 0), 1, dragged)).toEqual(at(2, 1));
    expect(stepInFound(found, at(1, 0), -1, dragged)).toEqual(at(0, 0));
    expect(stepInFound(found, at(9, 0), 1, dragged)).toEqual(at(0, 2));
    expect(stepInFound(found, at(9, 0), -1, dragged)).toEqual(at(3, 1));
  });

  it("antes da primeira linha achada, para trás dá a volta até a última", async () => {
    const found = await search(planOf([["-"], ["x"], ["x"]]));

    expect(stepInFound(found, at(0, 0), -1, [0])).toEqual(at(2, 0));
    expect(stepInFound(found, at(0, 0), 1, [0])).toEqual(at(1, 0));
  });

  it("de uma coluna fora da busca (a que foi ocultada), a primeira da mesma linha para a frente e a linha de antes para trás", async () => {
    const found = await sample();

    expect(stepInFound(found, at(3, 7), 1, dragged)).toEqual(at(3, 2));
    expect(stepInFound(found, at(3, 7), -1, dragged)).toEqual(at(2, 1));
  });

  it("com uma achada só, a próxima e a anterior são ela mesma", async () => {
    const found = await search(planOf([["-"], ["x"]]));

    for (const direction of [1, -1] as const) expect(stepInFound(found, at(1, 0), direction, [0])).toEqual(at(1, 0));
  });
});
