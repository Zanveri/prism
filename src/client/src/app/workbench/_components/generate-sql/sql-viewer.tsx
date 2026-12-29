import { useEffect, useRef, useSyncExternalStore } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

import { editorFont } from "@/app/settings/_lib/editor-style";
import { resolveScheme, subscribeSystemScheme, systemPrefersLight } from "@/app/settings/_lib/theme";
import { usePreferences } from "@/app/settings/_lib/use-preferences";
import type { Engine } from "@/components/ui";

import { sqlDialectOf } from "../../_lib/sql-dialect";
import { viewerExtensions } from "../../_lib/sql-viewer-extensions";

/**
 * O texto do "Gerar SQL" num editor só de leitura (RN-GRADE-018): o realce do SQL do banco, a fonte do editor (RN-CONFIG-008) e as linhas longas quebradas na
 * largura dele, sem mudar o texto. Dá para escolher, copiar um pedaço (Ctrl+C) e rolar, e o foco começa nele (`autoFocus`; não onde a pessoa escreve a tabela
 * de destino, que o editor tiraria do campo ao aparecer). O texto é refeito a cada opção: o editor fica, e só o documento troca. O código da visão (RN-CAT-011)
 * usa o mesmo, com `maxHeight` em `none`: quem rola é a seção.
 */
export function SqlViewer({ text, engine, label, autoFocus = true, maxHeight = "320px" }: { text: string; engine: Engine; label: string; autoFocus?: boolean; maxHeight?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const { preferences } = usePreferences();
  const systemIsLight = useSyncExternalStore(subscribeSystemScheme, systemPrefersLight, () => false);
  const dark = resolveScheme(preferences.theme, systemIsLight) === "dark";
  const font = editorFont(preferences.editor);

  useEffect(() => {
    const parent = host.current;
    if (parent === null) return;
    const editor = new EditorView({
      parent,
      state: EditorState.create({
        doc: text,
        extensions: [
          ...viewerExtensions({ dialect: sqlDialectOf(engine), label, font, dark }),
          EditorView.theme({
            "&": { maxHeight, border: "1px solid var(--color-border)", borderRadius: "6px" },
            "&.cm-focused": { outline: "2px solid var(--color-accent)", outlineOffset: "1px" },
          }),
        ],
      }),
    });
    view.current = editor;
    if (autoFocus) editor.focus();
    return () => {
      editor.destroy();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o editor nasce uma vez por banco, fonte e tema; o texto troca no efeito de baixo, sem recriá-lo.
  }, [engine, label, dark, font.fontFamily, font.fontSize, font.lineHeight, autoFocus, maxHeight]);

  useEffect(() => {
    const editor = view.current;
    if (editor === null || editor.state.doc.toString() === text) return;
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } });
  }, [text]);

  return <div ref={host} className="min-w-0" />;
}
