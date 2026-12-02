import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui/engine-tag";

import { bindCommand } from "./bind";
import { listValue, nullValue, numberValue, objectValue, stringValue, type Value } from "./values";

const postgres: Engine = 1;
const informix: Engine = 3;

const integrationList: Value = listValue([
  objectValue([
    ["id", numberValue(250255)],
    ["integration_type_id", numberValue(7)],
    ["code", stringValue("INT-A")],
    ["meta", objectValue([["tag", stringValue("alpha")]])],
  ]),
  objectValue([
    ["id", numberValue(250254)],
    ["integration_type_id", numberValue(9)],
    ["code", stringValue("INT-B")],
    ["meta", objectValue([["tag", stringValue("beta")]])],
  ]),
]);

const declared = new Set(["integration", "ids"]);
const scope = new Map<string, Value>([
  ["integration", integrationList],
  ["ids", listValue([numberValue(10), numberValue(20)])],
]);

describe("listas de objetos no SQL: @lista[i].campo e projeção @lista.campo", () => {
  it("acessa a primeira ou qualquer posição da lista com @integration[0].id no Informix e no PostgreSQL", () => {
    const inf = bindCommand("select * from integrations where id in (@integration[0].id)", informix, declared, scope);
    expect(inf.sql).toBe("select * from integrations where id in (?)");
    expect(inf.params).toEqual([{ type: "number", value: "250255", variable: "@integration[0].id", item: null }]);

    const pg = bindCommand("select * from integrations where id = @integration[1].id and code = @integration[0].code", postgres, declared, scope);
    expect(pg.sql).toBe("select * from integrations where id = $1 and code = $2");
    expect(pg.params).toEqual([
      { type: "number", value: "250254", variable: "@integration[1].id", item: null },
      { type: "text", value: "INT-A", variable: "@integration[0].code", item: null },
    ]);
  });

  it("permite acessar índice em lista simples (@ids[0])", () => {
    const bound = bindCommand("select * from t where id = @ids[1]", postgres, declared, scope);
    expect(bound.sql).toBe("select * from t where id = $1");
    expect(bound.params).toEqual([{ type: "number", value: "20", variable: "@ids[1]", item: null }]);
  });

  it("falha com erro claro quando o índice está fora dos limites da lista", () => {
    expect(() => bindCommand("select * from integrations where id = @integration[5].id", informix, declared, scope)).toThrow("integration[5] não existe: a lista tem 2 itens.");
  });

  it("projeta todos os valores de qualquer campo da lista de objetos ao usar @integration.id ou @integration.integration_type_id", () => {
    const byId = bindCommand("select * from integrations where id in (@integration.id)", informix, declared, scope);
    expect(byId.sql).toBe("select * from integrations where id in (?, ?)");
    expect(byId.params).toEqual([
      { type: "number", value: "250255", variable: "@integration.id[0]", item: 0 },
      { type: "number", value: "250254", variable: "@integration.id[1]", item: 1 },
    ]);

    const byType = bindCommand("select * from integrations where integration_type_id in (@integration.integration_type_id)", postgres, declared, scope);
    expect(byType.sql).toBe("select * from integrations where integration_type_id in ($1, $2)");
    expect(byType.params).toEqual([
      { type: "number", value: "7", variable: "@integration.integration_type_id[0]", item: 0 },
      { type: "number", value: "9", variable: "@integration.integration_type_id[1]", item: 1 },
    ]);
  });

  it("projeta campos aninhados em lista de objetos (@integration.meta.tag) e aceita índice depois (@integration.id[0])", () => {
    const nested = bindCommand("select * from integrations where tag in (@integration.meta.tag)", postgres, declared, scope);
    expect(nested.sql).toBe("select * from integrations where tag in ($1, $2)");
    expect(nested.params).toEqual([
      { type: "text", value: "alpha", variable: "@integration.meta.tag[0]", item: 0 },
      { type: "text", value: "beta", variable: "@integration.meta.tag[1]", item: 1 },
    ]);

    const indexedAfterPluck = bindCommand("select * from integrations where id = @integration.id[0]", postgres, declared, scope);
    expect(indexedAfterPluck.sql).toBe("select * from integrations where id = $1");
    expect(indexedAfterPluck.params).toEqual([{ type: "number", value: "250255", variable: "@integration.id[0]", item: null }]);
  });

  it("preserva null em itens nulos da lista ao projetar e recusa campo inexistente ou lista fora de parênteses", () => {
    const withNull = new Map<string, Value>([
      ["integration", listValue([objectValue([["id", numberValue(1)]]), nullValue])],
    ]);
    const bound = bindCommand("select * from t where id in (@integration.id)", postgres, declared, withNull);
    expect(bound.params.map((p) => p.value)).toEqual(["1", null]);

    expect(() => bindCommand("select * from t where id in (@integration.inexistente)", postgres, declared, scope)).toThrow(/não tem o campo inexistente/);
    expect(() => bindCommand("select * from t where id = @integration.id", postgres, declared, scope)).toThrow(/@integration\.id é uma lista/);
  });
});
