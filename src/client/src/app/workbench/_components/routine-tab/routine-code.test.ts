import type { ReactNode, Ref } from "react";
import type { KeyBinding } from "@codemirror/view";
import type { EditorState, TransactionSpec } from "@codemirror/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O editor do código de uma rotina (RN-ROTINA-006), com os ganchos do React simulados e uma `EditorView` de mentira, sem DOM: o estado, a busca, as teclas e o texto
// são os do CodeMirror de verdade.
type FakeView = { state: EditorState; dispatch: (spec: TransactionSpec) => void; focus: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> };
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  return { ...createHookRuntime(), views: [] as unknown[] };
});
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks, useImperativeHandle: (ref: Ref<unknown>, make: () => unknown) => void ((ref as { current: unknown }).current = make()) }));
vi.mock("@codemirror/view", async (importOriginal) => {
  const real = await importOriginal<typeof import("@codemirror/view")>();
  class EditorView {
    state: EditorState;
    focus = vi.fn();
    destroy = vi.fn();
    constructor({ state }: { state: EditorState }) {
      this.state = state;
      rt.views.push(this);
    }
    dispatch(spec: TransactionSpec) {
      this.state = this.state.update(spec).state;
      for (const listener of this.state.facet(real.EditorView.updateListener)) listener({ state: this.state } as never);
    }
  }
  // As extensões (o tema, os ouvintes, as marcas) são as de verdade.
  Object.setPrototypeOf(EditorView, real.EditorView);
  return { ...real, EditorView };
});
vi.mock("@/app/settings/_lib/use-preferences", async () => {
  const { defaultPreferences } = await import("@/app/settings/_lib/preferences");
  return { usePreferences: () => ({ preferences: defaultPreferences }) };
});

import { keymap } from "@codemirror/view";

import { elementsOf } from "@/lib/testing/react-tree";

import { SqlEditorFindBar, type SqlEditorFindBarProps } from "../sql-editor-find-bar";
import { RoutineCode, type RoutineCodeHandle } from "./routine-code";

const code = "BEGIN\n  total := 1;\n  Total := total + 1;\nEND";
let handle: { current: RoutineCodeHandle | null };
let text: string;
let label: string;

const draw = () => elementsOf(rt.render(() => RoutineCode({ ref: handle, text, engine: 1, language: "plpgsql", label }) as ReactNode));
const editor = () => rt.views.at(-1) as FakeView;
const bar = () => draw().find((element) => element.type === SqlEditorFindBar)?.props as SqlEditorFindBarProps | undefined;
/** Aperta uma tecla do editor: chama o comando que o mapa dele tem para ela. */
function press(key: string, shift = false): boolean {
  const binding = editor().state.facet(keymap).flat().find((item: KeyBinding) => item.key === key)!;
  return (shift ? binding.shift : binding.run)!(editor() as never);
}

beforeEach(() => {
  rt.views.length = 0;
  handle = { current: null };
  text = code;
  // O React ligaria a `ref` antes do efeito; aqui a prova a liga e troca o nome, que refaz o editor.
  label = "antes";
  (draw().find((element) => element.props.className === "h-full")!.props.ref as { current: unknown }).current = {};
  label = "Código de calcula";
  draw();
});
afterEach(() => rt.unmount());

describe("RoutineCode: o código num editor só de leitura (RN-ROTINA-006)", () => {
  it("tem o texto inteiro, não se edita, e a busca começa fechada", () => {
    expect(editor().state.doc.toString()).toBe(code);
    expect(editor().state.readOnly).toBe(true);
    expect(bar()).toBeUndefined();
  });

  it("o texto novo do Atualizar entra no mesmo editor, com a busca aberta e recontada", () => {
    handle.current!.openFind();
    bar()!.onQueryChange("total");
    text = "BEGIN total := 0; END";
    draw();

    expect(rt.views).toHaveLength(1);
    expect(editor().state.doc.toString()).toBe(text);
    expect(bar()).toMatchObject({ query: "total", totalMatches: 1 });
  });
});

describe("a busca no código (RN-ROTINA-006)", () => {
  it("o Ctrl+F abre a barra, só de localizar, e repetido leva o foco de volta ao campo", () => {
    expect(press("Mod-f")).toBe(true);
    expect(bar()).toMatchObject({ mode: "find", readOnly: true, showReplace: false, focusRequest: { target: "find", seq: 1 } });

    press("Mod-f");
    expect(bar()?.focusRequest).toEqual({ target: "find", seq: 2 });
  });

  it("digitar conta os achados e vai ao primeiro; F3 e Shift+F3 andam, dando a volta; diferenciar maiúsculas reconta", () => {
    press("Mod-f");
    bar()!.onQueryChange("total");
    expect(bar()).toMatchObject({ totalMatches: 3, activeMatch: 0 });

    press("F3");
    expect(bar()?.activeMatch).toBe(1);
    press("F3", true);
    press("F3", true);
    expect(bar()?.activeMatch).toBe(2);
    bar()!.onFindNext();
    expect(bar()?.activeMatch).toBe(0);

    bar()!.onOptionsChange({ ...bar()!.options, matchCase: true });
    expect(bar()?.totalMatches).toBe(2);
  });

  it("o trecho selecionado, de uma linha só, já entra no campo", () => {
    editor().dispatch({ selection: { anchor: 8, head: 13 } });
    press("Mod-f");
    expect(bar()).toMatchObject({ query: "total", totalMatches: 3 });

    editor().dispatch({ selection: { anchor: 0, head: 13 } });
    press("Mod-f");
    expect(bar()?.query).toBe("total");
  });

  it("o Esc fecha a barra, tira as marcas e devolve o foco ao código; com ela fechada, segue o caminho dele", () => {
    press("Mod-f");
    bar()!.onQueryChange("total");
    draw();

    expect(press("Escape")).toBe(true);
    expect(bar()).toBeUndefined();
    expect(editor().focus).toHaveBeenCalledOnce();
    draw();
    expect(press("Escape")).toBe(false);
  });
});
