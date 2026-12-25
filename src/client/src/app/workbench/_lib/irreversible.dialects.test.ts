import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui/engine-tag";

import { irreversibleOf, type Irreversible } from "./irreversible";
import { scriptStatements } from "./sql-statements";

/*
 * O comando que a leitura de outro banco esconderia num texto, num nome entre delimitadores ou num comentário (RN-PROT-001): a confirmação tem de o ver com o texto
 * inteiro e também com o texto separado nos comandos que a tela manda, um a um.
 */

type Hidden = [sql: string, kind: Irreversible["kind"], target: string | null];

const hidden: { name: string; engine: Engine; cases: Hidden[] }[] = [
  {
    name: "SQLite",
    engine: 4,
    cases: [
      ["SELECT 1 AS [/*]; DELETE FROM t; --*/", "delete", "t"],
      ["SELECT 1 AS [--]; DROP TABLE t", "drop", "t"],
      ["SELECT 1 AS [']; DELETE FROM t; --'", "delete", "t"],
      ['SELECT 1 AS ["]; UPDATE t SET nome = 1; --"', "update", "t"],
      ["SELECT 1 AS `'`; DELETE FROM t; --'", "delete", "t"],
      ["SELECT 1 AS `/*`; DROP TABLE [a b]; --*/", "drop", "[a b]"],
      ["SELECT 1 /* a /* b */; DELETE FROM t --*/", "delete", "t"],
      ["SELECT $a('); DELETE FROM t; --'", "delete", "t"],
    ],
  },
  ...([["MySQL", 5], ["MariaDB", 6]] as const).map(([name, engine]) => ({
    name,
    engine,
    cases: [
      ["SELECT 5--1; DROP TABLE t", "drop", "t"],
      ["SELECT 5--1; DELETE FROM t", "delete", "t"],
      ["SELECT 1 /*!; DELETE FROM t */", "delete", "t"],
      ["SELECT 1 /*!50000 ; TRUNCATE TABLE t */", "truncate", "t"],
      ["/*!50000 DROP TABLE t */", "drop", "t"],
      ["/*M!100100 DROP TABLE `a b` */", "drop", "`a b`"],
      ["DELETE FROM t /*!99999 WHERE id = 1 */", "delete", "t"],
      ["SELECT 1 /*!99999 ' */; DROP TABLE t -- '", "drop", "t"],
      ["SELECT 1 /*M! ' */; DROP TABLE t -- '", "drop", "t"],
      ["SELECT '\\''; DROP TABLE t; -- '", "drop", "t"],
      ['SELECT "\\""; DROP TABLE t; -- "', "drop", "t"],
      // O escape da barra invertida pode estar desligado na sessão, e então o texto acaba na aspa depois dela.
      ["SELECT '\\'; DELETE FROM t; -- '", "delete", "t"],
      ['SELECT 1 AS "\\"; DELETE FROM t; -- "', "delete", "t"],
    ] satisfies Hidden[],
  })),
  {
    name: "SQL Server",
    engine: 7,
    cases: [
      ["SELECT 1 DROP TABLE t", "drop", "t"],
      ["SELECT 1\nDROP TABLE dbo.t", "drop", "dbo.t"],
      ["SELECT 1 TRUNCATE TABLE t", "truncate", "t"],
      ["SELECT 1 ALTER TABLE t DROP COLUMN c", "alterDrop", "t"],
      ["SELECT 1 DELETE t", "delete", "t"],
      ["SELECT 1 DELETE FROM t", "delete", "t"],
      ["SELECT a delete FROM t", "delete", "t"],
      ["SELECT 1 UPDATE t SET nome = 'x'", "update", "t"],
      ["SELECT 1 IF 1 = 1 DROP TABLE t", "drop", "t"],
      ["IF 1 = 1 UPDATE t SET a = 1 WHERE id = 1 ELSE DELETE FROM t", "delete", "t"],
      ["BEGIN TRY DELETE FROM t END TRY BEGIN CATCH END CATCH", "delete", "t"],
      ["WITH x AS (SELECT 1 AS id) SELECT id FROM x DROP TABLE t", "drop", "t"],
      ["sp_help 't' DROP TABLE t", "drop", "t"],
      ["CREATE TABLE x (id INT) DROP TABLE t", "drop", "t"],
      ["SET NOCOUNT ON DELETE FROM t", "delete", "t"],
      ["SET NOCOUNT ON UPDATE t SET a = 1", "update", "t"],
      ["EXPLAIN DROP TABLE t", "drop", "t"],
      // O WHERE é do comando de baixo.
      ["DELETE FROM t SELECT 1 WHERE 1 = 1", "delete", "t"],
      ["UPDATE t SET a = 1 SELECT a FROM t WHERE a = 1", "update", "t"],
      ["DELETE FROM t CREATE INDEX i ON t (a) WHERE a > 1", "delete", "t"],
      ["SELECT 1 AS [/*] DELETE FROM t --*/", "delete", "t"],
      ["SELECT 1 AS [--] DELETE FROM t", "delete", "t"],
      ["SELECT 1 AS ['] DELETE FROM t --'", "delete", "t"],
      ['SELECT 1 AS ["] DELETE FROM t --"', "delete", "t"],
      ["SELECT 1 AS [a]]'] UPDATE [dbo].[a]]b] SET nome = 'x' --'", "update", "[dbo].[a]]b]"],
      ["SELECT 1 --\rDELETE FROM t", "delete", "t"],
      ["SELECT 1 /* a /* b */ c */ DELETE FROM t", "delete", "t"],
    ],
  },
  {
    name: "Oracle",
    engine: 8,
    cases: [
      ["WITH FUNCTION f(a VARCHAR2 := q'[']') RETURN NUMBER IS PRAGMA AUTONOMOUS_TRANSACTION; BEGIN DELETE FROM t; COMMIT; RETURN 1; END; SELECT f FROM dual --'", "delete", "t"],
      ["SELECT q'[']' FROM dual; DROP TABLE t; --'", "drop", "t"],
      ["SELECT nq'{'}' FROM dual; DROP TABLE t; --'", "drop", "t"],
      ["SELECT Q'!'!' FROM dual; TRUNCATE TABLE t; --'", "truncate", "t"],
      ["SELECT 1 /* a /* b */ FROM dual; DELETE FROM t; --*/", "delete", "t"],
    ],
  },
  {
    name: "Firebird",
    engine: 9,
    cases: [
      ["SELECT q'[']' FROM RDB$DATABASE; DELETE FROM t; --'", "delete", "t"],
      ["SELECT q'('/*)' FROM RDB$DATABASE; DROP TABLE t; --'*/", "drop", "t"],
      ["SELECT 1 FROM RDB$DATABASE --\r; DELETE FROM t", "delete", "t"],
      ["SELECT 1 FROM RDB$DATABASE -- a\r'\n; DELETE FROM t --'", "delete", "t"],
      ["SELECT 1 /* a /* b */ FROM RDB$DATABASE; DELETE FROM t; --*/", "delete", "t"],
    ],
  },
  {
    name: "DuckDB",
    engine: 10,
    cases: [
      ["SELECT $$'$$; DELETE FROM t; --'", "delete", "t"],
      ["SELECT $$/*$$; DROP TABLE t; --*/", "drop", "t"],
      ["SELECT $a$--$a$; TRUNCATE t", "truncate", "t"],
      ["SELECT E'\\''; DELETE FROM t; --'", "delete", "t"],
      ["SELECT 1 --\r; DELETE FROM t", "delete", "t"],
      ["SELECT 1 AS a$$; DROP TABLE t; --$$", "drop", "t"],
      // O nome entre crases é das versões novas.
      ["SELECT 1 AS `'`; DROP TABLE t; --'", "drop", "t"],
      ["SELECT 1 AS `/*`; DELETE FROM `a b`; --*/", "delete", "`a b`"],
    ],
  },
  {
    name: "ClickHouse",
    engine: 11,
    cases: [
      ["SELECT 'a\\''; DROP TABLE t; --'", "drop", "t"],
      ['SELECT 1 AS "a\\""; DROP TABLE t; --"', "drop", "t"],
      ["SELECT 1 AS `a\\``; DROP TABLE t; --`", "drop", "t"],
      ["SELECT 1 AS `'`; DROP TABLE t; --'", "drop", "t"],
      ["SELECT 1 AS `/*`; DROP TABLE t; --*/", "drop", "t"],
      ["SELECT 1 # '\n; DROP TABLE t # '", "drop", "t"],
      ["SELECT 1 #'\n; DROP TABLE t #'", "drop", "t"],
      // Uma versão que não aninhasse o comentário de bloco acabaria nele no primeiro fecho.
      ["SELECT 1 /* a /* b */; DROP TABLE t; --*/", "drop", "t"],
      ["SELECT 1 // '\n; DROP TABLE t // '", "drop", "t"],
      ["SELECT $$'$$; DROP TABLE t; --'", "drop", "t"],
      ["SELECT ‘'’; DROP TABLE t; --'", "drop", "t"],
      ["SELECT 1 AS $a$; DROP TABLE t; --", "drop", "t"],
    ],
  },
  {
    name: "BigQuery",
    engine: 12,
    cases: [
      ["SELECT '\\''; DELETE FROM d.t; --'", "delete", "d.t"],
      ['SELECT "\\""; DROP TABLE d.t; --"', "drop", "d.t"],
      ["SELECT 1 #'\n; DROP TABLE d.t #'", "drop", "d.t"],
      ["SELECT 1 #/*\n; DROP TABLE d.t #*/", "drop", "d.t"],
      ["SELECT * FROM `d.t--x`; DROP TABLE `d.t`", "drop", "`d.t`"],
      ["SELECT '''a'b'''; DROP TABLE d.t; --'", "drop", "d.t"],
      ['SELECT """a"b"""; DROP TABLE d.t; --"', "drop", "d.t"],
      ["SELECT 1 /* a /* b */; DROP TABLE d.t; --*/", "drop", "d.t"],
      ["SELECT r'\\'; DROP TABLE d.t; --'", "drop", "d.t"],
      // Pela documentação, a barra invertida segura a aspa também no texto cru, e o `--` acaba no retorno de carro.
      ["SELECT r'\\''; DROP TABLE d.t; --'", "drop", "d.t"],
      ["SELECT 1 --\r; DROP TABLE d.t", "drop", "d.t"],
      ["SELECT 1 -- a\r'\n; DROP TABLE d.t --'", "drop", "d.t"],
    ],
  },
  {
    name: "Databricks",
    engine: 13,
    cases: [
      ["SELECT '\\''; DELETE FROM t; --'", "delete", "t"],
      ['SELECT "\\""; DELETE FROM t; --"', "delete", "t"],
      ["SELECT r'\\'; DROP TABLE t; --'", "drop", "t"],
      ["SELECT 1 AS `'`; DROP TABLE `a b`; --'", "drop", "`a b`"],
      ["SELECT 1 --\r; DELETE FROM t", "delete", "t"],
      ["-- x \\\n'\nDROP TABLE t -- '", "drop", "t"],
      // O `/*+` de uma dica não abre um comentário dentro do outro.
      ["/* a /*+ */ DROP TABLE t -- */ a", "drop", "t"],
      // E o que está dentro da dica é lido como código: o texto dela segura o fecho.
      ["WITH x AS (SELECT /*+ a('*/ ') */ 1) DELETE FROM t -- '", "delete", "t"],
      ["WITH x AS (SELECT /*+ a(`*/ \" `) */ 1) DELETE FROM t -- \"", "delete", "t"],
    ],
  },
];

describe.each(hidden)("o comando escondido no $name (RN-PROT-001)", ({ engine, cases }) => {
  it.each(cases)("%j", (sql, kind, target) => {
    expect(irreversibleOf(sql, engine)).toEqual({ kind, target });
    expect(scriptStatements(sql, engine).map((statement) => irreversibleOf(statement.text, engine)).filter((found) => found !== null)).toContainEqual({ kind, target });
  });
});

const reads: { name: string; engine: Engine; cases: string[] }[] = [
  { name: "SQLite", engine: 4, cases: ["SELECT [drop], `delete`, \"update\" FROM t", "SELECT ';delete' FROM t -- ; delete from t"] },
  { name: "MySQL", engine: 5, cases: ["SELECT 1 -- a\r; DELETE FROM t", "SELECT 'it\\'s; DELETE' AS a", 'SELECT "it\\"s; DELETE" AS a', "SELECT 1 # ; DELETE FROM t", "SELECT 1 /* ; DELETE FROM t */", "SELECT `;`, `delete` FROM t", "SELECT 1 /*!50000 + 1 */"] },
  { name: "MariaDB", engine: 6, cases: ["SELECT 'it\\'s; DELETE' AS a", "SELECT 1 /*M!100100 + 1 */"] },
  {
    name: "SQL Server",
    engine: 7,
    cases: [
      "SELECT [update], [drop] FROM (SELECT 1 AS [update], 2 AS [drop]) x",
      "SELECT N'DROP TABLE t' AS a",
      "SELECT 1 /* DROP TABLE t */ -- DROP TABLE t",
      "UPDATE t SET a = 1 WHERE id = 1 SELECT a FROM t",
      "DELETE FROM t WITH (TABLOCK) WHERE id = 1",
      "DELETE t FROM t INNER MERGE JOIN u ON t.id = u.id WHERE u.a = 1",
      "UPDATE t SET a = (SELECT 1) FROM t WHERE id = 1",
      "GRANT SELECT, DELETE, UPDATE ON t TO leitor",
      "GRANT UPDATE ON t TO leitor",
      "DENY DELETE ON t TO leitor",
      "REVOKE GRANT OPTION FOR DELETE ON t FROM leitor",
      "CREATE TABLE x (id INT REFERENCES t (id) ON DELETE CASCADE ON UPDATE NO ACTION)",
      "ALTER TABLE x ADD CONSTRAINT fk FOREIGN KEY (a) REFERENCES t (id) ON DELETE SET NULL ON UPDATE SET DEFAULT",
      "MERGE t USING u ON t.id = u.id WHEN MATCHED AND u.a = 1 THEN UPDATE SET a = 1 WHEN NOT MATCHED BY SOURCE THEN DELETE;",
      "DECLARE c CURSOR FOR SELECT a FROM t FOR UPDATE OF a",
      "UPDATE STATISTICS t",
      "SELECT 1 UPDATE STATISTICS t",
      "CREATE PROCEDURE limpar AS DELETE FROM t DROP TABLE #x",
      "CREATE OR ALTER PROC limpar AS BEGIN TRUNCATE TABLE t END",
      "CREATE TRIGGER g ON t AFTER DELETE, UPDATE AS IF UPDATE(a) DELETE FROM u",
      "ALTER PROCEDURE ler AS SELECT 1 UPDATE t SET a = 1",
    ],
  },
  { name: "Oracle", engine: 8, cases: ["SELECT q'[it's; DELETE]' AS a FROM dual", "SELECT nq'{a'b; DROP TABLE t}' AS a FROM dual"] },
  { name: "Firebird", engine: 9, cases: ["SELECT q'[it's; DELETE]' AS a FROM RDB$DATABASE"] },
  { name: "DuckDB", engine: 10, cases: ["SELECT $$it's; DELETE$$ AS a", "SELECT E'it\\'s; DELETE' AS a"] },
  { name: "ClickHouse", engine: 11, cases: ["SELECT 'it\\'s; DELETE' AS a", "SELECT 1 # ; DELETE FROM t", "SELECT 1 // ; DELETE FROM t"] },
  { name: "BigQuery", engine: 12, cases: ["SELECT 'it\\'s; DELETE' AS a", "SELECT r'\\d+; DELETE' AS a", "SELECT 1 # ; DELETE FROM d.t", "SELECT '''it's; DELETE''' AS a"] },
  { name: "Databricks", engine: 13, cases: ["SELECT 'it\\'s; DELETE' AS a", "SELECT r'\\d+; DELETE' AS a"] },
];

describe.each(reads)("no $name, o texto, o nome e o comentário não contam", ({ engine, cases }) => {
  it.each(cases)("%j", (sql) => expect(irreversibleOf(sql, engine)).toBeNull());
});

it("um comando comprido, com muitas barras invertidas, não trava a confirmação", () => {
  const sql = `INSERT INTO t VALUES ${"('a\\\\b\\'c', \"d\\\"e\", 1), ".repeat(20_000)}('fim')`;
  const started = performance.now();
  expect(irreversibleOf(sql, 5)).toBeNull();
  expect(performance.now() - started).toBeLessThan(2000);
});

it("um script com milhares de tabelas também não a trava", () => {
  const sql = `${"CREATE TABLE x (a INT, b INT, c INT); ".repeat(20_000)}EXPLAIN SELECT 1; DROP TABLE t`;
  const started = performance.now();
  expect(irreversibleOf(sql, 1)?.kind).toBe("drop");
  expect(performance.now() - started).toBeLessThan(2000);
});

describe("a palavra colada a um número no SQL Server, que ele lê como duas", () => {
  it.each<[string, Irreversible["kind"]]>([
    ["SELECT 1DROP TABLE t", "drop"],
    ["SELECT 1.DROP TABLE t", "drop"],
    ["SELECT 1.5DROP TABLE t", "drop"],
    ["SELECT 1eDROP TABLE t", "drop"],
    ["SELECT 1e5DROP TABLE t", "drop"],
    ["SELECT $1DROP TABLE t", "drop"],
    ["SELECT $1.DROP TABLE t", "drop"],
    ["SELECT 1.eDROP TABLE t", "drop"],
    ["SELECT 1.5eDROP TABLE t", "drop"],
    ["SELECT 1.e2DROP TABLE t", "drop"],
    ["SELECT 1e-DROP TABLE t", "drop"],
    ["SELECT $-1DROP TABLE t", "drop"],
    ["SELECT €1DROP TABLE t", "drop"],
    ["SELECT €1.DROP TABLE t", "drop"],
    // O traço logo depois do `e` é do número, e o `--` não começa um comentário.
    ["SELECT 1e--2 DROP TABLE t", "drop"],
    ["SELECT a FROM t WHERE a = 1E--2 DROP TABLE t", "drop"],
    ["SELECT 1.e--2\rDROP TABLE t", "drop"],
    ["SELECT .5e--2DROP TABLE t", "drop"],
    ["SELECT 0x1TRUNCATE TABLE t", "truncate"],
    ["SELECT 1DELETE FROM t", "delete"],
    ["DELETE FROM u WHERE id = 1UPDATE t SET a = 1", "update"],
    ["DELETE FROM t SELECT a FROM u WHERE a = 1", "delete"],
  ])("%s", (sql, kind) => expect(irreversibleOf(sql, 7)?.kind).toBe(kind));

  it.each([
    "UPDATE t SET a = 1WHERE id = 2",
    "MERGE t USING u ON t.id = u.id WHEN MATCHED AND u.a = 1THEN DELETE;",
    "DECLARE c CURSOR FOR SELECT a FROM t WHERE a = 1FOR UPDATE OF a",
    "SELECT a AS [1drop] FROM t",
    "SELECT t1drop FROM t",
    "SELECT 1 -- DROP TABLE t",
    "SELECT 1e2--2 DROP TABLE t",
    "SELECT 1e---2 DROP TABLE t",
    "SELECT 0x1e--2 DROP TABLE t",
    "SELECT t.e--2 DROP TABLE t\nFROM t",
    "SELECT a1e--2 DROP TABLE t\nFROM t",
    "SELECT @1e--2 DROP TABLE t",
  ])("não pergunta à toa: %s", (sql) => expect(irreversibleOf(sql, 7)).toBeNull());

  it("nos outros bancos ela só é um nome", () => expect(irreversibleOf("SELECT 1DROP FROM t", 1)).toBeNull());
});

describe("o espaço de fora do ASCII, que vem no texto colado de uma página", () => {
  // Medido em cada banco com o DROP TABLE; no BigQuery não há como medir sem o serviço.
  it.each<[string, Engine, string]>([
    ["SQL Server", 7, "\u0085\u00a0\u1680\u2003\u200b\u2028\u2029\u202f\u205f\u3000"],
    ["Oracle", 8, "\u3000"],
    ["DuckDB", 10, "\u00a0\u2003\u200b\u202f\u205f\u2060\u3000\ufeff"],
    ["ClickHouse", 11, "\u0085\u00a0\u180e\u2003\u200b\u200c\u200d\u2028\u2029\u202f\u205f\u2060\u3000\ufeff"],
    ["BigQuery", 12, "\u00a0\u2003\u3000"],
    ["Databricks", 13, "\u00a0\u1680\u2003\u2028\u202f\u205f\u3000"],
  ])("separa as palavras no %s (banco %i)", (_, engine, spaces) => {
    for (const space of spaces) {
      expect(irreversibleOf(`DROP${space}TABLE t`, engine)?.kind, space.charCodeAt(0).toString(16)).toBe("drop");
      expect(irreversibleOf(`DELETE${space}FROM t`, engine)?.kind, space.charCodeAt(0).toString(16)).toBe("delete");
      expect(irreversibleOf(`SELECT 'DELETE${space}FROM t' AS a`, engine), space.charCodeAt(0).toString(16)).toBeNull();
    }
  });

  it("o SQL Server o aceita também no meio do lote", () => expect(irreversibleOf("SELECT 1\u00a0DROP TABLE t", 7)?.kind).toBe("drop"));
});

describe("o comando escondido depois de um EXPLAIN ou de um CREATE", () => {
  it.each<[string, Engine, Irreversible["kind"] | null]>([
    ["EXPLAIN SELECT 1; DROP TABLE t", 1, "drop"],
    ["EXPLAIN SELECT '\\'; DROP TABLE t; -- '", 5, "drop"],
    ["EXPLAIN SELECT r'\\'; DROP TABLE t; -- '", 12, "drop"],
    ["CREATE TABLE x (a VARCHAR(9) DEFAULT '\\'); DELETE FROM t; -- ')", 5, "delete"],
    ["CREATE OR REPLACE VIEW v AS SELECT r'\\' AS a, '; DROP TABLE t; -- '", 12, "drop"],
    ["DESC t; DROP TABLE t", 6, "drop"],
    ["EXPLAIN DELETE FROM t; SELECT 1", 1, null],
    ["CREATE TABLE x (a INT); SELECT 1", 1, null],
    // O corpo de uma rotina tem `;`, e criar a rotina não o executa.
    ["CREATE PROCEDURE p() BEGIN SELECT 1; DELETE FROM t; END", 5, null],
    ["CREATE DEFINER = 'a'@'b' TRIGGER g AFTER INSERT ON t FOR EACH ROW BEGIN SELECT 1; DELETE FROM u; END", 5, null],
    ["CREATE EVENT e ON SCHEDULE EVERY 1 DAY DO BEGIN SELECT 1; DELETE FROM t; END", 6, null],
    ["CREATE TABLE x (a INT); CREATE TRIGGER g AFTER INSERT ON x BEGIN SELECT 1; DELETE FROM u; END", 4, null],
    ["CREATE OR REPLACE PACKAGE BODY p AS PROCEDURE q IS BEGIN NULL; DELETE FROM t; END; END;", 8, null],
  ])("%s (banco %i)", (sql, engine, kind) => expect(irreversibleOf(sql, engine)?.kind ?? null).toBe(kind));
});

describe("o ANALYZE e o DESCRIBE do MySQL e do MariaDB, que executam o que explicam", () => {
  it.each<[string, Irreversible["kind"] | null]>([
    ["ANALYZE DELETE FROM t", "delete"],
    ["ANALYZE FORMAT=JSON DELETE FROM t", "delete"],
    ["DESCRIBE ANALYZE DELETE FROM t", "delete"],
    ["DESC ANALYZE UPDATE t SET a = 1", "update"],
    ["ANALYZE DELETE FROM t WHERE id = 1", null],
    ["ANALYZE TABLE t", null],
    ["ANALYZE TABLE t UPDATE HISTOGRAM ON a", null],
    ["DESCRIBE DELETE FROM t", null],
    ["DESC t", null],
  ])("%s", (sql, kind) => {
    for (const engine of [5, 6] as const) expect(irreversibleOf(sql, engine)?.kind ?? null).toBe(kind);
  });
});

describe("o comando que a leitura do próprio banco esconderia por um detalhe dela", () => {
  // Cada um foi executado no banco: o DROP apagou a tabela.
  it.each<[string, Engine]>([
    // O sinal de moeda do SQL Server leva o traço seguinte: o `--` não abre comentário.
    ["SELECT $--1 DROP TABLE t", 7],
    ["SELECT €  --1 DROP TABLE t", 7],
    // O número com sinal de moeda, ou o que já teve o expoente dele, não tem outro, e o `--` volta a ser o comentário.
    ["SELECT $1e--'\nDROP TABLE t --'", 7],
    ["SELECT 1e-1e--'\nDROP TABLE t --'", 7],
    // O `$` no fim de um nome não é sinal de moeda, e o comentário depois dele esconde só a linha.
    ["SELECT 1 AS a$--'\nDROP TABLE t --'", 7],
    // A parte de baixo de um E'...' tem o mesmo escape.
    ["SELECT E'a'\n'\\''; DROP TABLE t; --'", 1],
    ["SELECT E'a' -- c\n'\\''; DROP TABLE t; --'", 10],
    // A sessão do PostgreSQL pode ler a barra invertida como escape também no texto comum.
    ["SELECT '\\'; DROP TABLE t; --'", 1],
    ["SELECT '\\''; DROP TABLE t; --'", 1],
    // Fora de um comentário executável, o `*/` é uma multiplicação, e a barra dela pode abrir um comentário.
    ['SELECT 1 */*"*/ 1; DROP TABLE t; -- "', 5],
    ['SELECT 1 */*"*/ 1; DROP TABLE t; -- "', 6],
    // O espaço de fora do ASCII é uma letra no PostgreSQL, e o `$$` depois dele é do nome.
    ["SELECT ''\u00a0$$$$; DROP TABLE t", 1],
  ])("%j (banco %i)", (sql, engine) => expect(irreversibleOf(sql, engine)?.kind).toBe("drop"));

  it.each<[string, Engine]>([
    ["SELECT $\t-- DROP TABLE t", 7],
    ["SELECT $1 -- DROP TABLE t", 7],
    ["SELECT E'a'\n'\\'; DROP TABLE t; --'", 1],
    ["SELECT 2 */* DROP TABLE t */ 3", 5],
  ])("não pergunta à toa: %j (banco %i)", (sql, engine) => expect(irreversibleOf(sql, engine)).toBeNull());
});

it.each<[string, string, Engine]>([
  ["DELETE sem ponto e vírgula", "DELETE FROM t WHERE a = 1\n".repeat(40_000), 7],
  ["ALTER sem ponto e vírgula", "ALTER TABLE t ADD a INT\n".repeat(20_000), 7],
])("um lote comprido de %s não trava a confirmação", (_, batch, engine) => {
  const started = performance.now();
  expect(irreversibleOf(batch, engine)).toBeNull();
  expect(performance.now() - started).toBeLessThan(5_000);
});
