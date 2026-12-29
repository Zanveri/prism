import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui/engine-tag";

import { scriptStatements, statementCount, statementHasBody } from "./sql-statements";

const postgres: Engine = 1;
const db2: Engine = 2;
const informix: Engine = 3;
const mysql: Engine = 5;
const mariadb: Engine = 6;
const sqlServer: Engine = 7;
const oracle: Engine = 8;
const firebird: Engine = 9;

const texts = (sql: string, engine?: Engine, blankLines = false) => scriptStatements(sql, engine, { blankLines }).map((statement) => statement.text);

// O "Executar script" (RN-SQL-019) divide o texto pelas regras do Ctrl+Enter, com o mesmo leitor (`scan`), e o bloco com `;` no corpo continua um
// comando só, pela conta de `statementCount` (a mesma da API): cada pedaço daqui é um comando que a API aceita sozinho.
describe("scriptStatements: os comandos do script (RN-SQL-019)", () => {
  it("divide pelo `;`, sem os espaços em volta nem o `;`, e diz onde cada comando está no texto", () => {
    const sql = "select 1;\nselect 2;  \n";

    expect(scriptStatements(sql)).toEqual([
      { text: "select 1", start: 0, end: 8 },
      { text: "select 2", start: 10, end: 18 },
    ]);
  });

  it("o trecho vazio, o de `;` soltos e o só de comentários não é comando", () => {
    expect(texts(";;\n-- só um comentário\n;select 1; /* nada */ ;\n-- fim")).toEqual(["select 1"]);
    expect(texts("")).toEqual([]);
    expect(texts("-- nada; aqui\n/* nem; aqui */")).toEqual([]);
  });

  it("o comentário logo acima do comando vai com ele, como no Ctrl+Enter", () => {
    expect(texts("-- cria\ncreate table t (a int);\n-- lê\nselect * from t")).toEqual(["-- cria\ncreate table t (a int)", "-- lê\nselect * from t"]);
  });

  it("um comando só também é script: um pedaço", () => {
    expect(texts("select * from pedido")).toEqual(["select * from pedido"]);
  });

  it("com a preferência, toda linha em branco fora de blocos separa; sem ela, só o `;`", () => {
    const sql = "SELECT 1 FROM t\n\nSELECT 2 FROM t\n\nDELETE FROM t\nWHERE id = 1";

    expect(texts(sql, postgres, true)).toEqual(["SELECT 1 FROM t", "SELECT 2 FROM t", "DELETE FROM t\nWHERE id = 1"]);
    expect(texts(sql, postgres, false)).toEqual([sql]);
  });

  it("o `;` e a linha em branco juntos: cada um separa onde aparece", () => {
    expect(texts("INSERT INTO t (a)\nSELECT a FROM s;\nUPDATE t SET a = 1\n\nSELECT * FROM t", postgres, true)).toEqual(["INSERT INTO t (a)\nSELECT a FROM s", "UPDATE t SET a = 1", "SELECT * FROM t"]);
  });

  it("sem linha em branco, CREATE SCHEMA com os objetos dele é um comando só; com linha em branco, separa", () => {
    const schema = "CREATE SCHEMA loja\nCREATE TABLE loja.t (a int)\nGRANT SELECT ON loja.t TO leitor";

    expect(texts(`${schema};\n\nSELECT 1`, postgres, true)).toEqual([schema, "SELECT 1"]);
  });

  describe("o bloco com `;` no corpo é um comando só (RN-SQL-001)", () => {
    it("PostgreSQL: CREATE FUNCTION com BEGIN ATOMIC … END, e o corpo entre `$$`", () => {
      const atomic = "CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; SELECT 2; END";
      const dollar = "create function g() returns int as $$ select 1; $$ language sql";

      expect(texts(`${atomic};\nSELECT 3;\n${dollar};`, postgres)).toEqual([atomic, "SELECT 3", dollar]);
    });

    it("Db2: o procedimento depois de um comando comum é outro comando; o bloco vai até o fim do texto", () => {
      const procedure = "CREATE PROCEDURE p () BEGIN UPDATE t SET a = 1; UPDATE t SET a = 2; END";

      expect(texts(`UPDATE t SET a = 0; ${procedure}`, db2)).toEqual(["UPDATE t SET a = 0", procedure]);
      // A mesma conta da API: o que vem depois do bloco vai junto, e o banco recusa sem executar nada.
      expect(texts("BEGIN UPDATE t SET a = 1; END; UPDATE t SET a = 2", db2)).toEqual(["BEGIN UPDATE t SET a = 1; END; UPDATE t SET a = 2"]);
    });

    it("Db2, com a linha em branco: o corte antes do procedimento vale, e dentro dele nada separa", () => {
      const procedure = "CREATE PROCEDURE p () BEGIN\n  UPDATE t SET a = 1;\n\n  UPDATE t SET a = 2;\nEND";

      expect(texts(`SELECT 1 FROM t\n\n${procedure}`, db2, true)).toEqual(["SELECT 1 FROM t", procedure]);
    });

    it("Informix: a rotina vai até o END PROCEDURE, e depois o `;` volta a separar; sem o fim, todo `;` separa", () => {
      const routine = "CREATE PROCEDURE p () UPDATE t SET a = 1; UPDATE t SET a = 2; END PROCEDURE";

      expect(texts(`${routine}; DROP TABLE x`, informix)).toEqual([routine, "DROP TABLE x"]);
      expect(texts("CREATE PROCEDURE p () UPDATE t SET a = 1; UPDATE t SET a = 2; UPDATE t SET a = 3", informix)).toEqual(["CREATE PROCEDURE p () UPDATE t SET a = 1", "UPDATE t SET a = 2", "UPDATE t SET a = 3"]);
    });

    it("o `BEGIN` fora de rotina não é bloco no PostgreSQL e no Informix: cada `;` separa", () => {
      expect(texts("BEGIN; UPDATE t SET a = 1; COMMIT", postgres)).toEqual(["BEGIN", "UPDATE t SET a = 1", "COMMIT"]);
      expect(texts("BEGIN WORK; UPDATE t SET a = 1; COMMIT WORK", informix)).toEqual(["BEGIN WORK", "UPDATE t SET a = 1", "COMMIT WORK"]);
    });
  });

  // O código que a aba de uma rotina abre numa consulta (RN-ROTINA-007), como cada banco o guarda ou o Prism o monta. Dividido no `;`, o `DELETE` do meio do corpo rodaria solto.
  describe("o código de uma rotina é um comando só (RN-SQL-001 e RN-ROTINA-007)", () => {
    const body = "BEGIN\n  DELETE FROM a;\n\n  DELETE FROM b;\nEND";
    const routines: readonly (readonly [Engine, string])[] = [
      [sqlServer, `CREATE PROC dbo.limpa AS ${body}`],
      [sqlServer, `CREATE OR ALTER PROCEDURE dbo.limpa @a int AS ${body}`],
      [sqlServer, `ALTER PROCEDURE dbo.limpa AS ${body}`],
      [sqlServer, `alter proc dbo.limpa AS ${body}`],
      [firebird, `CREATE OR ALTER PROCEDURE LIMPA (\n    DIAS INTEGER = 3)\nAS\n${body}`],
      [firebird, `CREATE OR ALTER FUNCTION F (\n    A INTEGER)\nRETURNS INTEGER\nAS\n${body}`],
      [firebird, `ALTER PROCEDURE LIMPA AS ${body}`],
      [firebird, `RECREATE PROCEDURE LIMPA AS ${body}`],
      // A especificação e o corpo vão juntos, e o banco recusa os dois sem executar nada: cada um se executa selecionado.
      [firebird, `CREATE OR ALTER PACKAGE PK\nAS\nBEGIN PROCEDURE P1; END\n\nRECREATE PACKAGE BODY PK\nAS\nBEGIN PROCEDURE P1 AS ${body} END`],
      [oracle, `CREATE OR REPLACE PROCEDURE limpa AS\n${body};`],
      [oracle, `CREATE OR REPLACE PACKAGE pk AS\n  PROCEDURE a;\n  PROCEDURE b;\nEND;`],
      [oracle, `CREATE OR REPLACE PACKAGE BODY pk AS\n  n NUMBER := 6\n    / 2;\n  PROCEDURE a AS ${body};\nEND;`],
      [mariadb, `CREATE DEFINER="root"@"localhost" PROCEDURE "ora"(a INT)\nAS x INT; ${body}`],
      [mariadb, `CREATE DEFINER="root"@"localhost" FUNCTION "ora"(a VARCHAR(10)) RETURN varchar(10) CHARSET latin1\n    DETERMINISTIC\nIS\n  x INT;\n${body}`],
      [mariadb, `CREATE DEFINER="root"@"localhost" PACKAGE "pk" AS PROCEDURE p1(x INT); FUNCTION f1 RETURN INT; END`],
      [mariadb, `CREATE DEFINER="root"@"localhost" PACKAGE BODY "pk" AS n INT; CURSOR c IS SELECT 1; PROCEDURE p1 AS x INT; ${body}; FUNCTION f1 RETURN INT IS ${body}; BEGIN n := 1; m := 2; END`],
      [mariadb, "CREATE PROCEDURE p AS x INT; BEGIN WHILE x IS NULL LOOP DELETE FROM a; END LOOP; FOR i IN 1..3 LOOP DELETE FROM b; END LOOP; END"],
      [mariadb, "CREATE PROCEDURE p() BEGIN FOR i IN 1..3 DO DELETE FROM a; END FOR; DELETE FROM b; END"],
      [mysql, "CREATE DEFINER=`root`@`%` PROCEDURE `p`(IN x INT)\nIF x = 1 THEN DELETE FROM a; DELETE FROM b; END IF"],
      [mysql, "CREATE FUNCTION `f`(x INT) RETURNS varchar(10) CHARACTER SET utf8mb4\n    DETERMINISTIC\nCASE x WHEN 1 THEN RETURN 'a'; ELSE RETURN 'b'; END CASE"],
      [mysql, "CREATE PROCEDURE p() BEGIN DROP TABLE IF EXISTS t; SELECT IF(1, 2, 3), REPEAT('a', 3); l: WHILE TRUE DO LEAVE l; END WHILE; END"],
    ];

    it.each(routines)("banco %i: %j", (engine, sql) => {
      for (const blankLines of [false, true]) expect(texts(sql, engine, blankLines)).toEqual([sql]);
      expect(statementCount(sql, engine)).toBe(1);
      expect(statementHasBody(sql, engine)).toBe(true);
    });

    it("Oracle: a linha só com a barra acaba o bloco, e não vai com ele", () => {
      const spec = "CREATE OR REPLACE PACKAGE pk AS\n  PROCEDURE a;\nEND;";
      const packageBody = `CREATE OR REPLACE PACKAGE BODY pk AS\n  PROCEDURE a AS ${body};\nEND;`;

      for (const slash of ["\n/\n", "\r\n/\r\n", "\n\n  /  \n\n"]) {
        const sql = `${spec}${slash}${packageBody}${slash}SELECT 1 FROM dual`;

        for (const blankLines of [false, true]) expect(texts(sql, oracle, blankLines)).toEqual([spec, packageBody, "SELECT 1 FROM dual"]);
        expect(statementCount(sql, oracle)).toBe(3);
        for (const { text, start, end } of scriptStatements(sql, oracle)) expect(sql.slice(start, end)).toBe(text);
      }
      expect(texts("SELECT 1 FROM dual\n\nBEGIN\n  a;\n\n  b;\nEND;\n/\n\nSELECT 2 FROM dual\n\nSELECT 3 FROM dual", oracle, true)).toEqual([
        "SELECT 1 FROM dual",
        "BEGIN\n  a;\n\n  b;\nEND;",
        "SELECT 2 FROM dual",
        "SELECT 3 FROM dual",
      ]);
      expect(texts(`${spec}\n/`, oracle)).toEqual([spec]);
      expect(statementCount(`${spec}\n/`, oracle)).toBe(1);
    });

    it("Oracle: a barra da divisão, a de dentro de um comentário e a de fora de um bloco não acabam nada", () => {
      const block = "BEGIN\n  /*\n/\n  */\n  x := '\n/\n';\n  y := 4 /\n  2;\nEND;";

      expect(texts(block, oracle)).toEqual([block]);
      expect(texts("SELECT 4\n/\n2 FROM dual", oracle)).toEqual(["SELECT 4\n/\n2 FROM dual"]);
    });

    it("o que só parece o começo de um corpo continua separado no `;`", () => {
      expect(texts("ALTER TRIGGER t INACTIVE; ALTER TRIGGER u INACTIVE", firebird)).toEqual(["ALTER TRIGGER t INACTIVE", "ALTER TRIGGER u INACTIVE"]);
      expect(texts("ALTER PROCEDURE p COMPILE; DELETE FROM a", oracle)).toEqual(["ALTER PROCEDURE p COMPILE", "DELETE FROM a"]);
      expect(texts("ALTER TABLE t ADD a INT; DELETE FROM a", sqlServer)).toEqual(["ALTER TABLE t ADD a INT", "DELETE FROM a"]);
      expect(texts("CREATE TABLE t (package INT); DELETE FROM a", mariadb)).toEqual(["CREATE TABLE t (package INT)", "DELETE FROM a"]);
      expect(texts("CREATE PROCEDURE p() SELECT 1 AS x; DELETE FROM a", mysql)).toEqual(["CREATE PROCEDURE p() SELECT 1 AS x", "DELETE FROM a"]);
      expect(texts("CREATE FUNCTION f(a INT) RETURNS INT RETURN a IS NULL; DELETE FROM a", mariadb)).toEqual(["CREATE FUNCTION f(a INT) RETURNS INT RETURN a IS NULL", "DELETE FROM a"]);
      expect(texts(`CREATE PROCEDURE p AS x INT; BEGIN IF x = 1 THEN DELETE FROM a; END IF; END; DELETE FROM b`, mariadb)).toEqual(["CREATE PROCEDURE p AS x INT; BEGIN IF x = 1 THEN DELETE FROM a; END IF; END", "DELETE FROM b"]);
      // A função `IF(…)` não abre nada: sem isto o que vem depois do `END` passaria por corpo, e o servidor o executaria.
      expect(texts("CREATE PROCEDURE p() BEGIN SELECT IF(1, 2, 3); END; DELETE FROM b", mysql)).toEqual(["CREATE PROCEDURE p() BEGIN SELECT IF(1, 2, 3); END", "DELETE FROM b"]);
      expect(texts("CREATE PACKAGE BODY pk AS PROCEDURE a AS BEGIN b; END; BEGIN c; END; DELETE FROM b", mariadb)).toEqual(["CREATE PACKAGE BODY pk AS PROCEDURE a AS BEGIN b; END; BEGIN c; END", "DELETE FROM b"]);
    });

    it("MariaDB: a especificação e o corpo do package, sem `;` entre eles, só se separam na linha em branco", () => {
      const spec = "CREATE PACKAGE pk AS PROCEDURE p1; END";
      const packageBody = `CREATE PACKAGE BODY pk AS PROCEDURE p1 AS ${body}; END`;

      expect(texts(`${spec}\n\n${packageBody}`, mariadb, true)).toEqual([spec, packageBody]);
      // Sem ela vão juntos, e o banco recusa os dois sem executar nada.
      expect(texts(`${spec}\n\n${packageBody}`, mariadb)).toEqual([`${spec}\n\n${packageBody}`]);
    });
  });

  // A garantia que importa: o script manda à API só pedaços que ela aceita como um comando (`statementCount` é a conta dela), e o número de pedaços é
  // a conta do texto inteiro. Nos três bancos, com textos dos testes de `statementCount`.
  describe("cada pedaço é um comando para a API, e o texto inteiro dá a conta dela", () => {
    const samples = [
      "UPDATE t SET a = 1; UPDATE t SET a = 2",
      "UPDATE t SET a = 1 WHERE b = 'x;y'; UPDATE t SET a = 2 -- fim; aqui",
      ";;UPDATE t SET a = 1; /* ; */ UPDATE t SET a = 2;;",
      "SELECT 'a; UPDATE t SET a = 2' FROM t; SELECT 1 AS \"b;c\" FROM t",
      "UPDATE t SET a = 1; CREATE PROCEDURE p () UPDATE t SET a = 2; UPDATE t SET a = 3; END PROCEDURE; SELECT 1",
      "UPDATE t SET a = 1; CREATE PROCEDURE p () LANGUAGE SQL BEGIN UPDATE t SET a = 1; UPDATE t SET a = 2; END",
      "CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT case when true then 1 end; SELECT 2; END; SELECT 3; SELECT 4",
      "CREATE TRIGGER g AFTER INSERT ON t FOR EACH ROW BEGIN ATOMIC UPDATE t SET a = 1; UPDATE t SET a = 2; END",
      "CREATE PROCEDURE a () SELECT 1; SELECT 2; END PROCEDURE; CREATE PROCEDURE b () UPDATE t SET a = 1; UPDATE t SET a = 2;",
      "UPDATE t SET a = 1 { ; UPDATE t SET a = 2 ; }; SELECT 1",
      "bloco: BEGIN UPDATE t SET a = 1; UPDATE t SET a = 2; END bloco",
      "create function g() returns int as $f$ begin return 1; end; $f$ language plpgsql; select 2",
    ];

    it.each(samples.flatMap((sql) => [postgres, db2, informix].map((engine) => [engine, sql] as const)))("banco %i: %j", (engine, sql) => {
      const pieces = scriptStatements(sql, engine);

      expect(pieces).toHaveLength(statementCount(sql, engine));
      for (const piece of pieces) {
        expect(statementCount(piece.text, engine)).toBe(1);
        expect(sql.slice(piece.start, piece.end)).toBe(piece.text);
      }
    });

    it.each(samples.flatMap((sql) => [postgres, db2, informix].map((engine) => [engine, sql.replaceAll("; ", ";\n\n")] as const)))("com a linha em branco, banco %i: %j", (engine, sql) => {
      const pieces = scriptStatements(sql, engine, { blankLines: true });

      for (const [index, piece] of pieces.entries()) {
        expect(statementCount(piece.text, engine)).toBe(1);
        expect(sql.slice(piece.start, piece.end)).toBe(piece.text);
        if (index > 0) expect(piece.start).toBeGreaterThanOrEqual(pieces[index - 1].end);
      }
    });
  });
});
