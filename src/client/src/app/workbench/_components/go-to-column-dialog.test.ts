import { beforeEach, describe, expect, it, vi } from "vitest";

// O diálogo com os ganchos do React simulados (`createHookRuntime`: o vitest deste projeto não tem DOM), chamado como função. A lista de mentira só tem a
// rolagem, posta na referência antes dos efeitos, como o React faz.
const rt = await vi.hoisted(async () => (await import("@/lib/testing/react-hooks")).createHookRuntime());
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));

import { elementsOf, type Found } from "@/lib/testing/react-tree";

import { columnRowHeight, columnRowsShown } from "../_lib/column-search";
import type { QueryColumn } from "../_lib/query.schema";
import type { GridColumnsView } from "../_lib/use-grid-view";
import { GoToColumnDialog, type GoToColumnDialogProps } from "./go-to-column-dialog";

const column = (name: string, type = "integer"): QueryColumn => ({ name, type, kind: "number" });

function viewOf(all: readonly number[], hidden: readonly number[] = []): GridColumnsView {
  const gone = new Set(hidden);
  return { shown: all.filter((index) => !gone.has(index)), all, hidden: gone, reordered: false, emptyColumns: () => [], reorder: vi.fn(), resetOrder: vi.fn(), showOnly: vi.fn(), hide: vi.fn(), show: vi.fn(), showAll: vi.fn(), hideEmpty: vi.fn() };
}

let props: GoToColumnDialogProps;
let tree: Found;
let node: { scrollTop: number };
let calls: string[];

const find = (match: (element: Found) => boolean) => elementsOf(tree).filter(match);
const listbox = () => find((element) => element.props.role === "listbox")[0];
const field = () => find((element) => element.props.role === "combobox")[0];
const options = () => find((element) => element.props.role === "option");
const namesOf = (option: Found) => elementsOf(option).filter((element) => element.type === "span").map((element) => element.props.children as string);
const names = () => options().map((option) => namesOf(option)[0]);
/** A opção marcada, conferida pelos dois lados: o `aria-selected` dela e o `aria-activedescendant` do campo. */
const marked = () => {
  const selected = options().filter((option) => option.props["aria-selected"] === true);
  expect(selected.map((option) => option.props.id)).toEqual(field().props["aria-activedescendant"] === undefined ? [] : [field().props["aria-activedescendant"]]);
  return selected.length === 0 ? null : namesOf(selected[0])[0];
};

const draw = () => {
  tree = rt.render(() => {
    const drawn = GoToColumnDialog(props) as Found;
    tree = drawn;
    (listbox().props.ref as { current: unknown }).current = node;
    return drawn;
  });
};
const open = (change: Partial<GoToColumnDialogProps> = {}) => {
  rt.unmount();
  node = { scrollTop: 0 };
  calls = [];
  props = {
    columns: [column("nr_pedido"), column("Descrição", "varchar(40)"), column("pedido"), column("PEDIDO_origem")],
    view: viewOf([1, 0, 3, 2], [3]),
    active: 0,
    onGo: vi.fn((target: number) => void calls.push(`ir ${target}`)),
    onClose: vi.fn(() => void calls.push("fechar")),
    ...change,
  };
  draw();
};
const type = (text: string) => {
  (field().props.onChange as (event: unknown) => void)({ target: { value: text } });
  draw();
};
const key = (name: string, isComposing = false) => {
  const preventDefault = vi.fn();
  (field().props.onKeyDown as (event: unknown) => void)({ key: name, nativeEvent: { isComposing }, preventDefault });
  draw();
  return preventDefault;
};

beforeEach(() => open());

describe("GoToColumnDialog (RN-GRADE-027)", () => {
  it("lista todas as colunas na ordem da grade, com o tipo, a oculta com a marca, e começa na da célula ativa", () => {
    expect(options().map(namesOf)).toEqual([["Descrição", "varchar(40)"], ["nr_pedido", "integer"], ["PEDIDO_origem", "oculta", "integer"], ["pedido", "integer"]]);
    expect(marked()).toBe("nr_pedido");
    expect(field().props.autoFocus).toBe(true);
    expect(field().props["aria-controls"]).toBe(listbox().props.id);
  });

  it("sem célula ativa, ou com uma que não está no resultado, começa na primeira", () => {
    open({ active: null });
    expect(marked()).toBe("Descrição");
    open({ active: 99 });
    expect(marked()).toBe("Descrição");
  });

  it("digitar filtra sem maiúsculas nem acentos, com as que começam pelo texto antes, e marca a primeira", () => {
    type("pedido");
    expect(names()).toEqual(["PEDIDO_origem", "pedido", "nr_pedido"]);
    expect(marked()).toBe("PEDIDO_origem");
    type("descricao");
    expect(names()).toEqual(["Descrição"]);
  });

  it("cada texto novo volta à primeira que casa, e apagá-lo volta à coluna ativa", () => {
    type("ped");
    key("ArrowDown");
    expect(marked()).toBe("pedido");
    type("pedi");
    expect(marked()).toBe("PEDIDO_origem");
    type("");
    expect(marked()).toBe("nr_pedido");
  });

  it("as setas andam na ordem da lista e param nas pontas; o Enter fecha e depois vai", () => {
    key("ArrowDown");
    expect(marked()).toBe("PEDIDO_origem");
    key("ArrowDown");
    key("ArrowDown");
    expect(marked()).toBe("pedido");
    for (let step = 0; step < 5; step += 1) key("ArrowUp");
    expect(marked()).toBe("Descrição");
    expect(key("Enter")).toHaveBeenCalled();
    expect(calls).toEqual(["fechar", "ir 1"]);
  });

  it("o clique vai para a coluna clicada, também a oculta, sem que o diálogo a mostre por conta própria", () => {
    (options()[2].props.onClick as () => void)();
    expect(calls).toEqual(["fechar", "ir 3"]);
    expect(props.view.show).not.toHaveBeenCalled();
  });

  it("o ponteiro que se mexe marca a linha de baixo dele, e o Enter vai a ela", () => {
    (options()[3].props.onPointerMove as () => void)();
    draw();
    expect(marked()).toBe("pedido");
    key("Enter");
    expect(calls).toEqual(["fechar", "ir 2"]);
  });

  it("sem nenhuma que case, a lista diz isso, nada fica marcado, e o Enter e as setas não fazem nada", () => {
    type("xyz");
    expect(find((element) => element.props.role === "status")[0].props.children).toBe("Nenhuma coluna tem esse texto no nome.");
    expect(marked()).toBeNull();
    key("ArrowDown");
    key("Enter");
    expect(calls).toEqual([]);
  });

  it("as teclas de quem ainda compõe um caractere não vão nem andam, e as outras teclas são do campo e do diálogo", () => {
    expect(key("Enter", true)).not.toHaveBeenCalled();
    expect(key("ArrowDown", true)).not.toHaveBeenCalled();
    for (const name of ["Escape", "Home", "a", "Tab"]) expect(key(name)).not.toHaveBeenCalled();
    expect(marked()).toBe("nr_pedido");
    expect(calls).toEqual([]);
  });

  it("o Esc e o X são os do `Dialog`, que fecha sem ir", () => {
    (tree.props.onClose as () => void)();
    expect(calls).toEqual(["fechar"]);
  });

  describe("com milhares de colunas", () => {
    const many = Array.from({ length: 3000 }, (_, index) => column(`c${index}`));
    const all = many.map((_, index) => index);
    const place = (name: string) => Number(name.slice(1));
    /** A linha marcada está dentro da altura à vista, com a lista na rolagem que o diálogo pôs. */
    const inView = (name: string) => place(name) * columnRowHeight >= node.scrollTop && (place(name) + 1) * columnRowHeight <= node.scrollTop + columnRowsShown * columnRowHeight;

    it("abre já rolada até a coluna ativa, desenhando só o que está à vista", () => {
      open({ columns: many, view: viewOf(all), active: 1500 });
      expect(marked()).toBe("c1500");
      expect(inView("c1500")).toBe(true);
      expect(options().length).toBeLessThan(40);
      expect(options()[0].props["aria-setsize"]).toBe(3000);
    });

    it("as setas rolam a lista só quando a marcada sai da vista, e a marcada está sempre desenhada", () => {
      open({ columns: many, view: viewOf(all), active: 0 });
      for (let step = 1; step < columnRowsShown; step += 1) key("ArrowDown");
      expect(node.scrollTop).toBe(0);
      for (let step = 0; step < 100; step += 1) {
        key("ArrowDown");
        expect(inView(marked()!)).toBe(true);
      }
      expect(marked()).toBe(`c${columnRowsShown + 99}`);
    });

    it("rolada com a roda para longe, a marcada continua desenhada, e a seta seguinte volta a ela", () => {
      open({ columns: many, view: viewOf(all), active: 5 });
      node.scrollTop = 2000 * columnRowHeight;
      (listbox().props.onScroll as (event: unknown) => void)({ currentTarget: node });
      draw();
      expect(names()).toContain("c2000");
      expect(marked()).toBe("c5");
      key("ArrowDown");
      expect(marked()).toBe("c6");
      expect(inView("c6")).toBe(true);
    });

    it("filtrar volta a lista ao começo, e apagar o texto a leva de volta à coluna ativa", () => {
      open({ columns: many, view: viewOf(all), active: 1500 });
      type("c2");
      expect(node.scrollTop).toBe(0);
      expect(names()[0]).toBe("c2");
      type("");
      expect(inView("c1500")).toBe(true);
    });
  });
});
