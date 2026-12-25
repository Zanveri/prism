import { closeBrackets, type CompletionSource } from "@codemirror/autocomplete";
import { PostgreSQL, sql } from "@codemirror/lang-sql";
import type { Extension } from "@codemirror/state";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/ui";
import { completionList } from "@/lib/testing/completion-list";

import { filterCompletion } from "./filter-completion";
import { containingNames, matchName } from "./name-completion";
import type { NavKind, NavNode } from "./navigator-model";
import { fold, type CachedLevel } from "./navigator-search";
import { sqlCompletion } from "./sql-completion";

// Os relógios da biblioteca (ela espera um pouco depois da tecla) andam com o teste, e a data parada deixa a árvore sintática sair inteira (`freezeParseBudget`).
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterAll(() => {
  vi.useRealTimers();
});

const postgres: Engine = 1;
const db2: Engine = 2;

const node = (kind: NavKind, label: string, detail?: string): NavNode => ({ key: `${kind}:${label}`, kind, label, depth: 0, hasChildren: kind === "table", ...(detail === undefined ? {} : { detail }) });

/** Uma árvore com o esquema `public`, as tabelas pedidas e as colunas da primeira. */
function tree(tables: string[], { columns = [], views = [], schemas = [] }: { columns?: string[]; views?: string[]; schemas?: string[] } = {}): CachedLevel[] {
  return [
    { key: ["tree", "c1", "schemas"], nodes: [node("schema", "public"), ...schemas.map((name) => node("schema", name))] },
    { key: ["tree", "c1", "schema", "public", "objects", "tables"], nodes: tables.map((name) => node("table", name)) },
    { key: ["tree", "c1", "schema", "public", "objects", "views"], nodes: views.map((name) => node("view", name)) },
    { key: ["tree", "c1", "schema", "public", "table", tables[0], "columns"], nodes: columns.map((name) => node("column", name, "text")) },
  ];
}

const editorWith = (levels: CachedLevel[], engine: Engine = postgres): Extension => [sql({ dialect: PostgreSQL }), sqlCompletion({ dialect: PostgreSQL, engine, levels: () => levels })];

/** O que a lista do editor mostra depois de digitar `typed` no texto (o cursor onde está o `|`), na ordem dela. */
async function offered(text: string, typed: string, levels: CachedLevel[]): Promise<string[]> {
  const list = completionList(text, editorWith(levels));
  await list.type(typed);
  return list.names();
}

describe("matchName: onde o digitado aparece no nome, e em que grupo (RN-SQL-026)", () => {
  const groupOf = (name: string, typed: string) => matchName(name, fold(typed))?.group ?? null;

  it("igual, começo, começo de uma palavra do nome, no meio, ou em lugar nenhum", () => {
    expect(groupOf("cliente", "cliente")).toBe("equal");
    expect(groupOf("cliente_endereco", "cliente")).toBe("start");
    expect(groupOf("tb_cliente", "cliente")).toBe("word");
    expect(groupOf("subcliente", "cliente")).toBe("inside");
    expect(groupOf("pedido", "cliente")).toBeNull();
  });

  it("a palavra do nome começa depois de um sinal (`_`, espaço, hífen) ou numa maiúscula", () => {
    for (const name of ["tb_cliente", "tb cliente", "tb-cliente", "TB_CLIENTE", "TbCliente", "tbCliente", "tb2Cliente", "IDCliente"]) expect(groupOf(name, "cliente"), name).toBe("word");
    // Tudo em maiúsculas, cada letra é maiúscula e nenhuma começa palavra.
    expect(groupOf("TBCLIENTE", "cliente")).toBe("inside");
  });

  it("vale a palavra, mesmo com o digitado aparecendo antes no meio de outra, e o trecho é o dela", () => {
    expect(matchName("subcliente_cliente", "cliente")).toEqual({ group: "word", range: [11, 18] });
    expect(matchName("subcliente", "cliente")).toEqual({ group: "inside", range: [3, 10] });
  });

  it("sem diferença de maiúsculas nem de acentos, dos dois lados, com o trecho nas posições do nome", () => {
    expect(matchName("TB_PRODUÇÃO", fold("producao"))).toEqual({ group: "word", range: [3, 11] });
    expect(matchName("tb_producao", fold("PRODUÇÃO"))).toEqual({ group: "word", range: [3, 11] });
    expect(groupOf("Produção", "producao")).toBe("equal");
  });

  it("com um caractere só, vale só o começo", () => {
    expect(groupOf("cliente", "c")).toBe("start");
    expect(groupOf("tb_cliente", "c")).toBeNull();
    expect(groupOf("tb_ação", "ç")).toBeNull();
  });
});

describe("o completar do editor acha o nome pelo meio (RN-SQL-026)", () => {
  it("`apont` acha `tb_apontamento`", async () => {
    expect(await offered("select * from |", "apont", tree(["tb_apontamento", "tb_cliente"]))).toEqual(["tb_apontamento"]);
  });

  it("a ordem: igual, começa por ele, uma palavra começa por ele, contém; dentro de cada grupo, a do alfabeto", async () => {
    const tables = ["xaponta", "tb_apont", "apont_b", "b_apontamento", "APONT", "aponta", "TbApontar", "subapont"];

    expect(await offered("select * from |", "apont", tree(tables))).toEqual(["APONT", "apont_b", "aponta", "b_apontamento", "tb_apont", "TbApontar", "subapont", "xaponta"]);
  });

  it("com um caractere só, a lista traz só os que começam por ele; com o segundo, os outros entram", async () => {
    const list = completionList("select * from |", editorWith(tree(["pedido", "tb_pedido", "v_pe"])));

    await list.type("p");
    expect(list.names()).toContain("pedido");
    expect(list.names()).not.toContain("tb_pedido");
    await list.type("e");
    expect(list.names()[0]).toBe("pedido");
    expect(list.names().slice(-2)).toEqual(["tb_pedido", "v_pe"]);
    await list.type("d");
    expect(list.names()).toEqual(["pedido", "tb_pedido"]);
  });

  it("tabelas, visões, esquemas e colunas; as palavras-chave e os apelidos seguem só pelo começo", async () => {
    const levels = tree(["pedido"], { columns: ["id", "data_entrega", "total"], views: ["v_entregas"], schemas: ["area_entrega"] });

    expect(await offered("select * from |", "entre", levels)).toEqual(["area_entrega", "v_entregas"]);
    expect(await offered("select pedido.| from pedido", "entre", levels)).toEqual(["data_entrega"]);
    // `select` e `selected` não aparecem por `lect`; o apelido `xpto` não aparece por `pto`.
    expect(await offered("select |", "lect", levels)).toEqual([]);
    expect(await offered("select * from pedido xpto where |", "pto", levels)).toEqual([]);
  });

  it("as palavras-chave que começam pelo digitado vêm antes dos nomes que só o contêm", async () => {
    const names = await offered("select |", "sele", tree(["tb_selecao", "selecao"]));

    expect(names[0]).toBe("selecao");
    expect(names).toContain("select");
    expect(names.at(-1)).toBe("tb_selecao");
  });

  it("aceitar troca o digitado pelo nome inteiro, com as aspas que ele pede", async () => {
    const accepted = async (typed: string, name: string, table: string, engine: Engine = postgres) => {
      const list = completionList("select * from |", editorWith(tree([table]), engine));
      await list.type(typed);
      list.choose(name);
      expect(list.accept()).toBe(true);
      return list.text();
    };

    expect(await accepted("apont", "tb_apontamento", "tb_apontamento")).toBe("select * from tb_apontamento");
    expect(await accepted("apont", "TbApontamento", "TbApontamento")).toBe('select * from "TbApontamento"');
    expect(await accepted("apont", "TB_APONTAMENTO", "TB_APONTAMENTO", db2)).toBe("select * from TB_APONTAMENTO");
    expect(await accepted("producao", "tb_produção", "tb_produção")).toBe('select * from "tb_produção"');
  });

  it("com as aspas já abertas, também com a que a tela fechou sozinha, o nome entra inteiro entre elas", async () => {
    const levels = tree(["Tb Apontamento", "outra"]);
    const open = completionList('select * from "|', editorWith(levels));
    await open.type("apon");
    expect(open.names()).toEqual(['"Tb Apontamento"']);

    const closed = completionList('select * from "|"', [closeBrackets(), editorWith(levels)]);
    await closed.type("apon");
    expect(closed.names()).toEqual(['"Tb Apontamento"']);
    closed.choose('"Tb Apontamento"');
    closed.accept();
    expect(closed.text()).toBe('select * from "Tb Apontamento"');
  });

  it("a sugestão escolhida com a seta continua escolhida quando a pessoa segue digitando", async () => {
    const list = completionList("select * from |", editorWith(tree(["tb_apontamento", "tb_apontador", "tb_aponte"])));
    await list.type("apont");
    list.choose("tb_apontamento");
    await list.type("a");

    expect(list.names()).toEqual(["tb_apontador", "tb_apontamento"]);
    expect(list.chosen()).toBe("tb_apontamento");
  });

  it("o trecho que casou é o que a lista destaca", () => {
    const options = [{ label: "tb_apontamento", raw: "tb_apontamento" }, { label: "apontar", raw: "apontar" }];
    const source: CompletionSource = () => ({ from: 0, options });
    const result = containingNames(source)({ pos: 5, state: { sliceDoc: () => "apont" } } as never) as Exclude<Awaited<ReturnType<CompletionSource>>, null>;

    // O que já começa pelo digitado vai como veio, e a biblioteca destaca o começo.
    expect(result.options[1]).toBe(options[1]);
    expect(result.options[0].displayLabel).toBe("tb_apontamento");
    expect(result.getMatch?.(result.options[0])).toEqual([3, 8]);
  });
});

describe("a lista já aberta se refaz sem perguntar de novo a quem deu os nomes", () => {
  it("uma palavra inteira digitada pergunta uma vez à fonte, e apagar também não pergunta", async () => {
    const levels = tree(["pedido", "tb_pedido"]);
    const read = vi.fn(() => levels);
    const list = completionList("select * from |", [sql({ dialect: PostgreSQL }), sqlCompletion({ dialect: PostgreSQL, engine: postgres, levels: read })]);

    await list.type("pedido");
    expect(list.names()).toEqual(["pedido", "tb_pedido"]);
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("o campo de filtro acha a coluna pelo meio (RN-SQL-026 e RN-TABELA-011)", () => {
  const field = (names: string[]) => [sql({ dialect: PostgreSQL }), filterCompletion({ columns: () => names.map((name) => ({ name, type: "text" })), engine: () => postgres, activateOnTyping: true })];

  it("as que começam, depois as palavras do filtro, e por fim as que só contêm (a mesma caixa antes, como já era)", async () => {
    const list = completionList("|", field(["id_ordem", "ordem", "dt_Ordem"]));
    await list.type("or");

    expect(list.names()).toEqual(["ordem", "OR", "ORDER BY", "id_ordem", "dt_Ordem"]);
    list.choose("dt_Ordem");
    list.accept();
    expect(list.text()).toBe('"dt_Ordem"');
  });

  it("com as aspas abertas também", async () => {
    const list = completionList('"|', field(["dt_Ordem", "total"]));
    await list.type("ord");

    expect(list.names()).toEqual(['"dt_Ordem"']);
  });
});
