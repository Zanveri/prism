import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui/engine-tag";

import { hasStatement, isInsideComment, matchingParenthesis, scriptStatements, splitStatements, sqlTokens, statementCount, unclosedConstruct, visitCode, type Unclosed } from "./sql-statements";

/*
 * O que cada banco lê como texto, nome entre delimitadores e comentário (RN-SQL-002), banco a banco. Os casos de SQLite, MySQL, MariaDB, SQL Server, Firebird,
 * DuckDB, ClickHouse e Databricks foram conferidos no próprio banco ou no leitor oficial dele; os do Oracle e do BigQuery seguem a documentação.
 */

type Bank = {
  name: string;
  engine: Engine;
  /** Trechos que o banco lê inteiros como texto, nome ou comentário: o `;`, o `?` e a aspa de dentro não são código. */
  opaque: string[];
  /** Trechos que parecem abrir um texto, um nome ou um comentário de outro banco, e que neste acabam antes do `;` de dentro. */
  code: string[];
  /** Textos que terminam com alguma coisa aberta. */
  unclosed: [string, Unclosed][];
};

/** O `E'...'` do PostgreSQL e do DuckDB, que continua na linha de baixo com o mesmo escape. */
const continued = ["E'a'\n'\\';?'", "E'a'\r'\\';?'", "e'a' -- c\n \t'\\';?'", "E'a'\n-- c\n'b'\n'\\';?'"];

const banks: Bank[] = [
  {
    name: "SQLite",
    engine: 4,
    opaque: ["'a;?'", "'a\\'", "'it''s;?'", '";?"', "[/*;?]", "[--;?]", "[';?]", "[a[;?]", "`';?`", "`a``;?`", "/* a /* ;? */", "$a(';?)", "@a(;?)", ":a(\";?)", "#a::b(;?)"],
    code: ["E'\\';'", "[a]];]", "/* a /* b */;*/", "a$b(1);", "(1);"],
    unclosed: [["'a", "text"], ['"a', "quoted"], ["`a", "quoted"], ["[a", "quoted"], ["/* a", "comment"], ["-- a\rb", "comment"], ["$a(", "text"], ["$a(1 2)", "text"]],
  },
  ...([["MySQL", 5], ["MariaDB", 6]] as const).map(
    ([name, engine]): Bank => ({
      name,
      engine,
      opaque: ["'a\\';?'", "'it''s;?'", '"a\\";?"', '"a"";?"', "`a\\`", "`';?`", "`a``;?`", "/* a /* ;? */", "# ;?'\n", "-- ;?'\n", "--\t;?'\n", "--\u0001;?'\n", "--\n", "-- a\r;?\n", "--';?'", "/* ! ;? */", "/*+ ;?' */", "2 */* ;?' */"],
      code: ["--1;", "--\u00a0;", "[;", "$$;$$", "/*! ; */", "/*!50000 ; */", "/*M! ; */", "/*M!100100 ; */"],
      unclosed: [["'a\\'", "text"], ['"a\\"', "quoted"], ["`a", "quoted"], ["/* a", "comment"], ["/*! a", "comment"], ["# a", "comment"], ["--", "comment"]],
    }),
  ),
  {
    name: "SQL Server",
    engine: 7,
    opaque: ["'a;?'", "'a\\'", "N'it''s;?'", '";?"', "[/*;?]", "[--;?]", "[';?]", '[";?]', "[a]]';?]", "/* a /* b */ ;?' */", "-- ;?'\n", "-- ;?'\r", "$\t-- ;?'\n", "$\n-- ;?'\n", "$1-- ;?'\n", "$1e-- ;?'\n", "1e-1e-- ;?'\n", "a$-- ;?'\n", "$--- ;?'\n"],
    code: ["'a\\';'", "`;`", "# ;", "$$;$$", "E'\\';'", "[a];]", "-- a\r;\n", "1e--;", "1.5E--;", "1.e--;", ".5e--;", "$--;", "$  --;", "€--;", "\\--;", "$1,000e--;"],
    unclosed: [["'a", "text"], ['"a', "quoted"], ["[a", "quoted"], ["[a]]", "quoted"], ["/* a /* b */", "comment"], ["-- a", "comment"]],
  },
  {
    name: "Oracle",
    engine: 8,
    opaque: ["'a;?'", "'a\\'", "'it''s;?'", '";?"', "q'[it's;?]'", "Q'{it's;?}'", "q'(it's;?)'", "q'<it's;?>'", "q'!it's;?!'", "q'xit's;?x'", "nq'[it's;?]'", "NQ'{it's;?}'", "/* a /* ;? */", "-- ;?'\n"],
    code: ["'a\\';'", "aq'[a';", "xnq'[a';", "`;`", "[;]", "# ;", "$$;$$", "/* a /* b */;*/"],
    unclosed: [["'a", "text"], ["q'[a'", "text"], ["q'[a]", "text"], ["q'", "text"], ['"a', "quoted"], ["/* a", "comment"]],
  },
  {
    name: "Firebird",
    engine: 9,
    opaque: ["'a;?'", "'a\\'", "'it''s;?'", '";?"', "q'[it's;?]'", "Q'{it's;?}'", "q'(it's;?)'", "q'<it's;?>'", "q'!it's;?!'", "q'xit's;?x'", "/* a /* ;? */", "-- ;?'\n", "-- ;?'\r"],
    code: ["'a\\';'", "nq'[a';", "aq'[a';", "`;`", "[;]", "# ;", "$$;$$"],
    unclosed: [["'a", "text"], ["q'[a'", "text"], ['"a', "quoted"], ["/* a", "comment"]],
  },
  {
    name: "DuckDB",
    engine: 10,
    opaque: ["'a;?'", "'a\\'", "'it''s;?'", '";?"', "E'\\';?'", "e'a\\\\'", "$$';?$$", "$$/*;?$$", "$x$ $$ ';? $x$", "/* a /* b */ ;?' */", "-- ;?'\n", "-- ;?'\r", ...continued],
    code: ["'a\\';'", "'a'\n'\\';'", "a$$;$$", "a$x$;$x$", "$1$;$1$", "`;`", "[1, 2];", "# ;", "nE'\\';'"],
    unclosed: [["'a", "text"], ["E'a\\'", "text"], ["$$a", "dollar"], ["$x$a$$", "dollar"], ['"a', "quoted"], ["/* a /* b */", "comment"]],
  },
  {
    name: "ClickHouse",
    engine: 11,
    opaque: ["'a\\';?'", "'it''s;?'", '"a\\";?"', '"a"";?"', "`a\\`;?`", "`a``;?`", "$$';?$$", "$1$';?$1$", "/* a /* b */ ;?' */", "# ;?'\n", "#! ;?'\n", "-- ;?'\n", "// ;?'\n", "-- a\r;?\n", "‘';?’", "“';?”"],
    code: ["a$$;$$", "$a$;", "[1, 2];", "'a\\\\';'"],
    unclosed: [["'a\\'", "text"], ['"a\\"', "quoted"], ["`a\\`", "quoted"], ["‘a", "text"], ["“a", "quoted"], ["/* a /* b */", "comment"], ["# a", "comment"]],
  },
  {
    name: "BigQuery",
    engine: 12,
    opaque: ["'a\\';?'", '"a\\";?"', '"it\'s;?"', "'''a'b;?''c'''", '"""a"b;?""c"""', "'''a\\''';?'''", "r'\\d;?'", 'R"\\d;?"', "r'''a'b\\;?'''", "rb'a;?'", "`d.t--x;?`", "`';?`", "# ;?'\n", "#/* ;?\n", "/* a /* ;? */", "-- ;?'\n", "-- ;?'\r"],
    code: ["r'a\\';'", "[1, 2];", "$$;$$", "/* a /* b */;*/"],
    unclosed: [["'a\\'", "text"], ["'''a'", "text"], ["'''a''", "text"], ['"a', "quoted"], ["`a", "quoted"], ["/* a", "comment"], ["# a", "comment"]],
  },
  {
    name: "Databricks",
    engine: 13,
    opaque: ["'a\\';?'", "'it''s;?'", '"a\\";?"', '"it\'s;?"', "r'\\d;?'", "R\"a;?\\\"", "r'a\\'", "`';?`", "`a``;?`", "/* a /* b */ ;?' */", "-- ;?'\n", "-- ;?'\r"],
    code: ["r'a\\';'", "ar'\\\\';'", "# ;", "x[0];", "$$;$$"],
    unclosed: [["'a\\'", "text"], ['"a\\"', "quoted"], ["r'a", "text"], ["`a", "quoted"], ["/* a /* b */", "comment"]],
  },
];

/** O texto só com os caracteres que `visitCode` entrega. */
function codeOf(sql: string, engine: Engine): string {
  let code = "";
  visitCode(sql, engine, (position) => (code += sql[position]));
  return code;
}

describe.each(banks)("o que o $name lê como texto, nome e comentário (RN-SQL-002)", ({ engine, opaque, code, unclosed }) => {
  it.each(opaque)("o que está dentro não é código: %j", (piece) => {
    // O espaço na frente deixa o prefixo de fora do trecho, e o `x` faz do trecho um pedaço do comando também quando ele é um comentário.
    const first = `SELECT x ${piece}`;
    const sql = `${first}; SELECT 2`;

    expect(statementCount(sql, engine)).toBe(2);
    expect(splitStatements(sql, engine).map((statement) => statement.text)).toEqual([first.trim(), "SELECT 2"]);
    expect(scriptStatements(sql, engine).map((statement) => statement.text)).toEqual([first.trim(), "SELECT 2"]);
    expect(codeOf(sql, engine)).not.toContain("?");
    expect(codeOf(sql, engine).endsWith("; SELECT 2")).toBe(true);
    expect(unclosedConstruct(sql, engine)).toBeNull();
    expect(matchingParenthesis(`(x ${piece.replaceAll("?", "(")} )`, 0, engine)).toBe(piece.length + 4);
  });

  it.each(code)("o `;` de dentro é código: %j", (piece) => {
    expect(codeOf(`SELECT x ${piece}`, engine)).toContain(";");
    expect(sqlTokens(`SELECT x ${piece}`, engine).some((token) => token.text === ";")).toBe(true);
  });

  it.each(unclosed)("não fecha: %j", (piece, kind) => {
    expect(unclosedConstruct(`SELECT x ${piece}`, engine)).toBe(kind);
  });
});

describe("o comentário executável do MySQL e do MariaDB", () => {
  const engines: Engine[] = [5, 6];

  it.each(engines)("o que está dentro é comando, e a marca não (banco %i)", (engine) => {
    const words = (sql: string) => sqlTokens(sql, engine).map((token) => token.text);

    expect(words("/*!50000 DROP TABLE t */")).toEqual(["drop", "table", "t"]);
    expect(words("/*M!100100 DROP TABLE t */")).toEqual(["drop", "table", "t"]);
    expect(words("SELECT /*!2*/*3")).toEqual(["select", "2", "*", "3"]);
    expect(words("SELECT 2*/*c*/3")).toEqual(["select", "2", "*", "3"]);
    expect(words("SELECT 1 /*! , '*/' /* c */ */ , 4")).toEqual(["select", "1", ",", "'", ",", "4"]);
  });

  it.each(engines)("é um comando para executar, e não só um comentário (banco %i)", (engine) => {
    expect(hasStatement("/*!40101 SET NAMES utf8 */;", engine)).toBe(true);
    expect(hasStatement("/* SET NAMES utf8 */;", engine)).toBe(false);
    expect(splitStatements("/*!40101 SET NAMES utf8 */;\nSELECT 1;", engine).map((statement) => statement.text)).toEqual(["/*!40101 SET NAMES utf8 */", "SELECT 1"]);
    expect(isInsideComment("/*!40101 set NAMES */", 10, engine)).toBe(false);
    expect(isInsideComment("/* 40101 set NAMES */", 10, engine)).toBe(true);
  });
});

it.each<[string, Engine, number]>([
  ["DuckDB", 10, 3],
  ["ClickHouse", 11, 3],
  ["SQLite", 4, 3],
  ["SQL Server", 7, 1],
  ["Db2", 2, 1],
])("o BEGIN do %s (banco %i): onde ele só abre a transação, o `;` depois dele separa", (_, engine, count) => {
  expect(statementCount("BEGIN; INSERT INTO t VALUES (1); COMMIT", engine)).toBe(count);
  expect(statementCount("CREATE TRIGGER g AFTER INSERT ON t BEGIN DELETE FROM u; END", engine === 4 ? 2 : engine)).toBe(1);
});

describe("o E'...' do PostgreSQL, que continua na linha de baixo", () => {
  it.each(continued)("a barra invertida escapa a aspa em todas as partes: %j", (piece) => expect(splitStatements(`SELECT ${piece}; SELECT 2`, 1)).toHaveLength(2));

  it("o texto comum que continua não ganha a barra", () => expect(splitStatements("SELECT 'a'\n'\\'; SELECT 2; --'", 1)).toHaveLength(2));
});

it("no SQL Server o sinal de moeda é um pedaço, e o $ no meio de um nome é parte dele", () => {
  expect(sqlTokens("SELECT €drop, a$drop, \\x", 7).map((token) => token.text)).toEqual(["select", "€", "drop", ",", "a$drop", ",", "\\", "x"]);
  expect(sqlTokens("SELECT a€drop", 1).map((token) => token.text)).toEqual(["select", "a€drop"]);
});

it("um texto comprido com muitos parênteses de parâmetro ou sinais de moeda não trava a leitura", () => {
  const started = performance.now();
  sqlTokens(`SELECT ${"$a(".repeat(100_000)}`, 4);
  sqlTokens(`SELECT ${"a€".repeat(100_000)}`, 7);
  sqlTokens(`SELECT ${"$ ".repeat(100_000)}--1`, 7);

  expect(performance.now() - started).toBeLessThan(5_000);
});

it("o lote do SQL Server sem ponto e vírgula continua um envio só", () => {
  const sql = "SELECT 1 AS [a;b]\nUPDATE t SET a = 1 WHERE b = 2\nEXEC fechar_mes";
  expect(statementCount(sql, 7)).toBe(1);
  expect(splitStatements(sql, 7)).toEqual([{ text: sql, start: 0, end: sql.length }]);
});
