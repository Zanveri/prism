import { describe, expect, it } from "vitest";

import { sqlFormatStyles } from "@/app/settings/_lib/preferences";
import type { Engine } from "@/components/ui/engine-tag";

import { irreversibleOf } from "./irreversible";
import { formatSql } from "./sql-format";
import { sqlTokens } from "./sql-statements";

/*
 * "Formatar SQL" só muda os espaços e a caixa das palavras-chave (RN-SQL-002): o texto, o nome entre delimitadores e o comentário de cada banco saem como entraram, e o
 * comando formatado tem os mesmos pedaços do original.
 */

const cases: [name: string, engine: Engine, sql: string][] = [
  ["SQLite", 4, "select [a  b], `c  d`, 'e\\' from t where x = $a('  ')"],
  ["MySQL", 5, "delete from t # sobra: where id = 1\nwhere id = 2"],
  ["MySQL", 5, "select a#nota\n, 'it\\'s   a  \\' b', \"c\\\"  d\", `e  f` from t"],
  ["MySQL", 5, "select 5--1, (5--1) from t -- fim  '\nwhere a = 1"],
  ["MySQL", 5, "select 1 /*!50000 , '*/  a' /* b  c */ */ , 2 from t"],
  ["MariaDB", 6, "select 1 /*M!100100 ,  2 */ from t"],
  ["SQL Server", 7, "select [a  b]]  c], N'it''s  x' from [dbo].[t  u] /* a /* b */  c */ where a = 1"],
  ["SQL Server", 7, "select 1 -- a  b\rfrom t"],
  ["Db2", 2, "delete from t where a = - -1 and b = (- -2)"],
  ["Oracle", 8, "select q'[it's   a]', nq'{b's   c}', N'd  e' from t"],
  ["Firebird", 9, "select q'(it's   a)', x'ff' from t"],
  ["DuckDB", 10, "select $$a  b$$, E'a\\'  b', $x$ $$  '$x$ from t"],
  ["ClickHouse", 11, "select 'a\\'  b', `c\\`  d`, ‘e'  f’ from t # nota  '\nwhere a = 1"],
  ["ClickHouse", 11, "select 1 // nota  '\n, 2 from t"],
  ["BigQuery", 12, "select '''a'  b''', \"\"\"c\"  d\"\"\", r'\\d  e', rb\"f  g\" from `d.t--x  y` # nota  '\nwhere a = 1"],
  ["Databricks", 13, "select r'\\d  e', 'a\\'  b', `c  d` from t -- nota  '\rwhere a = 1"],
];

describe.each(cases)("Formatar SQL no %s (banco %i): %j", (_, engine, sql) => {
  const pieces = (text: string) => sqlTokens(text, engine).map((token) => (token.word ? token.text : text.slice(token.start, token.end)));

  it.each(sqlFormatStyles)("no estilo %s, os pedaços do comando são os mesmos", (style) => {
    for (const uppercaseKeywords of [true, false]) {
      const formatted = formatSql(sql, { style, uppercaseKeywords, tabSize: 2, engine });
      expect(pieces(formatted)).toEqual(pieces(sql));
      expect(irreversibleOf(formatted, engine)).toEqual(irreversibleOf(sql, engine));
    }
  });
});

it("o comentário do banco sai inteiro, e o que vem depois dele começa em outra linha", () => {
  const compact = { style: "compact", uppercaseKeywords: true, tabSize: 2 } as const;
  expect(formatSql("delete from t # sobra: where id = 1\nwhere id = 2", { ...compact, engine: 5 })).toBe("DELETE FROM t # sobra: where id = 1\nWHERE id = 2");
  expect(formatSql("select 1 /*!50000 ,  2 */ from t", { ...compact, engine: 5 })).toBe("SELECT 1 /*!50000 ,  2 */ FROM t");
  expect(formatSql("select 1 -- a  b\rfrom t", { ...compact, engine: 7 })).toBe("SELECT 1 -- a  b\nFROM t");
});
