import type { Completion } from "@codemirror/autocomplete";
import { describe, expect, it } from "vitest";

import { addColumnSql } from "./data-import/missing-columns";
import type { Column, ForeignKey, ObjectNames } from "./database-sessions.schema";
import { tableName } from "./generate-sql/generate-sql";
import { completionNamespace } from "./sql-completion";
import { joinSuggestions, writtenTable } from "./sql-join";
import { buildSelectedJoins, type JoinTreeNode, type JoinTreeRoot } from "./sql-join-modal";
import { approximateDdl } from "./table-ddl";
import { diagramSelectSql, qualifiedTable, recordsSql } from "./table-sql";

const firebird = 9;

/**
 * RN-TABELA-002: o Firebird não tem esquemas. O `PUBLIC` é o lugar das tabelas na árvore, e um comando com ele na frente é recusado pelo banco ("Token unknown"):
 * nada do que a tela escreve o leva.
 */
describe("o nome da tabela no Firebird, que não tem esquemas", () => {
  it("o nome qualificado leva o esquema nos outros bancos, e no Firebird só o nome da tabela", () => {
    expect([1, 3, 5, firebird, undefined].map((engine) => qualifiedTable("PUBLIC", "PEDIDO", engine as Parameters<typeof qualifiedTable>[2]))).toEqual(['"PUBLIC"."PEDIDO"', '"PUBLIC"."PEDIDO"', "`PUBLIC`.`PEDIDO`", '"PEDIDO"', '"PUBLIC"."PEDIDO"']);
  });

  it("os Registros, o Gerar SQL com nomes completos, a coluna que falta na importação e o DDL aproximado", () => {
    const column = (name: string, isPrimaryKey: boolean): Column => ({ name, type: "INTEGER", isNullable: !isPrimaryKey, isPrimaryKey, position: isPrimaryKey ? 1 : 2 });
    const foreignKey: ForeignKey = { name: "FK_CLIENTE", columns: ["CLIENTE"], referencedSchema: "PUBLIC", referencedTable: "CLIENTE", referencedColumns: ["ID"] };

    expect(recordsSql(firebird, "PUBLIC", "PEDIDO", "ID = 1")).toBe('SELECT * FROM "PEDIDO"\nWHERE ID = 1');
    expect(tableName({ schema: "PUBLIC", name: "PEDIDO" }, true, firebird)).toBe('"PEDIDO"');
    expect(addColumnSql({ schema: "PUBLIC", table: "PEDIDO" }, { name: "NOVA", type: "INTEGER" }, firebird)).toBe('ALTER TABLE "PEDIDO" ADD "NOVA" INTEGER');
    expect(approximateDdl({ engine: firebird, schema: "PUBLIC", name: "PEDIDO", kind: "table", columns: [column("ID", true), column("CLIENTE", false)], foreignKeys: [foreignKey], indexes: [] })).not.toContain("PUBLIC");
  });

  it("o Gerar SELECT do diagrama também escreve o limite como o Firebird o lê", () => {
    expect(diagramSelectSql(firebird, { schema: "PUBLIC", name: "PEDIDO" }, ["ID", "STATUS"])).toBe('SELECT "ID", "STATUS"\nFROM "PEDIDO"\nROWS 100;');
    expect(diagramSelectSql(1, { schema: "loja", name: "pedido" }, ["id"])).toBe("SELECT id\nFROM loja.pedido\nLIMIT 100;");
    expect(diagramSelectSql(undefined, { schema: "loja", name: "pedido" })).toBe("SELECT *\nFROM loja.pedido\nLIMIT 100;");
  });

  it("a lista de sugestões e as junções, também com a preferência de sempre escrever o esquema", () => {
    const names = { schemas: [{ name: "PUBLIC", tables: ["PEDIDO"], views: [] }], truncated: false } as unknown as ObjectNames;
    const namespace = completionNamespace([], firebird, names, true) as Record<string, { self: Completion }>;
    const link = { name: "FK_CLIENTE", table: { schema: "PUBLIC", name: "CLIENTE" }, own: ["CLIENTE"], other: ["ID"] };

    expect(JSON.stringify(namespace.PEDIDO?.self.apply ?? "")).not.toContain("PUBLIC");
    expect(writtenTable({ schema: "PUBLIC", name: "CLIENTE" }, firebird, null)).not.toContain("PUBLIC");
    for (const schemaCompletion of ["always", "auto"] as const) {
      const suggested = joinSuggestions({ tables: [{ schema: "PUBLIC", name: "PEDIDO", qualifier: "p", qualified: true, links: [link] }], used: new Set(["p"]), usesAliases: true, engine: firebird, defaultSchemas: null, schemaCompletion });
      expect(suggested.length).toBeGreaterThan(0);
      expect(JSON.stringify(suggested.map((item) => item.label))).not.toContain("PUBLIC");

      const node: JoinTreeNode = { id: "1", checked: true, sourceColumns: ["CLIENTE"], targetSchema: "PUBLIC", targetName: "CLIENTE", targetColumns: ["ID"], children: [] } as unknown as JoinTreeNode;
      const joins = buildSelectedJoins([{ key: "p", schema: "PUBLIC", name: "PEDIDO", qualifier: "p", qualified: true, nodes: [node] } as unknown as JoinTreeRoot], { used: new Set(["p"]), usesAliases: true, engine: firebird, defaultSchemas: null, uppercaseKeywords: true, schemaCompletion });
      expect(joins.map((join) => join.body)).toEqual([expect.not.stringContaining("PUBLIC")]);
    }
  });
});
