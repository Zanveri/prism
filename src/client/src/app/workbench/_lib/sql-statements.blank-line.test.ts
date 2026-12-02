import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui";

import { splitStatements, statementAt, statementCount } from "./sql-statements";

const postgres: Engine = 1;
const db2: Engine = 2;
const informix: Engine = 3;
const engines = [postgres, db2, informix] as const;

/** Os comandos do texto com a preferência "A linha em branco separa os comandos" ligada (RN-SQL-018). */
const texts = (sql: string, engine?: Engine) => splitStatements(sql, engine, { blankLines: true }).map((statement) => statement.text);

/** Quantos comandos, com a linha em branco ligada. */
const count = (sql: string, engine?: Engine) => texts(sql, engine).length;

/** `§` marca o cursor: o comando que o Ctrl+Enter sem seleção envia, com a linha em branco ligada (ou desligada, com `blankLines: false`). */
function at(marked: string, engine?: Engine, blankLines = true): string | null {
  const offset = marked.indexOf("§");
  return statementAt(marked.replace("§", ""), offset, engine, { blankLines })?.text ?? null;
}

describe("a linha em branco separa o comando do cursor (corte total fora de strings, comentários e blocos)", () => {
  it.each(engines)("dois SELECT separados por uma linha em branco são dois comandos, e o cursor fica com o dele (banco %i)", (engine) => {
    const sql = "SELECT * FROM a\nWHERE x = 1\n\nSELECT * FROM b";

    expect(texts(sql, engine)).toEqual(["SELECT * FROM a\nWHERE x = 1", "SELECT * FROM b"]);
    expect(at("SELECT * FROM a\nWHERE §x = 1\n\nSELECT * FROM b", engine)).toBe("SELECT * FROM a\nWHERE x = 1");
    expect(at("SELECT * FROM a\nWHERE x = 1§\n\nSELECT * FROM b", engine)).toBe("SELECT * FROM a\nWHERE x = 1");
    expect(at("SELECT * FROM a\nWHERE x = 1\n\n§SELECT * FROM b", engine)).toBe("SELECT * FROM b");
    expect(at("SELECT * FROM a\nWHERE x = 1\n\nSELECT * FROM b§", engine)).toBe("SELECT * FROM b");
  });

  it.each(engines)("corta também quando há número, rascunho ou cláusula solta após linha em branco (banco %i)", (engine) => {
    const sql = "\nselect *\n  from production_plans\n\n139485234\n";
    expect(texts(sql, engine)).toEqual(["select *\n  from production_plans", "139485234"]);

    const start = sql.indexOf("select");
    const end = sql.indexOf("production_plans") + "production_plans".length;
    for (let offset = start; offset <= end; offset++) {
      expect(statementAt(sql, offset, engine, { blankLines: true })?.text, `offset ${offset}`).toBe("select *\n  from production_plans");
    }

    expect(texts("DELETE FROM t\n\nWHERE id = 1", engine)).toEqual(["DELETE FROM t", "WHERE id = 1"]);
    expect(texts("SELECT 1 FROM t\n\n139485234", engine)).toEqual(["SELECT 1 FROM t", "139485234"]);
  });

  it("corta corretamente quando há comando com ponto e vírgula acima e rascunho abaixo separados por linha em branco", () => {
    const sql = [
      "select * from production_plans",
      "where id = 234;",
      "",
      "select *",
      "  from production_plans",
      "",
      "139485234",
    ].join("\n");

    expect(texts(sql, informix)).toEqual([
      "select * from production_plans\nwhere id = 234",
      "select *\n  from production_plans",
      "139485234",
    ]);
    const blockStart = sql.indexOf("select *\n");
    const blockEnd = sql.indexOf("  from production_plans") + "  from production_plans".length;
    for (let offset = blockStart; offset <= blockEnd; offset++) {
      expect(statementAt(sql, offset, informix, { blankLines: true })?.text, `offset ${offset}`).toBe("select *\n  from production_plans");
    }
  });

  it("a linha só com espaços e tabulações também é branca, e várias linhas em branco seguidas separam uma vez", () => {
    expect(texts("SELECT 1\n  \t \nSELECT 2")).toEqual(["SELECT 1", "SELECT 2"]);
    expect(texts("SELECT 1\n\n\n\nSELECT 2\n\n\nSELECT 3\n\n")).toEqual(["SELECT 1", "SELECT 2", "SELECT 3"]);
  });

  it("a quebra de linha sozinha não separa: sem linha em branco, é um comando só, como antes", () => {
    expect(texts("SELECT 1\nSELECT 2")).toEqual(["SELECT 1\nSELECT 2"]);
  });

  it("fim de linha CRLF (o do Windows), nos três bancos", () => {
    for (const engine of engines) expect(texts("SELECT 1\r\n\r\nSELECT 2\r\n", engine), String(engine)).toEqual(["SELECT 1", "SELECT 2"]);
  });

  it("`start` e `end` apontam o trecho exato, e o texto é o que vai ao banco", () => {
    const sql = "  SELECT 1  \n\n  SELECT 2  ";
    const statements = splitStatements(sql, postgres, { blankLines: true });

    expect(statements).toEqual([
      { text: "SELECT 1", start: 2, end: 10 },
      { text: "SELECT 2", start: 16, end: 24 },
    ]);
    for (const statement of statements) expect(sql.slice(statement.start, statement.end)).toBe(statement.text);
  });

  it("o comentário logo acima do comando vai com ele, e o que tem uma linha em branco antes do comando, não; o logo abaixo fica com o de cima", () => {
    expect(texts("SELECT 1\n-- ainda do 1\n\n-- solto\n\n-- do 2\nSELECT 2")).toEqual(["SELECT 1\n-- ainda do 1", "-- do 2\nSELECT 2"]);
    expect(texts("-- título solto\n\nSELECT 1")).toEqual(["SELECT 1"]);
    expect(texts("/* título */\nSELECT 1")).toEqual(["/* título */\nSELECT 1"]);
    expect(texts("SELECT 1;\n\n-- solto\n\nSELECT 2;")).toEqual(["SELECT 1", "SELECT 2"]);
  });

  it("o comentário entre o fim e a linha em branco não esconde a linha em branco, nem a do `--` que acaba na quebra de linha", () => {
    expect(texts("SELECT 1 -- um\n\nSELECT 2")).toEqual(["SELECT 1 -- um", "SELECT 2"]);
    expect(texts("SELECT 1 /* um */\n\nSELECT 2")).toEqual(["SELECT 1 /* um */", "SELECT 2"]);
    expect(texts("SELECT 1\n-- um\n\nSELECT 2", informix)).toEqual(["SELECT 1\n-- um", "SELECT 2"]);
  });
});

describe("onde a linha em branco nunca separa", () => {
  it.each(engines)("dentro de texto entre aspas simples e de nome entre aspas duplas (banco %i)", (engine) => {
    expect(count("SELECT 'a\n\nSELECT b' FROM t", engine)).toBe(1);
    expect(count('SELECT "a\n\nSELECT" FROM t', engine)).toBe(1);
  });

  it.each(engines)("dentro de comentário de bloco, e o comentário sozinho não é comando (banco %i)", (engine) => {
    expect(count("SELECT 1 /*\n\nSELECT 2 */ FROM t", engine)).toBe(1);
    expect(texts("SELECT 1 FROM t\n\n-- SELECT 2 FROM t\n", engine)).toEqual(["SELECT 1 FROM t\n\n-- SELECT 2 FROM t"]);
  });

  it("Informix: dentro de { … }", () => {
    expect(count("SELECT 1 {\n\nSELECT 2 } FROM t", informix)).toBe(1);
  });

  it("PostgreSQL: dentro de $$ … $$ e de $fn$ … $fn$", () => {
    expect(count("CREATE FUNCTION f() RETURNS int AS $$\nSELECT 1\n\nSELECT 2\n$$ LANGUAGE sql", postgres)).toBe(1);
    expect(count("DO $fn$\nBEGIN\n\n  PERFORM 1;\n\nEND\n$fn$", postgres)).toBe(1);
  });

  it("Db2: no bloco a linha em branco não separa até o fim do texto (CREATE PROCEDURE, FUNCTION, TRIGGER e BEGIN)", () => {
    const procedure = "CREATE PROCEDURE p ()\nBEGIN\n  SET x = (SELECT 1 FROM t)\n\n  INSERT INTO log VALUES (x);\nEND\n\nSELECT 2 FROM t";
    const trigger = "CREATE TRIGGER trg AFTER INSERT ON t\nREFERENCING NEW AS n\nFOR EACH ROW\n\nUPDATE x SET a = n.a";
    const compound = "BEGIN\n  DECLARE x INT DEFAULT 0\n\n  SELECT 1 FROM t;\nEND";

    for (const sql of [procedure, trigger, compound]) expect(texts(sql, db2), sql).toEqual(splitStatements(sql, db2).map((statement) => statement.text));
    expect(texts(procedure, db2)).toEqual(["CREATE PROCEDURE p ()\nBEGIN\n  SET x = (SELECT 1 FROM t)\n\n  INSERT INTO log VALUES (x)", "END\n\nSELECT 2 FROM t"]);
  });

  it("Db2: o BEGIN depois de uma linha em branco separa o comando de cima e segura o bloco até o fim do texto", () => {
    const sql = "SELECT COUNT(*) FROM log\n\nBEGIN\n  DECLARE n INT DEFAULT 0;\n  purge: LOOP\n\n    DELETE FROM log;\n    LEAVE purge;\n  END LOOP;\nEND";
    expect(texts(sql, db2)).toEqual([
      "SELECT COUNT(*) FROM log",
      "BEGIN\n  DECLARE n INT DEFAULT 0",
      "purge: LOOP\n\n    DELETE FROM log",
      "LEAVE purge",
      "END LOOP",
      "END",
    ]);
  });

  it("Informix: na rotina a linha em branco não separa até o END PROCEDURE ou END FUNCTION; depois dele, volta a separar", () => {
    const sql = "CREATE PROCEDURE p ()\n  DEFINE x INT;\n  LET x = (SELECT COUNT(*) FROM t)\n\n  INSERT INTO log VALUES (x);\nEND PROCEDURE;\n\nSELECT * FROM t\n\nSELECT * FROM u";

    expect(texts(sql, informix)).toEqual(["CREATE PROCEDURE p ()\n  DEFINE x INT", "LET x = (SELECT COUNT(*) FROM t)\n\n  INSERT INTO log VALUES (x)", "END PROCEDURE", "SELECT * FROM t", "SELECT * FROM u"]);
    expect(count("CREATE FUNCTION f () RETURNING INT;\n  DEFINE x INT;\n  LET x = 1\n\n  INSERT INTO log VALUES (x);\n  RETURN x;\nEND FUNCTION", informix)).toBe(5);
  });

  it("PostgreSQL: no BEGIN ATOMIC … END a linha em branco não separa; depois do END, separa", () => {
    const sql = "CREATE FUNCTION f() RETURNS int LANGUAGE sql\nBEGIN ATOMIC\n  SELECT 1\n\n  SELECT 2;\nEND\n\nSELECT f()";

    expect(texts(sql, postgres)).toEqual(["CREATE FUNCTION f() RETURNS int LANGUAGE sql\nBEGIN ATOMIC\n  SELECT 1\n\n  SELECT 2", "END", "SELECT f()"]);
  });
});

describe("o cursor numa linha em branco que separou executa o comando de cima, como no DBeaver (RN-SQL-018)", () => {
  it.each(engines)("na linha que separa, com ou sem espaços, e em qualquer uma de várias linhas em branco, é o de cima (banco %i)", (engine) => {
    expect(at("SELECT 1 FROM t\n§\nSELECT 2 FROM t", engine)).toBe("SELECT 1 FROM t");
    expect(at("SELECT 1 FROM t\n  §\t\nSELECT 2 FROM t", engine)).toBe("SELECT 1 FROM t");
    expect(at("SELECT 1 FROM t\n\n\n§\n\nSELECT 2 FROM t", engine)).toBe("SELECT 1 FROM t");
    expect(at("SELECT 1 FROM t\r\n§\r\nSELECT 2 FROM t", engine)).toBe("SELECT 1 FROM t");
  });

  it("entre o comentário solto e o comando de baixo também é o de cima", () => {
    expect(at("SELECT 1\n\n-- solto\n§\nSELECT 2")).toBe("SELECT 1");
    expect(at("SELECT 1\n§\n-- solto\n\nSELECT 2")).toBe("SELECT 1");
  });

  it("na linha em branco que só separou do comando de baixo o comentário de cima, sem comando acima, nada: o executor diz que não há comando", () => {
    expect(at("-- título\n§\nSELECT 1")).toBeNull();
    expect(at("/* título */\n\n§\nSELECT 1", informix)).toBeNull();
    expect(at("/* título */\n§\n\nSELECT 1", informix)).toBeNull();
  });

  it.each(engines)("na linha em branco do começo do texto, sem nada acima, nada também abaixo: nem o DELETE de baixo vai (banco %i)", (engine) => {
    expect(at("§\n\nSELECT 1", engine)).toBeNull();
    expect(at("\n§\nSELECT 1", engine)).toBeNull();
    expect(at("  §\t\n\nSELECT 1", engine)).toBeNull();
    expect(at("§\nSELECT 1;", engine)).toBeNull();
    expect(at("§\n-- título\n\nSELECT 1", engine)).toBeNull();
    expect(at("-- título\n\n-- do DELETE\n§\nDELETE FROM t WHERE id = 1;", engine)).toBeNull();
    expect(at("§\n\nDELETE FROM t\n\nWHERE id = 1", engine)).toBeNull();
    // Na linha do comando, logo depois das linhas em branco, é ele.
    expect(at("\n\n§SELECT 1", engine)).toBe("SELECT 1");
    // Com a preferência desligada, vale a resposta de antes: o comando seguinte.
    expect(at("§\n\nDELETE FROM t WHERE id = 1;", engine, false)).toBe("DELETE FROM t WHERE id = 1");
  });

  it("depois do último comando, é o último, como antes", () => {
    expect(at("SELECT 1;\n\nSELECT 2;\n\n§")).toBe("SELECT 2");
    expect(at("SELECT 1\n\nSELECT 2\n§")).toBe("SELECT 2");
  });

  it("a linha em branco dentro de texto entre aspas não separa", () => {
    expect(at("SELECT 'a\n§\nb' FROM t\n\nSELECT 2")).toBe("SELECT 'a\n\nb' FROM t");
  });

  it("na linha do comentário solto, fora da linha em branco, vale a regra de antes: o comando seguinte", () => {
    expect(at("SELECT 1\n\n-- sol§to\n\nSELECT 2")).toBe("SELECT 2");
  });

  it("na linha em branco entre múltiplos comentários soltos continua no comando de cima, sem pular para o de baixo", () => {
    expect(at("SELECT 1\n\n-- c1\n§\n-- c2\n\nSELECT 2")).toBe("SELECT 1");
    expect(at("SELECT 1\n-- c1\n§\n-- c2\n\nSELECT 2")).toBe("SELECT 1\n-- c1");
  });

  it("no comentário solto do topo separado por linha em branco (ex.: consulta comentada com Ctrl+/), não executa o comando de baixo", () => {
    expect(at("-- §SELECT /* x */ FROM a\n\nSELECT * FROM b")).toBeNull();
    expect(at("-- SELECT * FROM a§\n\nSELECT * FROM b")).toBeNull();
    expect(at("/* SELECT * FROM a§ */\n\nSELECT * FROM b")).toBeNull();
    // Sem linha em branco entre o comentário do topo e o comando, o comentário é cabeçalho dele
    expect(at("-- cabeçalho§\nSELECT * FROM b\n\nSELECT * FROM c")).toBe("-- cabeçalho\nSELECT * FROM b");
  });
});

describe("o `;` continua como antes, com a linha em branco ligada (RN-SQL-002 e RN-SQL-018)", () => {
  it("o cursor na linha em branco depois de um `;` fica com o comando seguinte, como antes, e não executa de novo o de cima", () => {
    expect(at("DELETE FROM t WHERE id = 1;\n§\nSELECT * FROM t;")).toBe("SELECT * FROM t");
    expect(at("SELECT 1;\n§\nSELECT 2")).toBe("SELECT 2");
    expect(at("SELECT 1;\n\n\n§\n\nSELECT 2;")).toBe("SELECT 2");
    // O comentário solto depois do `;` não muda a resposta: o de cima terminou no `;`.
    expect(at("SELECT 1;\n\n-- solto\n§\nSELECT 2;")).toBe("SELECT 2");
    expect(at("SELECT 1 FROM t\n\nSELECT 2 FROM t;\n§\nSELECT 3 FROM t")).toBe("SELECT 3 FROM t");
  });

  it.each([
    [postgres, "DELETE FROM t WHERE id = 1;\n\nSELECT * FROM t;"],
    [postgres, "SELECT 1;\n  \n\nSELECT 2;\n\n"],
    [postgres, "SELECT 1;\n\t\nSELECT 2\n"],
    [informix, "UPDATE t SET a = 1;\n\nDELETE FROM t;\n"],
    [db2, "CREATE PROCEDURE p ()\nBEGIN\n  SET x = 1;\n\n  SET y = 2;\nEND;\n\nSELECT 1 FROM t;"],
    [db2, "BEGIN\n  DECLARE x INT DEFAULT 0;\n\n  SET x = 1;\nEND"],
    [informix, "CREATE PROCEDURE p ()\n  DEFINE x INT;\n\n  LET x = 1;\nEND PROCEDURE;\n\nSELECT 1 FROM t;"],
  ])("sem corte da linha em branco, o comando do cursor é o de antes em todas as posições (banco %i: %j)", (engine, sql) => {
    for (let offset = 0; offset <= sql.length; offset++) {
      expect(statementAt(sql, offset, engine, { blankLines: true }), `posição ${offset}`).toEqual(statementAt(sql, offset, engine, { blankLines: false }));
    }
  });

  it("as respostas do comando do cursor sem linha em branco não mudam", () => {
    const sql = "select 1; select 2";
    expect(at("select 1; select §2")).toBe("select 2");
    expect(at("select 1;§ select 2")).toBe("select 1");
    expect(at("select 1; §select 2")).toBe("select 2");
    expect(at("select 1;§select 2")).toBe("select 1");
    expect(at("select 1; select 2;  \n §")).toBe("select 2");
    expect(at("select 1;\nselect 2; -- conferido§")).toBe("select 2");
    expect(at("select 'a;§b' from t; select 2")).toBe("select 'a;b' from t");
    expect(statementAt("", 0, postgres, { blankLines: true })).toBeNull();
    expect(statementAt(" ; ;\n", 3, postgres, { blankLines: true })).toBeNull();
    for (const engine of engines) expect(texts(sql, engine)).toEqual(["select 1", "select 2"]);
  });

  it("com a linha em branco desligada, nada muda: dois SELECT separados só pela linha em branco vão juntos, e o cursor na linha em branco fica com o de baixo", () => {
    const sql = "SELECT 1 FROM t\n\nSELECT 2 FROM t";

    expect(splitStatements(sql)).toHaveLength(1);
    expect(splitStatements(sql, db2, { blankLines: false })).toHaveLength(1);
    expect(at("SELECT 1 FROM t\n\nSELECT §2 FROM t", postgres, false)).toBe(sql);
    expect(at("SELECT 1;\n§\nSELECT 2", postgres, false)).toBe("SELECT 2");
    expect(at("§\n\nSELECT 1", postgres, false)).toBe("SELECT 1");
  });

  it("a conta da seleção continua só pelo `;`: a linha em branco não divide a seleção (RN-SQL-001)", () => {
    for (const engine of engines) {
      expect(statementCount("SELECT 1 FROM t\n\nSELECT 2 FROM t", engine)).toBe(1);
      expect(statementCount("SELECT 1 FROM t;\n\nSELECT 2 FROM t", engine)).toBe(2);
    }
  });

  it("o comando que a linha em branco separou é um comando só para o executor", () => {
    const sql = "SELECT 1 FROM t\n\nSELECT 2 FROM t\n\nUPDATE t SET a = 1\nWHERE b = 2";
    for (const engine of engines) for (const statement of texts(sql, engine)) expect(statementCount(statement, engine), statement).toBe(1);
  });

  it("texto de 1 MB com linhas em branco separa sem custo quadrático", () => {
    const line = "select id, nome, 'a;b' as texto, \"col;x\" from producao.apontamento\nwhere id = 42 -- comentário; aqui\n\n";
    const sql = line.repeat(Math.ceil((1024 * 1024) / line.length));

    const startedAt = performance.now();
    const statements = splitStatements(sql, postgres, { blankLines: true });
    const elapsed = performance.now() - startedAt;

    expect(statements).toHaveLength(sql.length / line.length);
    expect(elapsed).toBeLessThan(2000);
  });
});
