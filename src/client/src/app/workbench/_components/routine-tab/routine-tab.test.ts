import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError } from "@/lib/api/prism-api";

import type { Routine } from "../../_lib/database-sessions.schema";
import type { RoutineTab } from "../../_lib/workbench-model";

// A aba de uma rotina (RN-ROTINA-005 a 007), com os ganchos do React, a consulta e os avisos simulados (o vitest deste projeto não tem DOM): o que ela mostra em cada
// estado e o que cada botão faz. O editor é de mentira aqui; o de verdade tem o teste dele (`routine-code.test.ts`).
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  return {
    ...createHookRuntime(),
    query: { data: undefined as unknown, error: null as unknown, isError: false, isFetching: false },
    options: vi.fn(),
    refreshRoutine: vi.fn(),
    toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
  };
});
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: (options: unknown) => {
    rt.options(options);
    return rt.query;
  },
  useQueryClient: () => ({}),
}));
vi.mock("@/components/ui/toast", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui/toast")>()), useToast: () => rt.toast }));
vi.mock("../../_lib/table-structure.service", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../_lib/table-structure.service")>()), refreshRoutine: rt.refreshRoutine }));
vi.mock("./routine-code", async () => {
  const { createElement: element } = await import("react");
  return { RoutineCode: ({ text, engine, label }: { text: string; engine: number; label: string }) => element("pre", { "data-engine": engine, "aria-label": label }, text) };
});

import { clickLabeled, elementsOf } from "@/lib/testing/react-tree";

import { tabEntries } from "../../_lib/tab-focus";
import { DisconnectedView } from "../table-tab/disconnected-view";
import { RoutineCode } from "./routine-code";
import { RoutineBody, RoutineParameters, RoutineTabPanel, type RoutineBodyProps } from "./routine-tab";

const code = "CREATE FUNCTION loja.calcula(a integer) RETURNS integer\n  AS $$ select a $$";
const routine: Routine = {
  name: "calcula",
  kind: "function",
  identifier: "16402",
  signature: "(integer, text)",
  language: "sql",
  returns: "numeric(12,2)",
  comment: "Soma os itens do pedido",
  definition: code,
  definitionMissing: null,
  definitionNote: null,
  parameters: [
    { position: 1, name: "a", type: "integer", mode: "in", defaultValue: null },
    { position: 2, name: null, type: "text", mode: "variadic", defaultValue: "'x'" },
    { position: 1, name: "total", type: "numeric(12,2)", mode: "return", defaultValue: null },
  ],
};

const body = (overrides: Partial<Routine> = {}, props: Partial<RoutineBodyProps> = {}) => createElement<RoutineBodyProps>(RoutineBody, { routine: { ...routine, ...overrides }, engine: 1, fetching: false, onRefresh: vi.fn(), onCopy: vi.fn(), onOpenQuery: vi.fn(), ...props });
const draw = (node: ReactNode) => rt.render(() => renderToStaticMarkup(node));

beforeEach(() => {
  vi.clearAllMocks();
  rt.query = { data: routine, error: null, isError: false, isFetching: false };
  rt.refreshRoutine.mockResolvedValue({ sessionReopened: false });
});
afterEach(() => rt.unmount());

describe("RoutineBody: o que a aba conta da rotina (RN-ROTINA-006)", () => {
  it("a linguagem, o retorno, a descrição e o código no editor do banco dela, com o nome para o leitor de tela", () => {
    const markup = draw(body());

    expect(markup).toMatch(/<dt[^>]*>Linguagem<\/dt><dd[^>]*>sql<\/dd>/);
    expect(markup).toMatch(/<dt[^>]*>Retorno<\/dt><dd[^>]*>numeric\(12,2\)<\/dd>/);
    expect(markup).toContain("Soma os itens do pedido");
    expect(markup).toContain('data-engine="1" aria-label="Código de calcula"');
    expect(markup).toContain("select a $$</pre>");
  });

  it("sem linguagem, retorno e descrição, nada disso aparece vazio", () => {
    const markup = draw(body({ language: null, returns: null, comment: null }));

    for (const label of ["Linguagem", "Retorno", "<dt"]) expect(markup).not.toContain(label);
  });

  it.each([
    ["external", "programa externo"],
    ["encrypted", "cifrado"],
    ["noPermission", "não ter permissão"],
    ["notStored", "não guarda o código"],
  ] as const)("sem código (%s), o motivo no lugar do editor, e nada a copiar nem a abrir (RN-ROTINA-004)", (definitionMissing, text) => {
    const markup = draw(body({ definition: null, definitionMissing }));

    expect(markup).toContain(text);
    expect(markup).not.toContain("<pre");
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Copiar código</);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Abrir numa aba de consulta</);
    expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*><svg/);
  });

  it("o código montado a partir do corpo diz que foi montado e, onde o banco não conta os padrões, isso também (RN-ROTINA-002)", () => {
    expect(draw(body())).not.toContain("O Prism montou");
    expect(draw(body({ definitionNote: "assembled" }))).toContain("O Prism montou o comando de criação");
    expect(draw(body({ definitionNote: "assembledWithoutDefaults" }))).toContain("não informa o valor padrão");
  });
});

describe("a rotina que mudou no banco (RN-ROTINA-007)", () => {
  it("com outra assinatura, a aba avisa: o cabeçalho é o de quando ela abriu; com a mesma, ou sem assinatura, não", () => {
    expect(draw(body({}, { openedSignature: "(integer)" }))).toMatch(/<p role="status"[^>]*>A rotina mudou no banco depois que esta aba abriu\. Agora ela é \(integer, text\)\.<\/p>/);
    for (const openedSignature of ["(integer, text)", null]) expect(draw(body({}, { openedSignature }))).not.toContain("mudou no banco");
    expect(draw(body({ signature: null }, { openedSignature: "(integer)" }))).not.toContain("mudou no banco");
  });
});

describe("RoutineParameters (RN-ROTINA-003 e 006)", () => {
  const table = (parameters: Routine["parameters"]) => draw(createElement(RoutineParameters, { parameters }));

  it("nome, tipo, direção por extenso e padrão, numa tabela com nome; sem nome, diz que não tem", () => {
    const markup = table(routine.parameters);

    expect(markup).toMatch(/<table aria-labelledby="[^"]+"/);
    for (const text of [">Nome<", ">Tipo<", ">Direção<", ">Padrão<", ">entrada<", ">vários valores<", ">retorno<", ">sem nome<", "&#x27;x&#x27;"]) expect(markup).toContain(text);
    expect(markup.match(/<tr/g)).toHaveLength(4);
  });

  it("a coluna Padrão só existe quando o banco diz o padrão de algum", () => {
    expect(table([{ position: 1, name: "a", type: "integer", mode: "in", defaultValue: null }])).not.toContain(">Padrão<");
  });

  it("sem parâmetro nenhum, a tabela não aparece", () => {
    expect(table([])).toBe("");
  });

  it("a coluna do retorno e o parâmetro de mesma posição não repetem a chave", () => {
    const rows = elementsOf(rt.render(() => RoutineParameters({ parameters: routine.parameters }))).filter((element) => element.type === "tr" && element.key !== null);

    expect(new Set(rows.map((row) => row.key)).size).toBe(3);
  });
});

describe("RoutineTabPanel", () => {
  const tab: RoutineTab = { id: "r1", title: "loja.calcula", connectionId: "c-1", database: "vendas", sessionId: null, sql: "", routineTarget: { schema: "loja", name: "calcula", kind: "function", identifier: "16402", signature: "(integer, text)" } };
  const connection = { id: "c-1", name: "ERP", engine: 1, database: "erp" } as unknown as ComponentProps<typeof RoutineTabPanel>["connection"];
  const panelOf = (RoutineTabPanel as unknown as { type: (props: ComponentProps<typeof RoutineTabPanel>) => ReactNode }).type;
  const onOpenQuery = vi.fn();
  const props = (extra: Partial<ComponentProps<typeof RoutineTabPanel>> = {}): ComponentProps<typeof RoutineTabPanel> => ({ tab, routineTarget: tab.routineTarget, connection, environment: { name: "PRD", color: null, folder: null }, visible: true, disconnected: false, onOpenQuery, ...extra });

  /** Desenha o painel e, dentro dele, a vista da rotina (a mini-runtime não desce aos filhos). */
  function view(extra: Partial<ComponentProps<typeof RoutineTabPanel>> = {}): ReactNode {
    const found = elementsOf(rt.render(() => panelOf(props(extra)))).find((element) => typeof element.type === "function" && (element.type as { name: string }).name === "RoutineView");
    if (found === undefined) throw new Error("A aba não mostra a vista da rotina.");
    rt.unmount();
    return rt.render(() => (found.type as (props: unknown) => ReactNode)(found.props));
  }

  const bodyProps = (node: ReactNode) => elementsOf(node).find((element) => element.type === RoutineBody)!.props as unknown as RoutineBodyProps;

  it("o cabeçalho diz o banco, o nome com a assinatura, o tipo, a conexão com o esquema e o ambiente", () => {
    const markup = draw(createElement(RoutineTabPanel, props()));

    expect(markup).toMatch(/<h2[^>]*>calcula<span[^>]*> \(integer, text\)<\/span><\/h2>/);
    for (const text of [">função<", ">ERP / vendas / loja<", ">PRD<"]) expect(markup).toContain(text);
  });

  it("pede a rotina com a aba à vista, na conexão e no banco dela; escondida, não fala com o banco", () => {
    view();
    expect(rt.options.mock.lastCall?.[0]).toMatchObject({ enabled: true, queryKey: ["table-structure", "c-1", { database: "vendas" }, "loja", { routine: { name: "calcula", kind: "function", identifier: "16402" } }] });

    view({ visible: false });
    expect(rt.options.mock.lastCall?.[0]).toMatchObject({ enabled: false });
  });

  it("carregando, diz que carrega; com erro, a mensagem do banco e o Tentar de novo, que refaz", () => {
    rt.query = { data: undefined, error: null, isError: false, isFetching: true };
    expect(elementsOf(view()).find((element) => element.props.role === "status")?.props.children).toBe("Carregando…");

    rt.query = { data: routine, error: new ApiRequestError({ status: 404, code: "ROUTINE_NOT_FOUND", title: "Rotina não encontrada.", detail: null, errors: null, extensions: {} }), isError: true, isFetching: false };
    const failed = view();
    expect(elementsOf(failed).some((element) => element.props.children === "Rotina não encontrada.")).toBe(true);
    expect(elementsOf(failed).some((element) => element.type === RoutineBody)).toBe(false);

    clickLabeled(failed, "Tentar de novo");
    expect(rt.refreshRoutine).toHaveBeenCalledExactlyOnceWith(expect.anything(), "c-1", tab.routineTarget, "vendas");
  });

  it("o Atualizar avisa quando a sessão teve de ser reaberta (RN-AVISO-003)", async () => {
    rt.refreshRoutine.mockResolvedValue({ sessionReopened: true });

    bodyProps(view()).onRefresh();
    await vi.waitFor(() => expect(rt.toast.warning).toHaveBeenCalledOnce());
  });

  it("copiar leva o código inteiro e avisa; a recusa também avisa", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("negado"));
    vi.stubGlobal("navigator", { platform: "Linux x86_64", clipboard: { writeText } });
    const { onCopy } = bodyProps(view());

    onCopy(code);
    await vi.waitFor(() => expect(rt.toast.success).toHaveBeenCalledExactlyOnceWith("Código copiado."));
    expect(writeText).toHaveBeenCalledWith(code);

    onCopy(code);
    await vi.waitFor(() => expect(rt.toast.error).toHaveBeenCalledOnce());
    vi.unstubAllGlobals();
  });

  it("abrir numa aba de consulta leva o código à mesma conexão e ao mesmo banco (RN-ROTINA-007)", () => {
    bodyProps(view()).onOpenQuery(code);

    expect(onOpenQuery).toHaveBeenCalledExactlyOnceWith("c-1", code, "vendas");
  });

  it("os botões do corpo chamam cada um a sua ação, com o código", () => {
    const actions = { onCopy: vi.fn(), onOpenQuery: vi.fn(), onRefresh: vi.fn() };
    const tree = rt.render(() => RoutineBody({ routine, engine: 1, fetching: false, ...actions }));

    clickLabeled(tree, "Copiar código");
    clickLabeled(tree, "Abrir numa aba de consulta");
    expect(actions.onCopy).toHaveBeenCalledExactlyOnceWith(code);
    expect(actions.onOpenQuery).toHaveBeenCalledExactlyOnceWith(code);
    expect(elementsOf(tree).find((element) => element.type === RoutineCode)?.props).toMatchObject({ text: code, engine: 1, language: "sql" });
  });

  it("desconectada, a aba espera o clique, e não pede nada", () => {
    const found = elementsOf(rt.render(() => panelOf(props({ disconnected: true }))));

    expect(found.find((element) => element.type === DisconnectedView)?.props).toMatchObject({ connectionId: "c-1", database: "vendas" });
    expect(rt.options).not.toHaveBeenCalled();
  });

  it("a entrada da aba é o painel (RN-ABAS-019), e o Ctrl+F de qualquer ponto dela abre a busca do código (RN-ROTINA-006)", () => {
    const found = elementsOf(rt.render(() => panelOf(props())));
    const panel = { focus: vi.fn() };
    const openFind = vi.fn();
    const group = found.find((element) => element.type === "div" && element.props.tabIndex === -1)!;
    (group.props.ref as { current: unknown }).current = panel;
    expect(tabEntries.focus("r1")).toBe(true);
    expect(panel.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });

    const onKeyDown = found[0].props.onKeyDown as (event: unknown) => void;
    const press = (event: object) => {
      const key = { key: "f", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false, preventDefault: vi.fn(), ...event };
      onKeyDown(key);
      return key.preventDefault;
    };
    // Sem o editor (a rotina sem código), a tecla segue o caminho dela.
    expect(press({})).not.toHaveBeenCalled();

    const inner = found.find((element) => element.props.codeRef !== undefined)!;
    (inner.props.codeRef as { current: unknown }).current = { openFind };
    expect(press({})).toHaveBeenCalledOnce();
    expect(openFind).toHaveBeenCalledOnce();
    for (const other of [{ ctrlKey: false }, { shiftKey: true }, { defaultPrevented: true }, { key: "g" }]) press(other);
    expect(openFind).toHaveBeenCalledOnce();
  });
});
