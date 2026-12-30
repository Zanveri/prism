import { isDecimalColumnType } from "@/app/settings/_lib/data-format";

import { yieldToScreen } from "./grid-copy";
import type { GridEditing } from "./grid-editing";
import { selectedColumns, selectedRows } from "./grid-selection";
import type { QueryColumn } from "./query.schema";

/*
 * O cálculo da seleção da grade (RN-GRADE-032), em funções puras: a contagem, os nulos, os distintos, a moda, as contas exatas dos números e o mínimo e o máximo
 * das datas. Os valores do banco viajam como texto (RN-SQL-011), e a conta é feita sobre ele, sem passar por ponto flutuante: 0,1 + 0,2 dá 0,3. Quem espera a
 * seleção parar, refaz a conta e desenha é `grid-calc-panel.tsx`.
 */

// ——— O número exato ——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/**
 * Um número como o texto o escreve: `digits` × 10^`exponent`, sem arredondar. O expoente guarda as casas escritas (1.50 é 150 × 10^-2), para a soma sair com
 * elas. `size` é o lugar do primeiro algarismo (|valor| < 10^size): compara dois números muito diferentes sem igualar as escalas deles.
 */
export type ExactNumber = { digits: bigint; exponent: number; size: number };

/**
 * Até onde um número é escrito por extenso na conta: 10.000 algarismos para cada lado da vírgula. Cabem o maior DECFLOAT do Db2 (10^6144) e todo texto que a
 * grade recebe (RN-SQL-011); o que passa (1E+100000) fica fora da conta, em vez de prender a tela e a memória.
 */
const placesLimit = 10_000;

const numberShape = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** O número do texto, exato, com o expoente dos bancos ("1.5E+10", "1e-07"); nulo para o que não é um número (`NaN`, infinito, moeda) ou passa do limite. */
export function exactNumber(text: string): ExactNumber | null {
  const match = numberShape.exec(text.trim());
  if (match === null) return null;
  const [, sign, whole, fraction = "", power = "0"] = match;
  if (whole === "" && fraction === "") return null;

  const digits = (whole + fraction).replace(/^0+/, "");
  // O zero não tem ordem de grandeza: 0E+6000 é zero, e só as casas escritas dele contam.
  const exponent = digits === "" ? Math.min(Number(power) - fraction.length, 0) : Number(power) - fraction.length;
  const size = digits.length + exponent;
  if (exponent < -placesLimit || size > placesLimit) return null;
  return { digits: digits === "" ? 0n : BigInt(digits) * (sign === "-" ? -1n : 1n), exponent, size };
}

const tenTo = (power: number) => 10n ** BigInt(power);
const signOf = (value: bigint) => (value > 0n ? 1 : value < 0n ? -1 : 0);
const absolute = (value: bigint) => (value < 0n ? -value : value);

/** Os algarismos do número com o expoente dado, que é menor ou igual ao dele. */
const digitsAt = (value: ExactNumber, exponent: number) => (value.exponent === exponent ? value.digits : value.digits * tenTo(value.exponent - exponent));

/** Negativo, zero ou positivo, como o `sort` espera. Só iguala as escalas dos que têm o primeiro algarismo no mesmo lugar: a potência nunca passa das casas escritas. */
export function compareExact(left: ExactNumber, right: ExactNumber): number {
  const sign = signOf(left.digits);
  const other = signOf(right.digits);
  if (sign !== other) return sign - other;
  if (sign === 0) return 0;
  if (left.size !== right.size) return sign * (left.size - right.size);
  const exponent = Math.min(left.exponent, right.exponent);
  return signOf(digitsAt(left, exponent) - digitsAt(right, exponent));
}

/** O texto sem os zeros do fim, contados do fim para o começo. */
function withoutEndZeros(text: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === "0") end -= 1;
  return text.slice(0, end);
}

/** Quantos zeros de enchimento o número por extenso pode ter; com mais, ele sai com expoente ("2E+300"), que é igualmente exato e se lê. */
const paddingLimit = 40;

/** `digits` × 10^`exponent` como texto, com todas as casas que o expoente guarda. */
function exactText(digits: bigint, exponent: number): string {
  const places = Math.max(-exponent, 0);
  if (digits === 0n) return places > 0 && places <= paddingLimit ? `0.${"0".repeat(places)}` : "0";

  const sign = digits < 0n ? "-" : "";
  const written = absolute(digits).toString();
  const significant = withoutEndZeros(written);
  const size = written.length + exponent;
  if (size - significant.length > paddingLimit || size < -paddingLimit) {
    const power = size - 1;
    return `${sign}${significant[0]}${significant.length > 1 ? `.${significant.slice(1)}` : ""}E${power < 0 ? "-" : "+"}${String(Math.abs(power)).padStart(2, "0")}`;
  }
  if (exponent >= 0) return `${sign}${written}${"0".repeat(exponent)}`;
  const padded = written.padStart(places + 1, "0");
  return `${sign}${padded.slice(0, -places)}.${padded.slice(-places)}`;
}

/** O mesmo número sem zeros sobrando no fim das casas: 2.50 é 2.5, e 3.00 é 3. */
function trimmedText(digits: bigint, exponent: number): string {
  const text = exactText(digits, exponent);
  if (!text.includes(".") || text.includes("E")) return text;
  const trimmed = withoutEndZeros(text);
  return trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
}

/** Quantas casas a média tem a mais que os valores. */
const extraPlaces = 10;

/** A soma dividida pela contagem, com até dez casas além das dos valores, arredondada (a metade para longe do zero) e sem zeros sobrando. */
function meanText(sum: { digits: bigint; exponent: number }, count: number): string {
  const exponent = Math.min(sum.exponent, 0) - extraPlaces;
  const divisor = BigInt(count);
  const digits = absolute(sum.digits) * tenTo(sum.exponent - exponent);
  const rounded = (digits * 2n + divisor) / (divisor * 2n);
  return trimmedText(sum.digits < 0n ? -rounded : rounded, exponent);
}

/** A metade entre os dois valores do meio: uma casa a mais que a deles basta, e ela é sempre exata. */
function middleText(low: ExactNumber, high: ExactNumber): string {
  const exponent = Math.min(low.exponent, high.exponent);
  return trimmedText((digitsAt(low, exponent) + digitsAt(high, exponent)) * 5n, exponent - 1);
}

// ——— O momento da data e da hora ——————————————————————————————————————————————————————————————————————————————————————————————————————————————

/**
 * Uma data, uma hora ou as duas, como um ponto que se compara: os segundos e a fração deles, sempre para a frente (os algarismos, sem zeros no fim). `family`
 * diz com quem ela se compara: a data e a data e hora sem fuso (`local`: a data é a meia-noite dela); a data e hora com fuso, pelo instante (`zoned`); a hora
 * (`time`); a hora com fuso (`zonedTime`). O infinito do PostgreSQL (`ends`) vem antes ou depois de qualquer data.
 */
export type Moment = { family: "local" | "zoned" | "time" | "zonedTime" | "ends"; seconds: number; fraction: string };

// O ano tem três algarismos ou mais: com dois, não se sabe se é o ano ou o dia.
const dateShape = /^(\d{3,7})-(\d{2})-(\d{2})(?:[ T](.+))?$/;
const timeShape = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?: ?(Z|[+-]\d{2}(?::?\d{2}){0,2}))?$/;
const daySeconds = 86_400;

/** Os dias desde 1970, no calendário gregoriano, para qualquer ano (o zero é o 1 a.C.); nulo para o dia que não existe. O `Date` do JavaScript não passa do ano 275760: a conta é no ciclo de 400 anos em que 2000 está. */
function dayNumber(year: number, month: number, day: number): number | null {
  const cycle = Math.floor((year - 2000) / 400);
  const date = new Date(Date.UTC(year - cycle * 400, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.getTime() / (daySeconds * 1000) + cycle * 146_097;
}

/** O fuso em segundos: "-03", "+05:30", "-03:06:28". */
function offsetSeconds(zone: string): number {
  const parts = zone.replace(/\D/g, "").match(/\d\d/g) ?? [];
  const seconds = parts.reduce((total, part, index) => total + Number(part) * 60 ** (2 - index), 0);
  return zone.startsWith("-") ? -seconds : seconds;
}

/** O momento do texto ISO que a API e o PostgreSQL escrevem, com o ano de qualquer tamanho e o "BC"; nulo para o que a tela não sabe comparar. */
export function momentOf(text: string): Moment | null {
  let rest = text.trim();
  if (/^-?infinity$/i.test(rest)) return { family: "ends", seconds: rest.startsWith("-") ? -Infinity : Infinity, fraction: "" };

  const beforeChrist = rest.endsWith(" BC");
  if (beforeChrist) rest = rest.slice(0, -3);
  const date = dateShape.exec(rest);
  const clock = date === null ? rest : date[4];
  const time = clock === undefined ? null : timeShape.exec(clock);
  if ((clock !== undefined && time === null) || (date === null && beforeChrist)) return null;

  let seconds = 0;
  if (date !== null) {
    const year = Number(date[1]);
    const day = year === 0 ? null : dayNumber(beforeChrist ? 1 - year : year, Number(date[2]), Number(date[3]));
    if (day === null) return null;
    seconds = day * daySeconds;
  }
  if (time === null) return { family: "local", seconds, fraction: "" };

  const [, hour, minute, second = "0", fraction = "", zone] = time;
  const inDay = Number(hour) * 3600 + Number(minute) * 60 + Number(second);
  if (Number(minute) > 59 || Number(second) > 60 || inDay > daySeconds) return null;
  seconds += inDay - (zone === undefined ? 0 : offsetSeconds(zone));
  return { family: date === null ? (zone === undefined ? "time" : "zonedTime") : zone === undefined ? "local" : "zoned", seconds, fraction: withoutEndZeros(fraction) };
}

function compareMoments(left: Moment, right: Moment): number {
  if (left.seconds !== right.seconds) return left.seconds < right.seconds ? -1 : 1;
  return left.fraction === right.fraction ? 0 : left.fraction < right.fraction ? -1 : 1;
}

// ——— A conta —————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/** Um valor do resumo, sem formatação: o do banco como veio, ou o calculado. `column` é a coluna cuja formatação ele usa. */
export type CalcValue = { text: string; column: number };

/** As contas dos números; cada uma é nula sem nenhum número. `leftOut`: os valores que não entraram (`NaN`, infinito, o grande demais). */
export type CalcNumbers = { sum: CalcValue | null; mean: CalcValue | null; median: CalcValue | null; min: CalcValue | null; max: CalcValue | null; leftOut: number };

/** O mínimo e o máximo das datas. `leftOut`: os valores que não se sabe comparar com os outros. */
export type CalcDates = { min: CalcValue | null; max: CalcValue | null; leftOut: number };

/** O resumo de uma coluna, ou de todas juntas (`column` nula). `numbers` é nulo sem coluna numérica, e `dates`, quando alguma coluna não é de data. */
export type CalcGroup = {
  column: number | null;
  cells: number;
  nulls: number;
  distinct: number;
  /** O valor que mais se repete; no empate, o que aparece primeiro na grade. Nulo quando nenhum se repete. */
  mode: (CalcValue & { count: number }) | null;
  numbers: CalcNumbers | null;
  dates: CalcDates | null;
};

/** O resumo pedido, e quantas das células escolhidas chegaram cortadas (RN-SQL-011): elas contam pelo que a grade tem. */
export type CalcSummary = { groups: readonly CalcGroup[]; truncated: number };

export type CalcPlan = {
  /** As colunas do resultado. */
  columns: readonly QueryColumn[];
  /** As linhas e as colunas escolhidas, na ordem da grade. */
  rows: readonly number[];
  chosen: readonly number[];
  /** Um grupo para cada coluna; falso, um só. */
  perColumn: boolean;
  valueAt: (row: number, column: number) => string | null;
  /** As colunas cortadas de uma linha. */
  truncatedIn?: (row: number) => ReadonlySet<number> | undefined;
  /** A célula tem um valor da pessoa no lugar do lido: ele está inteiro, e a marca do corte não vale para ele. */
  changedAt?: (row: number, column: number) => boolean;
};

/** O que calcular da grade de agora: só o que está à vista (RN-GRADE-024), com as alterações não salvas. Nulo sem célula escolhida. */
export function calcPlan({ selection, layout, valueAt, marks, columnPending }: Pick<GridEditing, "selection" | "layout" | "valueAt" | "marks" | "columnPending">, columns: readonly QueryColumn[], truncated: ReadonlyMap<number, ReadonlySet<number>>, perColumn: boolean): CalcPlan | null {
  if (valueAt === undefined) return null;
  const chosen = selectedColumns(selection, layout).filter((column) => columns[column] !== undefined);
  const rows = chosen.length === 0 ? [] : selectedRows(selection, layout);
  if (rows.length === 0) return null;
  return {
    columns,
    rows,
    chosen,
    perColumn: perColumn || chosen.length === 1,
    valueAt,
    truncatedIn: (row) => truncated.get(row),
    changedAt: (row, column) => {
      const mark = marks.get(row);
      return mark?.pending.has(column) === true || (mark?.deleted !== true && columnPending?.has(column) === true);
    },
  };
}

/** De quantos em quantos valores a conta olha o relógio, e por quanto tempo ela segura a tela de cada vez. */
const valuesPerLook = 256;
const turnMs = 10;

type Turns = { due: (values: number) => boolean; pass: () => Promise<void> };

/** A vez da conta: `due` diz se já é hora de ceder a tela, e `pass` a cede (e lança, quando a conta foi interrompida enquanto isso). */
function turnsOf(signal: AbortSignal | undefined, pause: () => Promise<void>, now: () => number): Turns {
  let since = now();
  let looked = 0;
  return {
    due: (values) => {
      looked += values;
      if (looked < valuesPerLook) return false;
      looked = 0;
      return now() - since >= turnMs;
    },
    pass: async () => {
      await pause();
      signal?.throwIfAborted();
      since = now();
    },
  };
}

/** Os valores diferentes, na ordem em que aparecem na grade, com quantas vezes cada um aparece e a coluna da primeira. */
type Tally = Map<string, { count: number; column: number }>;

function count(tally: Tally, text: string, column: number): void {
  const held = tally.get(text);
  if (held === undefined) tally.set(text, { count: 1, column });
  else held.count += 1;
}

type Weighted = ExactNumber & CalcValue & { count: number; order: number };

/**
 * O número que fica no lugar `rank` (de 0 em diante) com todos em ordem, contadas as repetições: separa os menores e os maiores que um deles, tirado ao acaso, e
 * segue só no lado do lugar. É uma volta e pouco pela lista, em vez da ordenação inteira. Entre iguais escritos diferente (1.0 e 1.00), o que apareceu primeiro.
 */
async function ranked(items: Weighted[], rank: number, turns: Turns): Promise<Weighted> {
  let from = 0;
  let to = items.length;
  let place = rank;
  for (;;) {
    const pivot = items[from + Math.floor(Math.random() * (to - from))];
    let first = pivot;
    let smaller = 0;
    let equal = 0;
    let low = from;
    let high = to;
    for (let at = from; at < high; ) {
      const item = items[at];
      const side = compareExact(item, pivot);
      if (side > 0) {
        high -= 1;
        items[at] = items[high];
        items[high] = item;
      } else {
        if (side < 0) {
          smaller += item.count;
          items[at] = items[low];
          items[low] = item;
          low += 1;
        } else {
          equal += item.count;
          if (item.order < first.order) first = item;
        }
        at += 1;
      }
      if (turns.due(1)) await turns.pass();
    }
    if (place < smaller) to = low;
    else if (place < smaller + equal) return first;
    else {
      place -= smaller + equal;
      from = high;
    }
  }
}

/** As contas dos números (RN-GRADE-032). `column` é a coluna que formata o que é calculado. */
async function numbersOf(tally: Tally, column: number, turns: Turns): Promise<CalcNumbers> {
  const items: Weighted[] = [];
  // A soma de cada expoente, à parte: as escalas só se igualam no fim, uma vez para cada uma, e não a cada valor.
  const sums = new Map<number, bigint>();
  let total = 0;
  let leftOut = 0;
  let min: Weighted | null = null;
  let max: Weighted | null = null;
  for (const [text, held] of tally) {
    const value = exactNumber(text);
    if (value === null) leftOut += held.count;
    else {
      const item: Weighted = { ...value, text, column: held.column, count: held.count, order: items.length };
      items.push(item);
      total += held.count;
      sums.set(value.exponent, (sums.get(value.exponent) ?? 0n) + value.digits * BigInt(held.count));
      if (min === null || compareExact(item, min) < 0) min = item;
      if (max === null || compareExact(item, max) > 0) max = item;
    }
    if (turns.due(1)) await turns.pass();
  }
  if (min === null || max === null) return { sum: null, mean: null, median: null, min: null, max: null, leftOut };

  const exponents = [...sums.keys()].sort((left, right) => right - left);
  const sum = { digits: 0n, exponent: exponents[0] };
  for (const exponent of exponents) {
    sum.digits = sum.digits * tenTo(sum.exponent - exponent) + sums.get(exponent)!;
    sum.exponent = exponent;
    if (turns.due(16)) await turns.pass();
  }

  const upper = await ranked(items, Math.floor(total / 2), turns);
  const median: CalcValue = total % 2 === 1 ? valueOf(upper) : { text: middleText(await ranked(items, total / 2 - 1, turns), upper), column };
  return { sum: { text: exactText(sum.digits, sum.exponent), column }, mean: { text: meanText(sum, total), column }, median, min: valueOf(min), max: valueOf(max), leftOut };
}

const valueOf = ({ text, column }: CalcValue): CalcValue => ({ text, column });

type Dated = Moment & CalcValue;
type DateRange = { count: number; min: Dated; max: Dated };

/** As duas faixas numa só. */
const joined = (left: DateRange, right: DateRange): DateRange => ({ count: left.count + right.count, min: compareMoments(right.min, left.min) < 0 ? right.min : left.min, max: compareMoments(right.max, left.max) > 0 ? right.max : left.max });

/**
 * O mínimo e o máximo das datas (RN-GRADE-032). Só se comparam as da mesma família: havendo mais de uma (a hora ao lado da data, o texto sem fuso entre os que o
 * têm), vale a que tem mais valores, ou a que aparece primeiro, e as outras ficam de fora, contadas.
 */
async function datesOf(tally: Tally, turns: Turns): Promise<CalcDates> {
  const families = new Map<Moment["family"], DateRange>();
  let total = 0;
  for (const [text, held] of tally) {
    total += held.count;
    const moment = momentOf(text);
    if (moment !== null) {
      const dated: Dated = { ...moment, text, column: held.column };
      const range: DateRange = { count: held.count, min: dated, max: dated };
      const known = families.get(moment.family);
      families.set(moment.family, known === undefined ? range : joined(known, range));
    }
    if (turns.due(1)) await turns.pass();
  }

  const ends = families.get("ends");
  families.delete("ends");
  let range: DateRange | undefined;
  for (const candidate of families.values()) if (range === undefined || candidate.count > range.count) range = candidate;
  // O infinito é de data, e não de hora: só entra com elas, ou sozinho.
  if (ends !== undefined && (range === undefined || range.min.family === "local" || range.min.family === "zoned")) range = range === undefined ? ends : joined(range, ends);
  return range === undefined ? { min: null, max: null, leftOut: total } : { min: valueOf(range.min), max: valueOf(range.max), leftOut: total - range.count };
}

type Group = { column: number | null; columns: readonly number[]; nulls: number; all: Tally; numbers: Tally };

/** Os grupos por preencher. Os números de um grupo com colunas de outros tipos são contados à parte: o "5" de uma coluna de texto não entra na soma. */
function emptyGroups({ columns, chosen, perColumn }: CalcPlan): Group[] {
  const group = (column: number | null, of: readonly number[]): Group => {
    const all: Tally = new Map();
    return { column, columns: of, nulls: 0, all, numbers: of.every((at) => columns[at].kind === "number") ? all : new Map() };
  };
  return perColumn ? chosen.map((column) => group(column, [column])) : [group(null, chosen)];
}

async function groupOf({ column, columns: chosen, nulls, all, numbers }: Group, { columns, rows }: CalcPlan, turns: Turns): Promise<CalcGroup> {
  let mode: CalcGroup["mode"] = null;
  for (const [text, held] of all) {
    if (held.count > (mode?.count ?? 1)) mode = { text, column: held.column, count: held.count };
    if (turns.due(1)) await turns.pass();
  }

  const numeric = chosen.filter((at) => columns[at].kind === "number");
  // O que é calculado tem as casas dos valores: entre colunas inteiras e decimais, a formatação é a de uma decimal.
  const like = numeric.find((at) => isDecimalColumnType(columns[at].type)) ?? numeric[0];
  return {
    column,
    cells: rows.length * chosen.length,
    nulls,
    distinct: all.size,
    mode,
    numbers: like === undefined ? null : await numbersOf(numbers, like, turns),
    dates: chosen.every((at) => columns[at].kind === "datetime") ? await datesOf(all, turns) : null,
  };
}

/**
 * O resumo das células escolhidas (RN-GRADE-032). É feito em partes, cedendo a vez à tela a cada 10 ms, também na mediana; interrompido (`signal`), devolve nulo.
 */
export async function calcCells(plan: CalcPlan, { signal, pause = yieldToScreen, now = () => performance.now() }: { signal?: AbortSignal; pause?: () => Promise<void>; now?: () => number } = {}): Promise<CalcSummary | null> {
  const turns = turnsOf(signal, pause, now);
  const groups = emptyGroups(plan);
  const numeric = plan.chosen.map((column) => plan.columns[column].kind === "number");
  let truncated = 0;
  try {
    for (const row of plan.rows) {
      const cut = plan.truncatedIn?.(row);
      for (let at = 0; at < plan.chosen.length; at += 1) {
        const column = plan.chosen[at];
        const group = plan.perColumn ? groups[at] : groups[0];
        if (cut?.has(column) === true && plan.changedAt?.(row, column) !== true) truncated += 1;
        const text = plan.valueAt(row, column);
        if (text === null) group.nulls += 1;
        else {
          count(group.all, text, column);
          if (numeric[at] && group.numbers !== group.all) count(group.numbers, text, column);
        }
      }
      if (turns.due(plan.chosen.length)) await turns.pass();
    }

    const done: CalcGroup[] = [];
    for (const group of groups) done.push(await groupOf(group, plan, turns));
    return signal?.aborted === true ? null : { groups: done, truncated };
  } catch (error) {
    if (signal?.aborted === true) return null;
    throw error;
  }
}
