import type { Engine } from "@/components/ui/engine-tag";
import { ApiRequestError } from "@/lib/api/prism-api";

import type { Column, ForeignKey, TableIndex } from "./database-sessions.schema";

/** Bancos que guardam descrição/comentário de coluna no catálogo (PostgreSQL, Db2, MySQL, MariaDB, SQL Server, Oracle, Firebird, ClickHouse). */
export function supportsColumnComments(engine: Engine | undefined): boolean {
  return engine === 1 || engine === 2 || engine === 5 || engine === 6 || engine === 7 || engine === 8 || engine === 9 || engine === 11;
}

/** Bancos que exibem a seção Permissões na Estrutura da tabela (PostgreSQL). */
export function supportsTablePermissions(engine: Engine | undefined): boolean {
  return engine === 1;
}

/**
 * De onde vem o valor da coluna quando ele não é informado (RN-CAT-012), que é o que a coluna "Padrão" diz: o padrão, a identidade (o banco numera a linha;
 * `always` quando ele não aceita outro valor) ou o que o banco gera, com a expressão quando ele a dá. Nulo quando não há nada disso.
 */
export type ColumnFill = { kind: "default"; expression: string } | { kind: "identity"; always: boolean } | { kind: "generated"; expression: string | null } | null;

/** Uma coluna da tabela de colunas. `keys` na ordem em que aparecem: a primária, depois a estrangeira. */
export type StructureColumn = { position: number; name: string; type: string; collation: string | null; hidden: boolean; nullable: boolean; fill: ColumnFill; keys: ("PK" | "FK")[]; comment?: string | null };

const typeName = String.raw`(?:"(?:[^"]|"")+"|[\p{L}_][\p{L}\p{N}_$]*)`;
/** A conversão para um tipo, como o PostgreSQL a escreve: `::bpchar`, `::"bit"`, `::character varying(20)`, `::timestamp(3) without time zone`, `::loja."Cor"[]`. */
const castToType = String.raw`::${typeName}(?:\.${typeName})?(?: varying| precision)?(?:\(\d+(?:,\d+)?\))?(?: with(?:out)? time zone)?(?:\[\])*`;
const nullDefault = new RegExp(String.raw`^\(*NULL(?:${castToType})*\)*$`, "iu");

/**
 * A expressão padrão da coluna, ou nulo quando ela não tem. `NULL` é o mesmo que não ter padrão: o MariaDB o devolve em toda coluna que aceita nulo, o PostgreSQL
 * o converte para o tipo (`NULL::character varying`) e o SQL Server o põe entre parênteses.
 */
export function defaultExpression({ defaultValue }: Column): string | null {
  return defaultValue == null || nullDefault.test(defaultValue.trim()) ? null : defaultValue;
}

function columnFill(column: Column): ColumnFill {
  const expression = defaultExpression(column);
  if (column.generated != null) return column.identity ? { kind: "identity", always: column.generated === "always" } : { kind: "generated", expression };
  if (expression === null) return null;
  // O MariaDB de antes do 10.2.7 devolve o texto sem aspas: o padrão vazio (`DEFAULT ''`) não teria o que mostrar.
  return { kind: "default", expression: expression.trim() === "" ? `'${expression}'` : expression };
}

/**
 * As colunas na ordem da posição, com as marcas de chave (RN-TABELA-003). A chave primária é do
 * catálogo; a estrangeira é a coluna estar em alguma chave estrangeira da tabela (uma composta marca
 * todas as colunas dela). Enquanto as chaves estrangeiras não chegaram (`undefined`), só a primária
 * é marcada: as marcas estrangeiras aparecem quando a lista chegar.
 */
export function structureColumns(columns: Column[], foreignKeys: ForeignKey[] | undefined): StructureColumn[] {
  const inForeignKey = new Set((foreignKeys ?? []).flatMap((foreignKey) => foreignKey.columns));

  return [...columns]
    .sort((a, b) => a.position - b.position)
    .map((column) => ({
      position: column.position,
      name: column.name,
      type: column.type,
      collation: column.collation ?? null,
      hidden: column.hidden === true,
      nullable: column.isNullable,
      fill: columnFill(column),
      keys: [...(column.isPrimaryKey ? (["PK"] as const) : []), ...(inForeignKey.has(column.name) ? (["FK"] as const) : [])],
      comment: column.comment ?? null,
    }));
}

export type StructureForeignKey = { name: string; columns: string; references: string };

/** Nome, colunas e `tabela (colunas)`; o esquema da tabela referenciada só aparece quando é outro (como na árvore). */
export function structureForeignKeys(foreignKeys: ForeignKey[], schema: string): StructureForeignKey[] {
  return foreignKeys.map((foreignKey) => {
    const table = foreignKey.referencedSchema === schema ? foreignKey.referencedTable : `${foreignKey.referencedSchema}.${foreignKey.referencedTable}`;

    return { name: foreignKey.name, columns: foreignKey.columns.join(", "), references: `${table} (${foreignKey.referencedColumns.join(", ")})` };
  });
}

export type StructureIndex = { name: string; columns: string; unique: boolean };

export function structureIndexes(indexes: TableIndex[]): StructureIndex[] {
  return indexes.map((index) => ({ name: index.name, columns: index.columns.join(", "), unique: index.isUnique }));
}

/**
 * O que uma seção da Estrutura mostra: carregando, o erro (com a mensagem do banco, como veio),
 * vazio ou pronto. Cada seção tem a sua consulta, então uma falha não esconde as outras.
 */
export type LevelView = { kind: "loading" } | { kind: "error"; message: string; sessionLost: boolean } | { kind: "empty" } | { kind: "ready" };

/** A parte de uma consulta (`UseQueryResult`) de que o estado de uma seção depende. */
type LevelQuery = { data: readonly unknown[] | { tables: readonly unknown[] } | undefined; error: unknown; isError: boolean; isFetching: boolean };

/**
 * O erro da última busca vence o dado que veio antes dela: um "Atualizar" que falha (a sessão caiu, o banco
 * recusou) mostra o erro, com "Tentar de novo", e não o dado velho como se estivesse pronto. Buscando de novo
 * depois de um erro, a seção volta a carregar (o "Tentar de novo" tem de mostrar que fez algo); com dado
 * já na tela e nenhum erro, buscar de novo ("Atualizar") não o apaga.
 */
export function levelView(query: LevelQuery): LevelView {
  if (query.isError) return query.isFetching ? { kind: "loading" } : errorView(query.error);
  if (query.data === undefined) return { kind: "loading" };
  return ("tables" in query.data ? query.data.tables.length : query.data.length) === 0 ? { kind: "empty" } : { kind: "ready" };
}

function errorView(error: unknown): LevelView {
  if (error instanceof ApiRequestError) return { kind: "error", message: error.error.detail ?? error.error.title, sessionLost: error.error.code === "DATABASE_SESSION_NOT_FOUND" };
  return { kind: "error", message: error instanceof Error ? error.message : String(error), sessionLost: false };
}
