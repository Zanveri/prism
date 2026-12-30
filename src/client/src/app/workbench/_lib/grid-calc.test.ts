import { describe, expect, it, vi } from "vitest";

import { calcCells, calcPlan, compareExact, exactNumber, momentOf, type CalcGroup, type CalcPlan, type CalcSummary } from "./grid-calc";
import { emptySelection, extend, select, selectAll, selectColumn, toggleColumn, type GridLayout } from "./grid-selection";
import type { QueryColumn } from "./query.schema";
import type { RowMark } from "./grid-editing";

const number = (name: string, type = "numeric"): QueryColumn => ({ name, type, kind: "number" });
const text = (name: string): QueryColumn => ({ name, type: "varchar(20)", kind: "text" });
const datetime = (name: string, type = "timestamp"): QueryColumn => ({ name, type, kind: "datetime" });

type Cell = string | null;

/** O plano de uma tabela inteira: as linhas como a grade as mostra. */
const planOf = (columns: readonly QueryColumn[], rows: readonly (readonly Cell[])[], extra: Partial<CalcPlan> = {}): CalcPlan => ({
  columns,
  rows: rows.map((_, index) => index),
  chosen: columns.map((_, index) => index),
  perColumn: true,
  valueAt: (row, column) => rows[row][column],
  ...extra,
});

const atOnce = async () => {};

async function summaryOf(plan: CalcPlan): Promise<CalcSummary> {
  const summary = await calcCells(plan, { pause: atOnce });
  if (summary === null) throw new Error("a conta foi interrompida");
  return summary;
}

/** O resumo de uma coluna só, com estes valores. */
async function ofColumn(column: QueryColumn, values: readonly Cell[]): Promise<CalcGroup> {
  return (await summaryOf(planOf([column], values.map((value) => [value])))).groups[0];
}

/** As contas dos números de uma coluna, só com os textos. */
async function numbers(...values: Cell[]) {
  const { sum, mean, median, min, max, leftOut } = (await ofColumn(number("n"), values)).numbers!;
  return { sum: sum?.text, mean: mean?.text, median: median?.text, min: min?.text, max: max?.text, leftOut };
}

describe("exactNumber e compareExact", () => {
  it("lê o número como os bancos o escrevem, e recusa o que não é um", () => {
    expect(exactNumber("-12.50")).toEqual({ digits: -1250n, exponent: -2, size: 2 });
    expect(exactNumber(" +7 ")).toEqual({ digits: 7n, exponent: 0, size: 1 });
    expect(exactNumber(".5")).toEqual({ digits: 5n, exponent: -1, size: 0 });
    expect(exactNumber("1.5E+10")).toEqual({ digits: 15n, exponent: 9, size: 11 });
    expect(exactNumber("1e-07")).toEqual({ digits: 1n, exponent: -7, size: -6 });
    for (const other of ["", " ", ".", "-", "NaN", "Infinity", "-Infinity", "$1,234.56", "1,5", "1E", "0x10", "1.2.3"]) expect(exactNumber(other), other).toBeNull();
  });

  it("aceita o maior DECFLOAT do Db2 e recusa o expoente absurdo sem montar o número", () => {
    expect(exactNumber("9.999999999999999999999999999999999E+6144")).not.toBeNull();
    expect(exactNumber("1E-6176")).not.toBeNull();
    for (const absurd of ["1E+100000", "-1E+100000", "1E-100000", "1E+999999999999999999999999", `1E${"9".repeat(500)}`]) expect(exactNumber(absurd), absurd.slice(0, 20)).toBeNull();
    // O zero não tem ordem de grandeza.
    expect(exactNumber("0E+100000")).toEqual({ digits: 0n, exponent: 0, size: 0 });
  });

  it("compara números de sinais, ordens e escalas diferentes", () => {
    const order = ["-1E+300", "-10", "-9.99", "-0.001", "0", "1E-300", "0.0009", "0.001", "9.99", "10", "10.01", "1E+300"];
    for (let left = 0; left < order.length; left += 1)
      for (let right = 0; right < order.length; right += 1) expect(Math.sign(compareExact(exactNumber(order[left])!, exactNumber(order[right])!)), `${order[left]} e ${order[right]}`).toBe(Math.sign(left - right));
    expect(compareExact(exactNumber("1.50")!, exactNumber("15E-1")!)).toBe(0);
    expect(compareExact(exactNumber("-0.00")!, exactNumber("0")!)).toBe(0);
  });
});

describe("as contas dos números (RN-GRADE-032)", () => {
  it("a soma é exata, com todas as casas dos valores", async () => {
    expect((await numbers("0.1", "0.2")).sum).toBe("0.3");
    expect((await numbers("1.50", "2.5")).sum).toBe("4.00");
    expect((await numbers("9007199254740993", "9007199254740993")).sum).toBe("18014398509481986");
    expect((await numbers("12345678901234567890.1234567890", "0.0000000001")).sum).toBe("12345678901234567890.1234567891");
    expect((await numbers("1.00", "-1.00")).sum).toBe("0.00");
    expect((await numbers("-0.05", "0.02")).sum).toBe("-0.03");
  });

  it("soma expoentes, e só escreve com expoente o que teria zeros demais", async () => {
    expect((await numbers("1.5E+10", "1")).sum).toBe("15000000001");
    expect((await numbers("1e+20", "1e+20")).sum).toBe("200000000000000000000");
    expect((await numbers("1E+300", "2.5E+300", "0")).sum).toBe("3.5E+300");
    expect((await numbers("-1E-300", "-1E-300")).sum).toBe("-2E-300");
    // Exato mesmo entre pontas distantes: nada do pequeno se perde.
    const far = (await numbers("1E+60", "1E-5")).sum!;
    expect(far).toBe(`1${"0".repeat(60)}.00001`);
  });

  it("o mínimo, o máximo e a mediana de quantidade ímpar são os valores como vieram", async () => {
    expect(await numbers("10", "9.50", "-3.0", "1E+2", "2")).toMatchObject({ min: "-3.0", max: "1E+2", median: "9.50" });
    expect(await numbers("7")).toEqual({ sum: "7", mean: "7", median: "7", min: "7", max: "7", leftOut: 0 });
  });

  it("entre iguais escritos diferente, vale o que aparece primeiro, em toda conta", async () => {
    // A mediana tira valores ao acaso: a mesma seleção não pode mudar de resposta de uma vez para outra.
    for (let turn = 0; turn < 30; turn += 1) expect(await numbers("1.50", "1.5", "1.500")).toMatchObject({ median: "1.50", min: "1.50", max: "1.50" });
  });

  it("a média vai até dez casas além das dos valores, com a metade para longe do zero e sem zeros sobrando", async () => {
    expect((await numbers("1", "2")).mean).toBe("1.5");
    expect((await numbers("2.00", "4.00")).mean).toBe("3");
    expect((await numbers("1", "0", "0")).mean).toBe("0.3333333333");
    expect((await numbers("2", "0", "0")).mean).toBe("0.6666666667");
    expect((await numbers("-2", "0", "0")).mean).toBe("-0.6666666667");
    expect((await numbers("0.01", "0", "0")).mean).toBe("0.003333333333");
    // 1 / 2048 = 0,00048828125: a décima primeira casa é um 5, e a metade vai para longe do zero.
    const one = ["1", ...Array.from({ length: 2047 }, () => "0")];
    expect((await numbers(...one)).mean).toBe("0.0004882813");
    expect((await numbers("-1", ...one.slice(1))).mean).toBe("-0.0004882813");
    expect((await numbers("100", "300")).mean).toBe("200");
  });

  it("a mediana de quantidade par é a metade entre os dois do meio, exata e sem zeros sobrando", async () => {
    expect((await numbers("4", "1", "2", "100")).median).toBe("3");
    expect((await numbers("1", "2")).median).toBe("1.5");
    expect((await numbers("0.1", "0.2")).median).toBe("0.15");
    expect((await numbers("-1", "-2")).median).toBe("-1.5");
    expect((await numbers("1.50", "1.50")).median).toBe("1.5");
    expect((await numbers("5", "5", "5", "9")).median).toBe("5");
  });

  it("o nulo não entra, e o que não é número fica fora e é contado", async () => {
    expect(await numbers("1", null, "NaN", "3", "Infinity", "-Infinity", "NaN", "1E+100000")).toEqual({ sum: "4", mean: "2", median: "2", min: "1", max: "3", leftOut: 5 });
    expect(await numbers("NaN", null)).toEqual({ sum: undefined, mean: undefined, median: undefined, min: undefined, max: undefined, leftOut: 1 });
    expect(await numbers(null, null)).toMatchObject({ sum: undefined, leftOut: 0 });
  });

  it("confere com a ordenação inteira numa coluna grande, com repetidos", async () => {
    let seed = 7;
    const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648);
    const cents = Array.from({ length: 5_001 }, () => (random() % 4_000) - 2_000);
    const sorted = [...cents].sort((left, right) => left - right);
    const got = await numbers(...cents.map((value) => (value / 100).toFixed(2)));

    expect(got.median).toBe((sorted[2_500] / 100).toFixed(2));
    expect(got.min).toBe((sorted[0] / 100).toFixed(2));
    expect(got.max).toBe((sorted[5_000] / 100).toFixed(2));
    expect(got.sum).toBe((cents.reduce((sum, value) => sum + value, 0) / 100).toFixed(2));
  });
});

describe("a contagem, os distintos e a moda (RN-GRADE-032)", () => {
  it("conta as células, os nulos e os valores diferentes como vieram; o texto vazio é um valor", async () => {
    const group = await ofColumn(text("nome"), ["a", null, "A", "", "", null, "a"]);
    expect(group).toMatchObject({ cells: 7, nulls: 2, distinct: 3, numbers: null, dates: null });
    // "a" e "" aparecem duas vezes: vale o que aparece primeiro na grade.
    expect(group.mode).toEqual({ text: "a", column: 0, count: 2 });
    expect((await ofColumn(number("n"), ["1.0", "1.00", "1"])).distinct).toBe(3);
  });

  it("sem repetição não há moda, e os nulos não são uma", async () => {
    expect((await ofColumn(text("nome"), ["a", "b", "c"])).mode).toBeNull();
    expect((await ofColumn(text("nome"), [null, null, "a"])).mode).toBeNull();
  });

  it("no empate entre colunas vale a ordem da grade: linha a linha, da esquerda para a direita", async () => {
    const columns = [text("a"), text("b")];
    const rows = [["x", "y"], ["z", "x"], ["y", "w"]];
    const { groups } = await summaryOf(planOf(columns, rows, { perColumn: false, chosen: [1, 0] }));
    expect(groups).toHaveLength(1);
    // Com a coluna b arrastada para a frente, o "y" dela vem antes do "x".
    expect(groups[0]).toMatchObject({ column: null, cells: 6, distinct: 4, mode: { text: "y", column: 1, count: 2 } });
  });
});

describe("uma conta só, com os tipos misturados (RN-GRADE-032)", () => {
  const columns = [text("codigo"), number("qtd", "integer"), number("preco", "numeric(10,2)"), datetime("quando")];
  const rows = [
    ["5", "1", "2.50", "2026-01-01 00:00:00"],
    ["5", "2", "1.25", "2026-01-02 00:00:00"],
  ];

  it("por coluna, cada uma tem as contas do tipo dela", async () => {
    const { groups } = await summaryOf(planOf(columns, rows));
    expect(groups.map((group) => [group.column, group.numbers?.sum?.text, group.dates?.max?.text])).toEqual([
      [0, undefined, undefined],
      [1, "3", undefined],
      [2, "3.75", undefined],
      [3, undefined, "2026-01-02 00:00:00"],
    ]);
  });

  it("juntas, as contas de número usam só as colunas numéricas, e as datas não aparecem", async () => {
    const [group] = (await summaryOf(planOf(columns, rows, { perColumn: false }))).groups;
    expect(group.dates).toBeNull();
    // Os dois "5" da coluna de texto contam na moda, e não na soma. O calculado usa a formatação da coluna decimal; o lido, a da coluna dele.
    expect(group.mode).toEqual({ text: "5", column: 0, count: 2 });
    expect(group.numbers).toEqual({
      sum: { text: "6.75", column: 2 },
      mean: { text: "1.6875", column: 2 },
      median: { text: "1.625", column: 2 },
      min: { text: "1", column: 1 },
      max: { text: "2.50", column: 2 },
      leftOut: 0,
    });
  });

  it("o mínimo e o máximo de data aparecem quando todas são de data", async () => {
    const dates = [datetime("dia", "date"), datetime("quando")];
    const [group] = (await summaryOf(planOf(dates, [["2026-01-02", "2026-01-01 23:59:59"], ["2026-01-05", "2026-01-05 00:00:01"]], { perColumn: false }))).groups;
    expect(group.numbers).toBeNull();
    expect(group.dates).toEqual({ min: { text: "2026-01-01 23:59:59", column: 1 }, max: { text: "2026-01-05 00:00:01", column: 1 }, leftOut: 0 });
  });
});

describe("as datas e as horas (RN-GRADE-032)", () => {
  const dates = async (...values: Cell[]) => {
    const { min, max, leftOut } = (await ofColumn(datetime("quando"), values)).dates!;
    return [min?.text, max?.text, leftOut];
  };

  it("compara o ano pelo número, com mais ou menos de quatro algarismos, e o antes de Cristo", async () => {
    expect(await dates("2026-01-01", "12026-01-01", "999-12-31")).toEqual(["999-12-31", "12026-01-01", 0]);
    expect(await dates("0044-03-15 BC", "0043-01-01 BC", "0001-01-01")).toEqual(["0044-03-15 BC", "0001-01-01", 0]);
    expect(await dates("294276-12-31 23:59:59.999999", "9999-12-31 00:00:00")).toEqual(["9999-12-31 00:00:00", "294276-12-31 23:59:59.999999", 0]);
  });

  it("compara as frações do segundo de tamanhos diferentes", async () => {
    expect(await dates("2026-01-01 10:00:00.9", "2026-01-01 10:00:00.123456789012", "2026-01-01 10:00:00")).toEqual(["2026-01-01 10:00:00", "2026-01-01 10:00:00.9", 0]);
    expect(await dates("10:00:00.5", "09:59:59.999999", "23:59:59")).toEqual(["09:59:59.999999", "23:59:59", 0]);
  });

  it("com fusos diferentes, compara o instante, e não o texto", async () => {
    // 10:00-03 é 13:00 em UTC, depois de 12:00+00, embora o texto venha antes.
    expect(await dates("2026-01-01 10:00:00-03", "2026-01-01 12:00:00+00", "2026-01-01 16:00:00+05:30")).toEqual(["2026-01-01 16:00:00+05:30", "2026-01-01 10:00:00-03", 0]);
    expect(await dates("0044-03-15 12:00:00-03:06:28 BC", "0044-03-15 14:00:00+00 BC")).toEqual(["0044-03-15 14:00:00+00 BC", "0044-03-15 12:00:00-03:06:28 BC", 0]);
    expect(await dates("10:00:00-03", "12:00:00+00")).toEqual(["12:00:00+00", "10:00:00-03", 0]);
  });

  it("o infinito do PostgreSQL é o que vem antes ou depois de todas", async () => {
    expect(await dates("infinity", "2026-01-01", "-infinity")).toEqual(["-infinity", "infinity", 0]);
    expect(await dates("infinity", null)).toEqual(["infinity", "infinity", 0]);
    expect(await dates("infinity", "10:00:00", "11:00:00")).toEqual(["10:00:00", "11:00:00", 1]);
  });

  it("o que não se sabe comparar fica de fora e é contado, nunca comparado errado", async () => {
    // Outro DateStyle, um dia que não existe, um texto: nenhum entra.
    expect(await dates("2026-01-01", "31/12/2025", "01-02-2026", "2026-02-30", "2026-13-01", "0000-01-01", "26-01-01", "amanhã", "2026-01-01 25:00:00")).toEqual(["2026-01-01", "2026-01-01", 8]);
    // Sem fuso entre os que têm, e a hora ao lado da data: vale a família com mais valores.
    expect(await dates("2026-01-01 10:00:00", "2026-01-01 10:00:00-03", "2026-01-02 10:00:00-03")).toEqual(["2026-01-01 10:00:00-03", "2026-01-02 10:00:00-03", 1]);
    expect(await dates("2026-01-01", "10:00:00", "2026-01-02")).toEqual(["2026-01-01", "2026-01-02", 1]);
    expect(await dates("ontem", null)).toEqual([undefined, undefined, 1]);
  });

  it("momentOf: a data é a meia-noite dela, e o T e o Z valem", () => {
    expect(momentOf("1970-01-02")).toEqual({ family: "local", seconds: 86_400, fraction: "" });
    expect(momentOf("2026-01-01T00:00:00.500Z")).toEqual({ family: "zoned", seconds: Date.UTC(2026, 0, 1) / 1000, fraction: "5" });
    expect(momentOf("0001-01-01")!.seconds - momentOf("0001-12-31 BC")!.seconds).toBe(86_400);
    expect(momentOf("24:00:00")).toEqual({ family: "time", seconds: 86_400, fraction: "" });
    expect(momentOf("10:00:00 BC")).toBeNull();
  });
});

describe("calcPlan: o que entra na conta", () => {
  const columns = [number("a"), text("b"), number("c")];
  const layout: GridLayout = { read: 4, added: [9], columns: 3 };
  const rows: Cell[][] = [["1", "x", "10"], ["2", "x", "20"], ["3", "y", "30"], ["4", "y", "40"], ["5", null, "50"]];
  const valueAt = (row: number, column: number) => rows[row][column];
  const none = new Map<number, ReadonlySet<number>>();
  const marks = new Map<number, RowMark>();

  it("nada sem célula escolhida e sem o valor das células", () => {
    expect(calcPlan({ selection: emptySelection, layout, valueAt, marks }, columns, none, true)).toBeNull();
    expect(calcPlan({ selection: selectAll(emptySelection, layout), layout, marks }, columns, none, true)).toBeNull();
    expect(calcPlan({ selection: selectColumn(emptySelection, 0, { ...layout, read: 0, added: [] }), layout: { ...layout, read: 0, added: [] }, valueAt, marks }, columns, none, true)).toBeNull();
  });

  it("só as linhas e as colunas à vista, na ordem da grade, com a linha nova", async () => {
    const seen: GridLayout = { ...layout, order: [2, 0], shown: [1, 3, 4] };
    const plan = calcPlan({ selection: selectAll(emptySelection, seen), layout: seen, valueAt, marks }, columns, none, true)!;
    expect(plan).toMatchObject({ rows: [1, 3, 4], chosen: [2, 0] });
    expect((await summaryOf(plan)).groups.map((group) => group.numbers?.sum?.text)).toEqual(["110", "11"]);
  });

  it("uma célula só, um retângulo e colunas inteiras separadas", async () => {
    const sums = async (selection: Parameters<typeof calcPlan>[0]["selection"], perColumn = true) =>
      (await summaryOf(calcPlan({ selection, layout, valueAt, marks }, columns, none, perColumn)!)).groups.map((group) => [group.column, group.cells, group.numbers?.sum?.text]);
    const cell = select(emptySelection, { row: 1, column: 0 }, layout);
    expect(await sums(cell)).toEqual([[0, 1, "2"]]);
    expect(await sums(extend(cell, { row: 2, column: 2 }, layout))).toEqual([[0, 2, "5"], [1, 2, undefined], [2, 2, "50"]]);
    expect(await sums(toggleColumn(selectColumn(emptySelection, 0, layout), 2, layout), false)).toEqual([[null, 10, "165"]]);
    // Com uma coluna só, "Por coluna" desligado não tira o nome dela.
    expect(await sums(selectColumn(emptySelection, 2, layout), false)).toEqual([[2, 5, "150"]]);
  });

  it("conta as cortadas da seleção, menos as que têm um valor da pessoa no lugar", async () => {
    const truncated = new Map([[0, new Set([1])], [1, new Set([0, 1])], [2, new Set([1])]]);
    const mark: RowMark = { kind: "read", deleted: false, pending: new Map([[1, "novo"]]), failed: false };
    const truncatedWith = async (input: Partial<Parameters<typeof calcPlan>[0]>, selection = selectColumn(emptySelection, 1, layout)) =>
      (await summaryOf(calcPlan({ selection, layout, valueAt, marks, ...input }, columns, truncated, true)!)).truncated;

    expect(await truncatedWith({})).toBe(3);
    expect(await truncatedWith({}, selectAll(emptySelection, layout))).toBe(4);
    expect(await truncatedWith({ marks: new Map([[0, mark]]) })).toBe(2);
    // A coluna inteira pendente vale em todas, menos na linha marcada para exclusão, que mostra o lido.
    const whole = new Map([[1, { value: "z", hint: "", uncertain: false }]]);
    expect(await truncatedWith({ columnPending: whole })).toBe(0);
    expect(await truncatedWith({ columnPending: whole, marks: new Map([[2, { ...mark, deleted: true, pending: new Map() }]]) })).toBe(1);
  });
});

describe("a conta em partes (RN-GRADE-032)", () => {
  const big = Array.from({ length: 20_000 }, (_, index) => [String((index * 7_919) % 20_000)]);

  it("cede a vez à tela a cada 10 ms, também na mediana, e dá o mesmo resultado", async () => {
    // Cada olhada no relógio conta 4 ms: a cada três olhadas a conta para.
    let clock = 0;
    let read = 0;
    const pause = vi.fn(async () => {});
    let pausesReading = 0;
    const plan = planOf([number("n")], big, {
      valueAt: (row) => {
        read += 1;
        if (read === big.length) pausesReading = pause.mock.calls.length;
        return big[row][0];
      },
    });
    const summary = await calcCells(plan, { pause, now: () => (clock += 4) });

    expect(summary!.groups[0]).toMatchObject({ cells: 20_000, distinct: 20_000, mode: null });
    expect(summary!.groups[0].numbers).toMatchObject({ sum: { text: "199990000" }, median: { text: "9999.5" }, min: { text: "0" }, max: { text: "19999" } });
    expect(pausesReading).toBeGreaterThan(10);
    expect(pause.mock.calls.length).toBeGreaterThan(pausesReading * 3);
  });

  it("a conta pequena não cede a vez", async () => {
    const pause = vi.fn(async () => {});
    await calcCells(planOf([number("n")], big.slice(0, 50)), { pause, now: () => 0 });
    expect(pause).not.toHaveBeenCalled();
  });

  it("interrompida, para na parte em que está e devolve nulo", async () => {
    const controller = new AbortController();
    let clock = 0;
    let read = 0;
    const plan = planOf([number("n")], big, { valueAt: (row) => ((read += 1), big[row][0]) });
    const summary = await calcCells(plan, { signal: controller.signal, now: () => (clock += 20), pause: async () => controller.abort() });

    expect(summary).toBeNull();
    expect(read).toBeLessThan(1_000);
    expect(await calcCells(planOf([number("n")], [["1"]]), { signal: controller.signal })).toBeNull();
  });

  it("a falha de quem lê a célula não vira uma conta interrompida", async () => {
    const plan = planOf([number("n")], [["1"]], {
      valueAt: () => {
        throw new Error("sem linha");
      },
    });
    await expect(calcCells(plan)).rejects.toThrow("sem linha");
  });
});
