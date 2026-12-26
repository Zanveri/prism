import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui/engine-tag";

import { scriptLiteral } from "./grid-export/script-literal";
import { irreversibleOf } from "./irreversible";
import { sqlTokens, statementCount, unclosedConstruct } from "./sql-statements";
import { equalsCondition, quoteIdentifier, recordsSql, sortOf, sqlLiteral, withOrder } from "./table-sql";

/*
 * O valor e o nome que a tela escreve num comando (RN-TABELA-002 e 007, RN-GRADE-006) são um pedaço só para o leitor do banco (`sql-statements.dialects.test.ts`):
 * o valor de uma célula não fecha o próprio texto e não vira outro comando.
 */

const engines: [string, Engine][] = [
  ["PostgreSQL", 1],
  ["Db2", 2],
  ["Informix", 3],
  ["SQLite", 4],
  ["MySQL", 5],
  ["MariaDB", 6],
  ["SQL Server", 7],
  ["Oracle", 8],
  ["Firebird", 9],
  ["DuckDB", 10],
  ["ClickHouse", 11],
  ["BigQuery", 12],
  ["Databricks", 13],
];

const hostile = [
  "it's",
  "a\\",
  "\\'",
  "\\\\'",
  "'; DELETE FROM t; --",
  "\\'; DELETE FROM t; --",
  "\\\\'; DELETE FROM t; --",
  '"; DELETE FROM t; --',
  '\\"; DELETE FROM t; --',
  "`; DELETE FROM t; --",
  "\\`; DELETE FROM t; --",
  "]; DELETE FROM t; --",
  "''' ; DELETE FROM t; --",
  "$$; DELETE FROM t; --",
  "’; DELETE FROM t; --",
  "/*! ; DELETE FROM t */",
];

describe.each(engines)("o valor e o nome escritos para o %s", (_, engine) => {
  /** Se `piece` é um pedaço só entre `SELECT` e `FROM`, com o prefixo que ele tiver (o `E` do PostgreSQL). */
  function isOnePiece(piece: string) {
    const sql = `SELECT ${piece} FROM t`;
    const inside = sqlTokens(sql, engine).filter((token) => token.start >= 7 && token.end <= 7 + piece.length);
    const last = inside.at(-1);

    expect(inside.filter((token) => !(token.word && token.text === "e"))).toHaveLength(1);
    expect(last).toMatchObject({ text: "'", end: 7 + piece.length });
    expect(statementCount(sql, engine)).toBe(1);
    expect(unclosedConstruct(sql, engine)).toBeNull();
  }

  it.each(hostile)("%j", (value) => {
    const literal = sqlLiteral(engine, value, "text") ?? "";
    isOnePiece(literal);
    // Também nas outras leituras que o banco pode fazer (`sqlReadings`).
    expect(irreversibleOf(`SELECT ${literal} FROM t`, engine)).toBeNull();
    expect(scriptLiteral(engine, value, "text")).toBe(literal);
    // O nome do BigQuery não aceita a crase nem a barra invertida.
    if (engine !== 12 || !/[`\\]/.test(value)) isOnePiece(quoteIdentifier(value, engine));
  });
});

describe("ClickHouse, BigQuery e Databricks: a barra invertida escapa a aspa", () => {
  it.each([11, 12, 13] as const)("o literal do banco %i", (engine) => {
    expect(sqlLiteral(engine, "c:\\pasta\\it's", "text")).toBe("'c:\\\\pasta\\\\it\\'s'");
    expect(sqlLiteral(engine, "42", "number")).toBe("42");
    expect(sqlLiteral(engine, "simples", "text")).toBe("'simples'");
    expect(sqlLiteral(engine, "a\nb", "text")).toBeNull();
  });

  // No BigQuery e no Databricks `"nome"` é um texto, como no MySQL: a condição compararia dois textos sem dar erro.
  it.each([12, 13] as const)("o nome vai entre crases no banco %i, e a ordem se lê de volta", (engine) => {
    expect(equalsCondition(engine, "caminho", "c:\\a", "text")).toBe("`caminho` = 'c:\\\\a'");
    expect(recordsSql(engine, "vendas", "pedidos", withOrder("ativo = 1", { column: "data pedido", direction: "desc" }, engine))).toBe(
      "SELECT * FROM `vendas`.`pedidos`\nWHERE ativo = 1 ORDER BY `data pedido` DESC",
    );
    expect(sortOf("ORDER BY `data pedido` DESC", [{ name: "data pedido" }], engine)).toEqual({ column: "data pedido", direction: "desc" });
  });

  it("o nome do ClickHouse segue entre aspas duplas, com a barra invertida dobrada", () => {
    expect(quoteIdentifier("Pedido", 11)).toBe('"Pedido"');
    expect(quoteIdentifier('a"b\\', 11)).toBe('"a""b\\\\"');
  });
});

it.each([
  ["SQL Server", 7, "ORDER BY [data pedido] DESC"],
  ["SQLite", 4, "ORDER BY [data pedido] DESC"],
  ["SQLite", 4, "ORDER BY `data pedido` DESC"],
  ["SQL Server", 7, 'ORDER BY "data pedido" DESC'],
  ["ClickHouse", 11, "ORDER BY `data pedido` DESC"],
] as const)("a ordem escrita com os delimitadores do %s (banco %i) acende a seta: %s", (_, engine, text) => {
  expect(sortOf(text, [{ name: "data pedido" }], engine)).toEqual({ column: "data pedido", direction: "desc" });
});
