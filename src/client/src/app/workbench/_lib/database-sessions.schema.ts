import { z } from "zod";

import { engineSchema } from "@/app/connections/_lib/connections.schema";

import { transactionSchema } from "./transaction";

/**
 * A sessão que a API abre com o banco de uma conexão (RN-SESSAO-001). A tela só usa o `id`, que é
 * opaco, e o `database`; o resto é tolerado em qualquer formato e vira `undefined` se não servir.
 * A sessão já está aberta na API quando a resposta chega: recusá-la por um campo que a árvore nem
 * usa a deixaria órfã, e cada "Tentar de novo" abriria outra.
 */
export const databaseSessionSchema = z.object({
  id: z.string().min(1),
  database: z.string(),
  connectionID: z.guid().optional().catch(undefined),
  engine: engineSchema.optional().catch(undefined),
  serverVersion: z.string().optional().catch(undefined),
  // RN-TX-001 e 013: o modo em que a sessão começou e se o banco tem transação; fora da forma, a aba fica como estava.
  transaction: transactionSchema.nullish().catch(null),
  transactionsAvailable: z.boolean().optional().catch(undefined),
});

export type DatabaseSession = z.infer<typeof databaseSessionSchema>;

/** RN-TX-002 e 014: a resposta do Commit e do Rollback: o estado depois deles e quantos comandos a transação tinha. */
export const transactionEndedSchema = z.object({ transaction: transactionSchema.nullish().catch(null), commands: z.number().int() });

export type TransactionEnded = z.infer<typeof transactionEndedSchema>;

/** RN-ARVORE-006: um banco do servidor a que a conta pode se conectar; `isCurrent` é o da sessão que listou (o da conexão). */
export const serverDatabaseSchema = z.object({ name: z.string(), isCurrent: z.boolean() });

export type ServerDatabase = z.infer<typeof serverDatabaseSchema>;

export const serverDatabasesSchema = z.array(serverDatabaseSchema);

/** Um esquema do banco. No Informix, "esquema" é o dono do objeto (RN-ARVORE-004). Traz também as contagens para a aba do banco (RN-BANCO-001). */
export const databaseSchemaSchema = z.object({
  name: z.string(),
  isSystem: z.boolean(),
  tables: z.number().int().optional(),
  views: z.number().int().optional(),
  routines: z.number().int().optional(),
});

export type DatabaseSchema = z.infer<typeof databaseSchemaSchema>;

export const databaseSchemasSchema = z.array(databaseSchemaSchema);

/** Os três tipos de rotina (RN-ROTINA-001): o package existe no Oracle, no Firebird e no MariaDB. */
export const routineKindSchema = z.enum(["procedure", "function", "package"]);

export type RoutineKind = z.infer<typeof routineKindSchema>;

/**
 * O que `objects?kind=` lista: tabelas, visões, rotinas (procedimentos, funções e packages) ou sequências, mais estimativa de linhas e comentário (RN-ESQUEMA-002 e
 * RN-CAT-009). `signature` e `identifier` são só da rotina, nos bancos em que duas podem ter o mesmo nome (RN-ROTINA-001).
 */
export const databaseObjectSchema = z.object({
  name: z.string(),
  kind: z.enum(["table", "view", "sequence", ...routineKindSchema.options]),
  estimatedRows: z.number().nullish(),
  comment: z.string().nullish(),
  signature: z.string().nullish(),
  identifier: z.string().nullish(),
});

export type DatabaseObject = z.infer<typeof databaseObjectSchema>;

export const databaseObjectsSchema = z.array(databaseObjectSchema);

/**
 * RN-ROTINA-003: um parâmetro de uma rotina. `return` é a coluna do que ela devolve (a função de tabela), numerada à parte; `variadic`, o último, que recebe quantos
 * valores vierem. O que o catálogo do banco não guarda vem nulo.
 */
export const routineParameterSchema = z.object({
  position: z.number().int(),
  name: z.string().nullable(),
  type: z.string().nullable(),
  mode: z.enum(["in", "out", "inout", "variadic", "return"]),
  defaultValue: z.string().nullable(),
});

export type RoutineParameter = z.infer<typeof routineParameterSchema>;

/**
 * RN-ROTINA-002 e 004: uma rotina com o código inteiro. Sem código, `definitionMissing` diz o motivo. `definitionNote` diz quando o banco guarda só o corpo e o
 * `CREATE` em volta dele é montado pelo Prism (e quando nem o padrão dos parâmetros o banco conta).
 */
export const routineSchema = z.object({
  name: z.string(),
  kind: routineKindSchema,
  identifier: z.string().nullable(),
  signature: z.string().nullable(),
  language: z.string().nullable(),
  returns: z.string().nullable(),
  comment: z.string().nullable(),
  definition: z.string().nullable(),
  definitionMissing: z.enum(["external", "encrypted", "noPermission", "notStored"]).nullable(),
  definitionNote: z.enum(["assembled", "assembledWithoutDefaults"]).nullable(),
  parameters: z.array(routineParameterSchema),
});

export type Routine = z.infer<typeof routineSchema>;

/**
 * RN-BUSCA-002: os nomes das tabelas e das visões de um esquema, no índice que a busca do navegador lê (`GET …/object-names`). Os nomes vêm exatamente como o
 * catálogo os guarda, na ordem do banco: a chave da linha na árvore e o `SELECT` que a tela monta dependem disso.
 */
export const schemaObjectNamesSchema = z.object({ name: z.string(), isSystem: z.boolean(), tables: z.array(z.string()), views: z.array(z.string()) });

export type SchemaObjectNames = z.infer<typeof schemaObjectNamesSchema>;

/**
 * RN-BUSCA-002: o índice de nomes de um banco: os esquemas que têm ao menos uma tabela ou visão (os comuns primeiro, depois os de sistema) e `truncated`, ligado
 * quando o banco tem mais nomes do que o limite da API (50.000) e o índice traz só os primeiros.
 */
export const objectNamesSchema = z.object({ schemas: z.array(schemaObjectNamesSchema), truncated: z.boolean() });

export type ObjectNames = z.infer<typeof objectNamesSchema>;

/**
 * `generated` (RN-CAT-001): a coluna que o banco calcula, `always` (a identidade "sempre", a calculada) ou `byDefault` (a identidade "por padrão", o
 * `serial`); nula nas outras. O SQL da exportação de dados deixa de fora a `always` (RN-EXPORT-011). Fora do formato vale nula: a lista não cai por ela.
 * `identity` (RN-CAT-012) separa a coluna que o banco numera da que ele calcula, e `collation` (RN-CAT-013) só vem quando não é a padrão.
 * `hidden` (RN-EDIT-025): a coluna que o `SELECT *` não traz, e que a Estrutura marca.
 */
export const columnSchema = z.object({ name: z.string(), type: z.string(), isNullable: z.boolean(), isPrimaryKey: z.boolean(), position: z.number().int(), defaultValue: z.string().nullish().catch(null), generated: z.enum(["always", "byDefault"]).nullish().catch(null), comment: z.string().nullish().catch(null), identity: z.boolean().nullish().catch(null), collation: z.string().nullish().catch(null), hidden: z.boolean().nullish().catch(null) });

export type Column = z.infer<typeof columnSchema>;

export const columnsSchema = z.array(columnSchema);

export const checkSchema = z.object({ name: z.string(), expression: z.string() });

export type TableCheck = z.infer<typeof checkSchema>;

export const checksSchema = z.array(checkSchema);

/** O código da visão (RN-CAT-006), como o banco o guarda; nulo quando ele não o devolve (a visão não existe, ou a conta não pode lê-lo). */
export const viewDefinitionSchema = z.object({ definition: z.string().nullable() });

export type ViewDefinition = z.infer<typeof viewDefinitionSchema>;

export const tablePrivilegeGrantSchema = z.object({
  privilege: z.string(),
  withGrantOption: z.boolean(),
  grantor: z.string().nullish().catch(null),
});

export type TablePrivilegeGrant = z.infer<typeof tablePrivilegeGrantSchema>;

export const tableRolePermissionsSchema = z.object({
  role: z.string(),
  isOwner: z.boolean(),
  isSuperuser: z.boolean(),
  canLogin: z.boolean(),
  privileges: z.array(tablePrivilegeGrantSchema),
});

export type TableRolePermissions = z.infer<typeof tableRolePermissionsSchema>;

export const tablePermissionsSchema = z.object({
  supported: z.boolean(),
  owner: z.string().nullish().catch(null),
  availablePrivileges: z.array(z.string()),
  roles: z.array(tableRolePermissionsSchema),
});

export type TablePermissions = z.infer<typeof tablePermissionsSchema>;

export type TablePermissionAction = "grant" | "grantWithOption" | "revokeGrantOption" | "revoke";

export type TablePermissionChange = {
  role: string;
  privilege: string;
  action: TablePermissionAction;
};

export const tablePermissionsPreviewSchema = z.object({
  statements: z.array(z.string()),
});

export type TablePermissionsPreview = z.infer<typeof tablePermissionsPreviewSchema>;

export const tablePermissionsAppliedSchema = z.object({
  applied: z.number().int(),
});

export type TablePermissionsApplied = z.infer<typeof tablePermissionsAppliedSchema>;

export const indexSchema = z.object({ name: z.string(), columns: z.array(z.string()), isUnique: z.boolean() });

export type TableIndex = z.infer<typeof indexSchema>;

export const indexesSchema = z.array(indexSchema);

export const foreignKeySchema = z.object({ name: z.string(), columns: z.array(z.string()), referencedSchema: z.string(), referencedTable: z.string(), referencedColumns: z.array(z.string()) });

export type ForeignKey = z.infer<typeof foreignKeySchema>;

export const foreignKeysSchema = z.array(foreignKeySchema);

/**
 * RN-CAT-004: uma chave estrangeira de outra tabela (ou da própria) que aponta para a tabela pedida: `columns` são as colunas da tabela de origem
 * (`referencingSchema.referencingTable`) e `referencedColumns`, as da tabela pedida, na ordem da chave. A API devolve também as duas regras (`onDelete`,
 * `onUpdate`), que a tela não usa.
 */
export const referencingForeignKeySchema = z.object({
  name: z.string(),
  referencingSchema: z.string(),
  referencingTable: z.string(),
  columns: z.array(z.string()),
  referencedColumns: z.array(z.string()),
  onDelete: z.string().nullish(),
  onUpdate: z.string().nullish(),
});

export type ReferencingForeignKey = z.infer<typeof referencingForeignKeySchema>;

export const referencingForeignKeysSchema = z.array(referencingForeignKeySchema);

/** RN-ESQUEMA-003 e RN-CAT-008: o diagrama de um esquema inteiro num único lote (tabelas com colunas e chaves estrangeiras do esquema). */
export const schemaDiagramColumnSchema = z.object({
  name: z.string(),
  type: z.string(),
  isNullable: z.boolean(),
  isPrimaryKey: z.boolean(),
});

export type SchemaDiagramColumn = z.infer<typeof schemaDiagramColumnSchema>;

export const schemaDiagramTableSchema = z.object({
  name: z.string(),
  columns: z.array(schemaDiagramColumnSchema),
});

export type SchemaDiagramTable = z.infer<typeof schemaDiagramTableSchema>;

export const schemaDiagramForeignKeySchema = z.object({
  name: z.string(),
  referencingTable: z.string(),
  columns: z.array(z.string()),
  referencedSchema: z.string(),
  referencedTable: z.string(),
  referencedColumns: z.array(z.string()),
  onDelete: z.string().nullish(),
  onUpdate: z.string().nullish(),
});

export type SchemaDiagramForeignKey = z.infer<typeof schemaDiagramForeignKeySchema>;

export const schemaDiagramSchema = z.object({
  tables: z.array(schemaDiagramTableSchema),
  foreignKeys: z.array(schemaDiagramForeignKeySchema),
});

export type SchemaDiagram = z.infer<typeof schemaDiagramSchema>;

/** RN-BANCO-001 e RN-CAT-010: propriedade somente leitura do servidor e do banco da sessão. */
export const databasePropertySchema = z.object({
  name: z.string(),
  value: z.string(),
});

export type DatabaseProperty = z.infer<typeof databasePropertySchema>;

export const databasePropertiesSchema = z.array(databasePropertySchema);
