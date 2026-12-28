import type { Engine } from "@/components/ui/engine-tag";

import type { Column, ForeignKey, TableCheck, TableIndex, ViewDefinition } from "./database-sessions.schema";
import type { ObjectKind } from "./object-kind";
import { quoteIdentifier } from "./table-sql";
import { defaultExpression, levelView, type LevelView } from "./table-structure";
import { workbenchCopy } from "./workbench.copy";

const copy = workbenchCopy.tableTab.structure.ddl;

export type DdlInput = {
  engine: Engine;
  schema: string;
  name: string;
  /** Tabela, visão ou `unknown` (a árvore da conexão ainda não mostrou o objeto): `object-kind.ts`. */
  kind: ObjectKind;
  columns: readonly Column[];
  foreignKeys: readonly ForeignKey[];
  indexes: readonly TableIndex[];
  /** Restrições CHECK vindas do catálogo (RN-CAT-005). Opcional para compatibilidade. */
  checks?: readonly TableCheck[];
};

const sameNames = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((name, position) => name === b[position]);

const nameList = (names: readonly string[], engine: Engine) => `(${names.map((name) => quoteIdentifier(name, engine)).join(", ")})`;

/** O que a API devolveu para uma chave estrangeira, como cláusula da tabela. O Informix escreve o nome da restrição DEPOIS da definição. */
function foreignKeyClause(engine: Engine, foreignKey: ForeignKey): string {
  const definition = `FOREIGN KEY ${nameList(foreignKey.columns, engine)} REFERENCES ${quoteIdentifier(foreignKey.referencedSchema, engine)}.${quoteIdentifier(foreignKey.referencedTable, engine)} ${nameList(foreignKey.referencedColumns, engine)}`;
  return engine === 3 ? `${definition} CONSTRAINT ${quoteIdentifier(foreignKey.name, engine)}` : `CONSTRAINT ${quoteIdentifier(foreignKey.name, engine)} ${definition}`;
}

/** O que a API devolveu para uma restrição CHECK (RN-CAT-005). No Informix, o nome vem depois da definição (`CHECK (...) CONSTRAINT "nome"`). */
function checkClause(engine: Engine, check: TableCheck): string {
  const expr = check.expression.trim();
  const wrapped = expr.startsWith("(") && expr.endsWith(")") ? expr : `(${expr})`;
  const definition = `CHECK ${wrapped}`;
  if (check.name.trim() === "") return definition;
  return engine === 3 ? `${definition} CONSTRAINT ${quoteIdentifier(check.name, engine)}` : `CONSTRAINT ${quoteIdentifier(check.name, engine)} ${definition}`;
}

/**
 * A parte da cláusula de uma coluna que o banco numera ou calcula, na forma dele (RN-CAT-007). Nulo quando não dá para escrevê-la com certeza: o catálogo não deu a
 * expressão (SQLite, MySQL e MariaDB), não disse qual das formas a coluna usa (`MATERIALIZED` ou `ALIAS`, no ClickHouse), ou o `AUTO_INCREMENT` não começa a chave
 * primária, e o banco só o aceita numa coluna que já tem índice no `CREATE TABLE`.
 */
function generatedPart(column: Column, engine: Engine, startsPrimaryKey: boolean): string | null {
  if (column.identity) {
    if (engine === 1 || engine === 2 || engine === 8 || engine === 9) return ` GENERATED ${column.generated === "always" ? "ALWAYS" : "BY DEFAULT"} AS IDENTITY`;
    if (engine === 7) return " IDENTITY";
    // No Informix quem numera é o próprio tipo (`SERIAL`).
    if (engine === 3) return "";
    return startsPrimaryKey && (engine === 5 || engine === 6) ? " AUTO_INCREMENT" : null;
  }

  const expression = defaultExpression(column)?.trim();
  if (!expression) return null;
  // O SQL Server e o Firebird guardam a expressão já entre parênteses.
  if (engine === 7) return ` AS ${expression}`;
  if (engine === 9) return ` GENERATED ALWAYS AS ${expression}`;
  if (engine === 2 || engine === 8 || engine === 10) return ` GENERATED ALWAYS AS (${expression})`;
  // Antes do PostgreSQL 18 só existe a `STORED`, e a palavra é obrigatória.
  return engine === 1 ? ` GENERATED ALWAYS AS (${expression}) STORED` : null;
}

function columnClause(column: Column, engine: Engine, generated: string | null): string {
  const name = quoteIdentifier(column.name, engine);
  // A coluna calculada do SQL Server não diz o tipo nem aceita `NOT NULL`: os dois saem da expressão.
  if (engine === 7 && generated !== null && !column.identity) return `${name}${generated}`;

  const typePart = column.type === "" ? "" : ` ${column.type}`;
  const expression = column.generated == null ? (defaultExpression(column)?.trim() ?? "") : "";
  const valuePart = generated ?? (expression === "" ? "" : ` DEFAULT ${expression}`);
  const nullPart = column.isNullable ? "" : " NOT NULL";
  return `${name}${typePart}${valuePart}${nullPart}`;
}

/** Um nome num comentário de uma linha: a quebra que ele tivesse acabaria o comentário. */
const inComment = (name: string, engine: Engine) => quoteIdentifier(name, engine).replace(/\s+/g, " ");

/**
 * O "DDL aproximado" de uma tabela (RN-TABELA-008): um `CREATE TABLE` montado a partir do que o catálogo já deu (colunas, tipos, padrões, nulo, chave
 * primária, chaves estrangeiras, restrições CHECK e índices), com os `CREATE INDEX` depois. Não é o DDL do banco: opções de armazenamento e gatilhos
 * não aparecem, e a primeira linha do texto diz isso, para a cópia não ser tomada pelo original. É texto para ler e copiar: o Prism não o executa.
 *
 * A coluna que o banco numera ou calcula sai na forma dele (`generatedPart`), nunca como `DEFAULT`; a que o texto não sabe escrever sai só com o tipo, e uma linha
 * antes do `CREATE TABLE` diz quais são.
 *
 * Os nomes (esquema, tabela, coluna, restrição, índice) vão sempre entre aspas duplas, com a aspa dobrada, como em todo comando do Prism. O tipo
 * entra como o catálogo o escreve. O índice único das mesmas colunas da chave primária é o dela e não se repete. `null` sem colunas (não há o que montar) e
 * para uma visão (o Prism não monta o DDL de visões: um `CREATE TABLE` seria errado); sem saber o tipo (`unknown`), o texto leva uma segunda linha de aviso.
 */
export function approximateDdl({ engine, schema, name, kind, columns, foreignKeys, indexes, checks = [] }: DdlInput): string | null {
  if (kind === "view" || columns.length === 0) return null;

  const ordered = [...columns].sort((a, b) => a.position - b.position);
  const primaryKey = ordered.filter((column) => column.isPrimaryKey).map((column) => column.name);
  const table = `${quoteIdentifier(schema, engine)}.${quoteIdentifier(name, engine)}`;
  const written = ordered.map((column) => ({ column, generated: column.generated == null ? null : generatedPart(column, engine, column.name === primaryKey[0]) }));
  const unwritten = written.filter(({ column, generated }) => column.generated != null && generated === null).map(({ column }) => inComment(column.name, engine));

  const notes = [
    copy.warning,
    ...(kind === "unknown" ? [copy.unknownLine] : []),
    ...(unwritten.length === 0 ? [] : [copy.generatedLine(unwritten.join(", "))]),
    ...(engine === 1 && written.some(({ column, generated }) => generated !== null && !column.identity) ? [copy.storedLine] : []),
  ];

  const clauses = [
    ...written.map(({ column, generated }) => columnClause(column, engine, generated)),
    ...(primaryKey.length === 0 ? [] : [`PRIMARY KEY ${nameList(primaryKey, engine)}`]),
    ...foreignKeys.map((foreignKey) => foreignKeyClause(engine, foreignKey)),
    ...checks.filter((check) => check.expression.trim() !== "").map((check) => checkClause(engine, check)),
  ];

  // RN-EDIT-025: no Informix, as colunas da replicação (`ERKEY`, `REPLCHECK`) não estão nas da tabela, e o índice que o banco faz delas daria um comando que ele recusa.
  const known = new Set(ordered.map((column) => column.name));
  const indexStatements = indexes
    .filter((index) => engine !== 3 || index.columns.every((column) => known.has(column)))
    .filter((index) => index.columns.length > 0 && !(index.isUnique && primaryKey.length > 0 && sameNames(index.columns, primaryKey)))
    .map((index) => `CREATE${index.isUnique ? " UNIQUE" : ""} INDEX ${quoteIdentifier(index.name, engine)} ON ${table} ${nameList(index.columns, engine)};`);

  return [...notes.map((note) => `-- ${note}`), `CREATE TABLE ${table} (`, `${clauses.map((clause) => `  ${clause}`).join(",\n")}`, ");", ...(indexStatements.length === 0 ? [] : ["", ...indexStatements])].join("\n");
}

/**
 * O que a seção DDL mostra. De uma tabela: carregando, sem colunas, ou o texto (e se pode ser uma visão). De uma visão (RN-CAT-011): o código que o banco
 * guarda, ou o estado dele (`level`: carregando, o erro do banco, ou vazio, quando o banco não o devolveu).
 */
export type DdlState = { kind: "loading" } | { kind: "empty" } | { kind: "ready"; text: string; maybeView: boolean } | { kind: "view"; level: LevelView } | { kind: "viewCode"; text: string; engine: Engine };

/** A parte da consulta do código da visão (`viewDefinitionQuery`) de que a seção depende. */
export type DefinitionQuery = { data: ViewDefinition | undefined; error: unknown; isError: boolean; isFetching: boolean };

type DdlStateInput = Omit<DdlInput, "engine" | "columns" | "foreignKeys" | "indexes" | "checks"> & {
  engine: Engine | undefined;
  columns: readonly Column[] | undefined;
  foreignKeys: readonly ForeignKey[] | undefined;
  indexes: readonly TableIndex[] | undefined;
  checks?: readonly TableCheck[] | undefined;
  definition: DefinitionQuery;
};

/**
 * O estado da seção a partir do que a Estrutura já carregou: as listas são `undefined` enquanto não chegaram. Uma visão não espera lista nenhuma, só o código
 * dela; a tabela, ou o objeto de tipo desconhecido, espera as três listas principais e o banco da conexão. O objeto que a árvore ainda não mostrou é uma visão
 * se o banco devolve o código dele; se não devolve (é uma tabela, ou a conta não pode ler), sai o `CREATE TABLE` com o aviso de que pode ser uma visão.
 */
export function ddlState(input: DdlStateInput): DdlState {
  const { engine, columns, foreignKeys, indexes, checks, definition, ...object } = input;
  const code = definition.data?.definition ?? null;
  if (object.kind === "view" || (object.kind === "unknown" && code !== null)) {
    const level = levelView({ ...definition, data: definition.data === undefined ? undefined : code === null ? [] : [code] });
    if (level.kind !== "ready" || code === null) return { kind: "view", level };
    return engine === undefined ? { kind: "view", level: { kind: "loading" } } : { kind: "viewCode", text: code, engine };
  }
  if (object.kind === "unknown" && definition.data === undefined && !definition.isError) return { kind: "loading" };
  if (engine === undefined || columns === undefined || foreignKeys === undefined || indexes === undefined) return { kind: "loading" };

  const text = approximateDdl({ ...object, engine, columns, foreignKeys, indexes, checks: checks ?? [] });
  return text === null ? { kind: "empty" } : { kind: "ready", text, maybeView: object.kind === "unknown" };
}
