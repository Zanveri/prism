import type { ThemeId } from "./theme";

/**
 * Paleta rica de sintaxe SQL (estilo DBeaver) específica de cada tema.
 * Só entra em vigor quando o usuário ativa a opção em Configurações › Aparência:
 * desligada, o editor e as prévias mantêm as quatro cores padrão do tema.
 */
export type RichSyntaxPalette = {
  /** Nomes de tabelas e esquemas (FROM, JOIN, INTO, UPDATE…). */
  table: string;
  /** Colunas, apelidos e identificadores de expressão. */
  column: string;
  /** Funções SQL (now(), SUM(), COUNT(), COALESCE()…). */
  fn: string;
  /** Operadores e símbolos de expressão (=, ->, ->>, ::, @>, >=, *, -). */
  op: string;
  /** Literais booleanos e NULL (true, false, null). */
  bool: string;
  /** Tipos SQL (jsonb, varchar, int, timestamp, interval…). */
  type: string;
};

/**
 * Cada um dos 40 temas tem sua própria paleta rica harmonizada com a identidade dele,
 * todas com contraste WCAG AA (>= 4,5:1) sobre fundo, painel, elevado, selecionado e seleção.
 */
export const richSyntaxPalettes: Record<ThemeId, RichSyntaxPalette> = {
  dark: { table: "#F08CC0", column: "#6CE0E8", fn: "#C7A6FF", op: "#FFAD6E", bool: "#FF9B85", type: "#8BD9A8" },
  light: { table: "#9E2A6B", column: "#0E6B78", fn: "#6639BA", op: "#A64B00", bool: "#B33022", type: "#176B45" },
  monokai: { table: "#A6E22E", column: "#66D9EF", fn: "#FD971F", op: "#FB72A3", bool: "#C29BFF", type: "#8EE8B8" },
  dracula: { table: "#BD93F9", column: "#8BE9FD", fn: "#50FA7B", op: "#FFB86C", bool: "#FF79C6", type: "#A6E4FF" },
  nord: { table: "#EBCB8B", column: "#88C0D0", fn: "#95C7C6", op: "#F0A68E", bool: "#E2A9BD", type: "#A8C5E8" },
  "github-light": { table: "#6E3EC9", column: "#085EC4", fn: "#853100", op: "#B81D28", bool: "#0550AE", type: "#116329" },
  kanagawa: { table: "#E08CA7", column: "#89C0D6", fn: "#B09AD4", op: "#FFA872", bool: "#E6C384", type: "#8EC2B8" },

  anuppuccin: { table: "#F5C2E7", column: "#89DCEB", fn: "#F9E2AF", op: "#FAB387", bool: "#F38BA8", type: "#94E2D5" },
  "anuppuccin-frappe": { table: "#F4B8E4", column: "#99D1DB", fn: "#E5C890", op: "#EF9F76", bool: "#F299A8", type: "#81C8BE" },
  "anuppuccin-macchiato": { table: "#F5BDE6", column: "#91D7E3", fn: "#EED49F", op: "#F5A97F", bool: "#FAA4B4", type: "#8BD5CA" },
  "anuppuccin-latte": { table: "#881D66", column: "#025769", fn: "#7E4400", op: "#8E3200", bool: "#961433", type: "#0B5C56" },
  "anuppuccin-rosepine-light": { table: "#862C4E", column: "#1C5669", fn: "#7A440E", op: "#8B2F28", bool: "#5D3B7C", type: "#215B53" },

  "blue-topaz": { table: "#F48FB1", column: "#4DD0E1", fn: "#CE93D8", op: "#FFCC80", bool: "#FFAB91", type: "#80CBC4" },
  "blue-topaz-light": { table: "#9A2264", column: "#006978", fn: "#6A2CA8", op: "#9E4700", bool: "#AD2A2A", type: "#0E6A60" },

  obsidianite: { table: "#FF7EDB", column: "#72F1B8", fn: "#67D8FF", op: "#FFAD66", bool: "#C49BFF", type: "#8BE0FF" },
  "obsidianite-light": { table: "#9E1F6A", column: "#0B6978", fn: "#1952B8", op: "#9E4600", bool: "#6D2CB5", type: "#176B4C" },

  atom: { table: "#E5C07B", column: "#78BDF5", fn: "#6CC7D2", op: "#F59CA3", bool: "#D59BE6", type: "#A4CF86" },
  "atom-light": { table: "#844400", column: "#144DA8", fn: "#095B69", op: "#9E222A", bool: "#7218C4", type: "#215C25" },

  typewriter: { table: "#E8B87D", column: "#84D2E8", fn: "#D4A8F0", op: "#F29682", bool: "#F0D47E", type: "#8FD6B2" },
  "typewriter-light": { table: "#783F0A", column: "#0E5266", fn: "#5C2D85", op: "#8B2B1C", bool: "#694604", type: "#18563C" },

  willemstad: { table: "#F4A261", column: "#6ED7E8", fn: "#C7A6F5", op: "#FF928B", bool: "#E9C46A", type: "#7AE0B8" },
  "willemstad-light": { table: "#9A420C", column: "#0C6378", fn: "#6538A8", op: "#B02A2E", bool: "#855600", type: "#126B54" },

  "obsidian-gruvbox": { table: "#FABD2F", column: "#9ED08C", fn: "#95B8AB", op: "#FF9436", bool: "#E099AC", type: "#C4C73A" },
  "obsidian-gruvbox-light": { table: "#703E00", column: "#1F5536", fn: "#164A58", op: "#852C00", bool: "#722C59", type: "#3E4A00" },

  primary: { table: "#F2A87E", column: "#7FD0DC", fn: "#C9A6F2", op: "#F28B82", bool: "#EBC159", type: "#8CD19B" },
  "primary-light": { table: "#9C3E12", column: "#106270", fn: "#683B9E", op: "#AD2923", bool: "#7F5300", type: "#266838" },

  catppuccin: { table: "#F2CDCD", column: "#74C7EC", fn: "#B4BEFE", op: "#F9B886", bool: "#F5C2E7", type: "#94E2D5" },
  "catppuccin-frappe": { table: "#F2D5CF", column: "#85C1DC", fn: "#BABBF1", op: "#F2A882", bool: "#F4B8E4", type: "#81C8BE" },
  "catppuccin-macchiato": { table: "#F4DBD6", column: "#7DC4E4", fn: "#B7BDF8", op: "#F5A97F", bool: "#F5BDE6", type: "#8BD5CA" },
  "catppuccin-latte": { table: "#7C264E", column: "#034F78", fn: "#363AA3", op: "#8A3504", bool: "#871E65", type: "#0A5C56" },

  prism: { table: "#F598C8", column: "#70D6FF", fn: "#FFE082", op: "#FFA372", bool: "#E0A8FF", type: "#7EE0B0" },
  "prism-mocha": { table: "#F5A3B8", column: "#7AD4E8", fn: "#F7DC88", op: "#F79E74", bool: "#D6AEFA", type: "#84D9A2" },
  "prism-indigo": { table: "#F79ED2", column: "#74DCFF", fn: "#FFE38E", op: "#FFA678", bool: "#D9B0FF", type: "#7CE0B8" },
  "prism-pine": { table: "#F7A6CC", column: "#7CE0F0", fn: "#FFE494", op: "#FFA878", bool: "#DFBAFF", type: "#8AE3A8" },
  "prism-cherry": { table: "#FFB2C6", column: "#8CE0FF", fn: "#FFE69C", op: "#FFB47A", bool: "#DFB8FF", type: "#92E3B4" },
  "prism-swan": { table: "#8E1A59", column: "#005878", fn: "#704800", op: "#943500", bool: "#6224A6", type: "#0E5D3B" },
  "prism-latte": { table: "#841E51", column: "#07536C", fn: "#6B4300", op: "#8E3400", bool: "#5A21A0", type: "#115934" },
  "prism-periwinkle": { table: "#961E60", column: "#085E8A", fn: "#7A4E00", op: "#A03C00", bool: "#5F2AC0", type: "#126646" },
  "prism-pistachio": { table: "#9A2262", column: "#08637E", fn: "#7D5000", op: "#A33E00", bool: "#632CB8", type: "#1E6636" },
  "prism-peach": { table: "#8C1A50", column: "#065675", fn: "#6E4400", op: "#903300", bool: "#5924A6", type: "#115C35" },
};

const cssVars = [
  ["--rich-syntax-table", "table"],
  ["--rich-syntax-column", "column"],
  ["--rich-syntax-fn", "fn"],
  ["--rich-syntax-op", "op"],
  ["--rich-syntax-bool", "bool"],
  ["--rich-syntax-type", "type"],
] as const;

type StyleRoot = {
  dataset: Record<string, string | undefined>;
  style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty">;
};

/**
 * Aplica (ou remove) as variáveis CSS da colorização rica no `<html>`.
 * Quando desativada, remove as variáveis e marca `data-rich-syntax="false"` para que
 * nada mude na aparência padrão dos temas.
 */
export function applyRichSyntax(enabled: boolean, theme: ThemeId, root: StyleRoot = document.documentElement): void {
  if (!enabled) {
    root.dataset.richSyntax = "false";
    for (const [cssVar] of cssVars) root.style.removeProperty(cssVar);
    return;
  }

  const palette = richSyntaxPalettes[theme];
  root.dataset.richSyntax = "true";
  for (const [cssVar, key] of cssVars) root.style.setProperty(cssVar, palette[key]);
}
