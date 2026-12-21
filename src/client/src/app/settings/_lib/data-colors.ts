import { z } from "zod";

import type { QueryColumn } from "@/app/workbench/_lib/query.schema";

import { parseBooleanValue } from "./data-format";
import { themeSchemes, type ThemeId } from "./theme";
import { themePreviews } from "./themes";

/**
 * Colorização de dados na grade de resultados por tipo de dado ou regra avançada (semelhante ao DBeaver).
 * Vem desativada por padrão (`enabled: false`): quando desligada, a grade não pinta nada extra e as
 * configurações detalhadas ficam ocultas em Configurações › Aparência.
 */

export const dataColorTargets = ["text", "cell"] as const;
export type DataColorTarget = (typeof dataColorTargets)[number];

export const dataTypeColorKeys = ["number", "text", "datetime", "booleanTrue", "booleanFalse", "binary", "null"] as const;
export type DataTypeColorKey = (typeof dataTypeColorKeys)[number];

export const dataColorMatchByOptions = ["columnName", "dataType", "value"] as const;
export type DataColorMatchBy = (typeof dataColorMatchByOptions)[number];

export const dataColorOperators = ["contains", "equals", "startsWith", "endsWith", "regex"] as const;
export type DataColorOperator = (typeof dataColorOperators)[number];

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const dataColorOverrideSchema = z.object({
  color: hexColorSchema.optional(),
  target: z.enum(dataColorTargets).optional(),
});

export type DataColorOverride = z.infer<typeof dataColorOverrideSchema>;

export const dataColorOverridesSchema = z.object({
  number: dataColorOverrideSchema.optional(),
  text: dataColorOverrideSchema.optional(),
  datetime: dataColorOverrideSchema.optional(),
  booleanTrue: dataColorOverrideSchema.optional(),
  booleanFalse: dataColorOverrideSchema.optional(),
  binary: dataColorOverrideSchema.optional(),
  null: dataColorOverrideSchema.optional(),
});

export type DataColorOverrides = z.infer<typeof dataColorOverridesSchema>;

export const dataColorRuleSchema = z.object({
  id: z.string().min(1).max(64),
  enabled: z.boolean(),
  matchBy: z.enum(dataColorMatchByOptions),
  operator: z.enum(dataColorOperators),
  pattern: z.string().max(200),
  color: hexColorSchema,
  target: z.enum(dataColorTargets),
});

export type DataColorRule = z.infer<typeof dataColorRuleSchema>;

export const dataColorsFields = {
  enabled: z.boolean(),
  target: z.enum(dataColorTargets),
  overrides: dataColorOverridesSchema,
  rules: z.array(dataColorRuleSchema).max(50),
};

export const dataColorsSchema = z.object(dataColorsFields);
export type DataColorsPreferences = z.infer<typeof dataColorsSchema>;

export const defaultDataColors: DataColorsPreferences = {
  enabled: false,
  target: "text",
  overrides: {},
  rules: [],
};

export type DataTypePalette = Readonly<Record<DataTypeColorKey, string>>;

/** Paletas específicas ajustadas à mão para os temas clássicos e populares, harmonizadas com as cores do tema. */
const curatedThemeDataColors: Partial<Record<ThemeId, DataTypePalette>> = {
  dark: {
    number: "#9FB8FF",
    text: "#E6EAF0",
    datetime: "#5ED3A3",
    booleanTrue: "#4ADE80",
    booleanFalse: "#FF7B72",
    binary: "#F2B644",
    null: "#8E99A8",
  },
  light: {
    number: "#1D5FD1",
    text: "#1B2027",
    datetime: "#097244",
    booleanTrue: "#15803D",
    booleanFalse: "#C81E1E",
    binary: "#8A5200",
    null: "#5F6875",
  },
  monokai: {
    number: "#B48AFF",
    text: "#F8F8F2",
    datetime: "#A6E22E",
    booleanTrue: "#A6E22E",
    booleanFalse: "#FB72A3",
    binary: "#66D9EF",
    null: "#A6A28C",
  },
  dracula: {
    number: "#BD93F9",
    text: "#F8F8F2",
    datetime: "#50FA7B",
    booleanTrue: "#50FA7B",
    booleanFalse: "#FF6E6E",
    binary: "#8BE9FD",
    null: "#9AA5CE",
  },
  nord: {
    number: "#C5A7BF",
    text: "#D8DEE9",
    datetime: "#A3BE8C",
    booleanTrue: "#A3BE8C",
    booleanFalse: "#E88388",
    binary: "#88C0D0",
    null: "#A5B0C4",
  },
  "github-light": {
    number: "#0550AE",
    text: "#1F2328",
    datetime: "#116329",
    booleanTrue: "#1A7F37",
    booleanFalse: "#CF222E",
    binary: "#8250DF",
    null: "#59636E",
  },
  kanagawa: {
    number: "#DCA561",
    text: "#DCD7BA",
    datetime: "#98BB6C",
    booleanTrue: "#98BB6C",
    booleanFalse: "#E46876",
    binary: "#7E9CD8",
    null: "#9C987D",
  },
  catppuccin: {
    number: "#FAB387",
    text: "#CDD6F4",
    datetime: "#A6E3A1",
    booleanTrue: "#A6E3A1",
    booleanFalse: "#F38BA8",
    binary: "#89B4FA",
    null: "#A5AABF",
  },
  "catppuccin-frappe": {
    number: "#EF9F76",
    text: "#C6D0F5",
    datetime: "#A6D189",
    booleanTrue: "#A6D189",
    booleanFalse: "#E78284",
    binary: "#8CAAEE",
    null: "#AFB5CC",
  },
  "catppuccin-macchiato": {
    number: "#F5A97F",
    text: "#CAD3F5",
    datetime: "#A6DA95",
    booleanTrue: "#A6DA95",
    booleanFalse: "#ED8796",
    binary: "#8AADF4",
    null: "#AFB4CA",
  },
  "catppuccin-latte": {
    number: "#933601",
    text: "#1E2030",
    datetime: "#26601A",
    booleanTrue: "#26601A",
    booleanFalse: "#C81E38",
    binary: "#6A12DE",
    null: "#505368",
  },
  "obsidian-gruvbox": {
    number: "#D3869B",
    text: "#FBF1C7",
    datetime: "#B8BB26",
    booleanTrue: "#B8BB26",
    booleanFalse: "#FB4934",
    binary: "#83A598",
    null: "#BDAE93",
  },
  "obsidian-gruvbox-light": {
    number: "#843A69",
    text: "#1D2021",
    datetime: "#4D5A00",
    booleanTrue: "#4D5A00",
    booleanFalse: "#9D0006",
    binary: "#076678",
    null: "#5B534B",
  },
};

/**
 * Paleta padrão de cores por tipo de dado derivada do tema ativo. Todos os temas do Prism possuem
 * cores próprias de sintaxe (`themePreviews`), então cada tema entrega uma pintura harmônica e
 * legível pronta para uso, que o usuário pode sobrescrever individualmente em `overrides`.
 */
export function themeDataColors(themeId: ThemeId): DataTypePalette {
  const curated = curatedThemeDataColors[themeId];
  if (curated !== undefined) return curated;

  const preview = themePreviews[themeId];
  const isLight = themeSchemes[themeId] === "light";

  return {
    number: preview.num,
    text: preview.fg,
    datetime: preview.str,
    booleanTrue: isLight ? "#15803D" : "#4ADE80",
    booleanFalse: isLight ? "#C81E1E" : "#FF7B72",
    binary: preview.kw,
    null: preview.com,
  };
}

/** A cor e o modo de pintura efetivos de um tipo de dado no tema atual (considerando customizações do usuário). */
export function effectiveTypeColor(
  key: DataTypeColorKey,
  themeId: ThemeId,
  preferences: DataColorsPreferences,
): { color: string; target: DataColorTarget; customized: boolean } {
  const themePalette = themeDataColors(themeId);
  const override = preferences.overrides[key];
  const color = override?.color ?? themePalette[key];
  const target = override?.target ?? preferences.target;
  return { color, target, customized: override?.color !== undefined || override?.target !== undefined };
}

/** Classifica uma célula da grade em uma das categorias de tipo de dado. */
export function classifyCellType(column: Pick<QueryColumn, "kind">, rawValue: string | null): DataTypeColorKey {
  if (rawValue === null) return "null";
  if (column.kind === "boolean") {
    const parsed = parseBooleanValue(rawValue);
    if (parsed === true) return "booleanTrue";
    if (parsed === false) return "booleanFalse";
    return "text";
  }
  if (column.kind === "number") return "number";
  if (column.kind === "datetime") return "datetime";
  if (column.kind === "binary") return "binary";
  return "text";
}

/** Testa se uma expressão regular é válida (para aviso visual na tela de Configurações). */
export function isValidRegexPattern(pattern: string): boolean {
  if (pattern === "") return true;
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}

/** Avalia se uma regra avançada casa com a célula atual. Expressões regulares inválidas nunca lançam erro. */
export function matchesColorRule(rule: DataColorRule, column: Pick<QueryColumn, "name" | "type">, rawValue: string | null, displayValue: string): boolean {
  if (!rule.enabled) return false;
  const pattern = rule.pattern;
  if (pattern === "") return false;

  const subject =
    rule.matchBy === "columnName"
      ? column.name
      : rule.matchBy === "dataType"
        ? column.type
        : rawValue === null
          ? displayValue
          : rawValue;

  if (rule.operator === "regex") {
    try {
      return new RegExp(pattern, "i").test(subject);
    } catch {
      return false;
    }
  }

  const normalizedSubject = subject.toLowerCase();
  const normalizedPattern = pattern.toLowerCase();

  switch (rule.operator) {
    case "contains":
      return normalizedSubject.includes(normalizedPattern);
    case "equals":
      return normalizedSubject === normalizedPattern;
    case "startsWith":
      return normalizedSubject.startsWith(normalizedPattern);
    case "endsWith":
      return normalizedSubject.endsWith(normalizedPattern);
  }
}

export type ResolvedCellColor = { color: string; target: DataColorTarget };

/**
 * Resolve a cor e o modo de pintura (`text` ou `cell`) de uma célula na grade.
 * Retorna `null` quando a colorização está desativada. Regras avançadas têm prioridade sobre os tipos padrão.
 */
export function resolveCellColor(
  preferences: DataColorsPreferences | undefined,
  themeId: ThemeId,
  column: Pick<QueryColumn, "name" | "type" | "kind">,
  rawValue: string | null,
  displayValue: string,
): ResolvedCellColor | null {
  if (preferences === undefined || !preferences.enabled) return null;

  for (const rule of preferences.rules) {
    if (matchesColorRule(rule, column, rawValue, displayValue)) {
      return { color: rule.color, target: rule.target };
    }
  }

  const key = classifyCellType(column, rawValue);
  const { color, target } = effectiveTypeColor(key, themeId, preferences);
  return { color, target };
}

/**
 * Monta o estilo CSS inline seguro para aplicar a cor na célula, respeitando estados de maior prioridade
 * da grade (seleção, exclusão ou edição pendente).
 */
export function cellColorStyle(
  resolved: ResolvedCellColor | null,
  { suppressBackground = false, suppressText = false }: { suppressBackground?: boolean; suppressText?: boolean } = {},
): { color?: string; backgroundColor?: string } | undefined {
  if (resolved === null) return undefined;
  if (resolved.target === "cell") {
    if (suppressBackground) return undefined;
    return { backgroundColor: `color-mix(in srgb, ${resolved.color} 24%, transparent)` };
  }
  if (suppressText) return undefined;
  return { color: resolved.color };
}
