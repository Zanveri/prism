import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  return { ...createHookRuntime(), copied: [] as string[], refuses: false, toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } };
});

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@/components/ui", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui")>()), useHost: () => ({}), useToast: () => rt.toast }));
vi.mock("@/lib/host/host", () => ({
  hostClipboard: () => ({
    writeText: (text: string) => {
      if (rt.refuses) return Promise.reject(new Error("negado"));
      rt.copied.push(text);
      return Promise.resolve();
    },
  }),
}));

import { defaultDataFormat, type DataFormatPreferences } from "@/app/settings/_lib/data-format";
import type { Found } from "@/lib/testing/react-tree";
import { stripTags } from "@/lib/testing/text";

import type { GridEditing } from "../_lib/grid-editing";
import { emptySelection, extend, extendByKey, select, selectAll, selectColumn, type GridLayout, type GridSelection } from "../_lib/grid-selection";
import type { QueryColumn } from "../_lib/query.schema";
import { GridCalcPanel, type GridCalcPanelProps } from "./grid-calc-panel";

const columns: QueryColumn[] = [
  { name: "qtd", type: "integer", kind: "number" },
  { name: "nome", type: "varchar(20)", kind: "text" },
  { name: "preco", type: "numeric(10,2)", kind: "number" },
];
const rows = [
  ["1000", "ana", "1234.50"],
  ["2000", "<b>", "0.50"],
  ["2001", "ana", null],
  ["5000", null, "NaN"],
];
const layout: GridLayout = { read: 4, added: [], columns: 3 };
const at = (row: number, column: number) => select(emptySelection, { row, column }, layout);

const valueAt = vi.fn((row: number, column: number) => rows[row][column]);
const marks: GridEditing["marks"] = new Map();

/** A edição que a grade recebe, no que o painel lê dela: um objeto novo a cada vez, com as mesmas partes enquanto nada muda. */
function editingOf(selection: GridSelection, overrides: Partial<GridEditing> = {}): GridEditing {
  return { selection, layout, marks, columnPending: null, valueAt, ...overrides } as GridEditing;
}

type Panel = ReturnType<typeof mount>;

/** O painel montado, com os componentes sem estado de dentro dele desenhados também. */
function mount(editing: GridEditing, overrides: Partial<GridCalcPanelProps> = {}) {
  let props: GridCalcPanelProps = { columns, editing, truncated: new Map(), hasMore: false, dataFormat: defaultDataFormat, onClose: vi.fn(), ...overrides };
  const elements = (node: ReactNode): Found[] => {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!isValidElement<Record<string, unknown>>(node)) return [];
    if (typeof node.type === "function") return elements((node.type as (props: unknown) => ReactNode)(node.props));
    return [node, ...elements(node.props.children as ReactNode)];
  };
  const textOf = (element: ReactNode) => stripTags(renderToStaticMarkup(element));
  const tree = () => rt.render(() => GridCalcPanel(props));
  const all = () => elements(tree());
  const buttons = (label: string) => all().filter((element) => element.type === "button" && (element.props["aria-label"] === label || textOf(element) === label));

  return {
    all,
    textOf,
    text: () => textOf(tree()),
    markup: () => renderToStaticMarkup(tree()),
    change: (next: Partial<GridCalcPanelProps>) => {
      props = { ...props, ...next };
      tree();
    },
    /** O relógio anda, e a conta que coube nele termina. */
    wait: async (ms: number) => {
      tree();
      await vi.advanceTimersByTimeAsync(ms);
      tree();
    },
    buttons,
    click: (label: string) => {
      const [button] = buttons(label);
      if (button === undefined) throw new Error(`Não há botão "${label}".`);
      (button.props.onClick as () => void)();
    },
    status: () => textOf(all().find((element) => element.props.role === "status")!),
    busy: () => all().find((element) => "aria-busy" in element.props)?.props["aria-busy"],
    /** Os grupos: o nome de cada um e as linhas, do rótulo ao valor. */
    groups: () =>
      all()
        .filter((element) => element.type === "section")
        .map((section) => {
          const inside = elements(section.props.children as ReactNode);
          const terms = inside.filter((element) => element.type === "dt").map(textOf);
          const values = inside.filter((element) => element.type === "dd").map(textOf);
          return { name: section.props["aria-label"] as string, lines: Object.fromEntries(terms.map((term, index) => [term, values[index]])) };
        }),
    checkbox: () => all().find((element) => element.props.type === "checkbox"),
  };
}

const ready = async (panel: Panel): Promise<Panel> => {
  await panel.wait(200);
  return panel;
};

beforeEach(() => {
  vi.useFakeTimers();
  rt.unmount();
  rt.copied.length = 0;
  rt.refuses = false;
  vi.clearAllMocks();
});
afterEach(() => {
  rt.unmount();
  vi.useRealTimers();
});

describe("GridCalcPanel (RN-GRADE-032)", () => {
  it("espera a seleção parar por 150 ms, diz que calcula e então mostra o resumo", async () => {
    const panel = mount(editingOf(at(0, 0)));
    expect(panel.status()).toBe("Calculando…");
    expect(panel.groups()).toEqual([]);

    await panel.wait(149);
    expect(valueAt).not.toHaveBeenCalled();
    await panel.wait(1);

    expect(panel.status()).toBe("");
    expect(panel.busy()).toBe(false);
    expect(panel.groups()).toEqual([
      { name: "qtd", lines: { Células: "1", Nulos: "0", Distintos: "1", Moda: "—Nenhum valor se repete", Soma: "1000", Média: "1000", Mediana: "1000", Mínimo: "1000", Máximo: "1000" } },
    ]);
  });

  it("o arraste faz uma conta só, e os números de antes ficam esmaecidos até os novos", async () => {
    const start = at(0, 0);
    const panel = await ready(mount(editingOf(start)));
    valueAt.mockClear();

    for (const row of [1, 2, 3]) {
      panel.change({ editing: editingOf(extend(start, { row, column: 0 }, layout)) });
      await panel.wait(100);
    }
    expect(valueAt).not.toHaveBeenCalled();
    expect(panel.status()).toBe("Calculando…");
    expect(panel.busy()).toBe(true);
    expect(panel.markup()).toContain("opacity-50");
    expect(panel.groups()[0].lines.Soma).toBe("1000");

    await panel.wait(50);
    expect(valueAt).toHaveBeenCalledTimes(4);
    expect(panel.groups()[0].lines).toMatchObject({ Células: "4", Soma: "10001", Média: "2500.25", Mediana: "2000.5" });
    expect(panel.markup()).not.toContain("opacity-50");
  });

  it("refaz a conta com as pendências e as linhas novas, e não com a célula ativa que anda dentro das linhas escolhidas", async () => {
    const all = selectAll(emptySelection, layout);
    const panel = await ready(mount(editingOf(all)));
    expect(panel.groups()[0].lines.Soma).toBe("10001");

    // A edição que chega igual (o pai redesenhou) e a célula ativa que anda não fazem conta nova.
    valueAt.mockClear();
    panel.change({ editing: editingOf(all) });
    panel.change({ editing: editingOf(extendByKey(all, { row: 0, column: 1 }, layout, false)) });
    expect(panel.status()).toBe("");
    await panel.wait(200);
    expect(valueAt).not.toHaveBeenCalled();

    const pending = (row: number, column: number) => (row === 0 && column === 0 ? "1" : rows[row][column]);
    panel.change({ editing: editingOf(all, { valueAt: pending }) });
    expect(panel.status()).toBe("Calculando…");
    await panel.wait(150);
    expect(panel.groups()[0].lines.Soma).toBe("9002");

    panel.change({ editing: editingOf(selectAll(emptySelection, { ...layout, read: 2 }), { layout: { ...layout, read: 2 }, valueAt: pending }) });
    await panel.wait(150);
    expect(panel.groups()[0].lines).toMatchObject({ Células: "2", Soma: "2001" });
  });

  it("mostra os valores com a formatação da grade e copia o valor sem ela", async () => {
    const dataFormat: DataFormatPreferences = { ...defaultDataFormat, integerGrouping: "dot", decimal: "br", decimalPlaces: 1 };
    const panel = await ready(mount(editingOf(selectAll(emptySelection, layout)), { dataFormat }));
    const [qtd, nome, preco] = panel.groups();

    // As casas da média de uma coluna de inteiros não se perdem na quantidade de casas dos decimais; as da coluna decimal seguem a grade.
    expect(qtd.lines).toMatchObject({ Soma: "10.001", Média: "2.500,25", Mediana: "2.000,5", Máximo: "5.000" });
    expect(preco.lines).toMatchObject({ Soma: "1.235,0", Máximo: "1.234,5", Mínimo: "0,5" });
    expect(nome.lines).toEqual({ Células: "4", Nulos: "1", Distintos: "2", Moda: "ana2 vezes" });

    panel.click("2.500,25");
    panel.click("1.234,5");
    panel.click("ana");
    await panel.wait(0);
    expect(rt.copied).toEqual(["2500.25", "1234.50", "ana"]);
    expect(rt.toast.success).toHaveBeenCalledWith("Copiado.");

    rt.refuses = true;
    panel.click("10.001");
    await panel.wait(0);
    expect(rt.toast.warning).toHaveBeenCalledWith("Não foi possível copiar.");
  });

  it("o mínimo, o máximo e a moda têm as casas escolhidas também num tipo decimal com nome próprio do banco", async () => {
    const dataFormat: DataFormatPreferences = { ...defaultDataFormat, decimal: "br", decimalPlaces: 1 };
    const own = [columns[0], columns[1], { name: "preco", type: "Float64", kind: "number" as const }];
    const [group] = (await ready(mount(editingOf(selectColumn(emptySelection, 2, layout)), { dataFormat, columns: own }))).groups();

    expect(group.lines).toMatchObject({ Mínimo: "0,5", Máximo: "1.234,5" });
  });

  it("o valor do banco entra como texto, e o texto vazio que se repete aparece e é copiado vazio", async () => {
    const repeated = (values: string) => editingOf(selectColumn(emptySelection, 1, layout), { valueAt: () => values });
    const html = await ready(mount(repeated("<img src=x>")));
    expect(html.markup()).toContain("&lt;img src=x&gt;");
    expect(html.markup()).not.toContain("<img");

    html.change({ editing: repeated("") });
    await html.wait(200);
    expect(html.groups()[0].lines.Moda).toBe("(vazio)4 vezes");
    html.click("(vazio)");
    expect(rt.copied).toEqual([""]);
  });

  it("Por coluna só aparece com mais de uma coluna, e desligado faz uma conta só", async () => {
    const panel = await ready(mount(editingOf(at(0, 0))));
    expect(panel.checkbox()).toBeUndefined();

    panel.change({ editing: editingOf(selectAll(emptySelection, layout)) });
    await panel.wait(200);
    expect(panel.groups().map((group) => group.name)).toEqual(["qtd", "nome", "preco"]);
    expect(panel.checkbox()?.props.checked).toBe(true);

    (panel.checkbox()!.props.onChange as (event: unknown) => void)({ target: { checked: false } });
    await panel.wait(200);
    const groups = panel.groups();
    expect(groups.map((group) => group.name)).toEqual(["Todas as células escolhidas"]);
    expect(groups[0].lines).toMatchObject({ Células: "12", Nulos: "2", Soma: "11236.00", Moda: "ana2 vezes" });
  });

  it("com colunas inteiras e linhas a carregar, diz que a conta é das carregadas e oferece carregar todas", async () => {
    const onLoadAll = vi.fn();
    const whole = selectColumn(emptySelection, 0, layout);
    const panel = await ready(mount(editingOf(whole), { hasMore: true, onLoadAll }));
    expect(panel.text()).toContain("Conta das 4 linhas carregadas.");
    panel.click("Carregar todas");
    expect(onLoadAll).toHaveBeenCalledTimes(1);

    panel.change({ onLoadAll: undefined });
    expect(panel.text()).toContain("Conta das 4 linhas carregadas.");
    expect(panel.buttons("Carregar todas")).toEqual([]);

    // O resultado inteiro na grade, um retângulo e a coluna com linhas ocultas não são a conta de uma parte da coluna.
    panel.change({ hasMore: false });
    expect(panel.text()).not.toContain("carregadas");
    panel.change({ hasMore: true, editing: editingOf(extend(at(0, 0), { row: 3, column: 0 }, layout)) });
    expect(panel.text()).not.toContain("carregadas");
    panel.change({ editing: editingOf(whole, { layout: { ...layout, shown: [0, 2] } }) });
    expect(panel.text()).not.toContain("carregadas");
  });

  it("diz quantas células chegaram cortadas e quantos valores ficaram de fora", async () => {
    const truncated = new Map([[0, new Set([1])], [2, new Set([0, 1])]]);
    const panel = await ready(mount(editingOf(selectAll(emptySelection, layout)), { truncated }));
    expect(panel.text()).toContain("3 células chegaram cortadas e contam pelo que a grade tem delas.");
    expect(panel.text()).toContain("1 valor ficou fora da conta: não é um número, ou é grande demais.");

    panel.change({ editing: editingOf(at(0, 0)) });
    await panel.wait(200);
    expect(panel.text()).not.toContain("cortada");
    expect(panel.text()).not.toContain("fora da conta");
  });

  it("sem célula escolhida, ou sem o valor das células, pede que a pessoa escolha, sem conta nenhuma", async () => {
    const panel = await ready(mount(editingOf(at(0, 0))));
    panel.change({ editing: editingOf(emptySelection) });
    expect(panel.text()).toContain("Escolha as células a calcular.");
    expect(panel.status()).toBe("");
    expect(panel.groups()).toEqual([]);

    panel.change({ editing: editingOf(selectColumn(emptySelection, 0, layout), { valueAt: undefined }), hasMore: true });
    expect(panel.text()).toContain("Escolha as células a calcular.");
    expect(panel.text()).not.toContain("carregadas");
  });

  it("enquanto a conta do resultado novo não vem, os números de antes ficam com os nomes deles", async () => {
    const panel = await ready(mount(editingOf(selectColumn(emptySelection, 2, layout))));
    const other: QueryColumn[] = [{ name: "outra", type: "integer", kind: "number" }];
    const small: GridLayout = { read: 1, added: [], columns: 1 };
    panel.change({ columns: other, editing: editingOf(selectColumn(emptySelection, 0, small), { layout: small }) });
    expect(panel.groups()[0]).toMatchObject({ name: "preco", lines: { Soma: "1235.00" } });
    await panel.wait(150);
    expect(panel.groups()[0]).toMatchObject({ name: "outra", lines: { Soma: "1000" } });
  });

  it("fechado antes de a conta começar, não calcula mais", async () => {
    const panel = mount(editingOf(at(0, 0)));
    panel.text();
    rt.unmount();
    await vi.advanceTimersByTimeAsync(500);
    expect(valueAt).not.toHaveBeenCalled();
  });

  it("a borda esquerda muda a largura pelas setas e pelo arraste, dentro dos limites", () => {
    const panel = mount(editingOf(at(0, 0)));
    const handle = () => panel.all().find((element) => element.props.role === "separator")!;
    const fire = (name: string, event: object) => (handle().props[name] as (event: unknown) => void)({ preventDefault: vi.fn(), pointerId: 1, currentTarget: {}, ...event });
    const width = () => panel.all().find((element) => element.type === "aside")!.props.style;
    expect(width()).toEqual({ width: 352 });

    fire("onKeyDown", { key: "ArrowLeft" });
    expect(width()).toEqual({ width: 368 });
    fire("onKeyDown", { key: "ArrowRight" });
    fire("onKeyDown", { key: "ArrowUp" });
    expect(width()).toEqual({ width: 352 });

    fire("onPointerDown", { clientX: 600 });
    fire("onPointerMove", { clientX: 480 });
    expect(handle().props["aria-valuenow"]).toBe(472);
    fire("onPointerMove", { clientX: 5_000 });
    expect(width()).toEqual({ width: 180 });
    fire("onPointerUp", {});
    fire("onPointerMove", { clientX: 0 });
    expect(width()).toEqual({ width: 180 });
  });

  it("o botão de fechar fecha", () => {
    const onClose = vi.fn();
    mount(editingOf(at(0, 0)), { onClose }).click("Fechar o painel Cálculo");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
