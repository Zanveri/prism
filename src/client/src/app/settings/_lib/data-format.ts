import { z } from "zod";

import type { QueryColumn } from "@/app/workbench/_lib/query.schema";

/**
 * Formatação visual de tipos de dados na grade de resultados (semelhante ao DBeaver › Data Formats).
 * Por padrão, todos os tipos vêm sem formatação (`"none"` / `"raw"`), exceto `boolean`, que vem
 * como caixinha interativa (`"checkbox"`: `[x]` para true e `[ ]` para false, alternável com Espaço).
 */

export const booleanFormatModes = ["checkbox", "raw", "trueFalse", "trueFalseUpper", "oneZero", "yesNo", "simNao"] as const;
export type BooleanFormatMode = (typeof booleanFormatModes)[number];

export const integerGroupingModes = ["none", "dot", "comma", "space", "underscore", "dash"] as const;
export type IntegerGroupingMode = (typeof integerGroupingModes)[number];

export const integerGroupSizes = [3, 4] as const;
export type IntegerGroupSize = (typeof integerGroupSizes)[number];

export const decimalFormatModes = ["none", "br", "us", "spaceComma", "spaceDot", "scientific"] as const;
export type DecimalFormatMode = (typeof decimalFormatModes)[number];

export const dateFormatModes = ["none", "iso", "br", "us", "shortText"] as const;
export type DateFormatMode = (typeof dateFormatModes)[number];

export const timestampFormatModes = ["none", "iso", "isoMs", "br", "brMs", "us"] as const;
export type TimestampFormatMode = (typeof timestampFormatModes)[number];

export const timeFormatModes = ["none", "24h", "24hMs", "12h"] as const;
export type TimeFormatMode = (typeof timeFormatModes)[number];

export const binaryFormatModes = ["none", "hexUpper", "hexLower", "hexPrefix", "base64"] as const;
export type BinaryFormatMode = (typeof binaryFormatModes)[number];

export const dataFormatFields = {
  boolean: z.enum(booleanFormatModes),
  integerGrouping: z.enum(integerGroupingModes),
  integerGroupSize: z.literal(integerGroupSizes),
  decimal: z.enum(decimalFormatModes),
  decimalPlaces: z.int().min(0).max(8).nullable(),
  date: z.enum(dateFormatModes),
  timestamp: z.enum(timestampFormatModes),
  time: z.enum(timeFormatModes),
  binary: z.enum(binaryFormatModes),
};

export const dataFormatSchema = z.object(dataFormatFields);
export type DataFormatPreferences = z.infer<typeof dataFormatSchema>;

/** Padrão: nenhum tipo formatado, exceto booleano como caixinha (`[x]` / `[ ]`). */
export const defaultDataFormat: DataFormatPreferences = {
  boolean: "checkbox",
  integerGrouping: "none",
  integerGroupSize: 3,
  decimal: "none",
  decimalPlaces: null,
  date: "none",
  timestamp: "none",
  time: "none",
  binary: "none",
};

/** Interpreta representações comuns de booleano vindas do PostgreSQL, Db2 e Informix. */
export function parseBooleanValue(value: string | null): boolean | null {
  if (value === null) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "t" || normalized === "1" || normalized === "yes" || normalized === "y" || normalized === "sim") return true;
  if (normalized === "false" || normalized === "f" || normalized === "0" || normalized === "no" || normalized === "n" || normalized === "nao" || normalized === "não") return false;
  return null;
}

/**
 * Alterna um valor booleano preservando a convenção original do banco/célula (`t`/`f`, `1`/`0`, `TRUE`/`FALSE`, `true`/`false`).
 * Para `null`, marca como verdadeiro (`true`, ou `t` se o valor de referência era `t`/`f`).
 */
export function toggleBooleanValue(current: string | null, original?: string | null): string {
  const parsed = parseBooleanValue(current);
  const next = parsed === null ? true : !parsed;
  const sample = (current ?? original ?? "").trim();

  if (sample === "t" || sample === "f") return next ? "t" : "f";
  if (sample === "T" || sample === "F") return next ? "T" : "F";
  if (sample === "1" || sample === "0") return next ? "1" : "0";
  if (sample === "TRUE" || sample === "FALSE") return next ? "TRUE" : "FALSE";
  return next ? "true" : "false";
}

const integerGroupingSeparator: Record<Exclude<IntegerGroupingMode, "none">, string> = {
  dot: ".",
  comma: ",",
  space: " ",
  underscore: "_",
  dash: "-",
};

/** Agrupa dígitos inteiros da direita para a esquerda sem converter para `Number` (preserva precisão de `bigint`/`numeric`). */
function groupIntegerDigits(digits: string, separator: string, groupSize: number): string {
  if (digits.length <= groupSize) return digits;
  const parts: string[] = [];
  for (let end = digits.length; end > 0; end -= groupSize) {
    const start = Math.max(0, end - groupSize);
    parts.push(digits.slice(start, end));
  }
  return parts.reverse().join(separator);
}

/** Verifica se o tipo SQL da coluna é inteiro (sem parte fracionária) ou decimal/ponto flutuante. */
export function isIntegerColumnType(sqlType: string): boolean {
  const bare = sqlType.trim().toLowerCase().replace(/\(.*$/, "").trim();
  return /^(smallint|int|int2|int4|int8|integer|bigint|long|serial|serial8|bigserial|smallserial|tinyint|mediumint)$/.test(bare);
}

export function isDecimalColumnType(sqlType: string): boolean {
  const bare = sqlType.trim().toLowerCase().replace(/\(.*$/, "").trim();
  return /^(decimal|numeric|dec|decfloat|money|smallmoney|float|float4|float8|double|double precision|real|smallfloat)$/.test(bare);
}

/** Formata um valor inteiro puro usando o separador e tamanho de grupo escolhidos. */
export function formatIntegerValue(raw: string, grouping: IntegerGroupingMode, groupSize: IntegerGroupSize = 3): string {
  if (grouping === "none") return raw;
  const trimmed = raw.trim();
  const match = /^([+-]?)(\d+)$/.exec(trimmed);
  if (match === null) return raw;
  const [, sign, digits] = match;
  return `${sign}${groupIntegerDigits(digits, integerGroupingSeparator[grouping], groupSize)}`;
}

/** Arredonda/ajusta casas decimais de uma representação decimal em string sem perder precisão de dígitos grandes. */
function adjustFractionDigits(sign: string, intPart: string, fracPart: string, places: number): { sign: string; intPart: string; fracPart: string } {
  if (places === fracPart.length) return { sign, intPart, fracPart };
  if (places > fracPart.length) return { sign, intPart, fracPart: fracPart.padEnd(places, "0") };

  // Arredondamento metade-para-cima diretamente na string
  const kept = fracPart.slice(0, places);
  const nextDigit = Number(fracPart[places] ?? "0");
  if (nextDigit < 5) return { sign, intPart, fracPart: kept };

  const combined = (intPart + kept).split("").map(Number);
  let carry = 1;
  for (let i = combined.length - 1; i >= 0 && carry > 0; i -= 1) {
    const sum = combined[i] + carry;
    combined[i] = sum % 10;
    carry = Math.floor(sum / 10);
  }
  const allDigits = (carry > 0 ? String(carry) : "") + combined.join("");
  if (places === 0) return { sign, intPart: allDigits, fracPart: "" };
  const splitAt = allDigits.length - places;
  return { sign, intPart: allDigits.slice(0, splitAt), fracPart: allDigits.slice(splitAt) };
}

/** Formata um valor decimal/ponto flutuante (BR, US/imperial, espaço, notação científica). */
export function formatDecimalValue(raw: string, mode: DecimalFormatMode, fractionDigits: number | null = null): string {
  if (mode === "none") return raw;
  const trimmed = raw.trim();
  if (mode === "scientific") {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return raw;
    return fractionDigits === null ? num.toExponential() : num.toExponential(fractionDigits);
  }

  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (match === null) return raw;
  const rawSign = match[1];
  const rawInt = match[2];
  const rawFrac = match[3] ?? "";

  const adjusted = fractionDigits === null ? { sign: rawSign, intPart: rawInt, fracPart: rawFrac } : adjustFractionDigits(rawSign, rawInt, rawFrac, fractionDigits);

  const [thousandsSep, decimalSep] =
    mode === "br"
      ? [".", ","]
      : mode === "us"
        ? [",", "."]
        : mode === "spaceComma"
          ? [" ", ","]
          : [" ", "."];

  const groupedInt = groupIntegerDigits(adjusted.intPart, thousandsSep, 3);
  return adjusted.fracPart.length > 0 ? `${adjusted.sign}${groupedInt}${decimalSep}${adjusted.fracPart}` : `${adjusted.sign}${groupedInt}`;
}

const shortMonths = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"] as const;

function to12Hour(hh: string, mm: string, ss: string, ms?: string): string {
  const hour24 = Number(hh);
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const base = `${String(hour12).padStart(2, "0")}:${mm}:${ss}`;
  return ms ? `${base}.${ms} ${period}` : `${base} ${period}`;
}

function formatDateParts(year: string, month: string, day: string, mode: DateFormatMode): string {
  if (mode === "iso") return `${year}-${month}-${day}`;
  if (mode === "br") return `${day}/${month}/${year}`;
  if (mode === "us") return `${month}/${day}/${year}`;
  if (mode === "shortText") {
    const monthIndex = Number(month) - 1;
    const label = shortMonths[monthIndex] ?? month;
    return `${day} ${label} ${year}`;
  }
  return `${year}-${month}-${day}`;
}

/** Formata data pura (`YYYY-MM-DD`). */
export function formatDateValue(raw: string, mode: DateFormatMode): string {
  if (mode === "none") return raw;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (match === null) return raw;
  return formatDateParts(match[1], match[2], match[3], mode);
}

/** Formata hora pura (`HH:mm:ss[.ffffff][tz]`). */
export function formatTimeValue(raw: string, mode: TimeFormatMode): string {
  if (mode === "none") return raw;
  const match = /^(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(.*)$/.exec(raw.trim());
  if (match === null) return raw;
  const [, hh, mm, ss, frac = "", tz = ""] = match;
  const ms = frac.padEnd(3, "0").slice(0, 3);
  if (mode === "24h") return `${hh}:${mm}:${ss}${tz}`;
  if (mode === "24hMs") return `${hh}:${mm}:${ss}.${ms}${tz}`;
  return `${to12Hour(hh, mm, ss)}${tz}`;
}

/** Formata data e hora (`YYYY-MM-DD[ T]HH:mm:ss[.ffffff][tz]`). */
export function formatTimestampValue(raw: string, mode: TimestampFormatMode): string {
  if (mode === "none") return raw;
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(.*)$/.exec(raw.trim());
  if (match === null) return raw;
  const [, y, mo, d, hh, mm, ss, frac = "", tz = ""] = match;
  const ms = frac.padEnd(3, "0").slice(0, 3);
  const tzPart = tz.trim() ? ` ${tz.trim()}` : "";

  switch (mode) {
    case "iso":
      return `${y}-${mo}-${d} ${hh}:${mm}:${ss}${tzPart}`;
    case "isoMs":
      return `${y}-${mo}-${d} ${hh}:${mm}:${ss}.${ms}${tzPart}`;
    case "br":
      return `${d}/${mo}/${y} ${hh}:${mm}:${ss}${tzPart}`;
    case "brMs":
      return `${d}/${mo}/${y} ${hh}:${mm}:${ss}.${ms}${tzPart}`;
    case "us":
      return `${mo}/${d}/${y} ${to12Hour(hh, mm, ss)}${tzPart}`;
  }
}

/** Formata valores binários em hexadecimal (`0x...` ou `\x...`) para o formato escolhido. */
export function formatBinaryValue(raw: string, mode: BinaryFormatMode): string {
  if (mode === "none") return raw;
  const trimmed = raw.trim();
  const hexMatch = /^(?:0x|\\x)([0-9a-fA-F]*)$/i.exec(trimmed);
  if (hexMatch === null) return raw;
  const hex = hexMatch[1];

  if (mode === "hexPrefix") return `0x${hex.toUpperCase()}`;
  if (mode === "hexUpper" || mode === "hexLower") {
    const cased = mode === "hexUpper" ? hex.toUpperCase() : hex.toLowerCase();
    const pairs: string[] = [];
    for (let i = 0; i < cased.length; i += 2) pairs.push(cased.slice(i, i + 2));
    return pairs.join(" ");
  }

  // base64
  if (hex.length % 2 !== 0) return raw;
  const bytes: number[] = [];
  for (let i = 0; i < hex.length; i += 2) bytes.push(Number.parseInt(hex.slice(i, i + 2), 16));
  if (typeof btoa === "function") {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }
  return raw;
}

/** Formata um valor booleano conforme o modo escolhido. */
export function formatBooleanValue(raw: string, mode: BooleanFormatMode): string {
  if (mode === "raw") return raw;
  const parsed = parseBooleanValue(raw);
  if (parsed === null) return raw;

  switch (mode) {
    case "checkbox":
      return parsed ? "[x]" : "[ ]";
    case "trueFalse":
      return parsed ? "true" : "false";
    case "trueFalseUpper":
      return parsed ? "TRUE" : "FALSE";
    case "oneZero":
      return parsed ? "1" : "0";
    case "yesNo":
      return parsed ? "Yes" : "No";
    case "simNao":
      return parsed ? "Sim" : "Não";
  }
}

/**
 * Formata um valor de célula para exibição na grade conforme o `kind` e o tipo SQL da coluna e as preferências de formatação.
 * Valores `null` não passam por aqui (a grade mostra `nullText`).
 */
export function formatCellValue(value: string, column: Pick<QueryColumn, "kind" | "type">, format: DataFormatPreferences = defaultDataFormat): string {
  if (column.kind === "boolean") return formatBooleanValue(value, format.boolean);

  if (column.kind === "number") {
    const trimmed = value.trim();
    const hasDecimalPoint = trimmed.includes(".") || trimmed.includes("e") || trimmed.includes("E");
    if (isDecimalColumnType(column.type) || hasDecimalPoint) {
      if (format.decimal !== "none") return formatDecimalValue(value, format.decimal, format.decimalPlaces);
      if (!hasDecimalPoint && format.integerGrouping !== "none") return formatIntegerValue(value, format.integerGrouping, format.integerGroupSize);
      return value;
    }
    if (isIntegerColumnType(column.type) || /^[+-]?\d+$/.test(trimmed)) {
      return formatIntegerValue(value, format.integerGrouping, format.integerGroupSize);
    }
    return value;
  }

  if (column.kind === "datetime") {
    const lowerType = column.type.trim().toLowerCase();
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(trimmed)) {
      return formatTimestampValue(value, format.timestamp);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || lowerType === "date") {
      return formatDateValue(value, format.date);
    }
    if (/^\d{2}:\d{2}:\d{2}/.test(trimmed) || lowerType.startsWith("time")) {
      return formatTimeValue(value, format.time);
    }
    return value;
  }

  if (column.kind === "binary") {
    return formatBinaryValue(value, format.binary);
  }

  return value;
}

/** Retorna verdadeiro quando a coluna booleana está configurada como caixinha interativa (`[x]` / `[ ]`). */
export function isCheckboxBooleanColumn(column: Pick<QueryColumn, "kind"> | undefined, format: DataFormatPreferences = defaultDataFormat): boolean {
  return column?.kind === "boolean" && format.boolean === "checkbox";
}
