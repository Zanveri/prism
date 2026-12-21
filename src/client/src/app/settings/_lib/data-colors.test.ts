import { describe, expect, it } from "vitest";

import { themeModes } from "./preferences";
import {
  cellColorStyle,
  classifyCellType,
  dataTypeColorKeys,
  defaultDataColors,
  effectiveTypeColor,
  isValidRegexPattern,
  matchesColorRule,
  resolveCellColor,
  themeDataColors,
  type DataColorRule,
  type DataColorsPreferences,
} from "./data-colors";
import type { ThemeId } from "./theme";

const allThemes = themeModes.filter((mode): mode is ThemeId => mode !== "system");

describe("paletas de colorização por tema", () => {
  it("todo tema do Prism possui uma cor hexadecimal válida para cada tipo de dado", () => {
    for (const theme of allThemes) {
      const palette = themeDataColors(theme);
      for (const key of dataTypeColorKeys) {
        expect(palette[key], `${theme}.${key}`).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    }
  });

  it("os temas diferentes trazem paletas próprias distintas", () => {
    expect(themeDataColors("dark").number).not.toBe(themeDataColors("light").number);
    expect(themeDataColors("dracula").number).toBe("#BD93F9");
    expect(themeDataColors("monokai").booleanFalse).toBe("#FB72A3");
  });

  it("a preferência vem desativada por padrão e usa modo 'text'", () => {
    expect(defaultDataColors).toEqual({
      enabled: false,
      target: "text",
      overrides: {},
      rules: [],
    });
  });
});

describe("classificação de tipo e resolução de cor", () => {
  it("retorna null quando a colorização está desativada", () => {
    const result = resolveCellColor(defaultDataColors, "dark", { name: "id", type: "int4", kind: "number" }, "42", "42");
    expect(result).toBeNull();
  });

  it("classifica corretamente número, texto, data/hora, booleano true/false, binário e nulo", () => {
    expect(classifyCellType({ kind: "number" }, "123")).toBe("number");
    expect(classifyCellType({ kind: "text" }, "abc")).toBe("text");
    expect(classifyCellType({ kind: "datetime" }, "2026-12-09")).toBe("datetime");
    expect(classifyCellType({ kind: "boolean" }, "true")).toBe("booleanTrue");
    expect(classifyCellType({ kind: "boolean" }, "t")).toBe("booleanTrue");
    expect(classifyCellType({ kind: "boolean" }, "false")).toBe("booleanFalse");
    expect(classifyCellType({ kind: "boolean" }, "f")).toBe("booleanFalse");
    expect(classifyCellType({ kind: "binary" }, "0x4865")).toBe("binary");
    expect(classifyCellType({ kind: "number" }, null)).toBe("null");
  });

  it("aplica a paleta do tema ativo e respeita overrides individuais por tipo (cor e modo)", () => {
    const prefs: DataColorsPreferences = {
      enabled: true,
      target: "text",
      overrides: {
        number: { color: "#123456", target: "cell" },
        booleanFalse: { color: "#FF0000" },
      },
      rules: [],
    };

    expect(effectiveTypeColor("number", "dark", prefs)).toEqual({ color: "#123456", target: "cell", customized: true });
    expect(effectiveTypeColor("booleanFalse", "dark", prefs)).toEqual({ color: "#FF0000", target: "text", customized: true });
    expect(effectiveTypeColor("datetime", "dark", prefs)).toEqual({
      color: themeDataColors("dark").datetime,
      target: "text",
      customized: false,
    });

    expect(resolveCellColor(prefs, "dark", { name: "ped_nroped", type: "bigint", kind: "number" }, "8443528254", "8443528254")).toEqual({
      color: "#123456",
      target: "cell",
    });
  });

  it("regras avançadas têm prioridade sobre as cores por tipo e suportam coluna, tipo SQL, valor e regex", () => {
    const rules: DataColorRule[] = [
      { id: "r1", enabled: false, matchBy: "columnName", operator: "equals", pattern: "status", color: "#111111", target: "cell" },
      { id: "r2", enabled: true, matchBy: "columnName", operator: "endsWith", pattern: "_id", color: "#AA55FF", target: "text" },
      { id: "r3", enabled: true, matchBy: "dataType", operator: "contains", pattern: "uuid", color: "#00BBCC", target: "cell" },
      { id: "r4", enabled: true, matchBy: "value", operator: "regex", pattern: "^ERR_\\d+$", color: "#FF3333", target: "cell" },
      { id: "r5", enabled: true, matchBy: "value", operator: "regex", pattern: "[invalid", color: "#00FF00", target: "text" },
    ];
    const prefs: DataColorsPreferences = { enabled: true, target: "text", overrides: {}, rules };

    // Regra desativada é ignorada
    expect(matchesColorRule(rules[0], { name: "status", type: "text" }, "ok", "ok")).toBe(false);
    // Match por nome da coluna (case-insensitive)
    expect(resolveCellColor(prefs, "dark", { name: "PLC_ID", type: "int4", kind: "number" }, "7", "7")).toEqual({ color: "#AA55FF", target: "text" });
    // Match por tipo SQL
    expect(resolveCellColor(prefs, "dark", { name: "chave", type: "uuid", kind: "text" }, "abc", "abc")).toEqual({ color: "#00BBCC", target: "cell" });
    // Match por valor com regex
    expect(resolveCellColor(prefs, "dark", { name: "msg", type: "text", kind: "text" }, "ERR_404", "ERR_404")).toEqual({ color: "#FF3333", target: "cell" });
    // Regex inválida nunca lança erro
    expect(isValidRegexPattern("[invalid")).toBe(false);
    expect(isValidRegexPattern("^ERR_\\d+$")).toBe(true);
    expect(matchesColorRule(rules[4], { name: "x", type: "text" }, "abc", "abc")).toBe(false);
  });

  it("gera estilo CSS inline para texto ou célula inteira, respeitando supressões de seleção/exclusão", () => {
    expect(cellColorStyle(null)).toBeUndefined();
    expect(cellColorStyle({ color: "#5ED3A3", target: "text" })).toEqual({ color: "#5ED3A3" });
    expect(cellColorStyle({ color: "#5ED3A3", target: "text" }, { suppressText: true })).toBeUndefined();
    expect(cellColorStyle({ color: "#5ED3A3", target: "cell" })).toEqual({ backgroundColor: "color-mix(in srgb, #5ED3A3 24%, transparent)" });
    expect(cellColorStyle({ color: "#5ED3A3", target: "cell" }, { suppressBackground: true })).toBeUndefined();
  });
});
