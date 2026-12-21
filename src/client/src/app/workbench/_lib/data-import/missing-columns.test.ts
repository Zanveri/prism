import { describe, expect, it } from "vitest";

import type { Engine } from "@/components/ui";

import type { ImportTable } from "./imports.schema";
import { addColumnSql, findMissingTargetColumns, isValidColumnType, suggestTargetColumnType } from "./missing-columns";

const postgres: Engine = 1;
const db2: Engine = 2;
const informix: Engine = 3;

const targetTable: Pick<ImportTable, "columns"> = {
  columns: [
    { name: "id", type: "integer", nullable: false, defaultValue: null, generated: null, class: "number", importable: true, reason: null },
    { name: "nome_cliente", type: "varchar(100)", nullable: true, defaultValue: null, generated: null, class: "text", importable: true, reason: null },
  ],
};

describe("suggestTargetColumnType", () => {
  it("preserva o tipo original quando origem e destino são do mesmo banco, convertendo apenas tipos seriais", () => {
    expect(suggestTargetColumnType("varchar(120)", postgres, postgres)).toBe("varchar(120)");
    expect(suggestTargetColumnType("numeric(12,4)", postgres, postgres)).toBe("numeric(12,4)");
    expect(suggestTargetColumnType("datetime year to fraction(5)", informix, informix)).toBe("datetime year to fraction(5)");
    expect(suggestTargetColumnType("serial", postgres, postgres)).toBe("integer");
    expect(suggestTargetColumnType("bigserial", postgres, postgres)).toBe("bigint");
    expect(suggestTargetColumnType("serial8", informix, informix)).toBe("bigint");
    expect(suggestTargetColumnType("smallserial", postgres, postgres)).toBe("smallint");
  });

  it("traduz tipos entre PostgreSQL, Db2 e Informix respeitando limites de cada banco", () => {
    // PostgreSQL -> Informix
    expect(suggestTargetColumnType("varchar(100)", postgres, informix)).toBe("VARCHAR(100)");
    expect(suggestTargetColumnType("varchar(500)", postgres, informix)).toBe("LVARCHAR(500)");
    expect(suggestTargetColumnType("text", postgres, informix)).toBe("LVARCHAR(2048)");
    expect(suggestTargetColumnType("timestamptz", postgres, informix)).toBe("DATETIME YEAR TO FRACTION(5)");
    expect(suggestTargetColumnType("bytea", postgres, informix)).toBe("BYTE");
    expect(suggestTargetColumnType("uuid", postgres, informix)).toBe("VARCHAR(36)");

    // Informix -> PostgreSQL
    expect(suggestTargetColumnType("lvarchar(500)", informix, postgres)).toBe("varchar(500)");
    expect(suggestTargetColumnType("datetime year to fraction(5)", informix, postgres)).toBe("timestamp");
    expect(suggestTargetColumnType("datetime hour to second", informix, postgres)).toBe("time");
    expect(suggestTargetColumnType("smallfloat", informix, postgres)).toBe("real");
    expect(suggestTargetColumnType("byte", informix, postgres)).toBe("bytea");

    // PostgreSQL -> Db2
    expect(suggestTargetColumnType("integer", postgres, db2)).toBe("INTEGER");
    expect(suggestTargetColumnType("numeric", postgres, db2)).toBe("DECIMAL(18, 2)");
    expect(suggestTargetColumnType("numeric(10,2)", postgres, db2)).toBe("DECIMAL(10, 2)");
    expect(suggestTargetColumnType("varchar(40000)", postgres, db2)).toBe("CLOB");
    expect(suggestTargetColumnType("text", postgres, db2)).toBe("CLOB");
    expect(suggestTargetColumnType("bytea", postgres, db2)).toBe("BLOB");
  });

  it("usa tipo texto padrão seguro quando a origem não informou tipo", () => {
    expect(suggestTargetColumnType("", postgres, postgres)).toBe("text");
    expect(suggestTargetColumnType("   ", postgres, db2)).toBe("VARCHAR(255)");
    expect(suggestTargetColumnType("", postgres, informix)).toBe("LVARCHAR(255)");
  });
});

describe("findMissingTargetColumns", () => {
  it("lista apenas as colunas da origem que não existem no destino (nem por nome exato nem por nameKey) e não foram mapeadas manualmente", () => {
    const sources = [
      { name: "id", type: "integer" },
      { name: "Nome Cliente", type: "varchar(100)" },
      { name: "barcode", type: "varchar(64)" },
      { name: "ativo", type: "boolean" },
      { name: "apelido", type: "varchar(50)" },
    ];
    // `apelido` foi mapeada manualmente para `nome_cliente`, então não deve ser sugerida como faltante.
    const targets = ["id", null, null, null, "nome_cliente"];

    const missing = findMissingTargetColumns(sources, targetTable, targets, postgres, informix);

    expect(missing).toEqual([
      { index: 2, name: "barcode", sourceType: "varchar(64)", suggestedType: "VARCHAR(64)" },
      { index: 3, name: "ativo", sourceType: "boolean", suggestedType: "BOOLEAN" },
    ]);
  });

  it("não repete a sugestão quando a origem tem duas colunas com o mesmo nome normalizado", () => {
    const sources = [
      { name: "sku", type: "varchar(20)" },
      { name: "SKU", type: "varchar(20)" },
    ];
    const missing = findMissingTargetColumns(sources, targetTable, [null, null], postgres, postgres);
    expect(missing).toHaveLength(1);
    expect(missing[0].name).toBe("sku");
  });
});

describe("addColumnSql e isValidColumnType", () => {
  it("gera ALTER TABLE ADD COLUMN no PostgreSQL e Db2, e ALTER TABLE ADD (...) no Informix, sempre com identificadores delimitados", () => {
    const place = { schema: "usr_migration", table: "items" };
    expect(addColumnSql(place, { name: "barcode", type: "varchar(64)" }, postgres)).toBe('ALTER TABLE "usr_migration"."items" ADD COLUMN "barcode" varchar(64)');
    expect(addColumnSql(place, { name: "barcode", type: "VARCHAR(64)" }, db2)).toBe('ALTER TABLE "usr_migration"."items" ADD COLUMN "barcode" VARCHAR(64)');
    expect(addColumnSql(place, { name: "barcode", type: "VARCHAR(64)" }, informix)).toBe('ALTER TABLE "usr_migration"."items" ADD ("barcode" VARCHAR(64))');
    expect(addColumnSql({ schema: 'a"b', table: "order" }, { name: "user", type: "text" }, postgres)).toBe('ALTER TABLE "a""b"."order" ADD COLUMN "user" text');
  });

  it("recusa tipo vazio, ponto e vírgula ou quebra de linha que tentem abrir um segundo comando", () => {
    const place = { schema: "public", table: "items" };
    expect(isValidColumnType(place, { name: "barcode", type: "varchar(64)" }, postgres)).toBe(true);
    expect(isValidColumnType(place, { name: "created_at", type: "DATETIME YEAR TO FRACTION(5)" }, informix)).toBe(true);
    expect(isValidColumnType(place, { name: "barcode", type: "" }, postgres)).toBe(false);
    expect(isValidColumnType(place, { name: "barcode", type: "text; DROP TABLE items" }, postgres)).toBe(false);
    expect(isValidColumnType(place, { name: "barcode", type: "text\n-- comment" }, postgres)).toBe(false);
  });
});
