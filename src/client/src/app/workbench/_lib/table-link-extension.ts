import { Prec, StateEffect, StateField, type EditorState, type Extension, type Text } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from "@codemirror/view";

import type { Engine } from "@/components/ui";

import { sqlTokens, type SqlToken } from "./sql-statements";
import { hasTableCandidateAt, type TableLink } from "./table-links";

/** O que a extensão pergunta a quem a monta, na hora em que precisa: o link sob o caractere (com os pedaços do texto, que ela guarda) e o que fazer no clique. */
export type TableLinkOptions = {
  /** O banco da aba agora (muda quando a aba sem conexão recebe uma). */
  engine: () => Engine | undefined;
  find: (sql: string, offset: number, tokens: readonly SqlToken[]) => TableLink | null;
  open: (link: TableLink) => void;
  /** Diz se o catálogo de nomes do banco da aba ainda não foi carregado (ex.: conexão ainda não conectada ou barra lateral fechada). */
  needsCatalog?: () => boolean;
  /** Carrega sob demanda o índice de nomes (`objectNames`) do banco selecionado no script, abrindo a sessão silenciosamente se necessário. */
  ensureCatalog?: () => Promise<boolean>;
  /** No macOS o modificador é o ⌘; nos outros, o Ctrl. */
  mac: boolean;
};

const setLink = StateEffect.define<{ from: number; to: number } | null>();

const linkMark = Decoration.mark({ class: "cm-table-link" });

/** O destaque do link (um só por vez): some com qualquer edição, porque as posições eram as do texto de antes. */
const linkField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    for (const effect of transaction.effects) if (effect.is(setLink)) return effect.value === null ? Decoration.none : Decoration.set(linkMark.range(effect.value.from, effect.value.to));
    return transaction.docChanged ? Decoration.none : marks;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/**
 * RN-LINK-001 no editor: com o Ctrl (⌘ no macOS) apertado, o nome de uma tabela ou visão sob o ponteiro fica azul e sublinhado, com o cursor de mão, e o
 * Ctrl+clique abre a aba dela nos Registros. Soltar o Ctrl, tirar o ponteiro do nome ou sair do editor desfaz o destaque. O modificador é lido das teclas da
 * JANELA (o editor pode não ter o foco) e de cada movimento do ponteiro; os pedaços do texto são lidos uma vez por versão do texto, e não a cada movimento.
 *
 * O Ctrl+clique de um link não chega ao CodeMirror (que acrescentaria um cursor): a extensão tem precedência e consome o `mousedown`. Fora de um link, o
 * clique segue como sempre.
 */
export function tableLinks(options: TableLinkOptions): Extension {
  // O texto e os pedaços dele, uma vez por versão do texto (e por banco): um movimento do ponteiro não copia nem relê um script de 1 MB.
  let cached: { doc: Text; engine: Engine | undefined; sql: string; tokens: SqlToken[] } | null = null;
  const readOf = (state: EditorState) => {
    const engine = options.engine();
    if (cached === null || cached.doc !== state.doc || cached.engine !== engine) {
      const sql = state.doc.toString();
      cached = { doc: state.doc, engine, sql, tokens: sqlTokens(sql, engine) };
    }
    return cached;
  };

  /** O caractere sob o ponteiro: `posAtCoords` dá a fronteira mais próxima, e o caractere é o da esquerda quando o ponteiro está antes dela. */
  const offsetAt = (view: EditorView, x: number, y: number): number | null => {
    const position = view.posAtCoords({ x, y });
    if (position === null) return null;
    const box = view.coordsAtPos(position);
    const offset = box !== null && x < box.left ? position - 1 : position;
    return offset < 0 || offset >= view.state.doc.length ? null : offset;
  };

  let inFlightEnsure: Promise<boolean> | null = null;
  const triggerEnsure = (): Promise<boolean> => {
    if (options.ensureCatalog === undefined) return Promise.resolve(false);
    if (inFlightEnsure !== null) return inFlightEnsure;
    const promise = options.ensureCatalog().finally(() => {
      if (inFlightEnsure === promise) inFlightEnsure = null;
    });
    inFlightEnsure = promise;
    return promise;
  };

  const modifierOf = (event: { ctrlKey: boolean; metaKey: boolean }) => (options.mac ? event.metaKey : event.ctrlKey);

  const plugin = ViewPlugin.define((view) => {
    let pointer: { x: number; y: number } | null = null;
    let held = false;
    let shown: { from: number; to: number } | null = null;
    let destroyed = false;

    const show = (range: { from: number; to: number } | null) => {
      if (destroyed) return;
      if (shown?.from === range?.from && shown?.to === range?.to) return;
      shown = range;
      view.dispatch({ effects: setLink.of(range) });
    };
    const refresh = () => {
      if (destroyed) return;
      if (!held || pointer === null) return show(null);
      const offset = offsetAt(view, pointer.x, pointer.y);
      if (offset === null) return show(null);
      const { sql, tokens, engine } = readOf(view.state);
      const link = options.find(sql, offset, tokens);
      if (link !== null) return show({ from: link.from, to: link.to });

      show(null);
      // Quando a árvore ainda não foi expandida (ou a conexão da aba ainda está sem sessão de catálogo), busca o índice de nomes sob demanda ao passar com Ctrl.
      if (options.ensureCatalog !== undefined && options.needsCatalog?.() === true && hasTableCandidateAt(sql, offset, engine, tokens)) {
        void triggerEnsure().then((loaded) => {
          if (loaded && !destroyed && held && pointer !== null) refresh();
        });
      }
    };

    const onKey = (event: KeyboardEvent) => {
      const next = modifierOf(event);
      if (next === held) return;
      held = next;
      refresh();
    };
    const onBlur = () => {
      held = false;
      show(null);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", onBlur);

    return {
      update(update) {
        // Uma edição já tirou o destaque (as posições mudaram); o que mostrar de novo, o próximo movimento diz.
        if (update.docChanged) shown = null;
      },
      destroy() {
        destroyed = true;
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("keyup", onKey, true);
        window.removeEventListener("blur", onBlur);
      },
      isDestroyed() {
        return destroyed;
      },
      onPointer(event: MouseEvent | null) {
        pointer = event === null ? null : { x: event.clientX, y: event.clientY };
        if (event !== null) held = modifierOf(event);
        refresh();
      },
    };
  });

  const handlers = EditorView.domEventHandlers({
    mousemove(event, view) {
      view.plugin(plugin)?.onPointer(event);
    },
    mouseleave(_event, view) {
      view.plugin(plugin)?.onPointer(null);
    },
    mousedown(event, view) {
      if (event.button !== 0 || !modifierOf(event)) return false;
      const offset = offsetAt(view, event.clientX, event.clientY);
      if (offset === null) return false;
      const { sql, tokens, engine } = readOf(view.state);
      const link = options.find(sql, offset, tokens);
      if (link !== null) {
        event.preventDefault();
        view.plugin(plugin)?.onPointer(null);
        options.open(link);
        return true;
      }

      // Ctrl+clique direto antes de o catálogo estar em cache: carrega o índice de nomes do banco selecionado na aba e abre a tabela assim que responder.
      if (options.ensureCatalog !== undefined && options.needsCatalog?.() === true && hasTableCandidateAt(sql, offset, engine, tokens)) {
        event.preventDefault();
        const clickedDoc = view.state.doc;
        void triggerEnsure().then((loaded) => {
          const activePlugin = view.plugin(plugin);
          if (!loaded || activePlugin?.isDestroyed() === true || view.state.doc !== clickedDoc) return;
          const current = readOf(view.state);
          const resolved = options.find(current.sql, offset, current.tokens);
          if (resolved !== null) {
            activePlugin?.onPointer(null);
            options.open(resolved);
          }
        });
        return true;
      }

      return false;
    },
  });

  return [linkField, plugin, Prec.highest(handlers)];
}
