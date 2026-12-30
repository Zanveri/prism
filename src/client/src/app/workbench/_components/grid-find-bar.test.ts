import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rt = await vi.hoisted(async () => (await import("@/lib/testing/react-hooks")).createHookRuntime());
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));

import type { GridFind } from "../_lib/grid-find";
import { defaultFindOptions } from "../_lib/sql-editor-vscode";
import { GridFindBar } from "./grid-find-bar";

/** Todo pedido de foco é novo, salvo quando a prova diz que não. */
const takeFocus = () => true;
function makeFind(over: Partial<GridFind> = {}): GridFind {
  return {
    open: true,
    focusSeq: 1,
    query: "ana",
    options: defaultFindOptions,
    invalidRegex: false,
    inSelection: false,
    selectionAvailable: true,
    onlyMatching: false,
    searching: false,
    total: 27,
    current: 3,
    rows: null,
    loadedOnly: null,
    onQuery: vi.fn(),
    onOptions: vi.fn(),
    onInSelection: vi.fn(),
    onOnlyMatching: vi.fn(),
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onOpen: vi.fn(),
    onClose: vi.fn(),
    takeFocus,
    ...over,
  };
}

type Host = ReactElement<Record<string, unknown>>;

/** Os elementos da página que a barra desenha, com os componentes sem estado (os botões) já abertos. */
function pageOf(node: ReactNode): Host[] {
  if (Array.isArray(node)) return node.flatMap(pageOf);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  if (typeof node.type === "function") return pageOf((node.type as (props: unknown) => ReactNode)(node.props));
  return [node, ...pageOf(node.props.children as ReactNode)];
}
const textOf = (node: ReactNode): string => (Array.isArray(node) ? node.map(textOf).join("") : isValidElement<{ children?: ReactNode }>(node) ? textOf(node.props.children) : typeof node === "string" ? node : "");

/** A barra desenhada, e o que a pessoa faz nela. */
function mount(over: Partial<GridFind> = {}, mac = false) {
  const find = makeFind(over);
  const page = pageOf(rt.render(() => GridFindBar({ find, mac })));
  const region = page.find((element) => element.props.role === "search")!;
  const field = page.find((element) => element.type === "input")!;
  const button = (name: string) => page.find((element) => element.type === "button" && (element.props["aria-label"] ?? textOf(element.props.children as ReactNode)) === name)!;

  /** A tecla no elemento, que sobe até a barra se ninguém a para. Devolve o que quem está em volta da barra (a grade, a aba) vê dela. */
  const press = (init: Record<string, unknown>, from: Host = field) => {
    const seen = { prevented: false, reachedGrid: true };
    const event = {
      key: "",
      code: "",
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      nativeEvent: { isComposing: init.isComposing === true },
      preventDefault: () => (seen.prevented = true),
      stopPropagation: () => (seen.reachedGrid = false),
      ...init,
    };
    for (const element of [from, region]) if (seen.reachedGrid) (element.props.onKeyDown as ((event: unknown) => void) | undefined)?.(event);
    return seen;
  };
  const click = (name: string) => (button(name).props.onClick as () => void)();
  /** O que o leitor de tela anuncia, um texto por região viva. */
  const announced = page.filter((element) => element.props["aria-live"] === "polite").map((element) => (element.type === "p" ? (element.props.children as ReactNode[]).map(textOf).filter(Boolean).join(" ") : textOf(element.props.children as ReactNode)));

  return { find, page, field, button, press, click, announced };
}

const handled = { prevented: true, reachedGrid: false };
const names = {
  previous: "Ocorrência anterior (Shift+Enter ou Shift+F3)",
  next: "Próxima ocorrência (Enter ou F3)",
  matchCase: "Diferenciar maiúsculas e minúsculas (Alt+C)",
  wholeWord: "Coincidir palavra inteira (Alt+W)",
  regex: "Usar expressão regular (Alt+R)",
  close: "Fechar (Esc)",
};

beforeEach(() => rt.unmount());

describe("GridFindBar (RN-GRADE-028 e 029)", () => {
  it("fechada, não desenha nada; aberta, é uma faixa que não flutua sobre as células, sem cor fora do tema", () => {
    expect(rt.render(() => GridFindBar({ find: makeFind({ open: false }), mac: false }))).toBeNull();

    rt.unmount();
    const markup = rt.render(() => renderToStaticMarkup(createElement(GridFindBar, { find: makeFind(), mac: false })));
    expect(markup).toContain('aria-label="Localizar na grade"');
    expect(markup).not.toMatch(/\b(absolute|fixed|sticky)\b/);
    expect(markup).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  describe("a contagem", () => {
    const counter = (over: Partial<GridFind>) => {
      rt.unmount();
      return mount(over).announced[0];
    };

    it("diz o lugar da célula ativa entre as achadas, ou quantas são quando ela não é uma delas", () => {
      expect(counter({ total: 1234, current: 3 })).toBe("3 de 1.234");
      expect(counter({ current: null })).toBe("27 resultados");
      expect(counter({ total: 1, current: null })).toBe("1 resultado");
    });

    it("'Nenhum resultado' só depois de procurar; enquanto procura, 'Procurando…', ou a conta que já tem", () => {
      expect(counter({ total: 0, current: null })).toBe("Nenhum resultado");
      expect(counter({ total: 0, current: null, searching: true })).toBe("Procurando…");
      expect(counter({ searching: true })).toBe("3 de 27");
    });

    it("sem texto não diz nada, e a expressão inválida vale mais que a conta de antes", () => {
      expect(counter({ query: "", total: 0, current: null })).toBe("");
      expect(counter({ query: "", total: 0, current: null, searching: true })).toBe("");
      expect(counter({ query: "[", invalidRegex: true })).toBe("Expressão inválida");
      expect(mount({ query: "[", invalidRegex: true }).field.props["aria-invalid"]).toBe(true);
    });

    it("com mais linhas a carregar, diz em quantas procurou; com linhas ocultas, quantas estão à vista", () => {
      expect(counter({ loadedOnly: 200 })).toBe("3 de 27 nas 200 linhas carregadas");
      expect(counter({ loadedOnly: 1 })).toBe("3 de 27 na linha carregada");
      expect(mount({ rows: { shown: 12, of: 200 } }).announced[1]).toBe("12 de 200 linhas");
      rt.unmount();
      expect(mount({ rows: { shown: 0, of: 1 } }).announced[1]).toBe("0 de 1 linha");
    });

    it("as regiões vivas ficam na página também vazias, para o que muda nelas ser anunciado", () => {
      expect(mount({ query: "", total: 0, current: null }).announced).toEqual(["", ""]);
    });
  });

  describe("o foco", () => {
    const focusing = () => {
      const input = { focus: vi.fn(), select: vi.fn() };
      const draw = (over: Partial<GridFind>) =>
        rt.render(() => {
          const tree = GridFindBar({ find: makeFind(over), mac: false });
          // O React põe o campo na referência ao desenhar, antes do efeito.
          const field = pageOf(tree).find((element) => element.type === "input");
          if (field !== undefined) (field.props.ref as { current: unknown }).current = input;
          return tree;
        });
      return { input, draw };
    };

    it("vai ao campo, com o texto escolhido, quando a barra abre e quando `focusSeq` muda, e não a cada tecla", () => {
      const { input, draw } = focusing();
      draw({ focusSeq: 1 });
      expect(input.focus).toHaveBeenCalledOnce();
      expect(input.select).toHaveBeenCalledOnce();

      draw({ focusSeq: 1, query: "anab" });
      expect(input.select).toHaveBeenCalledOnce();

      draw({ focusSeq: 2 });
      expect(input.focus).toHaveBeenCalledTimes(2);
      expect(input.select).toHaveBeenCalledTimes(2);
    });

    it("de volta à tela com um pedido já atendido, não tira o foco de onde ele está", () => {
      const { input, draw } = focusing();
      draw({ focusSeq: 1, takeFocus: () => false });
      expect(input.focus).not.toHaveBeenCalled();
      expect(input.select).not.toHaveBeenCalled();
    });

    it("montada fechada, só o recebe ao abrir", () => {
      const { input, draw } = focusing();
      draw({ open: false, focusSeq: 0 });
      expect(input.focus).not.toHaveBeenCalled();

      draw({ focusSeq: 1 });
      expect(input.focus).toHaveBeenCalledOnce();
    });
  });

  describe("o teclado", () => {
    it("Enter e F3 vão à próxima; com Shift, à anterior", () => {
      const { find, press } = mount();

      expect([press({ key: "Enter" }), press({ key: "F3" })]).toEqual([handled, handled]);
      expect(find.onNext).toHaveBeenCalledTimes(2);
      expect([press({ key: "Enter", shiftKey: true }), press({ key: "F3", shiftKey: true })]).toEqual([handled, handled]);
      expect(find.onPrevious).toHaveBeenCalledTimes(2);
      expect(find.onNext).toHaveBeenCalledTimes(2);
    });

    it("num botão da barra, o Enter é o clique do botão, e o F3 continua andando", () => {
      const { find, button, press } = mount();

      expect(press({ key: "Enter" }, button(names.close))).toEqual({ prevented: false, reachedGrid: false });
      expect(find.onNext).not.toHaveBeenCalled();
      expect(press({ key: "F3" }, button(names.close))).toEqual(handled);
      expect(find.onNext).toHaveBeenCalledOnce();
    });

    it("Ctrl+Enter (Cmd+Enter no macOS) alterna 'Só as linhas que casam', uma vez só com a tecla segurada", () => {
      const off = mount();
      expect(off.press({ key: "Enter", ctrlKey: true })).toEqual(handled);
      expect(off.press({ key: "Enter", ctrlKey: true, repeat: true })).toEqual(handled);
      expect(off.find.onOnlyMatching).toHaveBeenCalledExactlyOnceWith(true);
      expect(off.find.onNext).not.toHaveBeenCalled();

      rt.unmount();
      const on = mount({ onlyMatching: true }, true);
      expect(on.press({ key: "Enter", ctrlKey: true }).prevented).toBe(false);
      expect(on.press({ key: "Enter", metaKey: true })).toEqual(handled);
      expect(on.find.onOnlyMatching).toHaveBeenCalledExactlyOnceWith(false);
    });

    it("Alt+C, Alt+W e Alt+R trocam as opções pelo lugar da tecla: no macOS o Option escreve outro caractere", () => {
      const { find, press } = mount({ options: { matchCase: true, wholeWord: false, regex: false } }, true);

      expect(press({ key: "ç", code: "KeyC", altKey: true })).toEqual(handled);
      expect(press({ key: "∑", code: "KeyW", altKey: true })).toEqual(handled);
      expect(press({ key: "®", code: "KeyR", altKey: true })).toEqual(handled);
      expect(vi.mocked(find.onOptions).mock.calls.map(([options]) => options)).toEqual([
        { matchCase: false, wholeWord: false, regex: false },
        { matchCase: true, wholeWord: true, regex: false },
        { matchCase: true, wholeWord: false, regex: true },
      ]);
    });

    it("o AltGr do Windows chega como Ctrl+Alt: escreve no campo, sem trocar opção", () => {
      const { find, press } = mount();

      expect(press({ key: "₢", code: "KeyC", ctrlKey: true, altKey: true })).toEqual({ prevented: false, reachedGrid: false });
      expect(find.onOptions).not.toHaveBeenCalled();
    });

    it("Ctrl+F (Cmd+F no macOS) pede o campo de novo, e o Esc fecha, também num botão", () => {
      const windows = mount();
      expect(windows.press({ key: "f", ctrlKey: true })).toEqual(handled);
      expect(windows.find.onOpen).toHaveBeenCalledOnce();
      expect(windows.press({ key: "Escape" }, windows.button(names.next))).toEqual(handled);
      expect(windows.find.onClose).toHaveBeenCalledOnce();

      rt.unmount();
      const mac = mount({}, true);
      expect(mac.press({ key: "f", metaKey: true })).toEqual(handled);
      mac.press({ key: "f", ctrlKey: true });
      expect(mac.find.onOpen).toHaveBeenCalledOnce();
    });

    it("o Enter e o Esc que terminam a composição de um caractere não andam nem fecham", () => {
      const { find, press } = mount();

      for (const key of ["Enter", "Escape"]) expect(press({ key, isComposing: true })).toEqual({ prevented: false, reachedGrid: false });
      expect(find.onNext).not.toHaveBeenCalled();
      expect(find.onClose).not.toHaveBeenCalled();
    });

    it("o que se digita, anda ou apaga no campo não chega à grade, e continua valendo no campo", () => {
      const { press } = mount();
      const plain = ["a", "é", " ", "ArrowDown", "ArrowLeft", "Home", "End", "PageDown", "Delete", "Backspace", "Tab"].map((key) => ({ key }));
      const chords = ["a", "c", "v", "x", "z", "C", " ", "Home", "Delete", "ArrowRight"].map((key) => ({ key, ctrlKey: true }));

      for (const key of [...plain, ...chords, { key: "End", altKey: true }, { key: "Delete", altKey: true }]) expect(press(key), JSON.stringify(key)).toEqual({ prevented: false, reachedGrid: false });
    });

    it("os atalhos da aba e da área do resultado seguem subindo", () => {
      const { press } = mount();

      for (const key of [{ key: "F5" }, { key: "F6" }, { key: "F7" }, { key: "F8" }, { key: "G", ctrlKey: true, shiftKey: true }, { key: "w", ctrlKey: true }, { key: "PageDown", ctrlKey: true }, { key: "x", code: "KeyX", altKey: true }])
        expect(press(key), JSON.stringify(key)).toEqual({ prevented: false, reachedGrid: true });
    });
  });

  describe("os botões", () => {
    it("digitar, as opções, as setas e o fechar chamam o que é de cada um", () => {
      const { find, field, click } = mount();
      (field.props.onChange as (event: unknown) => void)({ target: { value: "bia" } });
      for (const name of Object.values(names)) click(name);

      expect(find.onQuery).toHaveBeenCalledExactlyOnceWith("bia");
      expect(vi.mocked(find.onOptions).mock.calls.map(([options]) => options)).toEqual([
        { ...defaultFindOptions, matchCase: true },
        { ...defaultFindOptions, wholeWord: true },
        { ...defaultFindOptions, regex: true },
      ]);
      for (const called of [find.onPrevious, find.onNext, find.onClose]) expect(called).toHaveBeenCalledOnce();
    });

    it("sem nenhuma achada as setas não andam, e ficam com o foco (`aria-disabled`, e não `disabled`)", () => {
      const { find, button, click } = mount({ total: 0, current: null });
      for (const name of [names.previous, names.next]) {
        expect(button(name).props["aria-disabled"]).toBe(true);
        expect(button(name).props.disabled).toBeUndefined();
        click(name);
      }

      expect(find.onPrevious).not.toHaveBeenCalled();
      expect(find.onNext).not.toHaveBeenCalled();
    });

    it("'Só na seleção' liga e desliga, e o estado é o `aria-pressed`", () => {
      const off = mount();
      expect(off.button("Só na seleção").props["aria-pressed"]).toBe(false);
      off.click("Só na seleção");
      expect(off.find.onInSelection).toHaveBeenCalledExactlyOnceWith(true);

      rt.unmount();
      const on = mount({ inSelection: true });
      expect(on.button("Só na seleção").props["aria-pressed"]).toBe(true);
      on.click("Só na seleção");
      expect(on.find.onInSelection).toHaveBeenCalledExactlyOnceWith(false);
    });

    it("com uma célula só, 'Só na seleção' não faz nada e diz o porquê, na dica e para o leitor de tela", () => {
      const { find, page, button, click } = mount({ selectionAvailable: false });
      const blocked = button("Só na seleção");
      click("Só na seleção");

      expect(find.onInSelection).not.toHaveBeenCalled();
      expect(blocked.props).toMatchObject({ "aria-disabled": true, title: "Escolha mais de uma célula para procurar só nelas." });
      expect(textOf(page.find((element) => element.props.id === blocked.props["aria-describedby"])!.props.children as ReactNode)).toBe(blocked.props.title);
    });

    it("'Só as linhas que casam' liga e desliga, e a dica diz o atalho da plataforma", () => {
      const off = mount();
      off.click("Só as linhas que casam");
      expect(off.find.onOnlyMatching).toHaveBeenCalledExactlyOnceWith(true);
      expect(off.button("Só as linhas que casam").props).toMatchObject({ "aria-pressed": false, title: expect.stringContaining("Ctrl+Enter") });

      rt.unmount();
      const on = mount({ onlyMatching: true }, true);
      on.click("Só as linhas que casam");
      expect(on.find.onOnlyMatching).toHaveBeenCalledExactlyOnceWith(false);
      expect(on.button("Só as linhas que casam").props).toMatchObject({ "aria-pressed": true, title: expect.stringContaining("Cmd+Enter") });
    });
  });
});
