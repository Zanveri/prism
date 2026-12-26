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
import { sqlDialectOf } from "./sql-dialect";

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

// O leitor do `lang-sql` não começa um nome por `_` nem por número, e não aceita letra com acento nem `$`: para ele, `_prisma` é um sinal e a palavra `prisma`.
describe("a sugestão troca a palavra inteira, também a que o `lang-sql` não lê inteira (RN-SQL-026)", () => {
  const informix: Engine = 3;
  const mysql: Engine = 5;
  const sqlServer: Engine = 7;
  const sqlite: Engine = 4;
  const levels: CachedLevel[] = [
    { key: ["tree", "c1", "schemas"], nodes: ["public", "_interno", "ação"].map((name) => node("schema", name)) },
    { key: ["tree", "c1", "schema", "public", "objects", "tables"], nodes: ["_prisma_migrations", "tb_apontamento", "tb_mes_ordem", "ação_mensal", "v$session", "2024_vendas", "pedido"].map((name) => node("table", name)) },
    { key: ["tree", "c1", "schema", "_interno", "objects", "tables"], nodes: ["_fila", "lote"].map((name) => node("table", name)) },
    { key: ["tree", "c1", "schema", "ação", "objects", "tables"], nodes: [node("table", "etapa")] },
  ];
  const listFor = (text: string, engine: Engine = postgres, mode: "auto" | "always" = "auto") => {
    const dialect = sqlDialectOf(engine);
    return completionList(text, [sql({ dialect }), sqlCompletion({ dialect, engine, levels: () => levels, schemaCompletion: () => mode })]);
  };
  /** O texto depois de digitar `typed` e aceitar a sugestão `name`. */
  async function chosen(text: string, typed: string, name: string, engine?: Engine, mode?: "always"): Promise<string> {
    const list = listFor(text, engine, mode);
    await list.type(typed);
    list.choose(name);
    expect(list.accept()).toBe(true);
    return list.text();
  }

  it.each([
    ["_p", "_prisma_migrations", "_prisma_migrations"],
    ["_prisma", "_prisma_migrations", "_prisma_migrations"],
    ["_prisma_migrations", "_prisma_migrations", "_prisma_migrations"],
    ["_apont", "tb_apontamento", "tb_apontamento"],
    ["ação", "ação_mensal", '"ação_mensal"'],
    ["açã", "ação", '"ação"'],
    ["v$ses", "v$session", "v$session"],
    ["2024_v", "2024_vendas", '"2024_vendas"'],
    ["_int", "_interno", "_interno"],
  ])("`%s` e a sugestão `%s` escrevem %s", async (typed, name, written) => {
    expect(await chosen("select * from |", typed, name)).toBe(`select * from ${written}`);
    expect(await chosen("select |", typed, name)).toBe(`select ${written}`);
    expect(await chosen("|", typed, name)).toBe(written);
  });

  it.each([
    [postgres, "_prisma_migrations", '"ação_mensal"'],
    [db2, '"_prisma_migrations"', '"ação_mensal"'],
    [informix, "_prisma_migrations", '"ação_mensal"'],
    [mysql, "_prisma_migrations", "`ação_mensal`"],
    [sqlServer, "_prisma_migrations", '"ação_mensal"'],
  ])("no banco %s, com as aspas de cada um", async (engine, underscored, accented) => {
    expect(await chosen("select * from |", "_pri", "_prisma_migrations", engine)).toBe(`select * from ${underscored}`);
    expect(await chosen("select * from |", "aç", "ação_mensal", engine)).toBe(`select * from ${accented}`);
  });

  it.each([
    [postgres, '"', '"'],
    [db2, '"', '"'],
    [mysql, "`", "`"],
    [sqlServer, "[", "]"],
  ])("no banco %s, com %s já aberta, o nome inteiro entra entre elas", async (engine, opening, closing) => {
    for (const [typed, name] of [["_pri", "_prisma_migrations"], ["_apont", "tb_apontamento"], ["açã", "ação_mensal"], ["v$s", "v$session"]]) {
      expect(await chosen("select * from |", opening + typed, opening + name + closing, engine)).toBe(`select * from ${opening}${name}${closing}`);
    }
  });

  it("depois do ponto, só os nomes do esquema, também quando é o nome dele que o `lang-sql` não lê inteiro", async () => {
    expect(await chosen("select * from |", "public._pri", "_prisma_migrations")).toBe("select * from public._prisma_migrations");
    expect(await chosen("select * from public.|", "_apont", "tb_apontamento")).toBe("select * from public.tb_apontamento");
    expect(await chosen("select * from |", "_interno.lo", "lote")).toBe("select * from _interno.lote");
    expect(await chosen("select * from |", "_interno._f", "_fila")).toBe("select * from _interno._fila");
    expect(await chosen('select * from "_interno".|', "_f", "_fila")).toBe('select * from "_interno"._fila');
    expect(await chosen("select * from |", "ação.et", "etapa")).toBe("select * from ação.etapa");
    expect(await chosen("select * from |", "_interno.lo", "lote", mysql)).toBe("select * from _interno.lote");

    const list = listFor("select * from |");
    await list.type("_interno.");
    expect(list.names()).toEqual(["_fila", "lote"]);
  });

  it("com o esquema sempre na frente, ele entra uma vez, no lugar da palavra", async () => {
    expect(await chosen("select * from |", "_pri", "_prisma_migrations", postgres, "always")).toBe("select * from public._prisma_migrations");
  });

  it("o cifrão no meio do nome não começa uma variável do SQLite, e a variável com `@` não é nome", async () => {
    expect(await chosen("select * from |", "v$ses", "v$session", sqlite)).toBe("select * from v$session");

    const list = listFor("select |", sqlServer);
    await list.type("@_pri");
    expect(list.names()).toEqual([]);
  });

  it("no meio da palavra, troca o que está antes do cursor, como em qualquer outra", async () => {
    expect(await chosen("select * from |ido", "ped", "pedido")).toBe("select * from pedidoido");
    expect(await chosen("select * from |sma", "_pri", "_prisma_migrations")).toBe("select * from _prisma_migrationssma");
    expect(await chosen("select * from |ão", "aç", "ação_mensal")).toBe('select * from "ação_mensal"ão');
  });

  it("a palavra que é um tipo do banco também é trocada inteira, com Ctrl+Espaço", async () => {
    const list = completionList("select * from date|", editorWith(tree(["date_dim"])));
    await list.open();
    list.choose("date_dim");
    list.accept();
    expect(list.text()).toBe("select * from date_dim");
  });

  it("o apelido que começa por `_` ou tem acento é sugerido inteiro", async () => {
    expect(await chosen("select * from pedido _ped where |", "_p", "_ped")).toBe("select * from pedido _ped where _ped");
    expect(await chosen("select * from pedido peça where |", "peç", "peça")).toBe("select * from pedido peça where peça");
  });

  it("nenhuma palavra-chave entra no meio da palavra: `ação` não oferece `object`, nem `v$ses`, `session`", async () => {
    for (const [typed, names] of [["ação", ["ação", "ação_mensal"]], ["v$ses", ["v$session"]], ["ações", []]] as const) {
      const list = listFor("select * from |");
      await list.type(typed);
      expect(list.names(), typed).toEqual(names);
    }
  });

  it("dentro de um texto, de um comentário e num número, nada, como antes", async () => {
    for (const text of ["select '|", "select $$ |", "-- |", "/* |", "select 1 limit |"]) {
      const list = listFor(text);
      await list.type(text.endsWith("limit |") ? "2024" : "_pri");
      expect(list.names(), text).toEqual([]);
    }
  });

  it.each([postgres, db2, informix, sqlite, mysql, 6, sqlServer, 8, 9, 10, 11] as Engine[])("no banco %s, o nome de antes do ponto com sinal ou acento traz só o que é dele", async (engine) => {
    for (const [typed, names] of [["_interno.", ["_fila", "lote"]], ["ação.", ["etapa"]]] as const) {
      const list = listFor("select * from |", engine);
      await list.type(typed);
      expect(list.names().map((name) => name.replace(/["`[\]]/g, "")), typed).toEqual(names);
    }
  });

  it("depois do ponto de um esquema entre aspas, os apelidos do comando não entram", async () => {
    for (const engine of [postgres, db2]) {
      const list = listFor('select * from pedido _fim join "_interno".|', engine);
      await list.type("_f");
      expect(list.names().map((name) => name.replaceAll('"', ""))).toEqual(["_fila"]);
    }
  });

  it("a palavra inteira segue filtrando a lista aberta, sem perguntar de novo", async () => {
    const read = vi.fn(() => levels);
    const list = completionList("select * from |", [sql({ dialect: PostgreSQL }), sqlCompletion({ dialect: PostgreSQL, engine: postgres, levels: read })]);

    await list.type("_prisma");
    expect(list.names()).toEqual(["_prisma_migrations"]);
    expect(read).toHaveBeenCalledTimes(1);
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
