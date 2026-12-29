import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";

import { editorFont } from "@/app/settings/_lib/editor-style";
import { resolveScheme, subscribeSystemScheme, systemPrefersLight } from "@/app/settings/_lib/theme";
import { usePreferences } from "@/app/settings/_lib/use-preferences";
import type { Engine } from "@/components/ui";
import { isMacPlatform } from "@/lib/utils/platform";

import { routineDialectOf } from "../../_lib/sql-dialect";
import { applySearchQueryState, defaultFindOptions, findNextState, searchState, setSearchQuery, type FindOptions } from "../../_lib/sql-editor-vscode";
import { viewerExtensions } from "../../_lib/sql-viewer-extensions";
import { SqlEditorFindBar } from "../sql-editor-find-bar";

/** O que a aba da rotina pede ao editor do código: o Ctrl+F vale na aba inteira, e não só com o foco no texto. */
export type RoutineCodeHandle = { openFind: () => void };

/** O que a barra de busca mostra: quantos achados há e em qual se está. */
type Found = { total: number; active: number; invalidRegex: boolean };

const nothing: Found = { total: 0, active: -1, invalidRegex: false };
const nothingToReplace = () => {};

/**
 * O código de uma rotina num editor só de leitura (RN-ROTINA-006), com o número das linhas e a busca do editor de consulta (Ctrl+F, F3 e Shift+F3, Esc), sem a
 * parte de substituir. Ocupa o lugar que tiver e rola dentro dele. O texto novo do "Atualizar" troca só o documento: o editor, a rolagem e a busca ficam.
 */
export function RoutineCode({ ref, text, engine, language, label }: { ref?: Ref<RoutineCodeHandle>; text: string; engine: Engine; language: string | null; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const { preferences } = usePreferences();
  const systemIsLight = useSyncExternalStore(subscribeSystemScheme, systemPrefersLight, () => false);
  const dark = resolveScheme(preferences.theme, systemIsLight) === "dark";
  const font = editorFont(preferences.editor);
  const dialect = routineDialectOf(engine, language);

  // `null`: a barra está fechada. O número muda a cada Ctrl+F, que leva o foco de volta ao campo com a barra já aberta.
  const [opening, setOpening] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<FindOptions>(defaultFindOptions);
  const [found, setFound] = useState<Found>(nothing);

  function search(nextQuery: string, nextOptions: FindOptions, jump: boolean) {
    setQuery(nextQuery);
    setOptions(nextOptions);
    const editor = view.current;
    if (editor !== null) editor.dispatch(applySearchQueryState(editor.state, nextQuery, nextOptions, jump));
  }

  function openFind() {
    const selection = view.current?.state.selection.main;
    const selected = view.current === null || selection === undefined ? "" : view.current.state.sliceDoc(selection.from, selection.to);
    search(selected !== "" && selected.length <= 200 && !selected.includes("\n") ? selected : query, options, false);
    setOpening((current) => (current ?? 0) + 1);
  }

  function closeFind() {
    setOpening(null);
    view.current?.dispatch({ effects: setSearchQuery.of(null) });
    view.current?.focus();
  }

  function step(direction: 1 | -1): boolean {
    const editor = view.current;
    const next = editor === null ? null : findNextState(editor.state, direction, { query, options });
    if (editor === null || next === null) return false;
    editor.dispatch(next);
    return true;
  }

  const openFromShortcut = useEffectEvent(openFind);
  const stepFromShortcut = useEffectEvent(step);
  const closeFromShortcut = useEffectEvent(() => {
    if (opening === null) return false;
    closeFind();
    return true;
  });

  useImperativeHandle(ref, () => ({ openFind }));

  useEffect(() => {
    const parent = host.current;
    if (parent === null) return;
    const editor = new EditorView({
      parent,
      state: EditorState.create({
        doc: text,
        extensions: [
          ...viewerExtensions({ dialect, label, font, dark }),
          lineNumbers(),
          searchState,
          keymap.of([
            { key: "Mod-f", run: () => (openFromShortcut(), true) },
            { key: "F3", mac: "Mod-g", run: () => stepFromShortcut(1), shift: () => stepFromShortcut(-1) },
            { key: "Escape", run: () => closeFromShortcut() },
          ]),
          EditorView.updateListener.of((update) => {
            const { matches, activeIndex, invalidRegex } = update.state.field(searchState);
            setFound((current) => (current.total === matches.length && current.active === activeIndex && current.invalidRegex === invalidRegex ? current : { total: matches.length, active: activeIndex, invalidRegex }));
          }),
          EditorView.theme({
            "&": { height: "100%" },
            "&.cm-focused": { outline: "2px solid var(--color-accent)", outlineOffset: "-2px" },
            ".cm-gutters": { backgroundColor: "var(--color-background)", color: "var(--color-subtle)", border: "none" },
            ".cm-lineNumbers .cm-gutterElement": { minWidth: "48px", padding: "0 4px 0 0" },
            ".cm-search-match": { backgroundColor: "color-mix(in srgb, var(--color-accent) 22%, transparent)", borderRadius: "2px" },
            ".cm-search-match-current": { backgroundColor: "color-mix(in srgb, var(--color-accent) 40%, transparent)", outline: "1px solid var(--color-accent)" },
          }),
        ],
      }),
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o editor nasce uma vez por linguagem, fonte e tema; o texto troca no efeito de baixo, sem recriá-lo.
  }, [dialect, label, dark, font.fontFamily, font.fontSize, font.lineHeight]);

  useEffect(() => {
    const editor = view.current;
    if (editor === null || editor.state.doc.toString() === text) return;
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } });
  }, [text]);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={host} className="h-full" />
      {opening === null ? null : (
        <SqlEditorFindBar
          mode="find"
          showReplace={false}
          readOnly
          focusRequest={{ target: "find", seq: opening }}
          query={query}
          replacement=""
          options={options}
          totalMatches={found.total}
          activeMatch={found.active}
          invalidRegex={found.invalidRegex}
          goToValue=""
          lineCount={1}
          mac={isMacPlatform(navigator.platform)}
          onQueryChange={(next) => search(next, options, true)}
          onReplacementChange={nothingToReplace}
          onToggleReplace={nothingToReplace}
          onOptionsChange={(next) => search(query, next, true)}
          onFindNext={() => step(1)}
          onFindPrevious={() => step(-1)}
          onReplaceOne={nothingToReplace}
          onReplaceAll={nothingToReplace}
          onGoToValueChange={nothingToReplace}
          onSubmitGoToLine={nothingToReplace}
          onSwitchMode={openFind}
          onClose={closeFind}
        />
      )}
    </div>
  );
}
