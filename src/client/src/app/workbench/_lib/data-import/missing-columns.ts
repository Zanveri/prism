import type { Engine } from "@/components/ui";

import { statementCount } from "../sql-statements";
import { qualifiedTable, quoteIdentifier } from "../table-sql";
import { nameKey, type Targets } from "./import-mapping";
import type { ImportTable } from "./imports.schema";

/**
 * Colunas da origem que não existem na tabela de destino durante a cópia de dados entre bancos:
 * detecção das colunas faltantes, tradução sugerida de tipo SQL entre PostgreSQL, Db2 e Informix,
 * validação e geração do `ALTER TABLE ... ADD` correspondente para cada banco.
 */

const postgres: Engine = 1;
const db2: Engine = 2;
const informix: Engine = 3;
const firebird: Engine = 9;

export type MissingColumn = {
  /** Posição da coluna na lista de colunas escolhidas na etapa Extração. */
  index: number;
  /** Nome da coluna na origem (como será criada no destino). */
  name: string;
  /** Tipo SQL informado pela origem (catálogo ou resultado da consulta). */
  sourceType: string;
  /** Tipo SQL sugerido para criar a coluna no banco de destino. */
  suggestedType: string;
};

/**
 * Converte tipos auto-incrementais (`serial`, `bigserial`, `smallserial`, `serial8`) para o inteiro
 * equivalente, para que o `ALTER TABLE ... ADD` nunca falhe por conflito de sequência ou segunda
 * coluna serial na tabela de destino e aceite os valores copiados da origem.
 */
function stripAutoIncrement(rawType: string, targetEngine: Engine | undefined): string {
  const trimmed = rawType.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "bigserial" || lower === "serial8") return targetEngine === db2 ? "BIGINT" : "bigint";
  if (lower === "serial") return targetEngine === db2 ? "INTEGER" : "integer";
  if (lower === "smallserial") return targetEngine === db2 ? "SMALLINT" : "smallint";
  return trimmed;
}

function defaultFallbackType(targetEngine: Engine | undefined): string {
  if (targetEngine === db2) return "VARCHAR(255)";
  if (targetEngine === informix) return "LVARCHAR(255)";
  return "text";
}

/**
 * Traduz o tipo SQL da coluna na origem para um tipo compatível ao adicionar a coluna na tabela
 * de destino. Quando origem e destino são do mesmo banco, preserva o tipo original (apenas
 * convertendo tipos seriais para o inteiro equivalente). Quando os bancos diferem, traduz para o
 * equivalente seguro no banco de destino.
 */
export function suggestTargetColumnType(sourceType: string, sourceEngine: Engine | undefined, targetEngine: Engine | undefined): string {
  const cleaned = stripAutoIncrement(sourceType, targetEngine);
  if (cleaned === "") return defaultFallbackType(targetEngine);

  if (sourceEngine !== undefined && targetEngine !== undefined && sourceEngine === targetEngine) {
    return cleaned;
  }

  const lower = cleaned.toLowerCase();

  // Inteiros
  if (/^(smallint|int2)\b/.test(lower)) return targetEngine === db2 ? "SMALLINT" : "smallint";
  if (/^(integer|int|int4)\b/.test(lower)) return targetEngine === db2 ? "INTEGER" : "integer";
  if (/^(bigint|int8)\b/.test(lower)) return targetEngine === db2 ? "BIGINT" : "bigint";

  // Decimais e moeda
  const decMatch = /^(numeric|decimal|dec|money)(?:\s*\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\))?/i.exec(cleaned);
  if (decMatch !== null) {
    const precision = decMatch[2];
    const scale = decMatch[3];
    const params = precision === undefined ? "" : scale === undefined ? `(${precision})` : `(${precision}, ${scale})`;
    if (targetEngine === postgres || targetEngine === undefined) return params === "" ? "numeric" : `numeric${params}`;
    if (targetEngine === db2) return params === "" ? "DECIMAL(18, 2)" : `DECIMAL${params}`;
    return params === "" ? "DECIMAL(16, 2)" : `DECIMAL${params}`;
  }

  // Ponto flutuante
  if (/^(real|float4|smallfloat)\b/.test(lower)) {
    if (targetEngine === db2) return "REAL";
    if (targetEngine === informix) return "SMALLFLOAT";
    return "real";
  }
  if (/^(double\s+precision|double|float8|float|decfloat)\b/.test(lower)) {
    if (targetEngine === db2) return "DOUBLE";
    if (targetEngine === informix) return "FLOAT";
    return "double precision";
  }

  // Booleano
  if (/^bool(ean)?\b/.test(lower)) return targetEngine === postgres || targetEngine === undefined ? "boolean" : "BOOLEAN";

  // UUID
  if (/^uuid\b/.test(lower)) {
    if (targetEngine === postgres || targetEngine === undefined) return "uuid";
    return "VARCHAR(36)";
  }

  // Binário
  if (/^(bytea|blob|binary|varbinary|byte)\b|\bfor\s+bit\s+data\b/.test(lower)) {
    if (targetEngine === db2) return "BLOB";
    if (targetEngine === informix) return "BYTE";
    return "bytea";
  }

  // Data e hora
  if (/^date$/.test(lower)) return targetEngine === postgres || targetEngine === undefined ? "date" : "DATE";
  if (/^(time|timetz)\b|^datetime\s+hour\b/.test(lower)) {
    if (targetEngine === db2) return "TIME";
    if (targetEngine === informix) return "DATETIME HOUR TO SECOND";
    return "time";
  }
  if (/^(timestamp|timestamptz|smalldatetime)\b|^datetime\s+year\b/.test(lower)) {
    if (targetEngine === db2) return "TIMESTAMP";
    if (targetEngine === informix) return "DATETIME YEAR TO FRACTION(5)";
    return /with\s+time\s+zone|^timestamptz\b/.test(lower) ? "timestamptz" : "timestamp";
  }

  // Caractere fixo: char(n), character(n), nchar(n)
  const charMatch = /^(?:n?char|character)(?!\s+varying)(?:\s*\(\s*(\d+)\s*\))?/i.exec(cleaned);
  if (charMatch !== null) {
    const length = charMatch[1];
    if (targetEngine === postgres || targetEngine === undefined) return length === undefined ? "char(1)" : `char(${length})`;
    return length === undefined ? "CHAR(1)" : `CHAR(${length})`;
  }

  // Caractere variável: varchar(n), character varying(n), nvarchar(n), lvarchar(n)
  const varcharMatch = /^(?:character\s+varying|n?varchar|lvarchar)(?:\s*\(\s*(\d+)\s*(?:,\s*\d+\s*)?\))?/i.exec(cleaned);
  if (varcharMatch !== null) {
    const length = varcharMatch[1] === undefined ? null : Number(varcharMatch[1]);
    if (targetEngine === postgres || targetEngine === undefined) return length === null ? "text" : `varchar(${length})`;
    if (targetEngine === db2) {
      if (length === null) return "VARCHAR(255)";
      return length > 32672 ? "CLOB" : `VARCHAR(${length})`;
    }
    // Informix: VARCHAR aceita no máximo 255 bytes; acima disso usa LVARCHAR.
    if (length === null) return "LVARCHAR(2048)";
    return length <= 255 ? `VARCHAR(${length})` : `LVARCHAR(${length})`;
  }

  // Texto longo / JSON / XML
  if (/^(text|clob|dbclob|long\s+varchar|jsonb?|xml|citext|name)\b/.test(lower)) {
    if (targetEngine === postgres || targetEngine === undefined) return /^(jsonb?|xml)\b/.test(lower) ? lower.split(/\s+/)[0]! : "text";
    if (targetEngine === db2) return "CLOB";
    return "LVARCHAR(2048)";
  }

  return defaultFallbackType(targetEngine);
}

/**
 * Encontra as colunas escolhidas na origem que não existem na tabela de destino (nem por nome
 * exato nem por `nameKey`) e que ainda não estão mapeadas para outra coluna existente.
 */
export function findMissingTargetColumns(
  sources: readonly { name: string; type: string }[],
  table: Pick<ImportTable, "columns">,
  targets: Targets,
  sourceEngine: Engine | undefined,
  targetEngine: Engine | undefined,
): MissingColumn[] {
  const existingExact = new Set(table.columns.map((column) => column.name));
  const existingKeys = new Set(table.columns.map((column) => nameKey(column.name)));
  const seenMissing = new Set<string>();
  const missing: MissingColumn[] = [];

  sources.forEach((source, index) => {
    if (targets[index] !== null && targets[index] !== undefined) return;
    const key = nameKey(source.name);
    if (existingExact.has(source.name) || existingKeys.has(key)) return;
    if (seenMissing.has(key)) return;
    seenMissing.add(key);

    missing.push({
      index,
      name: source.name,
      sourceType: source.type,
      suggestedType: suggestTargetColumnType(source.type, sourceEngine, targetEngine),
    });
  });

  return missing;
}

/**
 * Monta o comando `ALTER TABLE` para adicionar uma única coluna anulável na tabela de destino,
 * usando identificadores delimitados (`quoteIdentifier`, RN-TABELA-002) nos três bancos.
 */
export function addColumnSql(target: { schema: string; table: string }, column: { name: string; type: string }, targetEngine: Engine | undefined): string {
  const table = qualifiedTable(target.schema, target.table, targetEngine);
  const quotedColumn = quoteIdentifier(column.name, targetEngine);
  const type = column.type.trim();
  if (targetEngine === informix) {
    return `ALTER TABLE ${table} ADD (${quotedColumn} ${type})`;
  }
  // O Firebird não tem a palavra `COLUMN` no `ADD`.
  return `ALTER TABLE ${table} ADD ${targetEngine === firebird ? "" : "COLUMN "}${quotedColumn} ${type}`;
}

/**
 * Confere se o tipo digitado pelo usuário gera um único comando `ALTER TABLE` válido (sem `;`,
 * quebras de linha de comentário ou vazio), para que nenhum texto no campo de tipo vire um segundo
 * comando SQL.
 */
export function isValidColumnType(target: { schema: string; table: string }, column: { name: string; type: string }, targetEngine: Engine | undefined): boolean {
  const trimmed = column.type.trim();
  if (trimmed === "" || /[\r\n;]/.test(trimmed)) return false;
  const sql = addColumnSql(target, { name: column.name, type: trimmed }, targetEngine);
  return statementCount(sql, targetEngine) === 1;
}
