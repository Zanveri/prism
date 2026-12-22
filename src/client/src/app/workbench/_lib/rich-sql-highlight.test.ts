import { describe, expect, it } from "vitest";

import { classifyRichSql } from "./rich-sql-highlight";

function byText(sql: string) {
  return classifyRichSql(sql).map((token) => [sql.slice(token.from, token.to), token.kind] as const);
}

describe("colorização rica de SQL (estilo DBeaver)", () => {
  it("pinta colunas, operadores JSON, cast, tabelas, funções e booleanos como no DBeaver", () => {
    const sql = `select payload ->> 'BillingUnit', * from salesforce_events_json where payload::jsonb @> '{"Items": [{"Origin": "C0"}]}' and created_at > now() - interval '1 day'`;

    expect(byText(sql)).toEqual([
      ["payload", "column"],
      ["->>", "op"],
      ["*", "op"],
      ["salesforce_events_json", "table"],
      ["payload", "column"],
      ["::", "op"],
      ["jsonb", "type"],
      ["@>", "op"],
      ["created_at", "column"],
      [">", "op"],
      ["now", "fn"],
      ["-", "op"],
    ]);
  });

  it("diferencia booleanos, tabelas com esquema, apelidos, joins e funções agregadas", () => {
    const sql = "SELECT m.tag, SUM(a.refugo) AS refugo FROM producao.apontamento a JOIN producao.maquina m ON m.id = a.maquina_id WHERE a.on_kafka = false";

    expect(byText(sql)).toEqual([
      ["m", "column"],
      ["tag", "column"],
      ["SUM", "fn"],
      ["a", "column"],
      ["refugo", "column"],
      ["refugo", "column"],
      ["producao", "table"],
      ["apontamento", "table"],
      ["a", "column"],
      ["producao", "table"],
      ["maquina", "table"],
      ["m", "column"],
      ["m", "column"],
      ["id", "column"],
      ["=", "op"],
      ["a", "column"],
      ["maquina_id", "column"],
      ["a", "column"],
      ["on_kafka", "column"],
      ["=", "op"],
      ["false", "bool"],
    ]);
  });

  it("ignora comentários, strings e variáveis declaradas do Prism", () => {
    const sql = "let id = 1;\nSELECT * FROM product2 WHERE sku = @id -- comentario com false e now()\n";

    expect(byText(sql)).toEqual([
      ["=", "op"],
      ["*", "op"],
      ["product2", "table"],
      ["sku", "column"],
      ["=", "op"],
    ]);
  });
});
