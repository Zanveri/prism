import { describe, expect, it } from "vitest";

import { contrast } from "@/lib/testing/contrast";
import { paletteOf } from "@/lib/testing/theme-palettes";

import { themeModes } from "./preferences";
import { applyRichSyntax, richSyntaxPalettes, type RichSyntaxPalette } from "./rich-syntax";
import type { ThemeId } from "./theme";

const allThemes = themeModes.filter((mode): mode is ThemeId => mode !== "system");
const richKeys: readonly (keyof RichSyntaxPalette)[] = ["table", "column", "fn", "op", "bool", "type"];
const surfaces = ["background", "panel", "raised", "selected", "selection"] as const;

describe("paletas ricas de sintaxe SQL (estilo DBeaver)", () => {
  it("todo tema concreto possui sua paleta rica completa", () => {
    expect(Object.keys(richSyntaxPalettes).sort()).toEqual([...allThemes].sort());
  });

  it("cada tema tem uma paleta rica diferente dos demais temas", () => {
    const signatures = new Set(allThemes.map((id) => JSON.stringify(richSyntaxPalettes[id])));
    expect(signatures.size).toBe(allThemes.length);
  });

  it.each(allThemes)("todas as cores ricas do tema %s passam em WCAG AA (>= 4,5:1) sobre todas as superfícies e seleção", (id) => {
    const { palette } = paletteOf(id);
    const rich = richSyntaxPalettes[id];

    for (const key of richKeys) {
      for (const surface of surfaces) {
        expect(contrast(rich[key], palette[surface]), `${id}: rich.${key} (${rich[key]}) sobre ${surface} (${palette[surface]})`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("applyRichSyntax aplica as variáveis apenas quando habilitado e limpa tudo quando desabilitado", () => {
    const props = new Map<string, string>();
    const root = {
      dataset: {} as Record<string, string | undefined>,
      style: {
        setProperty: (k: string, v: string) => void props.set(k, v),
        removeProperty: (k: string) => {
          props.delete(k);
          return "";
        },
      },
    };

    applyRichSyntax(true, "dracula", root);
    expect(root.dataset.richSyntax).toBe("true");
    expect(props.get("--rich-syntax-table")).toBe(richSyntaxPalettes.dracula.table);
    expect(props.get("--rich-syntax-column")).toBe(richSyntaxPalettes.dracula.column);

    applyRichSyntax(false, "dracula", root);
    expect(root.dataset.richSyntax).toBe("false");
    expect(props.size).toBe(0);
  });
});
