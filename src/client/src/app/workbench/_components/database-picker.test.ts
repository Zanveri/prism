import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { elementsOf } from "@/lib/testing/react-tree";

import { databaseValue, filterDatabaseOptions, type DatabaseChoices } from "../_lib/tab-database";
import { workbenchCopy } from "../_lib/workbench.copy";
import { DatabaseListView, DatabasePickerView } from "./database-picker";

const copy = workbenchCopy.editor.database;

const choices: DatabaseChoices = {
  options: [
    { value: databaseValue(undefined), label: copy.defaultName("mes") },
    { value: databaseValue("vendas"), label: "vendas" },
    { value: databaseValue("producao_db"), label: "produção_db" },
  ],
  value: databaseValue(undefined),
  locked: false,
};

function view(over: Partial<ComponentProps<typeof DatabasePickerView>> = {}) {
  const props: ComponentProps<typeof DatabasePickerView> = { id: "banco", choices, loading: false, busy: false, open: false, panelId: "banco-lista", onToggle: vi.fn(), ...over };
  const found = elementsOf(DatabasePickerView(props));
  const button = found.find((element) => element.type === "button")!.props as Record<string, unknown>;
  const texts = found.flatMap((element) => (typeof element.props.children === "string" ? [element.props.children] : []));
  return { props, found, button, texts };
}

describe("DatabasePickerView: o banco da aba de consulta na barra do editor (RN-ARVORE-007)", () => {
  it("mostra o banco em que a aba roda, com rótulo ligado ao botão, e alterna a lista ao clicar", () => {
    const { button, found, props, texts } = view();
    const label = found.find((element) => element.type === "label");

    expect(button).toMatchObject({ id: "banco", disabled: false, "aria-haspopup": "dialog", "aria-expanded": false });
    expect(label?.props).toMatchObject({ htmlFor: "banco", children: copy.label });
    expect(texts).toContain(copy.defaultName("mes"));

    (button.onClick as () => void)();
    expect(props.onToggle).toHaveBeenCalledOnce();
  });

  it("enquanto carrega os bancos do servidor, a barra anuncia o carregamento", () => {
    expect(view({ loading: true }).texts).toContain(copy.loading);
    expect(view().texts).not.toContain(copy.loading);
  });

  it("no Db2 o botão fica desabilitado, com o motivo à vista e ligado ao controle", () => {
    const { button, found, texts } = view({ choices: { ...choices, options: choices.options.slice(0, 1), locked: true } });
    const reason = found.find((element) => element.props.children === copy.locked);

    expect(button.disabled).toBe(true);
    expect(texts).toContain(copy.locked);
    expect(button["aria-describedby"]).toBe(reason?.props.id);
  });

  it("com comando em andamento o botão espera: a resposta dele é do banco de agora", () => {
    expect(view({ busy: true }).button.disabled).toBe(true);
  });
});

describe("DatabaseListView e filtro de bancos", () => {
  it("filtra bancos sem diferenciar acento nem maiúsculas", () => {
    expect(filterDatabaseOptions(choices.options, "").map((o) => o.label)).toEqual([copy.defaultName("mes"), "vendas", "produção_db"]);
    expect(filterDatabaseOptions(choices.options, "PRODUCAO").map((o) => o.label)).toEqual(["produção_db"]);
    expect(filterDatabaseOptions(choices.options, "inexistente")).toEqual([]);
  });

  it("exibe o campo de busca, marca o banco atual e entrega a opção clicada", () => {
    const onChoose = vi.fn();
    const onQuery = vi.fn();
    const found = elementsOf(
      DatabaseListView({
        id: "db-panel",
        query: "",
        options: choices.options,
        active: 1,
        current: choices.value,
        loading: false,
        busy: false,
        onQuery,
        onKeyDown: vi.fn(),
        onActive: vi.fn(),
        onChoose,
      }),
    );

    const search = found.find((el) => el.type === "input")!;
    expect(search.props).toMatchObject({ role: "combobox", placeholder: copy.searchPlaceholder });

    const options = found.filter((el) => el.props.role === "option");
    expect(options).toHaveLength(3);
    expect(options[0].props["aria-selected"]).toBe(true);
    expect(options[1].props["aria-selected"]).toBe(false);

    (options[1].props.onClick as () => void)();
    expect(onChoose).toHaveBeenCalledWith(choices.options[1]);
  });

  it("mostra a mensagem de nenhum banco encontrado quando a busca não combina", () => {
    const found = elementsOf(
      DatabaseListView({
        id: "db-panel",
        query: "xyz",
        options: [],
        active: -1,
        current: choices.value,
        loading: false,
        busy: false,
        onQuery: vi.fn(),
        onKeyDown: vi.fn(),
        onActive: vi.fn(),
        onChoose: vi.fn(),
      }),
    );

    const texts = found.flatMap((el) => (typeof el.props.children === "string" ? [el.props.children] : []));
    expect(texts).toContain(copy.noMatch("xyz"));
  });
});
