import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui/engine-tag";
import { ApiRequestError } from "@/lib/api/prism-api";

import type { Column, ForeignKey, TableIndex } from "./database-sessions.schema";
import { approximateDdl, ddlState, type DefinitionQuery } from "./table-ddl";
import { workbenchCopy } from "./workbench.copy";

const warning = `-- ${workbenchCopy.tableTab.structure.ddl.warning}`;

const column = (name: string, position: number, over: Partial<Column> = {}): Column => ({ name, type: "bigint", isNullable: false, isPrimaryKey: false, position, ...over });
const fk = (name: string, columns: string[], referencedTable: string, referencedColumns: string[], referencedSchema = "producao"): ForeignKey => ({ name, columns, referencedSchema, referencedTable, referencedColumns });
const index = (name: string, columns: string[], isUnique = false): TableIndex => ({ name, columns, isUnique });

const apontamento = {
  engine: 1 as const,
  kind: "table" as const,
  schema: "producao",
  name: "apontamento",
  columns: [column("id", 1, { isPrimaryKey: true }), column("ordem_id", 2), column("quantidade", 3, { type: "numeric(12,3)", isNullable: true }), column("observacao", 4, { type: "character varying(80)", isNullable: true })],
  foreignKeys: [fk("fk_apontamento_ordem", ["ordem_id"], "ordem_producao", ["id"])],
  indexes: [index("pk_apontamento", ["id"], true), index("ix_apontamento_ordem", ["ordem_id"])],
};

describe("approximateDdl: o DDL aproximado de uma tabela (RN-TABELA-008)", () => {
  it("o CREATE TABLE com as colunas, o nulo, a chave primária e as chaves estrangeiras, e os índices depois", () => {
    expect(approximateDdl(apontamento)).toBe(
      [
        warning,
        'CREATE TABLE "producao"."apontamento" (',
        '  "id" bigint NOT NULL,',
        '  "ordem_id" bigint NOT NULL,',
        '  "quantidade" numeric(12,3),',
        '  "observacao" character varying(80),',
        '  PRIMARY KEY ("id"),',
        '  CONSTRAINT "fk_apontamento_ordem" FOREIGN KEY ("ordem_id") REFERENCES "producao"."ordem_producao" ("id")',
        ");",
        "",
        'CREATE INDEX "ix_apontamento_ordem" ON "producao"."apontamento" ("ordem_id");',
      ].join("\n"),
    );
  });

  it("a primeira linha é o aviso: a cópia não é tomada pelo DDL do banco", () => {
    expect(approximateDdl(apontamento)?.split("\n")[0]).toBe(warning);
    expect(warning).toContain("não é o DDL do banco");
  });

  it("as colunas saem na ordem da posição, qualquer que seja a ordem em que a API as devolveu", () => {
    const ddl = approximateDdl({ ...apontamento, columns: [...apontamento.columns].reverse() }) ?? "";

    expect(ddl.indexOf('"id" bigint')).toBeLessThan(ddl.indexOf('"ordem_id"'));
    expect(ddl.indexOf('"ordem_id"')).toBeLessThan(ddl.indexOf('"observacao"'));
  });

  it("a chave primária composta lista as colunas na ordem da posição", () => {
    const ddl = approximateDdl({ ...apontamento, columns: [column("b", 2, { isPrimaryKey: true }), column("a", 1, { isPrimaryKey: true }), column("c", 3)], foreignKeys: [], indexes: [] }) ?? "";

    expect(ddl).toContain('  PRIMARY KEY ("a", "b")');
  });

  it("sem chave primária, sem a cláusula; sem chaves estrangeiras e sem índices, só as colunas", () => {
    const ddl = approximateDdl({ ...apontamento, columns: [column("a", 1), column("b", 2, { isNullable: true })], foreignKeys: [], indexes: [] });

    expect(ddl).toBe([warning, 'CREATE TABLE "producao"."apontamento" (', '  "a" bigint NOT NULL,', '  "b" bigint', ");"].join("\n"));
  });

  it("o índice único das mesmas colunas da chave primária é o dela e não se repete; o outro único, sim, como UNIQUE", () => {
    const ddl = approximateDdl({ ...apontamento, indexes: [index("pk_apontamento", ["id"], true), index("uq_ordem", ["ordem_id"], true), index("ix_composto", ["id", "ordem_id"])] }) ?? "";

    expect(ddl).not.toContain("pk_apontamento");
    expect(ddl).toContain('CREATE UNIQUE INDEX "uq_ordem" ON "producao"."apontamento" ("ordem_id");');
    expect(ddl).toContain('CREATE INDEX "ix_composto" ON "producao"."apontamento" ("id", "ordem_id");');
  });

  it("um índice comum das colunas da chave primária não é o da chave: fica", () => {
    expect(approximateDdl({ ...apontamento, indexes: [index("ix_id", ["id"])] })).toContain('CREATE INDEX "ix_id"');
  });

  it("chave estrangeira composta: as colunas de cada lado, na ordem", () => {
    const ddl = approximateDdl({ ...apontamento, foreignKeys: [fk("fk_c", ["ordem_id", "id"], "agenda", ["ordem", "maquina"], "cadastro")] }) ?? "";

    expect(ddl).toContain('CONSTRAINT "fk_c" FOREIGN KEY ("ordem_id", "id") REFERENCES "cadastro"."agenda" ("ordem", "maquina")');
  });

  it("no Informix o nome da restrição vem depois da definição; no PostgreSQL e no Db2, antes", () => {
    const clause = (engine: 1 | 2 | 3) => (approximateDdl({ ...apontamento, engine })?.split("\n").find((line) => line.includes("FOREIGN KEY")) ?? "").trim();

    expect(clause(1)).toBe('CONSTRAINT "fk_apontamento_ordem" FOREIGN KEY ("ordem_id") REFERENCES "producao"."ordem_producao" ("id")');
    expect(clause(2)).toBe(clause(1));
    expect(clause(3)).toBe('FOREIGN KEY ("ordem_id") REFERENCES "producao"."ordem_producao" ("id") CONSTRAINT "fk_apontamento_ordem"');
  });

  it("os nomes hostis ficam inteiros entre aspas duplas, com a aspa dobrada: nada vira outro comando nem comentário", () => {
    const ddl =
      approximateDdl({
        engine: 1,
        kind: "table",
        schema: 'es"q',
        name: "t; DROP TABLE x; --",
        columns: [column('c"1', 1, { isPrimaryKey: true }), column("/* c */", 2, { isNullable: true })],
        foreignKeys: [fk('f"k', ['c"1'], "{ r }", ["a b"], 'o"utro')],
        indexes: [index("i;x", ["/* c */"])],
      }) ?? "";

    expect(ddl).toContain('CREATE TABLE "es""q"."t; DROP TABLE x; --" (');
    expect(ddl).toContain('"c""1" bigint NOT NULL');
    expect(ddl).toContain('"/* c */" bigint');
    expect(ddl).toContain('CONSTRAINT "f""k" FOREIGN KEY ("c""1") REFERENCES "o""utro"."{ r }" ("a b")');
    expect(ddl).toContain('CREATE INDEX "i;x" ON "es""q"."t; DROP TABLE x; --" ("/* c */");');
  });

  it("o tipo entra como o catálogo o escreve (o nome de um tipo do usuário já vem entre aspas dele)", () => {
    const ddl = approximateDdl({ ...apontamento, columns: [column("a", 1, { type: '"Meu Tipo"' }), column("b", 2, { type: "timestamp with time zone" }), column("c", 3, { type: "" })] }) ?? "";

    expect(ddl).toContain('"a" "Meu Tipo" NOT NULL');
    expect(ddl).toContain('"b" timestamp with time zone NOT NULL');
    expect(ddl).toContain('  "c" NOT NULL');
  });

  it("sem colunas não há o que montar", () => {
    expect(approximateDdl({ ...apontamento, columns: [] })).toBeNull();
  });

  it("um índice sem colunas (a API não o descreveu) não vira comando", () => {
    expect(approximateDdl({ ...apontamento, indexes: [index("vazio", [])] })).not.toContain("vazio");
  });

  it("no Informix, o índice das colunas ocultas da replicação (ERKEY, REPLCHECK) não vira comando: a tabela do texto não as tem (RN-EDIT-025)", () => {
    const ddl = approximateDdl({ ...apontamento, engine: 3, indexes: [index("ix_ordem", ["ordem_id"]), index("ifx_erkey_100", ["ifx_erkey_1", "ifx_erkey_2", "ifx_erkey_3"], true)] }) ?? "";

    expect(ddl).toContain('CREATE INDEX "ix_ordem" ON "producao"."apontamento" ("ordem_id");');
    expect(ddl).not.toContain("ifx_erkey");
  });

  it("inclui valores padrão (DEFAULT) e restrições CHECK (com nome depois da definição no Informix e antes no PostgreSQL/Db2)", () => {
    const informixDdl =
      approximateDdl({
        engine: 3,
        kind: "table",
        schema: "usr_migration_stock_manager",
        name: "background_job_settings",
        columns: [
          column("id", 1, { type: "INTEGER", isPrimaryKey: true }),
          column("description", 2, { type: "VARCHAR(100)" }),
          column("users_can_modify", 3, { type: "SMALLINT", defaultValue: "0" }),
          column("is_active", 4, { type: "SMALLINT", defaultValue: "1" }),
        ],
        foreignKeys: [],
        indexes: [],
        checks: [
          { name: "ck_background_job_settings_users_can_modify_boolean", expression: "(users_can_modify IN (1, 0))" },
          { name: "ck_background_job_settings_is_active_boolean", expression: "is_active IN (1, 0)" },
        ],
      }) ?? "";

    expect(informixDdl).toContain('  "users_can_modify" SMALLINT DEFAULT 0 NOT NULL,');
    expect(informixDdl).toContain('  "is_active" SMALLINT DEFAULT 1 NOT NULL,');
    expect(informixDdl).toContain('  CHECK (users_can_modify IN (1, 0)) CONSTRAINT "ck_background_job_settings_users_can_modify_boolean",');
    expect(informixDdl).toContain('  CHECK (is_active IN (1, 0)) CONSTRAINT "ck_background_job_settings_is_active_boolean"');

    const pgDdl =
      approximateDdl({
        engine: 1,
        kind: "table",
        schema: "public",
        name: "background_job_settings",
        columns: [column("is_active", 1, { type: "smallint" })],
        foreignKeys: [],
        indexes: [],
        checks: [{ name: "ck_is_active", expression: "(is_active IN (1, 0))" }],
      }) ?? "";

    expect(pgDdl).toContain('  CONSTRAINT "ck_is_active" CHECK (is_active IN (1, 0))');
  });
});

describe("approximateDdl: a coluna que o banco numera ou calcula (RN-CAT-007)", () => {
  /** As linhas do `CREATE TABLE` das colunas dadas (sem a chave primária e sem índices) e os avisos que saíram antes dele, depois do de sempre. */
  function written(engine: Engine, columns: Column[]) {
    const lines = (approximateDdl({ engine, kind: "table", schema: "loja", name: "pedido", columns, foreignKeys: [], indexes: [] }) ?? "").split("\n");
    const start = lines.findIndex((line) => line.startsWith("CREATE TABLE"));
    return { notes: lines.slice(1, start), columns: lines.slice(start + 1, lines.indexOf(");")).map((line) => line.trim().replace(/,$/, "")) };
  }

  const id = (over: Partial<Column> = {}) => column("id", 1, { type: "INTEGER", generated: "always", identity: true, ...over });
  const total = (over: Partial<Column> = {}) => column("total", 2, { type: "INTEGER", isNullable: true, generated: "always", identity: false, defaultValue: "qtd * preco", ...over });
  const { generatedLine, storedLine } = workbenchCopy.tableTab.structure.ddl;

  it("a identidade sai na forma de cada banco, e nunca como DEFAULT", () => {
    const sequence = '"LOJA"."ISEQ$$_75".nextval';

    for (const engine of [1, 2, 8, 9] as const) {
      expect(written(engine, [id({ defaultValue: engine === 8 ? sequence : null })]), String(engine)).toEqual({ notes: [], columns: ['"id" INTEGER GENERATED ALWAYS AS IDENTITY NOT NULL'] });
      expect(written(engine, [id({ generated: "byDefault" })]).columns, String(engine)).toEqual(['"id" INTEGER GENERATED BY DEFAULT AS IDENTITY NOT NULL']);
    }
    expect(written(3, [id({ type: "SERIAL", generated: "byDefault" })])).toEqual({ notes: [], columns: ['"id" SERIAL NOT NULL'] });
    expect(written(7, [id({ generated: "byDefault" })])).toEqual({ notes: [], columns: ['"id" INTEGER IDENTITY NOT NULL'] });
  });

  it("o AUTO_INCREMENT do MySQL e do MariaDB sai na coluna que começa a chave primária; noutra o CREATE TABLE seria recusado, e o texto diz que falta", () => {
    for (const engine of [5, 6] as const) {
      expect(written(engine, [id({ generated: "byDefault", isPrimaryKey: true })])).toEqual({ notes: [], columns: ["`id` INTEGER AUTO_INCREMENT NOT NULL", "PRIMARY KEY (`id`)"] });
      expect(written(engine, [id({ generated: "byDefault" })])).toEqual({ notes: [`-- ${generatedLine("`id`")}`], columns: ["`id` INTEGER NOT NULL"] });
    }
  });

  it("a coluna calculada sai com a expressão, na forma de cada banco, e nunca como DEFAULT", () => {
    expect(written(1, [total()])).toEqual({ notes: [`-- ${storedLine}`], columns: ['"total" INTEGER GENERATED ALWAYS AS (qtd * preco) STORED'] });
    expect(written(1, [total({ isNullable: false })]).columns).toEqual(['"total" INTEGER GENERATED ALWAYS AS (qtd * preco) STORED NOT NULL']);
    for (const engine of [2, 8, 10] as const) expect(written(engine, [total()]), String(engine)).toEqual({ notes: [], columns: ['"total" INTEGER GENERATED ALWAYS AS (qtd * preco)'] });
  });

  it("no SQL Server e no Firebird a expressão já vem entre parênteses; no SQL Server a calculada não tem tipo nem NOT NULL", () => {
    expect(written(7, [total({ defaultValue: "([qtd]*[preco])", isNullable: false })])).toEqual({ notes: [], columns: ['"total" AS ([qtd]*[preco])'] });
    expect(written(9, [total({ defaultValue: "(QTD * PRECO)" })])).toEqual({ notes: [], columns: ['"total" INTEGER GENERATED ALWAYS AS (QTD * PRECO)'] });
  });

  it("sem a expressão, ou sem saber a forma, a coluna sai sem ela, e o texto diz quais são", () => {
    for (const [engine, defaultValue] of [[4, null], [6, "NULL"], [7, null], [11, "qtd * preco"]] as const)
      expect(written(engine, [total({ defaultValue }), total({ name: "outra", position: 3, defaultValue })]).columns.map((line) => line.replaceAll("`", '"')), String(engine)).toEqual(['"total" INTEGER', '"outra" INTEGER']);
    expect(written(5, [total({ defaultValue: null }), total({ name: "outra", position: 3, defaultValue: null })]).notes).toEqual([`-- ${generatedLine("`total`, `outra`")}`]);
    // A data da última alteração da linha, do Db2: gerada, e não é identidade nem tem expressão.
    expect(written(2, [total({ defaultValue: null, generated: "byDefault" })])).toEqual({ notes: [`-- ${generatedLine('"total"')}`], columns: ['"total" INTEGER'] });
  });

  it("um nome com quebra de linha não sai do comentário", () => {
    expect(written(4, [total({ name: "a\r\nDROP TABLE x", defaultValue: null })]).notes).toEqual([`-- ${generatedLine('"a DROP TABLE x"')}`]);
  });

  it("o padrão NULL, em qualquer forma, não vira DEFAULT; os outros ficam como o banco os escreve", () => {
    const defaults = (values: string[]) => written(1, values.map((defaultValue, index) => column(`c${index}`, index + 1, { type: "text", isNullable: true, defaultValue }))).columns;

    expect(defaults(["NULL", "NULL::character varying", "(NULL)"])).toEqual(['"c0" text', '"c1" text', '"c2" text']);
    expect(defaults(["''", "'novo'", "CURRENT_TIMESTAMP"])).toEqual([`"c0" text DEFAULT ''`, `"c1" text DEFAULT 'novo'`, '"c2" text DEFAULT CURRENT_TIMESTAMP']);
  });
});

describe("approximateDdl: o tipo do objeto que a árvore sabe (tabela, visão ou nenhum dos dois)", () => {
  it("sem saber o tipo, o texto diz que pode ser uma visão, logo depois do aviso", () => {
    const lines = (approximateDdl({ ...apontamento, kind: "unknown" }) ?? "").split("\n");

    expect(lines[0]).toBe(warning);
    expect(lines[1]).toBe(`-- ${workbenchCopy.tableTab.structure.ddl.unknownLine}`);
    expect(lines[1]).toContain("visão");
    expect(lines[2]).toBe('CREATE TABLE "producao"."apontamento" (');
  });

  it("sabendo que é tabela, o texto é o de sempre, sem a linha do tipo", () => {
    expect(approximateDdl({ ...apontamento, kind: "table" })).not.toContain(workbenchCopy.tableTab.structure.ddl.unknownLine);
  });

  it("uma visão não tem CREATE TABLE: o Prism não monta o DDL de visões", () => {
    expect(approximateDdl({ ...apontamento, kind: "view" })).toBeNull();
  });
});

describe("ddlState: o que a seção DDL mostra", () => {
  /** A resposta da rota da definição: o texto, `null` (o banco não o devolveu) ou `undefined` (ainda não chegou). */
  const answer = (definition: string | null | undefined, over: Partial<DefinitionQuery> = {}): DefinitionQuery => ({ data: definition === undefined ? undefined : { definition }, error: null, isError: false, isFetching: false, ...over });
  const loaded = { engine: apontamento.engine as Engine | undefined, schema: apontamento.schema, name: apontamento.name, columns: apontamento.columns, foreignKeys: apontamento.foreignKeys, indexes: apontamento.indexes, definition: answer(null) };
  const code = "SELECT id\n  FROM producao.apontamento;";
  const refused = new ApiRequestError({ status: 422, code: "SQL_EXECUTION_FAILED", title: "A consulta falhou.", detail: "permission denied for table pg_class", errors: null, extensions: {} });

  it("uma visão mostra o código que o banco devolveu, sem esperar as listas (RN-CAT-011)", () => {
    expect(ddlState({ ...loaded, kind: "view", definition: answer(code) })).toEqual({ kind: "viewCode", text: code, engine: 1 });
    expect(ddlState({ ...loaded, kind: "view", columns: undefined, foreignKeys: undefined, indexes: undefined, definition: answer(code) })).toEqual({ kind: "viewCode", text: code, engine: 1 });
  });

  it("uma visão cujo código não chegou carrega; a que o banco não devolveu fica vazia; e a recusa leva a mensagem do banco", () => {
    expect(ddlState({ ...loaded, kind: "view", definition: answer(undefined) })).toEqual({ kind: "view", level: { kind: "loading" } });
    expect(ddlState({ ...loaded, kind: "view", definition: answer(null) })).toEqual({ kind: "view", level: { kind: "empty" } });
    expect(ddlState({ ...loaded, kind: "view", definition: answer(undefined, { isError: true, error: refused }) })).toEqual({ kind: "view", level: { kind: "error", message: "permission denied for table pg_class", sessionLost: false } });
  });

  it("um 'Atualizar' que falha mostra o erro, e não o código de antes", () => {
    expect(ddlState({ ...loaded, kind: "view", definition: answer(code, { isError: true, error: refused }) })).toMatchObject({ kind: "view", level: { kind: "error" } });
    expect(ddlState({ ...loaded, kind: "unknown", definition: answer(code, { isError: true, error: refused }) })).toMatchObject({ kind: "view", level: { kind: "error" } });
  });

  it("com o código na mão e a conexão ainda por chegar (o realce depende do banco), carrega", () => {
    expect(ddlState({ ...loaded, kind: "view", engine: undefined, definition: answer(code) })).toEqual({ kind: "view", level: { kind: "loading" } });
  });

  it("uma tabela, com as três listas na mão: o texto, sem esperar pela definição, que não se pede", () => {
    const state = ddlState({ ...loaded, kind: "table", definition: answer(undefined) });

    expect(state).toMatchObject({ kind: "ready", maybeView: false });
    expect(state.kind === "ready" && state.text).toBe(approximateDdl({ ...apontamento, kind: "table" }));
  });

  it("sem saber o tipo, o banco responde: se devolve o código, é uma visão; enquanto não responde, carrega", () => {
    expect(ddlState({ ...loaded, kind: "unknown", definition: answer(code) })).toEqual({ kind: "viewCode", text: code, engine: 1 });
    expect(ddlState({ ...loaded, kind: "unknown", definition: answer(undefined) })).toEqual({ kind: "loading" });
  });

  it("sem saber o tipo e sem código (nulo, ou a consulta falhou): o CREATE TABLE sai, marcado como possível visão", () => {
    for (const definition of [answer(null), answer(undefined, { isError: true, error: refused })]) {
      const state = ddlState({ ...loaded, kind: "unknown", definition });

      expect(state).toMatchObject({ kind: "ready", maybeView: true });
      expect(state.kind === "ready" && state.text).toContain(workbenchCopy.tableTab.structure.ddl.unknownLine);
    }
  });

  it("enquanto alguma das três listas não chegou, ou o banco da conexão não é conhecido, ainda carrega", () => {
    expect(ddlState({ ...loaded, kind: "table", columns: undefined })).toEqual({ kind: "loading" });
    expect(ddlState({ ...loaded, kind: "table", foreignKeys: undefined })).toEqual({ kind: "loading" });
    expect(ddlState({ ...loaded, kind: "table", indexes: undefined })).toEqual({ kind: "loading" });
    expect(ddlState({ ...loaded, kind: "unknown", engine: undefined })).toEqual({ kind: "loading" });
  });

  it("uma tabela sem colunas não tem o que montar", () => {
    expect(ddlState({ ...loaded, kind: "table", columns: [] })).toEqual({ kind: "empty" });
  });
});
