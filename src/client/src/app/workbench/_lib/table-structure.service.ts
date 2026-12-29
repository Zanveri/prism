import { queryOptions, type QueryClient } from "@tanstack/react-query";

import { unwrap, type ApiResult } from "@/lib/api/prism-api";

import { forgetFailedLists } from "./catalog-fetch-failures";
import type { DatabaseObject, DatabaseProperty, DatabaseSchema, Routine, SchemaDiagram } from "./database-sessions.schema";
import {
  databaseMark,
  databaseOfKey,
  databaseSessionKey,
  databaseSessionQuery,
  getColumns,
  getDatabaseProperties,
  getForeignKeys,
  getIndexes,
  getObjects,
  getReferencedBy,
  getReplicates,
  getRoutine,
  getSchemaDiagram,
  getSchemas,
  getTableChecks,
  getTablePermissions,
  getViewDefinition,
  isSessionLost,
  keepUntilRefreshed,
  keepUntilRefreshedOrUnused,
  reopenDatabaseSession,
} from "./database-sessions.service";
import type { NavPath, ObjectsKind } from "./navigator-model";
import type { ReplicatesInfo } from "./replicates.schema";
import type { RoutineTarget } from "./workbench-model";

/**
 * As colunas, as chaves estrangeiras e os índices de uma tabela, como a Estrutura e o Diagrama os
 * pedem (RN-TABELA-003 e 004): as mesmas três rotas e os mesmos esquemas que a árvore usa
 * (`getColumns`, `getIndexes`, `getForeignKeys`), pela sessão da árvore da conexão (RN-SESSAO-001).
 *
 * A árvore guarda as linhas já prontas para desenhar (`NavNode`), então o dado cru tem consulta
 * própria. A chave **não** é da família `["tree", …]`: "Desconectar" remove essas consultas, e uma
 * vista aberta as refaria na hora, abrindo outra sessão e desfazendo a desconexão. Estas ficam até
 * o "Atualizar" da vista (como a árvore, RN-ARVORE-002) e uma desconexão não as apaga.
 *
 * A tabela de outro banco do servidor (RN-ARVORE-006) vem pela sessão da árvore daquele banco, e a chave leva a marca dele
 * (`databaseMark`) logo depois da conexão; as do banco da conexão são as de sempre.
 */
export type StructureLevel = "columns" | "indexes" | "foreignKeys" | "referencedBy" | "checks" | "permissions" | "definition";

export const structureKey = (connectionId: string, schema: string, table: string, level: StructureLevel, database?: string) => ["table-structure", connectionId, ...databaseMark(database), schema, table, level] as const;

/** Tudo o que uma tabela guarda (as listas), para "Atualizar". */
export const structurePrefix = (connectionId: string, schema: string, table: string, database?: string) => ["table-structure", connectionId, ...databaseMark(database), schema, table] as const;

/** Tudo o que um esquema guarda na família da Estrutura (tabelas, diagrama e listas de objetos do esquema). */
export const schemaPrefix = (connectionId: string, schema: string, database?: string) => ["table-structure", connectionId, ...databaseMark(database), schema] as const;

export const schemaDiagramKey = (connectionId: string, schema: string, database?: string) => [...schemaPrefix(connectionId, schema, database), { schemaView: "diagram" as const }] as const;

export const schemaObjectsKey = (connectionId: string, schema: string, kind: ObjectsKind, database?: string) => [...schemaPrefix(connectionId, schema, database), { schemaObjects: kind }] as const;

export const routineKey = (connectionId: string, { schema, name, kind, identifier }: RoutineTarget, database?: string) => [...schemaPrefix(connectionId, schema, database), { routine: { name, kind, identifier } }] as const;

export const databaseSchemasKey = (connectionId: string, database?: string) => ["table-structure", connectionId, ...databaseMark(database), { databaseView: "schemas" as const }] as const;

export const databasePropertiesKey = (connectionId: string, database?: string) => ["table-structure", connectionId, ...databaseMark(database), { databaseView: "properties" as const }] as const;

/**
 * RN-REPL-006: os replicates do servidor, como a sessão de um banco os leu. É uma consulta só, da árvore, da aba do banco e da Estrutura das tabelas. O servidor é o
 * mesmo para todos os bancos da conexão, mas cada banco tem a sessão dele, e a que está num banco sem log não os lê (RN-REPL-004).
 */
export const replicatesKey = (connectionId: string, database?: string) => ["table-structure", connectionId, ...databaseMark(database), { databaseView: "replicates" as const }] as const;

/** A conexão e o banco de uma chave de replicates (o inverso de `replicatesKey`), ou `null` se a chave é de outra coisa. */
export function replicatesOfKey(queryKey: readonly unknown[]): { connectionId: string; database?: string } | null {
  const [root, connectionId] = queryKey;
  const view = queryKey.at(-1);
  if (root !== "table-structure" || typeof connectionId !== "string" || typeof view !== "object" || view === null || !("databaseView" in view) || view.databaseView !== "replicates") return null;

  const database = databaseOfKey(queryKey);
  return { connectionId, ...(database === undefined ? {} : { database }) };
}

/** O que "Atualizar" invalida em um prefixo: o prefixo e, quando o prefixo sozinho pega mais do que o nó, o que filtra. */
export type StructureScope = { queryKey: readonly unknown[]; predicate?: (query: { queryKey: readonly unknown[] }) => boolean };

/**
 * O que o "Atualizar" de um nó do navegador invalida da família da Estrutura (RN-CONFIG-004): as colunas e as chaves que o autocompletar busca sozinho não têm
 * quem as mostre, e o `invalidateQueries` da árvore (`treePrefixes`) não chega a elas. A conexão, o banco, o esquema e a tabela pegam as listas de tudo o que está
 * abaixo; o grupo de colunas e o de chaves estrangeiras (e as que apontam para a tabela), a lista delas. O banco da conexão não tem um começo de chave só seu, como
 * em `treePrefixes`.
 */
export function structureScopes(path: NavPath): readonly StructureScope[] {
  switch (path.type) {
    case "folder":
    case "objects":
      return [];
    case "connection":
      return [{ queryKey: ["table-structure", path.connectionId] }];
    case "database":
      return [path.database === undefined ? { queryKey: ["table-structure", path.connectionId], predicate: (query) => databaseOfKey(query.queryKey) === undefined } : { queryKey: ["table-structure", path.connectionId, ...databaseMark(path.database)] }];
    case "replicates":
      return [{ queryKey: replicatesKey(path.connectionId, path.database) }];
    case "schema":
      return [{ queryKey: ["table-structure", path.connectionId, ...databaseMark(path.database), path.schema] }];
    case "table":
      return [{ queryKey: structurePrefix(path.connectionId, path.schema, path.table, path.database) }];
    case "tableLevel": {
      const levels: StructureLevel[] = path.level === "foreignKeys" ? ["foreignKeys", "referencedBy"] : [path.level];
      return levels.map((level) => ({ queryKey: structureKey(path.connectionId, path.schema, path.table, level, path.database) }));
    }
  }
}

/**
 * "Atualizar" no navegador: invalida as listas da Estrutura sob o nó (`structureScopes`), menos as dos bancos de `skipped` (as sessões que caíram, que o navegador
 * reabre), e esquece as listas que o autocompletar não conseguiu buscar, para a próxima tentar de novo.
 */
export function invalidateStructure(queryClient: QueryClient, path: NavPath, skipped: ReadonlySet<string | undefined>): void {
  if (path.type === "folder") return;

  forgetFailedLists(queryClient, path.connectionId);
  for (const scope of structureScopes(path)) void queryClient.invalidateQueries({ queryKey: scope.queryKey, predicate: (query) => !skipped.has(databaseOfKey(query.queryKey)) && (scope.predicate?.(query) ?? true) });
}

/**
 * `enabled` é o sinal de que a vista pode falar com o banco: a aba está à vista e a pessoa não desconectou a conexão. Desligada, a
 * consulta não sai (nem a que abriria a sessão da árvore); o dado que já está em cache continua à mão.
 */
function structureQuery<T>(level: StructureLevel, connectionId: string, schema: string, table: string, queryClient: QueryClient, enabled: boolean, fetchLevel: (sessionId: string, schema: string, table: string) => Promise<ApiResult<T>>, database?: string) {
  return queryOptions({
    queryKey: structureKey(connectionId, schema, table, level, database),
    queryFn: async (): Promise<T> => {
      // A primeira consulta a precisar abre a sessão da árvore; as outras esperam a mesma resposta.
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      return unwrap(await fetchLevel(id, schema, table));
    },
    enabled,
    ...keepUntilRefreshedOrUnused,
  });
}

export const columnsQuery = (connectionId: string, schema: string, table: string, queryClient: QueryClient, enabled = true, database?: string) => structureQuery("columns", connectionId, schema, table, queryClient, enabled, getColumns, database);

export const indexesQuery = (connectionId: string, schema: string, table: string, queryClient: QueryClient, enabled = true, database?: string) => structureQuery("indexes", connectionId, schema, table, queryClient, enabled, getIndexes, database);

export const foreignKeysQuery = (connectionId: string, schema: string, table: string, queryClient: QueryClient, enabled = true, database?: string) => structureQuery("foreignKeys", connectionId, schema, table, queryClient, enabled, getForeignKeys, database);

export const checksQuery = (connectionId: string, schema: string, table: string, queryClient: QueryClient, enabled = true, database?: string) => structureQuery("checks", connectionId, schema, table, queryClient, enabled, getTableChecks, database);

export const permissionsQuery = (connectionId: string, schema: string, table: string, queryClient: QueryClient, enabled = true, database?: string) => structureQuery("permissions", connectionId, schema, table, queryClient, enabled, getTablePermissions, database);

/** RN-CAT-011: o código da visão, na família da Estrutura. Só se pede com a seção DDL à vista (`enabled`). */
export const viewDefinitionQuery = (connectionId: string, schema: string, view: string, queryClient: QueryClient, enabled = true, database?: string) => structureQuery("definition", connectionId, schema, view, queryClient, enabled, getViewDefinition, database);

/**
 * RN-CAT-004 e RN-SQL-025: as chaves estrangeiras de outras tabelas que apontam para esta. Mesma família de chaves da Estrutura (`structureKey`, nível
 * `referencedBy`): o "Atualizar" da vista, que refaz o prefixo da tabela, a refaz também.
 */
export const referencedByQuery = (connectionId: string, schema: string, table: string, queryClient: QueryClient, enabled = true, database?: string) => structureQuery("referencedBy", connectionId, schema, table, queryClient, enabled, getReferencedBy, database);

/** RN-ESQUEMA-003 e RN-CAT-008: o diagrama completo de um esquema (tabelas com colunas e chaves estrangeiras), na família da Estrutura. */
export function schemaDiagramQuery(connectionId: string, schema: string, queryClient: QueryClient, enabled = true, database?: string) {
  return queryOptions({
    queryKey: schemaDiagramKey(connectionId, schema, database),
    queryFn: async (): Promise<SchemaDiagram> => {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      return unwrap(await getSchemaDiagram(id, schema));
    },
    enabled,
    ...keepUntilRefreshedOrUnused,
  });
}

/** RN-ESQUEMA-002 e RN-CAT-009: objetos de um esquema (`tables`, `views` ou `routines`) com estimativa de linhas e comentário, na família da Estrutura. */
export function schemaObjectsQuery(connectionId: string, schema: string, kind: ObjectsKind, queryClient: QueryClient, enabled = true, database?: string) {
  return queryOptions({
    queryKey: schemaObjectsKey(connectionId, schema, kind, database),
    queryFn: async (): Promise<DatabaseObject[]> => {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      return unwrap(await getObjects(id, schema, kind));
    },
    enabled,
    ...keepUntilRefreshedOrUnused,
  });
}

/** RN-ROTINA-005: o código e os parâmetros de uma rotina, na família da Estrutura. */
export function routineQuery(connectionId: string, routine: RoutineTarget, queryClient: QueryClient, enabled = true, database?: string) {
  return queryOptions({
    queryKey: routineKey(connectionId, routine, database),
    queryFn: async (): Promise<Routine> => {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      return unwrap(await getRoutine(id, routine));
    },
    enabled,
    ...keepUntilRefreshedOrUnused,
  });
}

/** RN-BANCO-001 e RN-CAT-010: os esquemas do banco com contagens de tabelas, visões e rotinas, na família da Estrutura. */
export function databaseSchemasQuery(connectionId: string, queryClient: QueryClient, database?: string, enabled = true) {
  return queryOptions({
    queryKey: databaseSchemasKey(connectionId, database),
    queryFn: async (): Promise<DatabaseSchema[]> => {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      return unwrap(await getSchemas(id));
    },
    enabled,
    ...keepUntilRefreshedOrUnused,
  });
}

/** RN-BANCO-001 e RN-CAT-010: propriedades somente leitura do servidor e do banco da sessão, na família da Estrutura. */
export function databasePropertiesQuery(connectionId: string, queryClient: QueryClient, database?: string, enabled = true) {
  return queryOptions({
    queryKey: databasePropertiesKey(connectionId, database),
    queryFn: async (): Promise<DatabaseProperty[]> => {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      return unwrap(await getDatabaseProperties(id));
    },
    enabled,
    ...keepUntilRefreshedOrUnused,
  });
}

/**
 * RN-REPL-001: os replicates do servidor do Informix, com os participantes e o estado de cada um. Em outro banco a API recusa: quem chama confere antes
 * (`supportsReplicates`). Fica em memória como um nível da árvore, até o "Atualizar" (RN-ARVORE-002) ou o "Desconectar" (`purgeDisconnectedCaches`).
 */
export function replicatesQuery(connectionId: string, queryClient: QueryClient, database?: string, enabled = true) {
  return queryOptions({
    queryKey: replicatesKey(connectionId, database),
    queryFn: async (): Promise<ReplicatesInfo> => {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      return unwrap(await getReplicates(id));
    },
    enabled,
    ...keepUntilRefreshed,
  });
}

/**
 * "Conectar", das vistas Estrutura e Diagrama de uma conexão que a pessoa desconectou: abre a sessão da árvore, como abrir o nó da
 * conexão no navegador. É o clique que reconecta (nada reconecta sozinho): as consultas de catálogo, liberadas em seguida, usam a
 * sessão que ficou. Devolve se a sessão abriu; se não, o aviso central já disse por quê (RN-AVISO-004).
 */
export async function connectTree(queryClient: QueryClient, connectionId: string, database?: string): Promise<boolean> {
  try {
    await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
    return true;
  } catch {
    return false;
  }
}

/** Uma tabela, como as consultas a guardam. */
type TableName = { schema: string; name: string };

/**
 * "Atualizar" e "Tentar de novo" da Estrutura e do Diagrama: refaz as listas das tabelas dadas, e é por esta
 * ação da pessoa que uma sessão da árvore caída se recupera (como no navegador: nada reabre sozinho, para
 * "Desconectar" valer). Se alguma lista guarda o erro de sessão perdida (uma busca anterior o descobriu), a sessão
 * é reaberta antes de refazer; se é esta busca que o descobre (o dado velho estava em cache, e a API já não
 * conhecia a sessão), reabre e refaz uma vez mais. A segunda falha fica no cache para a tela mostrar: sem laço.
 * Devolve se uma sessão nova foi aberta (a tela avisa, RN-AVISO-003).
 */
export async function refreshStructure(queryClient: QueryClient, connectionId: string, tables: readonly TableName[], database?: string): Promise<{ sessionReopened: boolean }> {
  // A pessoa mandou refazer: as listas que o autocompletar não conseguiu buscar voltam a ser tentadas.
  forgetFailedLists(queryClient, connectionId);
  // RN-REPL-008: os replicates são do servidor, e não da tabela, mas a seção deles é da Estrutura. Só com alguém mostrando-os: sem o Informix, não há consulta.
  const replicates = { queryKey: replicatesKey(connectionId, database), type: "active" } as const;
  const keys = tables.map((table) => structurePrefix(connectionId, table.schema, table.name, database));
  const sessionId = () => queryClient.getQueryData<{ id: string }>(databaseSessionKey(connectionId, database))?.id;
  // Só conta o erro do que o `refetchQueries` refaz: o da consulta desligada (o código da visão com a seção escondida) ficaria, e cada "Atualizar" abriria outra sessão.
  const lost = () => [...keys.map((queryKey) => ({ queryKey })), replicates].some((filters) => queryClient.getQueryCache().findAll(filters).some((query) => !query.isDisabled() && isSessionLost(query.state.error)));
  const refetch = () =>
    Promise.all([
      ...keys.map((queryKey) => queryClient.refetchQueries({ queryKey })),
      queryClient.refetchQueries(replicates),
      ...tables.map((table) => queryClient.refetchQueries({ queryKey: ["plugin-table-enrichment", connectionId, ...databaseMark(database), table.schema, table.name] })),
      ...tables.map((table) => queryClient.refetchQueries({ queryKey: ["internal-table-description", connectionId, ...databaseMark(database), table.name.trim().toLowerCase()] })),
    ]);

  // RN-CAT-011: o código da visão com a seção escondida não se refaz (a consulta está desligada). Fica velho, e a seção o pede de novo quando aparecer.
  for (const table of tables) void queryClient.invalidateQueries({ queryKey: structureKey(connectionId, table.schema, table.name, "definition", database), refetchType: "none" });

  const before = sessionId();
  let reopened = lost();
  if (reopened) await reopenDatabaseSession(queryClient, connectionId, database);
  await refetch();

  if (!reopened && lost()) {
    reopened = true;
    await reopenDatabaseSession(queryClient, connectionId, database);
    await refetch();
  }

  // Só conta se há uma sessão nova de verdade: quem a abre pode ser esta busca, que pede à consulta da sessão.
  const after = sessionId();
  return { sessionReopened: reopened && after !== undefined && after !== before };
}

/** "Atualizar" e "Tentar de novo" de uma aba de Esquema: invalida e refaz tudo sob o esquema, recuperando sessão caída como em `refreshStructure`. */
export function refreshSchema(queryClient: QueryClient, connectionId: string, schema: string, database?: string): Promise<{ sessionReopened: boolean }> {
  return refreshUnder(queryClient, connectionId, schemaPrefix(connectionId, schema, database), database);
}

/** "Atualizar" e "Tentar de novo" da aba de uma rotina (RN-ROTINA-007): só ela, e não o resto do esquema. */
export function refreshRoutine(queryClient: QueryClient, connectionId: string, routine: RoutineTarget, database?: string): Promise<{ sessionReopened: boolean }> {
  return refreshUnder(queryClient, connectionId, routineKey(connectionId, routine, database), database);
}

async function refreshUnder(queryClient: QueryClient, connectionId: string, queryKey: readonly unknown[], database: string | undefined): Promise<{ sessionReopened: boolean }> {
  forgetFailedLists(queryClient, connectionId);
  const sessionId = () => queryClient.getQueryData<{ id: string }>(databaseSessionKey(connectionId, database))?.id;
  // `active`, como o que o `invalidateQueries` refaz: o erro da lista que ninguém mostra ficaria, e cada "Atualizar" abriria outra sessão.
  const lost = () => queryClient.getQueryCache().findAll({ queryKey, type: "active" }).some((query) => isSessionLost(query.state.error));
  const invalidate = () => queryClient.invalidateQueries({ queryKey });

  const before = sessionId();
  let reopened = lost();
  if (reopened) await reopenDatabaseSession(queryClient, connectionId, database);
  await invalidate();

  if (!reopened && lost()) {
    reopened = true;
    await reopenDatabaseSession(queryClient, connectionId, database);
    await invalidate();
  }

  const after = sessionId();
  return { sessionReopened: reopened && after !== undefined && after !== before };
}

/** "Atualizar" e "Tentar de novo" de uma aba de Banco: invalida e refaz tudo sob o banco, recuperando sessão caída como em `refreshStructure`. */
export function refreshDatabase(queryClient: QueryClient, connectionId: string, database?: string): Promise<{ sessionReopened: boolean }> {
  forgetFailedLists(queryClient, connectionId);
  return refreshScopes(queryClient, structureScopes({ type: "database", connectionId, ...(database === undefined ? {} : { database }) }), connectionId, database);
}

/** RN-REPL-006: "Atualizar" e "Tentar de novo" dos replicates, na árvore e na vista da aba do banco: só a consulta deles, para as três telas de uma vez. */
export function refreshReplicates(queryClient: QueryClient, connectionId: string, database?: string): Promise<{ sessionReopened: boolean }> {
  return refreshScopes(queryClient, structureScopes({ type: "replicates", connectionId, ...(database === undefined ? {} : { database }) }), connectionId, database);
}

async function refreshScopes(queryClient: QueryClient, scopes: readonly StructureScope[], connectionId: string, database?: string): Promise<{ sessionReopened: boolean }> {
  const sessionId = () => queryClient.getQueryData<{ id: string }>(databaseSessionKey(connectionId, database))?.id;
  // `active`, como em `refreshSchema`.
  const lost = () =>
    scopes.some((scope) =>
      queryClient
        .getQueryCache()
        .findAll({ queryKey: scope.queryKey, predicate: scope.predicate, type: "active" })
        .some((query) => isSessionLost(query.state.error)),
    );
  const invalidate = () => Promise.all(scopes.map((scope) => queryClient.invalidateQueries({ queryKey: scope.queryKey, predicate: scope.predicate })));

  const before = sessionId();
  let reopened = lost();
  if (reopened) await reopenDatabaseSession(queryClient, connectionId, database);
  await invalidate();

  if (!reopened && lost()) {
    reopened = true;
    await reopenDatabaseSession(queryClient, connectionId, database);
    await invalidate();
  }

  const after = sessionId();
  return { sessionReopened: reopened && after !== undefined && after !== before };
}
