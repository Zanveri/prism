import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui/engine-tag";

import { sqlDialectOf } from "./sql-dialect";

/** Os nós da árvore do editor que cobrem um trecho do texto: o realce e o autocompletar do filtro (RN-TABELA-011) saem deles. */
function nodesOf(sql: string, engine: Engine): string[] {
  const nodes: string[] = [];
  sqlDialectOf(engine)
    .language.parser.parse(sql)
    .iterate({ enter: (node) => void (["String", "QuotedIdentifier", "LineComment", "BlockComment"].includes(node.name) && nodes.push(`${node.name}:${sql.slice(node.from, node.to)}`)) });
  return nodes;
}

describe("o realce lê o texto, o nome e o comentário como o banco (RN-SQL-002)", () => {
  it.each<[string, Engine, string, string[]]>([
    ["SQLite", 4, "SELECT [a b], `c`, \"d\", 'e'", ["QuotedIdentifier:[a b]", "QuotedIdentifier:`c`", 'QuotedIdentifier:"d"', "String:'e'"]],
    ["SQL Server", 7, "SELECT [a b], \"d\", 'e'", ["QuotedIdentifier:[a b]", 'QuotedIdentifier:"d"', "String:'e'"]],
    ["Firebird", 9, "SELECT q'[it's]', \"d\"", ["String:q'[it's]'", 'QuotedIdentifier:"d"']],
    ["DuckDB", 10, "SELECT $$it's$$, \"d\"", ["String:$$it's$$", 'QuotedIdentifier:"d"']],
    ["ClickHouse", 11, "SELECT 'a\\'b', \"c\", `d`, $$it's$$ # fim", ["String:'a\\'b'", 'QuotedIdentifier:"c"', "QuotedIdentifier:`d`", "String:$$it's$$", "LineComment:# fim"]],
    ["BigQuery", 12, "SELECT 'a\\'b', \"c\\\"d\", `e` # fim", ["String:'a\\'b'", 'String:"c\\"d"', "QuotedIdentifier:`e`", "LineComment:# fim"]],
    ["Databricks", 13, "SELECT 'a\\'b', \"c\\\"d\", `e` -- fim", ["String:'a\\'b'", 'String:"c\\"d"', "QuotedIdentifier:`e`", "LineComment:-- fim"]],
  ])("%s", (_, engine, sql, expected) => {
    expect(nodesOf(sql, engine)).toEqual(expected);
  });
});
