import type { Engine } from "@/components/ui/engine-tag";

import { isCurrencySign, sqlReadings, type SqlToken } from "./sql-statements";

/**
 * Por que um comando é irreversível (RN-PROT-001): `drop` (de qualquer objeto), `alterDrop` (o `DROP` de dentro de um `ALTER`, como `ALTER TABLE ... DROP
 * COLUMN`), `truncate`, e `delete` e `update` sem `WHERE` no nível de fora. `target` é o objeto como foi escrito (`producao.apontamento`), quando a tela o acha.
 */
export type Irreversible = { kind: "drop" | "alterDrop" | "truncate" | "delete" | "update" | "sqlVariable"; target: string | null };

/**
 * RN-PROT-001 e RN-VAR-019: o comando que usa uma variável `sql` conta como irreversível, na dúvida, porque o texto que entra pode tirar um `WHERE`. `target` são os
 * nomes das variáveis (`@filtro`). O comando que não usa nenhuma é analisado pelo texto, como sempre.
 */
export function irreversibleOfCommand(sql: string, engine: Engine | undefined, sqlVariables: readonly string[]): Irreversible | null {
  if (sqlVariables.length > 0) return { kind: "sqlVariable", target: [...new Set(sqlVariables)].map((name) => `@${name}`).join(", ") };
  return irreversibleOf(sql, engine);
}

/** As palavras que podem vir entre o comando e o nome do objeto, e que não são o nome: o tipo do objeto e os modificadores. */
const objectWords = new Set([
  "table", "view", "index", "sequence", "schema", "function", "procedure", "routine", "trigger", "type", "domain", "database", "user", "role", "synonym",
  "alias", "extension", "tablespace", "module", "nickname", "variable", "package", "server", "publication", "subscription", "policy", "rule", "aggregate",
  "operator", "collation", "statistics", "language", "cast", "event", "materialized", "foreign", "data", "wrapper", "temporary", "temp", "unique", "if",
  "exists", "concurrently", "only", "from", "column", "constraint",
]);

/** O que pode começar um comando dentro de outro, num bloco com `;` no corpo (o `BEGIN ... END` do Db2, o `BEGIN ATOMIC`): a primeira palavra depois deles. */
const blockStarts = new Set([";", "begin", "atomic"]);

/** O que o `CREATE` cria sem guardar comandos: o `;` acaba com ele, e o que vem depois executa. */
const plainObjects = new Set(["table", "view", "index", "schema", "database", "sequence", "user", "role", "synonym"]);

/** O que o `CREATE` cria com comandos dentro, em que o `;` é do corpo. */
const codeObjects = new Set(["function", "procedure", "proc", "trigger", "event", "package", "type", "rule", "module", "aggregate"]);

/** O comando principal que o `EXPLAIN ANALYZE` executa. */
const explained = new Set(["select", "insert", "update", "delete", "merge", "values", "with", "table", "execute", "create", "declare"]);

/*
 * O SQL Server não pede o `;` entre os comandos de um lote: `SELECT 1 DROP TABLE t` são dois comandos, e o lote vai num envio só. Ali o comando pode começar em
 * qualquer ponto, e o que se sabe é onde a palavra não o começa.
 */

/** Depois delas, a palavra não começa um comando: a permissão do `GRANT`, o evento do gatilho, o `THEN DELETE` do `MERGE`, o `FOR UPDATE OF` do cursor. */
const neverBeforeCommand = new Set([".", ",", "grant", "deny", "revoke", "for", "after", "of", "then"]);

/** As rotinas do SQL Server: o resto do lote é o corpo delas. */
const routineWords = new Set(["procedure", "proc", "function", "trigger"]);

/** O que começa outro comando com `WHERE` no nível de fora: o `WHERE` que vem depois já não é do `DELETE` nem do `UPDATE` de cima. */
const whereOwners = new Set(["select", "insert", "update", "delete", "create", "alter", "receive"]);

const batchWord = "(drop|truncate|alter|delete|update|create|select|insert|receive|where|then|for|on|of|after)$";

/**
 * A palavra colada a um número: o SQL Server lê `SELECT 1DROP TABLE t` como `SELECT 1 DROP TABLE t`, e o leitor lê `1drop` como um nome. Só as palavras que as regras
 * daqui procuram, depois do que é um número inteiro na forma dele (`12`, `1e5`, `1e`, `0x1F`).
 */
const gluedWord = new RegExp(`^(0x[0-9a-f_]*|\\d(?:[\\d_]*\\d)?(?:e\\d*)?[dfl]?)${batchWord}`);

/** A mesma depois do ponto de um número, em que os dígitos podem faltar: `1.eDROP`. */
const gluedAfterDot = new RegExp(`^(\\d*e\\d*)${batchWord}`);

/** O ponto que fecha um número (`1.`, `$.`), e não o que separa as partes de um nome. */
function isNumberDot(list: readonly SqlToken[], index: number): boolean {
  const number = list[index - 1];
  return list[index]?.text === "." && number !== undefined && number.end === list[index].start && (number.word ? /^\d+$/.test(number.text) : isCurrencySign(number.text));
}

/** Os pedaços com a palavra colada a um número separada dele, como a API os lê (`ReadOnlyRules.Unglue`). */
function unglued(list: readonly SqlToken[]): SqlToken[] {
  return list.flatMap((token, index) => {
    if (!token.word) return [token];

    const afterDot = isNumberDot(list, index - 1) && list[index - 1].end === token.start;
    const [, number, word] = gluedWord.exec(token.text) ?? (afterDot ? gluedAfterDot.exec(token.text) : null) ?? [];
    if (number === undefined) return [token];

    const middle = token.start + number.length;
    return [{ ...token, text: number, end: middle }, { ...token, text: word, start: middle }];
  });
}

/** Se a palavra em `index` começa um comando no meio de um lote do SQL Server. */
function startsInBatch(list: readonly SqlToken[], index: number): boolean {
  const previous = list[index - 1]?.text;
  if (previous === undefined || isNumberDot(list, index - 1)) return true;
  if (neverBeforeCommand.has(previous)) return false;

  const { text } = list[index];
  const next = list[index + 1]?.text;
  // O `IF UPDATE(coluna)` do gatilho.
  if (text === "update" && next === "(") return false;
  // O `ON DELETE CASCADE` da chave estrangeira; em `SET NOCOUNT ON DELETE FROM t` ele começa um comando.
  return !(previous === "on" && (next === "cascade" || next === "set" || (next === "no" && list[index + 2]?.text === "action")));
}

/** Se o comando que começa em `head` cria ou altera uma rotina do SQL Server, também com o `CREATE OR ALTER`. */
function isRoutine(list: readonly SqlToken[], head: number): boolean {
  if (list[head].text !== "create" && list[head].text !== "alter") return false;
  return routineWords.has(list[list[head + 1]?.text === "or" ? head + 3 : head + 1]?.text ?? "");
}

/** O nome (com o esquema, quando há: `esquema.tabela`, também entre aspas) que começa em `from`, como foi escrito, ou nulo. */
function nameAt(sql: string, list: readonly SqlToken[], from: number): string | null {
  let at = from;
  while (at < list.length && list[at].word && objectWords.has(list[at].text)) at++;
  const first = list[at];
  if (first === undefined || !(first.word || first.text === "'")) return null;

  let last = first;
  for (let next = at + 1; list[next]?.text === "." && list[next + 1] !== undefined && (list[next + 1].word || list[next + 1].text === "'"); next += 2) last = list[next + 1];
  return sql.slice(first.start, last.end);
}

/** A profundidade de parênteses antes de cada pedaço: o que está no nível de fora de um comando é o que está na profundidade dele. */
function depthsOf(list: readonly SqlToken[]): number[] {
  const depths: number[] = [];
  let depth = 0;
  for (const token of list) {
    if (token.text === ")" && depth > 0) depth--;
    depths.push(depth);
    if (token.text === "(") depth++;
  }
  return depths;
}

/** Até onde vai o comando que começa em `head`: o `)` que fecha o parêntese em que ele está, o `;` no nível dele, ou o fim. */
function endOf(list: readonly SqlToken[], depths: readonly number[], head: number): number {
  for (let at = head + 1; at < list.length; at++) if (depths[at] < depths[head] || (depths[at] === depths[head] && list[at].text === ";")) return at;
  return list.length;
}

/** Se o que o `CREATE` em `head` cria não guarda comandos: decide a primeira palavra que diz o tipo do objeto. Na dúvida, guarda. */
function createsPlainObject(list: readonly SqlToken[], head: number, end: number): boolean {
  const kind = list.slice(head + 1, end).find((token) => token.word && (plainObjects.has(token.text) || codeObjects.has(token.text)));
  return kind !== undefined && plainObjects.has(kind.text);
}

/** Se `word` começa um comando que só planeja o que vem depois dele, menos com `ANALYZE`. O `DESCRIBE` do MySQL é o mesmo comando, e o `ANALYZE DELETE ...` do MariaDB executa. */
const isExplain = (word: string, engine: Engine | undefined) => word === "explain" || ((engine === 5 || engine === 6) && (word === "describe" || word === "desc" || word === "analyze"));

/** Se há um `WHERE` no nível de fora do comando que começa em `head`. No lote do SQL Server (`batch`), só até o começo do comando seguinte. */
function hasWhere(list: readonly SqlToken[], depths: readonly number[], head: number, batch: boolean): boolean {
  for (let at = head + 1; at < list.length && depths[at] >= depths[head]; at++) {
    if (depths[at] !== depths[head]) continue;
    if (list[at].text === ";") return false;
    if (!list[at].word) continue;
    if (list[at].text === "where") return true;
    if (batch && whereOwners.has(list[at].text)) return false;
  }
  return false;
}

/**
 * Se o comando é irreversível, e por quê (RN-PROT-001): `DROP` de qualquer objeto, também o de dentro de um `ALTER`; `TRUNCATE`; e `DELETE` e `UPDATE`
 * sem `WHERE` no nível de fora (o `WHERE` de uma subconsulta não conta), também depois de um `WITH`, dentro das consultas dele e no `FINAL TABLE (UPDATE
 * ...)` do Db2. O texto é lido pelo leitor do projeto (`sqlTokens`, RN-SQL-002): texto entre aspas, nomes entre aspas, comentários (também o `{ ... }` do
 * Informix e o aninhado do PostgreSQL e do Db2) e `$tag$ ... $tag$` não contam.
 *
 * Na dúvida, pergunta: a palavra que pode começar um comando (a primeira, a de dentro de parênteses, a de depois do `)` de um `WITH`, a de depois de um `;`
 * ou de um `BEGIN` de um bloco) conta, também quando é uma coluna sem aspas chamada `update`. Não contam: o `CREATE` (criar uma rotina ou um gatilho não
 * executa o corpo dele), o `EXPLAIN` sem `ANALYZE` (ele só planeja), o `UPDATE STATISTICS` do Informix, o `ON CONFLICT DO UPDATE`, o `FOR UPDATE` e o
 * `THEN UPDATE` do `MERGE`, que não começam um comando; o que vem depois do `;` de um `EXPLAIN` ou de um `CREATE TABLE` conta. No SQL Server, em que o `;` é opcional, conta também a palavra no meio do lote (`startsInBatch`), e só o
 * `CREATE` de uma rotina não conta. O primeiro motivo que achar é o que volta; nulo quando não há nenhum.
 *
 * O texto que o banco pode ler de mais de um jeito (`sqlReadings`) é irreversível se uma das leituras o for.
 */
export function irreversibleOf(sql: string, engine?: Engine): Irreversible | null {
  for (const list of sqlReadings(sql, engine)) {
    const found = irreversibleIn(sql, engine === 7 ? unglued(list) : list, engine);
    if (found !== null) return found;
  }
  return null;
}

/** O comando explicado que executa, no `EXPLAIN` de `head`: o de dentro do `ANALYZE`. Sem ele, menos um. */
function executedByExplain(list: readonly SqlToken[], depths: readonly number[], head: number, end: number): number {
  let analyze = false;
  for (let index = head; index < end; index++) {
    if (index > head && list[index].word && depths[index] === depths[head] && explained.has(list[index].text)) return analyze ? index : -1;
    if (list[index].text === "analyze" || list[index].text === "analyse") analyze = true;
  }
  return -1;
}

/** O motivo numa das leituras do texto. */
function irreversibleIn(sql: string, list: readonly SqlToken[], engine: Engine | undefined): Irreversible | null {
  const depths = depthsOf(list);
  const wordFrom = (from: number) => {
    for (let at = from; at < list.length; at++) if (list[at].word) return at;
    return -1;
  };
  let firstWord = wordFrom(0);
  let explainHead = -1;

  // O `EXPLAIN` só executa o comando com `ANALYZE`; então o comando explicado é o que vale. No SQL Server ele não existe: é o nome de uma rotina, e o que vem depois executa.
  while (engine !== 7 && firstWord >= 0) {
    const creates = list[firstWord].text === "create";
    if (!creates && !isExplain(list[firstWord].text, engine)) break;

    const end = endOf(list, depths, firstWord);
    if (creates && !createsPlainObject(list, firstWord, end)) return null;
    explainHead = creates ? -1 : executedByExplain(list, depths, firstWord, end);
    if (explainHead >= 0) break;
    firstWord = wordFrom(end + 1);
  }
  if (firstWord < 0) return null;

  // O SQL Server não pede o `;`. O corpo de uma rotina não executa com o comando que a cria: nele o começo de comando é o dos outros bancos.
  const batch = engine === 7 && !isRoutine(list, firstWord);
  if (list[firstWord].text === "create" && !batch) return null;

  // Até onde já se sabe que não há um `DROP`: num lote longo sem `;`, cada `ALTER` procuraria outra vez até o fim.
  let withoutDrop = 0;
  for (let index = firstWord; index < list.length; index++) {
    const token = list[index];
    if (!token.word) continue;

    const previous = list[index - 1]?.text;
    const opens = index === firstWord || index === explainHead || (previous !== undefined && blockStarts.has(previous)) || (batch && startsInBatch(list, index));
    const dml = (token.text === "delete" || token.text === "update") && (opens || previous === "(" || previous === ")");
    if (!opens && !dml) continue;

    switch (token.text) {
      case "drop":
        return { kind: "drop", target: nameAt(sql, list, index + 1) };
      case "truncate":
        return { kind: "truncate", target: nameAt(sql, list, index + 1) };
      case "alter":
        if (index < withoutDrop) break;
        withoutDrop = endOf(list, depths, index);
        for (let at = index + 1; at < withoutDrop; at++) if (list[at].word && list[at].text === "drop") return { kind: "alterDrop", target: nameAt(sql, list, index + 1) };
        break;
      case "delete":
        if (!hasWhere(list, depths, index, batch)) return { kind: "delete", target: nameAt(sql, list, index + 1) };
        break;
      case "update":
        if (list[index + 1]?.text !== "statistics" && !hasWhere(list, depths, index, batch)) return { kind: "update", target: nameAt(sql, list, index + 1) };
        break;
    }
  }
  return null;
}
