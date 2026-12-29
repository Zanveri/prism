import { describe, expect, it } from "vitest";

import { columnsSchema, databaseObjectsSchema, databaseSessionSchema, objectNamesSchema, referencingForeignKeysSchema, routineSchema, viewDefinitionSchema } from "./database-sessions.schema";

describe("databaseSessionSchema", () => {
  it("a resposta completa passa", () => {
    const session = databaseSessionSchema.parse({ id: "s-1", connectionID: "00000000-0000-4000-8000-000000000001", engine: 1, database: "mes", serverVersion: "PostgreSQL 16.4" });

    expect(session).toMatchObject({ id: "s-1", database: "mes", engine: 1, serverVersion: "PostgreSQL 16.4" });
  });

  it("só o que a tela usa é exigido: a sessão já está aberta na API, e recusar a resposta deixaria cada tentativa abrir outra", () => {
    expect(databaseSessionSchema.parse({ id: "s-1", database: "mes" })).toEqual({ id: "s-1", database: "mes" });
  });

  it("o que a tela não usa não recusa a resposta, qualquer que seja o formato", () => {
    const session = databaseSessionSchema.parse({ id: "s-1", database: "mes", connectionID: 7, engine: "PostgreSql", serverVersion: null });

    expect(session.id).toBe("s-1");
    expect(session.connectionID).toBeUndefined();
    expect(session.engine).toBeUndefined();
    expect(session.serverVersion).toBeUndefined();
  });

  it("sem o id ou sem o banco, a resposta é recusada", () => {
    expect(databaseSessionSchema.safeParse({ database: "mes" }).success).toBe(false);
    expect(databaseSessionSchema.safeParse({ id: "", database: "mes" }).success).toBe(false);
    expect(databaseSessionSchema.safeParse({ id: "s-1" }).success).toBe(false);
  });
});

describe("columnsSchema (RN-CAT-012 e 013: a identidade e a collation)", () => {
  const column = { name: "id", type: "integer", isNullable: false, isPrimaryKey: true, position: 1, defaultValue: null, generated: "always", comment: null };

  it("a identidade e a collation passam como vieram", () => {
    expect(columnsSchema.parse([{ ...column, identity: true, collation: "C" }])[0]).toMatchObject({ identity: true, collation: "C" });
    expect(columnsSchema.parse([{ ...column, identity: false, collation: null }])[0]).toMatchObject({ identity: false, collation: null });
  });

  it("as duas são opcionais, e fora do formato valem nulas: a lista de colunas não cai por elas", () => {
    expect(columnsSchema.parse([column])).toEqual([column]);
    expect(columnsSchema.parse([{ ...column, identity: "sim", collation: 7 }])[0]).toMatchObject({ identity: null, collation: null });
  });
});

describe("viewDefinitionSchema (RN-CAT-006: GET …/views/{view}/definition)", () => {
  it("o texto passa como veio, com as quebras de linha, e o nulo é resposta", () => {
    expect(viewDefinitionSchema.parse({ definition: " SELECT 1\n  FROM t;" })).toEqual({ definition: " SELECT 1\n  FROM t;" });
    expect(viewDefinitionSchema.parse({ definition: null })).toEqual({ definition: null });
  });

  it("sem o campo, ou com outra coisa nele, a resposta é recusada", () => {
    expect(viewDefinitionSchema.safeParse({}).success).toBe(false);
    expect(viewDefinitionSchema.safeParse({ definition: 1 }).success).toBe(false);
  });
});

describe("routineSchema e a rotina na lista (RN-ROTINA-001 a 004)", () => {
  const routine = { name: "soma", kind: "function", identifier: "16402", signature: "(integer)", language: "sql", returns: "integer", comment: null, definition: " CREATE …\n", definitionMissing: null, definitionNote: null, parameters: [{ position: 1, name: null, type: "integer", mode: "in", defaultValue: null }] };

  it("o código passa como veio, e o que o banco não guarda vem nulo", () => {
    expect(routineSchema.parse(routine)).toEqual(routine);
    expect(routineSchema.parse({ ...routine, definition: null, definitionMissing: "encrypted" }).definitionMissing).toBe("encrypted");
  });

  it("um tipo, um motivo ou uma direção que a tela não conhece é recusado", () => {
    for (const wrong of [{ kind: "trigger" }, { definitionMissing: "outro" }, { definitionNote: "outro" }, { parameters: [{ ...routine.parameters[0], mode: "outro" }] }]) expect(routineSchema.safeParse({ ...routine, ...wrong }).success).toBe(false);
  });

  it("na lista, a assinatura e o identificador são opcionais: a tabela e a visão não os têm", () => {
    const items = [{ name: "soma", kind: "function", estimatedRows: null, comment: null, signature: "(integer)", identifier: "16402" }, { name: "pack", kind: "package" }, { name: "pedido", kind: "table" }];

    expect(databaseObjectsSchema.parse(items)).toEqual(items);
  });
});

describe("referencingForeignKeysSchema (RN-CAT-004: GET …/referenced-by)", () => {
  const key = { name: "fk_itens_pedido", referencingSchema: "public", referencingTable: "itens_pedido", columns: ["empresa", "pedido_id"], referencedColumns: ["empresa", "id"], onDelete: "CASCADE", onUpdate: null };

  it("a resposta da API passa, com as colunas na ordem da chave", () => {
    expect(referencingForeignKeysSchema.parse([key])).toEqual([key]);
  });

  it("as duas regras são opcionais (o banco pode não informar), e uma lista vazia passa", () => {
    const bare = { name: key.name, referencingSchema: key.referencingSchema, referencingTable: key.referencingTable, columns: key.columns, referencedColumns: key.referencedColumns };

    expect(referencingForeignKeysSchema.parse([bare])).toEqual([bare]);
    expect(referencingForeignKeysSchema.parse([])).toEqual([]);
  });

  it("sem o nome, a tabela de origem ou as colunas, a resposta é recusada", () => {
    expect(referencingForeignKeysSchema.safeParse([{ ...key, name: undefined }]).success).toBe(false);
    expect(referencingForeignKeysSchema.safeParse([{ ...key, referencingTable: undefined }]).success).toBe(false);
    expect(referencingForeignKeysSchema.safeParse([{ ...key, columns: "pedido_id" }]).success).toBe(false);
  });
});

describe("objectNamesSchema (RN-BUSCA-002: GET …/object-names)", () => {
  const answer = {
    schemas: [
      { name: "vendas", isSystem: false, tables: ["cliente", "pedido", "pedido_ação"], views: ["v_pedido"] },
      { name: "pg_catalog", isSystem: true, tables: ["pg_class"], views: [] },
    ],
    truncated: false,
  };

  it("a resposta da API passa como veio: os esquemas na ordem dela e os nomes exatos, com espaço, aspas, barra e acento", () => {
    expect(objectNamesSchema.parse(answer)).toEqual(answer);

    const exact = { schemas: [{ name: "a b/c", isSystem: false, tables: ['t "x"', "t y", "Tabela\\z"], views: [] }], truncated: true };
    expect(objectNamesSchema.parse(exact)).toEqual(exact);
  });

  it("sem esquema nenhum a resposta passa (o banco sem tabela nem visão)", () => {
    expect(objectNamesSchema.parse({ schemas: [], truncated: false })).toEqual({ schemas: [], truncated: false });
  });

  it("a forma errada é recusada: sem o corte, sem as listas, nome que não é texto, esquema sem o selo de sistema", () => {
    expect(objectNamesSchema.safeParse({ schemas: answer.schemas }).success).toBe(false);
    expect(objectNamesSchema.safeParse({ truncated: false }).success).toBe(false);
    expect(objectNamesSchema.safeParse({ schemas: [{ ...answer.schemas[0], tables: undefined }], truncated: false }).success).toBe(false);
    expect(objectNamesSchema.safeParse({ schemas: [{ ...answer.schemas[0], views: undefined }], truncated: false }).success).toBe(false);
    expect(objectNamesSchema.safeParse({ schemas: [{ ...answer.schemas[0], tables: [1, 2] }], truncated: false }).success).toBe(false);
    expect(objectNamesSchema.safeParse({ schemas: [{ ...answer.schemas[0], isSystem: undefined }], truncated: false }).success).toBe(false);
    expect(objectNamesSchema.safeParse({ schemas: [{ ...answer.schemas[0], name: 7 }], truncated: false }).success).toBe(false);
    expect(objectNamesSchema.safeParse({ schemas: answer.schemas, truncated: "yes" }).success).toBe(false);
    expect(objectNamesSchema.safeParse([]).success).toBe(false);
  });
});
