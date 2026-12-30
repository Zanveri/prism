import { beforeEach, describe, expect, it, vi } from "vitest";

// O diálogo com os ganchos do React simulados (`createHookRuntime`: o vitest deste projeto não tem DOM), chamado como função.
const rt = await vi.hoisted(async () => (await import("@/lib/testing/react-hooks")).createHookRuntime());
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));

import { buttonLabeled, clickLabeled, elementsOf, type Found } from "@/lib/testing/react-tree";

import { columnRowHeight } from "../_lib/column-search";
import type { QueryColumn } from "../_lib/query.schema";
import type { GridColumnsView } from "../_lib/use-grid-view";
import { ChooseColumnsDialog, type ChooseColumnsDialogProps } from "./choose-columns-dialog";

const column = (name: string, type = "integer"): QueryColumn => ({ name, type, kind: "number" });

/** As colunas da grade como o gancho as entrega: a ordem de todas e as ocultas. */
function viewOf(all: readonly number[], hidden: readonly number[] = []): GridColumnsView {
  const gone = new Set(hidden);
  return { shown: all.filter((index) => !gone.has(index)), all, hidden: gone, reordered: false, emptyColumns: () => [], reorder: vi.fn(), resetOrder: vi.fn(), showOnly: vi.fn(), hide: vi.fn(), show: vi.fn(), showAll: vi.fn(), hideEmpty: vi.fn() };
}

let props: ChooseColumnsDialogProps;
let tree: Found;

const draw = (change: Partial<ChooseColumnsDialogProps> = {}) => {
  props = { ...props, ...change };
  tree = rt.render(() => ChooseColumnsDialog(props)) as Found;
};
const open = (change: Partial<ChooseColumnsDialogProps> = {}) => {
  rt.unmount();
  props = { columns: [column("id"), column("Situação", "char(1)"), column("valor", "decimal(12,2)"), column("cd_situacao")], view: viewOf([2, 0, 1, 3], [1]), onClose: vi.fn(), ...change };
  draw();
};

const find = (match: (element: Found) => boolean) => elementsOf(tree).filter(match);
const search = () => find((element) => element.props.type === "search")[0];
/** As linhas desenhadas: o nome, o tipo e se está marcada, na ordem da lista. */
const rows = () =>
  find((element) => element.type === "li").map((row) => {
    const [box] = elementsOf(row).filter((element) => element.props.type === "checkbox");
    const [name, type] = elementsOf(row).filter((element) => element.type === "span").map((element) => element.props.children as string);
    return { name, type, marked: box.props.checked as boolean, box };
  });
const status = () => find((element) => element.props.role === "status")[0].props.children as string;
const type = (text: string) => {
  (search().props.onChange as (event: unknown) => void)({ target: { value: text } });
  draw();
};
const toggle = (name: string) => {
  const row = rows().find((each) => each.name === name)!;
  (row.box.props.onChange as (event: unknown) => void)({ target: { checked: !row.marked } });
  draw();
};
const press = (label: string) => {
  clickLabeled(tree, label);
  draw();
};
const enter = (isComposing = false) => (search().props.onKeyDown as (event: unknown) => void)({ key: "Enter", nativeEvent: { isComposing }, preventDefault: vi.fn() });

beforeEach(() => open());

describe("ChooseColumnsDialog (RN-GRADE-025)", () => {
  it("lista todas as colunas do resultado na ordem da grade, com o nome, o tipo e as que estão à vista marcadas", () => {
    expect(rows().map(({ name, type, marked }) => [name, type, marked])).toEqual([
      ["valor", "decimal(12,2)", true],
      ["id", "integer", true],
      ["Situação", "char(1)", false],
      ["cd_situacao", "integer", true],
    ]);
    expect(status()).toBe("3 de 4 colunas marcadas.");
    expect(search().props.autoFocus).toBe(true);
  });

  it("\"Aplicar\" mostra só as marcadas, na ordem da grade, e fecha; cancelar só fecha", () => {
    toggle("Situação");
    toggle("id");
    clickLabeled(tree, "Aplicar");
    expect(props.view.showOnly).toHaveBeenCalledExactlyOnceWith([2, 1, 3]);
    expect(props.onClose).toHaveBeenCalledOnce();

    open();
    toggle("id");
    clickLabeled(tree, "Cancelar");
    expect(props.view.showOnly).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it("o filtro encurta a lista pelo nome, sem maiúsculas nem acentos, e a contagem continua a de todas", () => {
    type("SITUACAO");
    expect(rows().map(({ name }) => name)).toEqual(["Situação", "cd_situacao"]);
    expect(status()).toBe("3 de 4 colunas marcadas.");
  });

  it("\"Marcar todas\" e \"Desmarcar todas\" agem só nas que a lista mostra", () => {
    type("situacao");
    press("Desmarcar todas");
    expect(status()).toBe("2 de 4 colunas marcadas.");
    press("Marcar todas");
    expect(status()).toBe("4 de 4 colunas marcadas.");
    press("Desmarcar todas");
    type("");
    expect(rows().filter(({ marked }) => marked).map(({ name }) => name)).toEqual(["valor", "id"]);
  });

  it("sem nenhuma que case, a lista diz isso, e os dois botões não têm em que agir", () => {
    type("xyz");
    expect(rows()).toEqual([]);
    expect(find((element) => element.props.children === "Nenhuma coluna tem esse texto no nome.")).toHaveLength(1);
    expect([buttonLabeled(tree, "Marcar todas"), buttonLabeled(tree, "Desmarcar todas")].map((button) => button?.props.disabled)).toEqual([true, true]);
  });

  it("sem nenhuma marcada, \"Aplicar\" fica desabilitado com o motivo, e o Enter também não aplica", () => {
    press("Desmarcar todas");
    const apply = buttonLabeled(tree, "Aplicar")!;
    expect(apply.props.disabled).toBe(true);
    expect(apply.props.title).toBe("Ao menos uma coluna fica à vista.");
    expect(status()).toBe("Nenhuma coluna marcada. Ao menos uma coluna fica à vista.");
    enter();
    expect(props.view.showOnly).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();

    toggle("valor");
    expect(buttonLabeled(tree, "Aplicar")!.props).toMatchObject({ disabled: false, title: undefined });
  });

  it("o Enter no filtro aplica, menos o que só termina de compor um caractere", () => {
    enter(true);
    expect(props.view.showOnly).not.toHaveBeenCalled();
    enter();
    expect(props.view.showOnly).toHaveBeenCalledExactlyOnceWith([2, 0, 3]);
  });

  it("a coluna vazia que volta sozinha com o diálogo aberto aparece marcada, e o que a pessoa mudou fica", () => {
    toggle("id");
    draw({ view: viewOf([2, 0, 1, 3]) });
    expect(rows().map(({ name, marked }) => [name, marked])).toEqual([["valor", true], ["id", false], ["Situação", true], ["cd_situacao", true]]);
  });

  it("duas colunas do mesmo nome são duas caixas", () => {
    open({ columns: [column("id"), column("id")], view: viewOf([0, 1]) });
    const [first] = rows();
    (first.box.props.onChange as (event: unknown) => void)({ target: { checked: false } });
    draw();
    expect(rows().map(({ marked }) => marked)).toEqual([false, true]);
  });

  describe("com milhares de colunas", () => {
    const many = Array.from({ length: 3000 }, (_, index) => column(`c${index}`));
    const scroller = () => find((element) => typeof element.props.onScroll === "function")[0];
    const scrollTo = (top: number) => {
      (scroller().props.onScroll as (event: unknown) => void)({ currentTarget: { scrollTop: top } });
      draw();
    };

    beforeEach(() => open({ columns: many, view: viewOf(many.map((_, index) => index)) }));

    it("desenha só o que está à vista, na altura da lista inteira, e a rolagem alcança a última", () => {
      expect(rows().length).toBeLessThan(40);
      expect(find((element) => element.type === "ul")[0].props.style).toEqual({ height: 3000 * columnRowHeight });
      scrollTo(3000 * columnRowHeight);
      expect(rows().at(-1)!.name).toBe("c2999");
      expect(rows().length).toBeLessThan(40);
    });

    it("\"Desmarcar todas\" vale também para as que a rolagem esconde: marcar uma depois deixa só ela", () => {
      press("Desmarcar todas");
      scrollTo(1500 * columnRowHeight);
      toggle("c1500");
      expect(status()).toBe("1 de 3.000 colunas marcadas.");
      clickLabeled(tree, "Aplicar");
      expect(props.view.showOnly).toHaveBeenCalledExactlyOnceWith([1500]);
    });

    it("a caixa com o foco continua desenhada quando a lista rola para longe, e filtrar volta a lista ao começo", () => {
      const box = rows()[2].box;
      (box.props.onFocus as () => void)();
      draw();
      scrollTo(2000 * columnRowHeight);
      expect(rows()[0].name).toBe("c2");
      expect(rows().some(({ name }) => name === "c2000")).toBe(true);
      (box.props.onBlur as () => void)();
      draw();
      expect(rows().some(({ name }) => name === "c2")).toBe(false);

      const node = { scrollTop: 2000 * columnRowHeight };
      (scroller().props.ref as { current: unknown }).current = node;
      type("c1");
      expect(node.scrollTop).toBe(0);
      expect(rows()[0].name).toBe("c1");
    });
  });
});
