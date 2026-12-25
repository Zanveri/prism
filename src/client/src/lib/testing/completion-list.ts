import { acceptCompletion, completionStatus, currentCompletions, moveCompletionSelection, selectedCompletion, startCompletion, type Completion } from "@codemirror/autocomplete";
import { EditorState, type Extension, type Transaction, type TransactionSpec } from "@codemirror/state";
import { ViewPlugin, type EditorView } from "@codemirror/view";
import { vi } from "vitest";

import { withoutCursor } from "./text";

type CompletionRunner = { update: (update: unknown) => void };

/** O pedaço da biblioteca que chama as fontes (o `ViewPlugin` de `autocompletion`), no meio das extensões do editor. */
function runnerOf(extensions: Extension): ViewPlugin<CompletionRunner> {
  const all = (Array.isArray(extensions) ? extensions : [extensions]).flat(Infinity) as unknown[];
  const plugin = all.find((extension) => extension instanceof ViewPlugin);
  if (plugin === undefined) throw new Error("sem a extensão do autocompletar");
  return plugin as ViewPlugin<CompletionRunner>;
}

/**
 * A lista de sugestões como a biblioteca a monta de verdade (o filtro, a ordem, o que continua valendo a cada tecla e a sugestão que Enter aceita), com as
 * extensões do editor e sem DOM: uma vista de mentira que só guarda o estado e repassa as mudanças ao pedaço da biblioteca que chama as fontes. Quem usa
 * liga os relógios de mentira antes (`vi.useFakeTimers`), porque a biblioteca espera um pouco depois da tecla. Só para testes.
 */
export function completionList(text: string, extensions: Extension) {
  const { doc, at } = withoutCursor(text);
  const view = {
    state: EditorState.create({ doc, selection: { anchor: at < 0 ? doc.length : at }, extensions }),
    dispatch(...specs: TransactionSpec[]) {
      const transaction: Transaction = view.state.update(...specs);
      const startState = view.state;
      view.state = transaction.state;
      runner.update({ view, state: view.state, startState, transactions: [transaction], docChanged: transaction.docChanged, selectionSet: transaction.selection !== undefined });
    },
  };
  const editor = view as unknown as EditorView;
  const runner = (runnerOf(extensions) as unknown as { create: (view: EditorView) => CompletionRunner }).create(editor);
  const settle = () => vi.advanceTimersByTimeAsync(300);
  const shown = (option: Completion) => option.displayLabel ?? option.label;

  return {
    /** Digita, uma tecla por vez, e espera a lista. */
    async type(typed: string) {
      for (const char of typed) {
        const { from, to } = view.state.selection.main;
        view.dispatch({ changes: { from, to, insert: char }, selection: { anchor: from + char.length }, userEvent: "input.type" });
        await settle();
      }
    },
    /** Ctrl+Espaço. */
    async open() {
      startCompletion(editor);
      await settle();
    },
    /** Desce até a sugestão, com a seta. */
    choose(label: string) {
      const index = currentCompletions(view.state).findIndex((option) => shown(option) === label);
      if (index < 0) throw new Error(`sem a sugestão ${label}`);
      for (let step = 0; step <= index; step++) moveCompletionSelection(true)(editor);
    },
    /** Enter: aceita a escolhida (`false` sem nenhuma escolhida). */
    accept: () => acceptCompletion(editor),
    /** Os nomes na lista, na ordem em que aparecem. */
    names: () => currentCompletions(view.state).map(shown),
    chosen: () => {
      const option = selectedCompletion(view.state);
      return option === null ? null : shown(option);
    },
    status: () => completionStatus(view.state),
    text: () => view.state.doc.toString(),
  };
}
