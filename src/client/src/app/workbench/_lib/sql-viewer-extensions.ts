import { sql } from "@codemirror/lang-sql";
import { syntaxHighlighting } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import { drawSelection, EditorView } from "@codemirror/view";

import type { editorFont } from "@/app/settings/_lib/editor-style";
import type { Engine } from "@/components/ui";

import { highlight } from "./completion-theme";
import { sqlDialectOf } from "./sql-dialect";

/**
 * O que todo editor só de leitura do Prism tem (o "Gerar SQL", RN-GRADE-018, o código da visão, RN-CAT-011, e o da rotina, RN-ROTINA-006): o realce do SQL do banco,
 * a fonte do editor (RN-CONFIG-008), as linhas longas quebradas na largura dele, sem mudar o texto, e o nome para o leitor de tela. A moldura e a altura são de cada um.
 */
export function viewerExtensions({ engine, label, font, dark }: { engine: Engine; label: string; font: ReturnType<typeof editorFont>; dark: boolean }): Extension[] {
  return [
    EditorState.readOnly.of(true),
    EditorView.lineWrapping,
    drawSelection(),
    sql({ dialect: sqlDialectOf(engine) }),
    syntaxHighlighting(highlight),
    EditorView.contentAttributes.of({ "aria-label": label, "aria-readonly": "true" }),
    EditorView.theme(
      {
        "&": { backgroundColor: "var(--color-background)", color: "var(--color-ink)", fontSize: font.fontSize },
        ".cm-scroller": { fontFamily: font.fontFamily, lineHeight: font.lineHeight, overflow: "auto" },
        ".cm-content": { padding: "10px 12px", caretColor: "var(--color-accent)" },
        ".cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": { backgroundColor: "var(--color-selection)" },
      },
      { dark },
    ),
  ];
}
