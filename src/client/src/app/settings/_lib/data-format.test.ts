import { describe, expect, it } from "vitest";

import {
  defaultDataFormat,
  formatBinaryValue,
  formatBooleanValue,
  formatCellValue,
  formatDateValue,
  formatDecimalValue,
  formatIntegerValue,
  formatTimestampValue,
  formatTimeValue,
  isCheckboxBooleanColumn,
  parseBooleanValue,
  toggleBooleanValue,
} from "./data-format";

describe("padrões de formatação de tipos de dados", () => {
  it("todos os tipos vêm sem formatação, exceto booleano que vem como caixinha interativa ([x] / [ ])", () => {
    expect(defaultDataFormat).toEqual({
      boolean: "checkbox",
      integerGrouping: "none",
      integerGroupSize: 3,
      decimal: "none",
      decimalPlaces: null,
      date: "none",
      timestamp: "none",
      time: "none",
      binary: "none",
    });

    expect(formatCellValue("true", { kind: "boolean", type: "boolean" })).toBe("[x]");
    expect(formatCellValue("false", { kind: "boolean", type: "boolean" })).toBe("[ ]");
    expect(formatCellValue("8443528254", { kind: "number", type: "bigint" })).toBe("8443528254");
    expect(formatCellValue("1234567.89", { kind: "number", type: "numeric" })).toBe("1234567.89");
    expect(formatCellValue("2026-12-09", { kind: "datetime", type: "date" })).toBe("2026-12-09");
    expect(formatCellValue("2026-12-09 15:46:14.502", { kind: "datetime", type: "timestamp" })).toBe("2026-12-09 15:46:14.502");
    expect(formatCellValue("0x48656C6C6F", { kind: "binary", type: "bytea" })).toBe("0x48656C6C6F");
  });
});

describe("booleano: leitura, formatação e alternância (toggle)", () => {
  it("interpreta representações de PostgreSQL, Db2 e Informix", () => {
    for (const v of ["true", "TRUE", "t", "1", "yes", "y", "sim"]) expect(parseBooleanValue(v)).toBe(true);
    for (const v of ["false", "FALSE", "f", "0", "no", "n", "não", "nao"]) expect(parseBooleanValue(v)).toBe(false);
    expect(parseBooleanValue(null)).toBeNull();
    expect(parseBooleanValue("talvez")).toBeNull();
  });

  it("formata booleano em todos os modos suportados", () => {
    expect(formatBooleanValue("t", "checkbox")).toBe("[x]");
    expect(formatBooleanValue("f", "checkbox")).toBe("[ ]");
    expect(formatBooleanValue("t", "raw")).toBe("t");
    expect(formatBooleanValue("t", "trueFalse")).toBe("true");
    expect(formatBooleanValue("f", "trueFalse")).toBe("false");
    expect(formatBooleanValue("t", "trueFalseUpper")).toBe("TRUE");
    expect(formatBooleanValue("f", "trueFalseUpper")).toBe("FALSE");
    expect(formatBooleanValue("true", "oneZero")).toBe("1");
    expect(formatBooleanValue("false", "oneZero")).toBe("0");
    expect(formatBooleanValue("true", "yesNo")).toBe("Yes");
    expect(formatBooleanValue("false", "yesNo")).toBe("No");
    expect(formatBooleanValue("true", "simNao")).toBe("Sim");
    expect(formatBooleanValue("false", "simNao")).toBe("Não");
  });

  it("alterna entre true e false preservando o estilo do valor original (t/f, 1/0, true/false)", () => {
    expect(toggleBooleanValue("false")).toBe("true");
    expect(toggleBooleanValue("true")).toBe("false");
    expect(toggleBooleanValue("f", "f")).toBe("t");
    expect(toggleBooleanValue("t", "t")).toBe("f");
    expect(toggleBooleanValue("0", "0")).toBe("1");
    expect(toggleBooleanValue("1", "1")).toBe("0");
    expect(toggleBooleanValue(null, "f")).toBe("t");
    expect(toggleBooleanValue(null)).toBe("true");
  });

  it("identifica coluna booleana em modo caixinha", () => {
    expect(isCheckboxBooleanColumn({ kind: "boolean" }, defaultDataFormat)).toBe(true);
    expect(isCheckboxBooleanColumn({ kind: "boolean" }, { ...defaultDataFormat, boolean: "oneZero" })).toBe(false);
    expect(isCheckboxBooleanColumn({ kind: "text" }, defaultDataFormat)).toBe(false);
  });
});

describe("inteiros e decimais sem perda de precisão", () => {
  it("agrupa inteiros grandes (bigint/long) com ponto, vírgula, espaço, sublinhado e traço", () => {
    expect(formatIntegerValue("8443528254", "none")).toBe("8443528254");
    expect(formatIntegerValue("8443528254", "dot")).toBe("8.443.528.254");
    expect(formatIntegerValue("8443528254", "comma")).toBe("8,443,528,254");
    expect(formatIntegerValue("8443528254", "space")).toBe("8 443 528 254");
    expect(formatIntegerValue("8443528254", "underscore")).toBe("8_443_528_254");
    expect(formatIntegerValue("8443528254", "dash")).toBe("8-443-528-254");
    expect(formatIntegerValue("8443528254", "dash", 4)).toBe("84-4352-8254");
    expect(formatIntegerValue("-9223372036854775807", "dot")).toBe("-9.223.372.036.854.775.807");
  });

  it("formata decimais nos padrões brasileiro, imperial/americano, espaço e científico", () => {
    expect(formatDecimalValue("1234567.89", "none")).toBe("1234567.89");
    expect(formatDecimalValue("1234567.89", "br")).toBe("1.234.567,89");
    expect(formatDecimalValue("1234567.89", "us")).toBe("1,234,567.89");
    expect(formatDecimalValue("1234567.89", "spaceComma")).toBe("1 234 567,89");
    expect(formatDecimalValue("1234567.89", "spaceDot")).toBe("1 234 567.89");
    expect(formatDecimalValue("1234567.89", "br", 4)).toBe("1.234.567,8900");
    expect(formatDecimalValue("99.996", "br", 2)).toBe("100,00");
    expect(formatDecimalValue("1234567.89", "scientific", 2)).toBe("1.23e+6");
  });
});

describe("datas, horas, timestamps e binário", () => {
  it("formata datas puras", () => {
    expect(formatDateValue("2026-12-09", "br")).toBe("09/12/2026");
    expect(formatDateValue("2026-12-09", "us")).toBe("12/09/2026");
    expect(formatDateValue("2026-12-09", "shortText")).toBe("09 dez 2026");
    expect(formatDateValue("2026-12-09", "iso")).toBe("2026-12-09");
  });

  it("formata timestamps com e sem milissegundos e fuso horário", () => {
    expect(formatTimestampValue("2026-12-09 15:46:14.502000 -0300", "iso")).toBe("2026-12-09 15:46:14 -0300");
    expect(formatTimestampValue("2026-12-09 15:46:14.502000 -0300", "isoMs")).toBe("2026-12-09 15:46:14.502 -0300");
    expect(formatTimestampValue("2026-12-09 15:46:14.502", "br")).toBe("09/12/2026 15:46:14");
    expect(formatTimestampValue("2026-12-09 15:46:14.502", "brMs")).toBe("09/12/2026 15:46:14.502");
    expect(formatTimestampValue("2026-12-09 15:46:14.502", "us")).toBe("12/09/2026 03:46:14 PM");
  });

  it("formata horas puras", () => {
    expect(formatTimeValue("15:46:14.502000", "24h")).toBe("15:46:14");
    expect(formatTimeValue("15:46:14.502000", "24hMs")).toBe("15:46:14.502");
    expect(formatTimeValue("15:46:14.502000", "12h")).toBe("03:46:14 PM");
  });

  it("formata binários (0x... e \\x...) em hex e base64", () => {
    expect(formatBinaryValue("0x48656c6c6f", "hexUpper")).toBe("48 65 6C 6C 6F");
    expect(formatBinaryValue("\\x48656C6C6F", "hexLower")).toBe("48 65 6c 6c 6f");
    expect(formatBinaryValue("\\x48656c6c6f", "hexPrefix")).toBe("0x48656C6C6F");
    expect(formatBinaryValue("0x48656C6C6F", "base64")).toBe("SGVsbG8=");
  });
});
