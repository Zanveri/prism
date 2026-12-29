import type { Engine } from "@/components/ui/engine-tag";

/**
 * Um comando dentro do texto do editor: `text` é `sql.slice(start, end)`, sem os espaços em volta e
 * sem o `;`. O comentário que vem antes do comando, no mesmo trecho, vai com ele.
 */
export type SqlStatement = { text: string; start: number; end: number };

/**
 * O comando e até onde ele vai no texto: a posição logo depois do `;` dele, ou o fim do texto quando não há `;`. `cut` diz que ele terminou numa
 * linha em branco (RN-SQL-018), e não no `;` nem no fim do texto.
 */
type Scanned = SqlStatement & { boundary: number; cut: boolean };

/**
 * O que muda de um banco para o outro na hora de separar os comandos (RN-SQL-002): o que ele lê como texto, como nome entre delimitadores e como comentário. É o
 * mesmo da API, e a confirmação de irreversível (RN-PROT-001) e os marcadores (RN-VAR-017) leem por aqui: um comando que o banco executa e que a tela tomasse por
 * texto passaria sem pergunta. Por isso não há dialeto emprestado: cada banco diz o seu.
 */
type Dialect = {
  /** O comentário de bloco aceita outro dentro dele (em `exceptHints`, menos o `/*+` de uma dica); sem isto, o primeiro fecho o encerra. */
  nestedComments: boolean | "exceptHints";
  /** O `{ ... }` do Informix. */
  braceComments: boolean;
  /** O `#` até o fim da linha; em `spaced`, só com um espaço ou um `!` depois dele (ClickHouse). */
  hashComments: boolean | "spaced";
  /** O `//` até o fim da linha, em qualquer ponto dela (ClickHouse). */
  doubleSlashComments: boolean;
  /** O `//` no começo de uma linha é comentário (RN-VAR-001): só no modo das declarações. */
  slashComments: boolean;
  /** O `--` só é comentário com um espaço, um caractere de controle ou o fim do texto depois dele: `5--1` é uma conta (MySQL e MariaDB). */
  dashNeedsSpace: boolean;
  /** O traço colado ao `e` de um número é do expoente, mesmo sem um dígito depois: `1e--2` é a conta `1e-` menos 2, e não um comentário (SQL Server). */
  exponentTakesDash: boolean;
  /**
   * O sinal de moeda é um número, também sozinho, e a barra invertida é um deles (SQL Server): `€DROP` são dois pedaços, e o traço depois dele, com espaços comuns no
   * meio ou não, é o sinal desse número, e não o começo de um comentário (`$--1` é `$-` menos 1).
   */
  currencySigns: boolean;
  /** O comentário de linha acaba também no retorno de carro. */
  carriageReturnEndsComment: boolean;
  /** A barra invertida no fim da linha continua o comentário `--` na linha seguinte. */
  backslashContinuesComment: boolean;
  /**
   * O que o banco faz com o `/*! ... *\/` e o `/*M! ... *\/` do MySQL e do MariaDB: `code`, o que está dentro é comando; `skipped`, o servidor o pula (a versão
   * pedida é maior que a dele), com um comentário dentro do outro; `false`, é um comentário como os demais.
   */
  executableComments: "code" | "skipped" | false;
  /** O que está na dica, `/*+ ... *\/`, é lido como código, e só a marca e o fecho são comentário (Databricks). */
  hintCode: boolean;
  /** O `$tag$ ... $tag$`: `tag` não começa com dígito, e sem o fecho fica aberto; `word` aceita o dígito, e sem o fecho é um nome (ClickHouse). */
  dollarQuotes: "tag" | "word" | false;
  /** Os nomes entre crases. */
  backtickIdentifiers: boolean;
  /** Os nomes entre colchetes: em `plain` o primeiro `]` fecha (SQLite); em `doubled`, o `]]` é um `]` do nome (SQL Server). */
  bracketIdentifiers: "plain" | "doubled" | false;
  /** O texto entre ‘ ’ e o nome entre “ ”, como o ClickHouse os lê. */
  curlyQuotes: boolean;
  /** Os delimitadores em que a barra invertida escapa o caractere seguinte, o fecho inclusive. */
  backslashQuotes: string;
  /** A aspa dobrada é uma aspa do texto. Sem isto (BigQuery), `'a''b'` são dois textos. */
  doubledQuotes: boolean;
  /** O texto e o nome entre três aspas, em que uma ou duas não fecham (BigQuery). */
  tripleQuotes: boolean;
  /** As letras que, coladas antes da aspa simples, ligam o escape da barra invertida: o `E'...'`. O texto continua na aspa da linha de baixo, com o mesmo escape. */
  escapePrefixes: readonly string[];
  /** As letras que, coladas antes da aspa, fazem o texto cru: o `r'...'`, em que a barra invertida não escapa nada. */
  rawPrefixes: readonly string[];
  /** A barra invertida do texto cru fica no texto, mas a aspa depois dela não o fecha. */
  rawBackslash: boolean;
  /** As letras do texto com delimitador escolhido: o `q'[...]'`, em que só o delimitador seguido da aspa fecha. */
  quotePrefixes: readonly string[];
  /** O parêntese colado ao nome de um parâmetro, `$a(...)`, faz parte dele, com o que houver dentro (SQLite). */
  parameterArguments: boolean;
  /** O espaço de fora do ASCII (`wideSpace`) também separa as palavras; sem isto ele é parte do nome em que está. */
  wideSpaces: boolean;
  /** O que cada banco entende por bloco com `;` no corpo (RN-SQL-001). */
  body: () => Body;
  /** O `BEGIN` abre um bloco que vai até o fim do texto (`routineBody`): para a linha em branco (RN-SQL-018), também quando ele não é a primeira palavra do comando. */
  beginBlock: boolean;
  /** Dentro de um bloco, a linha só com uma barra o acaba, e não faz parte dele nem do comando seguinte (Oracle). Fora de um bloco ela é uma divisão. */
  slashEndsBlock: boolean;
};

/** O Db2, que é também o que os outros têm em comum: `'...'` e `"..."` com a aspa dobrada, e o `--` até a quebra de linha. */
const db2Dialect: Dialect = {
  nestedComments: true,
  braceComments: false,
  hashComments: false,
  doubleSlashComments: false,
  slashComments: false,
  dashNeedsSpace: false,
  exponentTakesDash: false,
  currencySigns: false,
  carriageReturnEndsComment: false,
  backslashContinuesComment: false,
  executableComments: false,
  hintCode: false,
  dollarQuotes: false,
  backtickIdentifiers: false,
  bracketIdentifiers: false,
  curlyQuotes: false,
  backslashQuotes: "",
  doubledQuotes: true,
  tripleQuotes: false,
  escapePrefixes: [],
  rawPrefixes: [],
  rawBackslash: false,
  quotePrefixes: [],
  parameterArguments: false,
  wideSpaces: false,
  body: routineBody(/^(?:begin|create (?:or replace )?(?:procedure|function|trigger))$/),
  beginBlock: true,
  slashEndsBlock: false,
};

/** Os bancos em que o `BEGIN` só abre a transação, e o `;` depois dele separa (DuckDB e ClickHouse). */
const createRoutine = /^create (?:or replace )?(?:procedure|function|trigger)$/;

const postgres: Dialect = { ...db2Dialect, carriageReturnEndsComment: true, dollarQuotes: "tag", escapePrefixes: ["e"], body: standardBody, beginBlock: false };

const mysqlDialect: Dialect = {
  ...db2Dialect,
  nestedComments: false,
  hashComments: true,
  dashNeedsSpace: true,
  executableComments: "code",
  backtickIdentifiers: true,
  backslashQuotes: `'"`,
  body: mysqlBody,
  beginBlock: false,
};

/** Pelo número do banco na API: PostgreSQL 1, Db2 2, Informix 3, SQLite 4, MySQL 5, MariaDB 6... */
const dialects: Record<Engine, Dialect> = {
  1: postgres,
  2: db2Dialect,
  3: { ...db2Dialect, nestedComments: false, braceComments: true, body: informixBody, beginBlock: false },
  4: { ...db2Dialect, nestedComments: false, backtickIdentifiers: true, bracketIdentifiers: "plain", parameterArguments: true, body: standardBody, beginBlock: false },
  5: mysqlDialect,
  6: mysqlDialect,
  // SQL Server.
  7: {
    ...db2Dialect,
    carriageReturnEndsComment: true,
    exponentTakesDash: true,
    currencySigns: true,
    bracketIdentifiers: "doubled",
    body: routineBody(/^(?:begin|(?:create (?:or alter )?|alter )(?:proc|procedure|function|trigger))$/),
  },
  // Oracle.
  8: { ...db2Dialect, nestedComments: false, quotePrefixes: ["q", "nq"], body: routineBody(/^(?:begin|create (?:or replace )?(?:procedure|function|trigger|package))$/), slashEndsBlock: true },
  // Firebird: o `ALTER TRIGGER` de um script costuma só ligar e desligar o gatilho, e nele o `;` separa.
  9: {
    ...db2Dialect,
    nestedComments: false,
    carriageReturnEndsComment: true,
    quotePrefixes: ["q"],
    body: routineBody(/^(?:begin|(?:create (?:or alter )?|recreate )(?:procedure|function|trigger|package)|alter (?:procedure|function|package))$/),
  },
  // DuckDB: o leitor dele nasceu do leitor do PostgreSQL.
  10: { ...postgres, body: routineBody(createRoutine) },
  // ClickHouse.
  11: {
    ...db2Dialect,
    hashComments: "spaced",
    doubleSlashComments: true,
    dollarQuotes: "word",
    backtickIdentifiers: true,
    curlyQuotes: true,
    backslashQuotes: "'\"`",
    body: routineBody(createRoutine),
    beginBlock: false,
  },
  // BigQuery.
  12: {
    ...db2Dialect,
    carriageReturnEndsComment: true,
    nestedComments: false,
    hashComments: true,
    backtickIdentifiers: true,
    backslashQuotes: `'"`,
    doubledQuotes: false,
    tripleQuotes: true,
    rawPrefixes: ["r", "rb", "br"],
  },
  // Databricks.
  13: { ...db2Dialect, carriageReturnEndsComment: true, backtickIdentifiers: true, backslashQuotes: `'"`, rawPrefixes: ["r"] },
};

/** Sem o banco, vale o PostgreSQL. */
const dialectOf = (engine: Engine | undefined): Dialect => (engine === undefined ? postgres : dialects[engine]);

/**
 * O que o texto sozinho não decide: quando ele tem `sign`, o banco pode lê-lo como o dialeto diz ou com uma das `changes`, conforme a configuração ou a versão do
 * servidor. Quem pergunta se um comando é perigoso (`sqlReadings`) passa por todas; quem separa os comandos usa só a do dialeto.
 */
type Doubt = { sign: RegExp; changes: readonly Partial<Dialect>[] };

const mysqlDoubts: readonly Doubt[] = [
  // O `sql_mode` da sessão pode desligar o escape da barra invertida (`NO_BACKSLASH_ESCAPES`) ou fazer do `"..."` um nome (`ANSI_QUOTES`).
  { sign: /\\/, changes: [{ backslashQuotes: "'" }, { backslashQuotes: "" }] },
  // O servidor pula o comentário que pede uma versão maior que a dele, e o MySQL lê o do MariaDB como um comentário qualquer.
  { sign: /\/\*M?!/, changes: [{ executableComments: "skipped" }, { executableComments: false }] },
];

/** Os espaços de fora do ASCII, que vêm no texto copiado de uma página. */
const wideSpace = /[\u0085\u00a0\u1680\u180e\u2000-\u200d\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]/;

/** Medido com `DROP`, o espaço e `TABLE t`: separam palavras em cada um destes bancos, uns mais, outros menos (no Oracle, só o U+3000). No BigQuery não há como medir. */
const wideSpaceDoubt: Doubt = { sign: wideSpace, changes: [{ wideSpaces: true }] };

const doubts: Partial<Record<Engine, readonly Doubt[]>> = {
  // Com `standard_conforming_strings` desligado, que a sessão pode mudar no meio de um `SELECT`, a barra invertida escapa a aspa em todo texto.
  1: [{ sign: /\\/, changes: [{ backslashQuotes: "'" }] }],
  5: mysqlDoubts,
  6: mysqlDoubts,
  7: [wideSpaceDoubt],
  8: [wideSpaceDoubt],
  // O retorno de carro acaba com o `--` no Firebird 5; das versões de antes não há prova.
  9: [{ sign: /\r/, changes: [{ carriageReturnEndsComment: false }] }],
  // A crase é um sinal qualquer nas versões antigas do DuckDB (1.2) e delimita um nome nas novas (2.0).
  10: [{ sign: /`/, changes: [{ backtickIdentifiers: true }] }, wideSpaceDoubt],
  // O ClickHouse de hoje recusa o `#` colado, e o comentário dentro do outro é o das versões novas.
  11: [
    { sign: /#/, changes: [{ hashComments: true }] },
    { sign: /\/\*/, changes: [{ nestedComments: false }] },
    wideSpaceDoubt,
  ],
  12: [
    // A documentação do BigQuery diz que a barra invertida segura a aspa também no texto cru e no nome entre crases, e não há como conferir sem o serviço.
    { sign: /\\/, changes: [{ rawBackslash: true }, { backslashQuotes: "'\"`" }, { rawBackslash: true, backslashQuotes: "'\"`" }] },
    { sign: /\r/, changes: [{ carriageReturnEndsComment: false }] },
    wideSpaceDoubt,
  ],
  // O leitor do Spark, que o Databricks usa, continua o `--` na linha seguinte quando a barra invertida termina a linha, não conta o `/*+` dentro de um comentário e, fora
  // dele, lê a dica como código: o fecho dentro de um texto dela não a encerra.
  13: [
    { sign: /\\\n/, changes: [{ backslashContinuesComment: true }] },
    { sign: /\/\*\+/, changes: [{ nestedComments: "exceptHints" }, { nestedComments: "exceptHints", hintCode: true }] },
    wideSpaceDoubt,
  ],
};

/**
 * O texto como o Oracle o lê: fora de texto e de nome entre aspas, a pontuação de largura inteira vale como a comum, o `ı` como I e o `ſ` como S (medido, um a um).
 * As posições não mudam.
 */
const asOracleReads = (sql: string) =>
  sql.replace(/[\uff08-\uff0f\uff1b-\uff1e]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) - 0xfee0)).replaceAll("\u0131", "i").replaceAll("\u017f", "s");

const isWhitespace = (code: number) => code === 32 || (code >= 9 && code <= 13) || code === 160 || code === 0xfeff;

/** Letra, dígito, `_` ou qualquer caractere fora do ASCII: o que pode fazer parte de um nome. */
const isNameChar = (code: number) => (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code > 127;

const isDigit = (code: number) => code >= 48 && code <= 57;

/** O que o SQL Server lê como sinal de moeda: os do Unicode e a barra invertida. */
export const isCurrencySign = (character: string) => character === "\\" || character === "$" || (character > "~" && /^\p{Sc}$/u.test(character));

/**
 * Se o que vem antes de `end`, com espaços comuns no meio ou não, é o sinal de moeda de um número. Só o espaço comum: depois de uma tabulação ou de uma quebra de linha
 * o `--` já é o comentário. O `$` de um nome (`a$`, `@$`) não é o de moeda.
 */
function endsInCurrencySign(sql: string, end: number): boolean {
  while (end > 0 && sql[end - 1] === " ") end--;
  if (end === 0 || !isCurrencySign(sql[end - 1])) return false;

  const before = sql.charAt(end - 2);
  return !(sql[end - 1] === "$" && before !== "" && ("$#@".includes(before) || (isNameChar(before.charCodeAt(0)) && !isCurrencySign(before))));
}

/** Onde começa o número que acaba no `e` logo antes de `end` (`1e`, `1.5E`, `.5e`), ou menos um: o fim de um nome (`a1e`, `t.e`) e o de um `0x1e` não são. */
function exponentOf(sql: string, end: number): number {
  if (sql[end - 1] !== "e" && sql[end - 1] !== "E") return -1;
  let start = end - 1;
  while (start > 0 && (isDigit(sql.charCodeAt(start - 1)) || sql[start - 1] === ".")) start--;

  const before = sql.charAt(start - 1);
  const alone = before === "" || wideSpace.test(before) || endsInCurrencySign(sql, start) || !(isNameChar(before.charCodeAt(0)) || "$#@".includes(before));
  return alone && /^(?:\d+\.?\d*|\.\d+)$/.test(sql.slice(start, end - 1)) ? start : -1;
}

/**
 * Se o traço em `end` é o do expoente do número colado antes. O número com sinal de moeda não tem expoente (`$1e` é o `$1` e o nome `e`), e o que já teve o dele não
 * tem outro (`1e-1e` é o `1e-1` e o nome `e`).
 */
function endsInExponent(sql: string, end: number): boolean {
  // Cada passo é o número de antes do traço: se ele acaba num expoente, o de depois é o expoente dele.
  let takes = true;
  for (let start = exponentOf(sql, end); start >= 0; start = exponentOf(sql, start - 1)) {
    if (endsInMoney(sql, start)) return !takes;
    if (sql[start - 1] !== "-" && sql[start - 1] !== "+") return takes;
    takes = !takes;
  }
  return !takes;
}

/** Se o número que começa em `start` é o de um sinal de moeda: `$1`, `$ -1`. A vírgula não faz parte dele: em `$1,000e--1` o segundo número tem expoente. */
function endsInMoney(sql: string, start: number): boolean {
  while (start > 0 && sql[start - 1] === " ") start--;
  return endsInCurrencySign(sql, sql[start - 1] === "-" || sql[start - 1] === "+" ? start - 1 : start);
}

/** O que fica aberto no fim do texto: um texto entre aspas simples, um nome entre aspas duplas, um comentário ou um `$tag$`. */
export type Unclosed = "text" | "quoted" | "comment" | "dollar";

/** Um trecho do texto que não é código: o que ele é, a posição logo depois dele e se ele fecha (sem o fecho, vai até o fim do texto). */
type Span = { kind: Unclosed; end: number; closed: boolean };

/** O trecho que vai até o próximo `closing`, a partir de `from`. */
function until(sql: string, kind: Unclosed, closing: string, from: number): Span {
  const found = sql.indexOf(closing, from);
  return found < 0 ? { kind, end: sql.length, closed: false } : { kind, end: found + closing.length, closed: true };
}

/**
 * O texto ou o nome entre delimitadores, com `from` logo depois do que abre: `doubled` faz do fecho dobrado (`''`, `""`, `]]`) um caractere do trecho, e
 * `backslash`, do caractere depois da barra invertida, o fecho inclusive.
 */
function quotedSpan(sql: string, kind: Unclosed, quote: string, from: number, doubled: boolean, backslash: boolean): Span {
  let position = from;
  while (position < sql.length) {
    if (backslash) {
      // Uma passada, caractere a caractere: procurar o fecho de novo a cada barra invertida custava o texto inteiro vezes o número delas.
      while (position < sql.length && !sql.startsWith(quote, position)) position += sql.charCodeAt(position) === 92 ? 2 : 1;
    } else position = sql.indexOf(quote, position);
    if (position < 0 || position >= sql.length) break;

    position += quote.length;
    if (!doubled || !sql.startsWith(quote, position)) return { kind, end: position, closed: true };
    position += quote.length;
  }
  return { kind, end: sql.length, closed: false };
}

/** As letras coladas antes da aspa em `at`, em minúsculas: o `e` do `E'...'`. Parte de um nome mais comprido (`NE'x'` e `a$E'x'`), não é prefixo nenhum. */
function prefixAt(sql: string, at: number): string {
  let start = at;
  // Nenhum prefixo passa de duas letras: a terceira já diz que é um nome.
  while (start > 0 && at - start < 3 && (isNameChar(sql.charCodeAt(start - 1)) || sql.charCodeAt(start - 1) === 36)) start--;
  return sql.slice(start, at).toLowerCase();
}

/** O fecho de cada delimitador do `q'[...]'`; qualquer outro caractere fecha com ele mesmo. */
const closingDelimiters: Record<string, string> = { "[": "]", "{": "}", "(": ")", "<": ">" };

/**
 * A aspa em que continua o texto que acaba de fechar em `from`, ou menos um quando ele acaba mesmo ali: entre os dois só pode haver espaços e comentários de linha, com
 * uma quebra de linha ao menos. Na mesma linha, ou com um comentário de bloco no meio, o banco recusa o comando.
 */
function continuationAt(sql: string, from: number): number {
  let broken = false;
  for (let position = from; position < sql.length; position++) {
    const character = sql[position];
    if (character === "\r" || character === "\n") broken = true;
    else if (sql.startsWith("--", position)) while (position + 1 < sql.length && sql[position + 1] !== "\r" && sql[position + 1] !== "\n") position++;
    else if (!" \t\v\f".includes(character)) return broken && character === "'" ? position : -1;
  }
  return -1;
}

/** O `E'...'` que abre em `at`, com as partes das linhas de baixo: a barra invertida escapa em todas, e `E'a'`, a quebra de linha e `'\''` são um texto só. */
function escapeSpan(sql: string, at: number): Span {
  let span = quotedSpan(sql, "text", "'", at + 1, true, true);
  while (span.closed) {
    const next = continuationAt(sql, span.end);
    if (next < 0) break;
    span = quotedSpan(sql, "text", "'", next + 1, true, true);
  }
  return span;
}

/** O texto entre aspas simples ou o trecho entre aspas duplas que abre em `at`, com o prefixo dele e as três aspas do BigQuery. */
function stringSpan(sql: string, at: number, quote: "'" | '"', dialect: Dialect): Span {
  const kind = quote === "'" ? "text" : "quoted";
  const prefix = dialect.escapePrefixes.length + dialect.rawPrefixes.length + dialect.quotePrefixes.length === 0 ? "" : prefixAt(sql, at);

  if (quote === "'" && dialect.quotePrefixes.includes(prefix)) {
    const open = String.fromCodePoint(sql.codePointAt(at + 1) ?? 39);
    return until(sql, kind, `${closingDelimiters[open] ?? open}'`, at + 1 + open.length);
  }

  if (quote === "'" && dialect.escapePrefixes.includes(prefix)) return escapeSpan(sql, at);

  const raw = dialect.rawPrefixes.includes(prefix);
  const triple = dialect.tripleQuotes && sql.startsWith(quote.repeat(3), at);
  const backslash = raw ? dialect.rawBackslash : dialect.backslashQuotes.includes(quote);
  return quotedSpan(sql, kind, triple ? quote.repeat(3) : quote, at + (triple ? 3 : 1), !raw && !triple && dialect.doubledQuotes, backslash);
}

/** Se a linha de `at` só tem espaços e tabulações antes dele. */
function startsLine(sql: string, at: number): boolean {
  let position = at - 1;
  while (position >= 0 && (sql.charCodeAt(position) === 32 || sql.charCodeAt(position) === 9)) position--;
  return position < 0 || sql.charCodeAt(position) === 10 || sql.charCodeAt(position) === 13;
}

/** O comentário até o fim da linha, com `from` logo depois do que o abre: acaba na quebra de linha e, onde o banco também o aceita, no retorno de carro. */
function lineComment(sql: string, from: number, dialect: Dialect): Span {
  if (!dialect.carriageReturnEndsComment && !dialect.backslashContinuesComment) return until(sql, "comment", "\n", from);

  // Um laço curto, e não `indexOf("\r")`: sem nenhum `\r` no texto, cada comentário o leria até o fim.
  for (let position = from; position < sql.length; position++) {
    const code = sql.charCodeAt(position);
    if (code === 92 && dialect.backslashContinuesComment && sql.charCodeAt(position + 1) === 10) position++;
    else if (code === 10 || (code === 13 && dialect.carriageReturnEndsComment)) return { kind: "comment", end: position + 1, closed: true };
  }
  return { kind: "comment", end: sql.length, closed: false };
}

/** Comentário de bloco que aceita outro dentro dele: só o fecho do primeiro o encerra. `hints` diz se o `/*+` também conta como outro. */
function nestedComment(sql: string, from: number, hints = true): Span {
  // Uma passada, com a profundidade num contador: `hasStatement` roda a cada tecla, e procurar o próximo `/*` a cada fecho custava
  // o texto inteiro vezes a profundidade.
  let depth = 1;
  let position = from;
  while (position < sql.length) {
    const code = sql.charCodeAt(position);
    const next = sql.charCodeAt(position + 1);

    if (code === 47 && next === 42) {
      if (hints || sql.charCodeAt(position + 2) !== 43) depth++;
      position += 2;
    } else if (code === 42 && next === 47) {
      position += 2;
      if (--depth === 0) return { kind: "comment", end: position, closed: true };
    } else position++;
  }
  return { kind: "comment", end: sql.length, closed: false };
}

/** A marca do comentário executável do MySQL e do MariaDB, com a versão que ele pede. Com menos de cinco dígitos o número já é do comando: `/*!2*\/`. */
const executableMark = /\/\*M?!(?:\d{5,6})?/y;

/**
 * O `$tag$` que abre um bloco em `at`, ou `null`. `$1` é parâmetro (a marca não começa com dígito, menos no ClickHouse) e o `$` no meio de um nome (`a$b`, `a$$`)
 * faz parte do nome; `floor` é onde o trecho anterior acaba, e o `$` dele não é de nome nenhum.
 */
function dollarTag(sql: string, at: number, floor: number, dialect: Dialect): string | null {
  if (at > floor && (isNameChar(sql.charCodeAt(at - 1)) || sql.charCodeAt(at - 1) === 36)) return null;

  let end = at + 1;
  if (dialect.dollarQuotes === "tag" && isDigit(sql.charCodeAt(end))) return null;
  while (end < sql.length && isNameChar(sql.charCodeAt(end))) end++;

  return sql[end] === "$" ? sql.slice(at, end + 1) : null;
}

/** O nome de um parâmetro do SQLite no fim do texto: `$a`, `@a`, `:a`, `#a`, também com `::` no meio. O `$` no meio de um nome não abre um. */
const parameterName = /(?:[@#:]|(?<![\w$\u0080-\uffff])\$)(?:[\w$\u0080-\uffff]|::)+$/;

/** O parêntese colado ao nome de um parâmetro do SQLite: tudo até o `)` faz parte do nome, a aspa inclusive. Com um espaço dentro, ou sem o `)`, o SQLite recusa o texto. */
function parameterArguments(sql: string, at: number): Span | null {
  let start = at;
  while (start > 0 && (isNameChar(sql.charCodeAt(start - 1)) || "$@#:".includes(sql[start - 1]))) start--;
  if (start === at || !parameterName.test(sql.slice(start, at))) return null;

  const argument = /[^\s)]*/y;
  argument.lastIndex = at + 1;
  argument.test(sql);
  return sql[argument.lastIndex] === ")" ? { kind: "text", end: argument.lastIndex + 1, closed: true } : { kind: "text", end: argument.lastIndex, closed: false };
}

/** Os caracteres do ASCII que podem abrir um texto, um nome ou um comentário em algum banco: o resto do texto não paga a pergunta. */
const openers = new Uint8Array(128);
for (const character of "'\"`[$(-/{#*") openers[character.charCodeAt(0)] = 1;

/**
 * O leitor do que não é código (RN-SQL-002), um para cada passada, do começo para o fim: `at` diz o trecho que começa numa posição de código, ou `null` quando
 * ali não começa nenhum. É o único lugar da tela que sabe onde um texto, um nome entre delimitadores ou um comentário acaba. Do comentário executável do
 * MySQL (e da dica do Databricks) só a marca e o fecho são comentário, e `open` diz se ele ficou aberto.
 */
function spanReader(sql: string, dialect: Dialect): { at: (position: number) => Span | null; open: () => boolean } {
  let executable = false;
  let floor = 0;

  function read(at: number): Span | null {
    const next = sql.charCodeAt(at + 1);
    switch (sql.charCodeAt(at)) {
      case 39:
        return stringSpan(sql, at, "'", dialect);
      case 34:
        return stringSpan(sql, at, '"', dialect);
      case 96:
        return dialect.backtickIdentifiers ? quotedSpan(sql, "quoted", "`", at + 1, dialect.doubledQuotes, dialect.backslashQuotes.includes("`")) : null;
      case 91:
        return dialect.bracketIdentifiers === false ? null : quotedSpan(sql, "quoted", "]", at + 1, dialect.bracketIdentifiers === "doubled", false);
      case 0x2018:
        return until(sql, "text", "\u2019", at + 1);
      case 0x201c:
        return until(sql, "quoted", "\u201d", at + 1);
      case 36: {
        const tag = dialect.dollarQuotes === false ? null : dollarTag(sql, at, floor, dialect);
        if (tag === null) return null;
        const span = until(sql, "dollar", tag, at + tag.length);
        return span.closed || dialect.dollarQuotes === "tag" ? span : null;
      }
      case 40:
        return dialect.parameterArguments ? parameterArguments(sql, at) : null;
      case 45:
        // `<= 32` e o 127 são o espaço e os caracteres de controle; no fim do texto não há caractere, e a comparação com `NaN` é falsa.
        if (next !== 45 || (dialect.dashNeedsSpace && sql.charCodeAt(at + 2) > 32 && sql.charCodeAt(at + 2) !== 127)) return null;
        if ((dialect.currencySigns && endsInCurrencySign(sql, at)) || (dialect.exponentTakesDash && endsInExponent(sql, at))) return null;
        return lineComment(sql, at + 2, dialect);
      case 35:
        return dialect.hashComments === true || (dialect.hashComments === "spaced" && (next === 32 || next === 33)) ? lineComment(sql, at + 1, dialect) : null;
      case 123:
        return dialect.braceComments ? until(sql, "comment", "}", at + 1) : null;
      case 42:
        if (!executable || next !== 47) return null;
        executable = false;
        return { kind: "comment", end: at + 2, closed: true };
      case 47:
        // O `//` do modo das declarações só vale no começo de uma linha (RN-VAR-001).
        if (next === 47) return dialect.doubleSlashComments || (dialect.slashComments && startsLine(sql, at)) ? lineComment(sql, at + 2, dialect) : null;
        if (next !== 42) return null;
        if (dialect.executableComments !== false) {
          executableMark.lastIndex = at;
          if (executableMark.test(sql)) {
            if (dialect.executableComments === "skipped") return nestedComment(sql, at + 2);
            executable = true;
            return { kind: "comment", end: executableMark.lastIndex, closed: true };
          }
        }
        if (dialect.hintCode && sql.charCodeAt(at + 2) === 43) {
          executable = true;
          return { kind: "comment", end: at + 3, closed: true };
        }
        return dialect.nestedComments !== false ? nestedComment(sql, at + 2, dialect.nestedComments === true) : until(sql, "comment", "*/", at + 2);
      default:
        return null;
    }
  }

  return {
    at(position) {
      const code = sql.charCodeAt(position);
      if (code < 128 ? openers[code] === 0 : !dialect.curlyQuotes || (code !== 0x2018 && code !== 0x201c)) return null;
      const span = read(position);
      if (span !== null) floor = span.end;
      return span;
    },
    open: () => executable,
  };
}

/**
 * Percorre o texto uma vez, pulando o que não separa: texto entre aspas simples, nome entre aspas
 * duplas, comentário e bloco `$tag$ ... $tag$` (RN-SQL-002, `spanReader`). Os saltos usam `indexOf`, para um
 * texto de 1 MB separar em poucos milissegundos. Trecho que só tem espaços e comentários não é
 * comando: depois do último `;`, um comentário solto não vira o "comando do cursor".
 *
 * `cuts` são as linhas em branco que também separam (RN-SQL-018, de `blankLineCuts`), em ordem: o começo de cada uma. O comando de cima
 * acaba no fim da linha anterior (o `\n` logo antes do corte), que é também até onde vai o cursor dele.
 *
 * `inner` são os `;` que não separam, por estarem no corpo de um bloco (RN-SQL-001, de `innerSemicolons`): só o script os passa (RN-SQL-019).
 */
function scan(sql: string, dialect: Dialect, cuts: readonly number[] = [], inner: ReadonlySet<number> = noSemicolons): Scanned[] {
  const statements: Scanned[] = [];
  let segmentStart = 0;
  let hasCode = false;

  function close(semicolon: number, boundary: number, cut = false) {
    let start = segmentStart;
    let end = semicolon;
    while (start < end && isWhitespace(sql.charCodeAt(start))) start++;
    while (end > start && isWhitespace(sql.charCodeAt(end - 1))) end--;
    if (hasCode) statements.push({ text: sql.slice(start, end), start, end, boundary, cut });
    segmentStart = boundary;
    hasCode = false;
  }

  const spans = spanReader(sql, dialect);
  let position = 0;
  let cut = 0;
  while (position < sql.length) {
    // O corte cai sempre entre dois pedaços do texto, fora de aspas e de comentário: a leitura passa exatamente por ele (o `--` que acaba na
    // quebra de linha para logo antes da linha em branco).
    if (cut < cuts.length && position >= cuts[cut]) {
      close(cuts[cut] - 1, cuts[cut] - 1, true);
      cut++;
    }

    const code = sql.charCodeAt(position);

    if (code === 59) {
      if (inner.has(position)) hasCode = true;
      else close(position, position + 1);
      position++;
      continue;
    }

    const span = spans.at(position);
    if (span === null ? !isWhitespace(code) : span.kind !== "comment") hasCode = true;
    position = span === null ? position + 1 : span.end;
  }
  close(sql.length, sql.length);

  return statements;
}

const toStatement = ({ text, start, end }: Scanned): SqlStatement => ({ text, start, end });

/**
 * Quem sabe ler as declarações da linguagem das variáveis (RN-VAR-001): o leitor do SQL acha onde um item pode começar, e esta função diz se ali começa uma
 * declaração (`let` e `const`), uma reatribuição (`nome = valor`) ou um tipo com nome (`interface Nome { … }` e `type Nome = …`, `type`) e onde ela acaba
 * (depois do `;` e dos comentários que sobram na linha). Nulo quando o texto ali é SQL. `reassignment` diz se uma reatribuição vale ali (só nas posições de item;
 * o `type Nome =` também só vale nelas). Vem de fora (`variables/script-items.ts`) para o leitor do SQL não depender da linguagem, que depende dele.
 */
export type DeclarationReader = (sql: string, start: number, reassignment: boolean) => { kind: "declaration" | "reassignment" | "type"; end: number } | null;

/**
 * Como achar os comandos do texto. `blankLines` é a preferência "A linha em branco separa os comandos" (RN-SQL-018), que vale só para o
 * comando do cursor; sem ela, só o `;` separa, como antes. `declarations` liga as declarações de variável (RN-VAR-001): cada uma é um item, a linha que começa
 * por `let`, `const` ou `interface` termina o comando de cima, e o `//` no começo de uma linha é comentário (nos lugares da RN-VAR-001).
 */
export type StatementOptions = { blankLines?: boolean; declarations?: DeclarationReader };

/**
 * Um item do script (RN-VAR-019): um comando, uma declaração, uma reatribuição ou um tipo com nome (`type`: a `interface` e o `type Nome =`, que não vão ao banco).
 * `text` é `sql.slice(start, end)`; o da declaração inclui o `;` dela.
 */
export type ScriptItem = SqlStatement & { kind: "statement" | "declaration" | "reassignment" | "type" };

const noSemicolons: ReadonlySet<number> = new Set();

/** Onde começa e acaba uma declaração, uma reatribuição ou um tipo com nome no texto, com o `;` e os comentários da mesma linha, e os `//` de cima. */
type Region = { start: number; end: number; kind: "declaration" | "reassignment" | "type" };

/**
 * O texto como o leitor o vê, nas opções dadas: sem declarações, o próprio texto e as linhas em branco de `blankLineCuts`, como sempre. Com elas, o texto com cada
 * declaração trocada por um `;` seguido de espaços (do mesmo tamanho: as posições não mudam), que termina o comando de cima como a pessoa terminaria, e o `//` do
 * começo da linha como comentário. No Oracle a linha só com uma barra acaba o bloco (`slashEndsBlock`), com linha em branco ligada ou não.
 */
function viewOf(sql: string, dialect: Dialect, { blankLines = false, declarations }: StatementOptions): { text: string; dialect: Dialect; cuts: number[]; regions: Region[] } {
  if (declarations === undefined && !dialect.slashEndsBlock) return { text: sql, dialect, cuts: blankLines ? blankLineCuts(sql, dialect) : [], regions: [] };

  const slashed: Dialect = declarations === undefined ? dialect : { ...dialect, slashComments: true };
  const { cuts, slashes, regions } = itemCuts(sql, slashed, declarations, blankLines);

  // A barra que acaba um bloco do Oracle sai do texto, e o corte dela já está em `cuts`.
  let read = sql;
  for (const slash of slashes) read = `${read.slice(0, slash)} ${read.slice(slash + 1)}`;
  if (regions.length === 0) return { text: read, dialect: slashed, cuts, regions };

  const pieces: string[] = [];
  let from = 0;
  for (const region of regions) {
    pieces.push(read.slice(from, region.start), ";", " ".repeat(region.end - region.start - 1));
    from = region.end;
  }
  pieces.push(read.slice(from));
  return { text: pieces.join(""), dialect: slashed, cuts, regions };
}

/** Os comandos do texto, separados por `;` (RN-SQL-002) e, com `blankLines`, pela linha em branco (RN-SQL-018), pelas regras do banco da aba. As declarações não entram. */
export function splitStatements(sql: string, engine?: Engine, options: StatementOptions = {}): SqlStatement[] {
  const view = viewOf(sql, dialectOf(engine), options);
  return scan(view.text, view.dialect, view.cuts).map(toStatement);
}

/**
 * Um pedaço do comando: a palavra (em minúsculas), o texto entre aspas, o nome entre delimitadores ou `$tag$ ... $tag$` (sempre `'`) ou um caractere
 * qualquer. `start` e `end` dizem onde ele está no texto: `sql.slice(start, end)` é o pedaço como foi escrito.
 */
export type SqlToken = { text: string; word: boolean; start: number; end: number };

const piece = (text: string, start: number, end: number): SqlToken => ({ text, word: false, start, end });

/**
 * O texto em pedaços, sem espaços nem comentários, como a API o lê (`SqlText.Tokens`). O `statementCount` o usa uma vez por
 * execução: o caminho de cada tecla (`hasStatement`) não passa por aqui.
 */
function* tokens(sql: string, dialect: Dialect, from = 0): Generator<SqlToken> {
  const spans = spanReader(sql, dialect);
  const isWide = (at: number) => dialect.wideSpaces && sql.charCodeAt(at) > 127 && wideSpace.test(sql[at]);
  // O sinal de moeda de fora do ASCII separa a palavra onde ele é um número; o `$` nunca começa uma, e no meio é parte do nome.
  const isSign = (at: number) => dialect.currencySigns && sql.charCodeAt(at) > 127 && isCurrencySign(sql[at]);
  const takesDollar = dialect.dollarQuotes !== false || dialect.currencySigns;
  let position = from;
  while (position < sql.length) {
    const start = position;
    const code = sql.charCodeAt(position);
    const span = spans.at(position);

    if (span !== null) {
      position = span.end;
      if (span.kind !== "comment") yield piece("'", start, position);
    } else if (isWhitespace(code) || isWide(position)) position++;
    else if (isNameChar(code) && !isSign(position)) {
      // Onde há `$tag$`, o `$` continua o nome (`a$b`), como em `dollarTag`.
      while (position < sql.length && !isWide(position) && !isSign(position) && (isNameChar(sql.charCodeAt(position)) || (takesDollar && sql.charCodeAt(position) === 36))) position++;
      // O banco só iguala maiúsculas e minúsculas do ASCII, e `toLowerCase` basta: nenhum caractere de fora do ASCII vira uma palavra da
      // regra (o İ do turco vira `i` mais um acento, `BEGİN` não é `begin`; o K de Kelvin, U+212A, vira `k`, e nenhuma delas tem `k`).
      // Se uma palavra com `k` entrar na regra, comparar só palavras inteiras de ASCII.
      yield { text: sql.slice(start, position).toLowerCase(), word: true, start, end: position };
    } else {
      position++;
      yield piece(sql[start], start, position);
    }
  }
}

/**
 * Os pedaços do texto, na ordem, pelas regras do banco (as mesmas de `statementCount`), para quem precisa achar uma palavra FORA de texto entre
 * aspas, de nome entre aspas duplas, de comentário e de `$tag$ ... $tag$`: a ordem no filtro dos registros (`table-sql.ts`). É o leitor único do
 * projeto: quem precisar de outra pergunta sobre o texto de um comando a faz sobre estes pedaços, e não com outro leitor.
 */
export function sqlTokens(sql: string, engine?: Engine): SqlToken[] {
  return [...tokens(sql, dialectOf(engine))];
}

/** O fecho de cada delimitador de nome: as aspas duplas, a crase e o colchete. */
export const nameClosings: Readonly<Record<string, string>> = { '"': '"', "`": "`", "[": "]" };

/** O nome que um pedaço entre delimitadores escreve, com o fecho dobrado desfeito, ou nulo quando o pedaço não é um nome (é palavra, sinal, texto entre aspas simples ou `$tag$`). */
export function delimitedName(sql: string, token: SqlToken): string | null {
  const closing = nameClosings[sql[token.start]];
  if (token.text !== "'" || closing === undefined || token.end - token.start < 2 || sql[token.end - 1] !== closing) return null;
  return sql.slice(token.start + 1, token.end - 1).replaceAll(closing + closing, closing);
}

/**
 * Os pedaços do texto em cada leitura que o banco pode fazer dele: a de `sqlTokens` e, no texto que o banco lê de outro jeito conforme a configuração ou a versão
 * do servidor (`doubts`), as outras. É para quem pergunta se um comando é perigoso (RN-PROT-001): basta que uma delas o mostre. Quando uma das outras deixa um texto
 * ou um nome aberto, o servidor que lesse assim recusaria o comando em que ele fica: dela contam só os comandos de antes, até o último `;`.
 */
export function sqlReadings(sql: string, engine?: Engine): SqlToken[][] {
  let readings = [dialectOf(engine)];
  for (const { sign, changes } of (engine === undefined ? undefined : doubts[engine]) ?? []) {
    if (sign.test(sql)) readings = readings.flatMap((dialect) => [dialect, ...changes.map((change) => ({ ...dialect, ...change }))]);
  }
  const plain = engine === 8 ? asOracleReads(sql) : sql;
  return (plain === sql ? [sql] : [sql, plain]).flatMap((text) =>
    readings.map((dialect, index) => {
      const list = [...tokens(text, dialect)];
      const unclosed = index === 0 ? null : unclosedIn(text, dialect);
      return unclosed === null || unclosed === "comment" ? list : list.slice(0, list.findLastIndex((token) => token.text === ";") + 1);
    }),
  );
}

/**
 * O corpo de um comando que pode ter `;` dentro (RN-SQL-001), um novo a cada comando. `next` recebe os pedaços do
 * comando, `;` inclusive; `open` diz se um `;` agora ainda é do corpo e não separa; `extra` são os comandos a mais que um
 * corpo ainda aberto no fim do texto tem (a rotina do Informix sem fim, em que todo `;` separa).
 */
type Body = { next: (token: SqlToken) => void; open: () => boolean; extra: () => number };

/** O que fica entre `CREATE` e o tipo do objeto não conta como palavra do começo do comando (`SqlText.HasSeveralStatements`). */
const beforeKind = new Set([";", "or", "replace", "dba"]);

const isRoutine = (kind: string | undefined) => kind === "procedure" || kind === "function";

/**
 * O texto cujas primeiras palavras são as de `opening` é um comando só até o fim. No Db2 o driver da IBM manda inteiro o que começa assim, e o banco recusa, sem
 * executar nada, o que vier depois do fim do bloco; os do driver gerenciado seguem a mesma conta, cada um com as palavras dele. No SQL Server o que vem depois já é do
 * corpo.
 */
function routineBody(opening: RegExp): () => Body {
  return () => {
    const words: string[] = [];
    let block = false;

    return {
      next({ text }) {
        if (block || words.length === 4 || text === ";") return;
        words.push(text);
        block = opening.test(words.join(" "));
      },
      open: () => block,
      extra: () => 0,
    };
  };
}

/**
 * Informix: `CREATE [OR REPLACE] [DBA] PROCEDURE|FUNCTION` vai até o `END PROCEDURE` ou o `END FUNCTION`, e depois dele o `;` volta a
 * separar. Sem o fim (a rotina externa não tem corpo) todo `;` separa, e `extra` conta os que têm mais texto atrás. O gatilho do
 * Informix não tem `;` no corpo, e o `BEGIN` não abre bloco.
 */
function informixBody(): Body {
  const words: string[] = [];
  let routine = false;
  let previous = "";
  let afterSemicolon = false;
  let held = 0;

  return {
    next({ text }) {
      if (text === ";") {
        afterSemicolon = routine;
        return;
      }
      if (afterSemicolon) held++;
      afterSemicolon = false;

      if (routine && previous === "end" && isRoutine(text)) {
        routine = false;
        held = 0;
      } else if (words.length < 2 && !beforeKind.has(text)) {
        words.push(text);
        routine = words.length === 2 && words[0] === "create" && isRoutine(words[1]);
      }
      previous = text;
    },
    open: () => routine,
    extra: () => held,
  };
}

/**
 * PostgreSQL: o corpo no padrão SQL, `CREATE [OR REPLACE] FUNCTION|PROCEDURE ... BEGIN ATOMIC ... END`, pela regra do `psql`. Dentro
 * desse comando `BEGIN` soma um à profundidade, `CASE` soma um quando ela já passa de zero e `END` tira um; o `;` só separa com
 * profundidade zero. O `psql` olha só as quatro primeiras palavras do comando, não conta as que estão entre aspas e só mexe na
 * profundidade com os parênteses em zero: `begin` é palavra não reservada e serve de nome de parâmetro e de coluna (`f(begin int)`).
 * O `)` sem `(` antes não leva a conta abaixo de zero.
 */
function standardBody(): Body {
  const words: string[] = [];
  let routine = false;
  let depth = 0;
  let parentheses = 0;

  return {
    next({ text, word }) {
      if (!word) {
        if (text === "(") parentheses++;
        else if (text === ")" && parentheses > 0) parentheses--;
        return;
      }
      if (words.length < 4) {
        words.push(text);
        routine = words[0] === "create" && (isRoutine(words[1]) || (words[1] === "or" && words[2] === "replace" && isRoutine(words[3])));
      }

      if (!routine || parentheses > 0) return;
      if (text === "begin") depth++;
      else if (text === "case" && depth > 0) depth++;
      else if (text === "end" && depth > 0) depth--;
    },
    open: () => depth > 0,
    extra: () => 0,
  };
}

/** O que pode vir entre o `CREATE` e o `PACKAGE` do MariaDB, além da conta do `DEFINER`. */
const beforePackage = new Set(["create", "or", "replace", "definer", "current_user", "current_role"]);

/** As palavras que começam o corpo de uma rotina do MySQL sem `BEGIN`: depois delas o `AS` e o `IS` são outra coisa (`SELECT 1 AS x`, `RETURN a IS NULL`). */
const mysqlBodyStart = new Set([
  ...["begin", "select", "insert", "replace", "update", "delete", "with", "values", "create", "alter", "set", "do", "call", "explain", "return"],
  ...["if", "case", "while", "repeat", "loop", "for"],
]);

/** Depois do que um comando do corpo começa: ali o `IF` é o que tem `END IF`, e não a função `IF(…)` nem o `DROP TABLE IF EXISTS`. */
const mysqlCommandStart = new Set([";", ":", "begin", "then", "else", "do", "loop", "repeat", "row", "found", "sqlexception", "sqlwarning"]);

/**
 * MySQL e MariaDB: `CREATE [DEFINER=...] PROCEDURE|FUNCTION|TRIGGER|EVENT ...`, com a profundidade do `BEGIN` e dos comandos que têm `END`
 * (`CASE`, `IF`, `LOOP`, `REPEAT`, `WHILE` e `FOR`) até o `END` correspondente (igual a `SqlText.HasSeveralMySqlStatements`). No `sql_mode=ORACLE` do MariaDB há
 * declarações com `;` entre o `AS` (ou o `IS`) e o `BEGIN`, o `WHILE` e o `FOR` acabam no `END LOOP`, e o package vai do `AS` dele até o `END`: o `BEGIN` que não é de
 * uma rotina dele é o do bloco que o inicia, sem `END` próprio.
 */
function mysqlBody(): Body {
  let first = "";
  let kind = "";
  let mayBePackage = true;
  // Entre o nome da rotina e o corpo dela; `standard`, com o `RETURNS`, que a do `sql_mode=ORACLE` escreve `RETURN`.
  let header = false;
  let standard = false;
  // Nas declarações da rotina do `sql_mode=ORACLE`, entre o `AS` e o `BEGIN`; `unit`, no começo de uma rotina de dentro do package.
  let oracleMode = false;
  let declaring = false;
  let unit = false;
  let depth = 0;
  let parentheses = 0;
  let previous = "";

  function read(text: string) {
    if (first === "") first = text;
    if (first !== "create") return;

    if (kind === "") {
      if (isRoutine(text) || text === "trigger" || text === "event" || (text === "package" && mayBePackage)) {
        kind = text;
        header = isRoutine(text);
        oracleMode = text === "package";
      }
      mayBePackage &&= beforePackage.has(text) || previous === "=" || previous === "@";
      return;
    }

    const declares = text === "as" || text === "is";
    let starts = mysqlCommandStart.has(previous);
    if (kind === "package") {
      if (depth === 0 && declares) depth = 1;
      else if (depth === 1 && !declaring) {
        declaring = unit && declares;
        unit = (unit && !declares) || isRoutine(text);
      }
    } else if (header && parentheses === 0) {
      if (text === "returns") standard = true;
      else if (declares && !standard) oracleMode = declaring = true;
      starts ||= mysqlBodyStart.has(text) && (text !== "return" || standard) && (text !== "set" || previous !== "character");
      header = !declaring && !starts;
    }

    if (text === "end") depth = Math.max(depth - 1, 0);
    else if (previous === "end") return;
    else if (text === "begin") {
      if (kind !== "package" || declaring || depth !== 1) depth++;
      declaring = false;
    } else if (text === "case" || text === "loop") depth++;
    else if (starts && (text === "if" || text === "repeat" || (!oracleMode && (text === "while" || text === "for")))) depth++;
  }

  return {
    next({ text, word }) {
      if (word) read(text);
      else if (text === "(") parentheses++;
      else if (text === ")") parentheses--;
      else if (text === ";") unit = false;
      previous = text;
    },
    open: () => depth > 0 || declaring,
    extra: () => 0,
  };
}

/**
 * Quantos comandos o texto tem. Uma execução leva um só (RN-SQL-001): com mais de um na seleção a
 * tela avisa e não envia; com nenhum, não há o que enviar. O que separa é o `;`, menos o que está num
 * bloco com `;` no corpo (procedimento, função, gatilho, bloco composto): ele é um comando só, pelas
 * regras do banco da aba, as mesmas que a API aplica (`SqlText.HasSeveralStatements`). A regra vale
 * aqui e nos comandos do script (`scriptStatements`, RN-SQL-019, pelo mesmo corpo): `splitStatements` e
 * `statementAt`, que acham o comando do cursor, seguem separando pelo `;` (a linha em branco, RN-SQL-018,
 * é que nunca separa dentro do bloco). A conta é sempre só pelo `;`: a linha em branco não divide a seleção.
 */
export function statementCount(sql: string, engine?: Engine, { declarations }: Pick<StatementOptions, "declarations"> = {}): number {
  // A conta é só pelo `;`, mais as declarações (RN-VAR-020): cada uma é um item, com `;` ou sem ele.
  const view = viewOf(sql, dialectOf(engine), { declarations });
  const dialect = view.dialect;
  let count = view.regions.length;
  let started = false;
  let body = dialect.body();
  let cut = 0;

  for (const token of tokens(view.text, dialect)) {
    // Sem a linha em branco, o único corte é o da barra que acaba um bloco do Oracle.
    if (cut < view.cuts.length && token.start >= view.cuts[cut]) {
      cut++;
      if (started) count++;
      started = false;
      body = dialect.body();
    }

    body.next(token);

    if (token.text !== ";") started = true;
    else if (!body.open()) {
      if (started) count++;
      started = false;
      body = dialect.body();
    }
  }
  return count + (started ? 1 : 0) + body.extra();
}

/*
 * A linha em branco que separa os comandos (RN-SQL-018): corta em toda linha em branco fora de texto entre aspas,
 * nome entre aspas duplas, comentário, `$tag$ ... $tag$` e blocos com `;` no corpo (procedimentos, funções, gatilhos e BEGIN).
 */

/**
 * As linhas em branco entre dois pedaços do texto, ou `null` quando não há nenhuma: o começo da primeira, onde o comando de cima acaba, e o da
 * última que vem depois de um comentário (`loose`), que solta esse comentário do comando de baixo. Entre os dois pedaços só há espaços e comentários: a linha
 * que tem um comentário não é branca, e a quebra de linha que fecha um `--` começa a linha seguinte. Um comentário de bloco com linhas em branco
 * dentro não tem linha em branco nenhuma. A primeira linha do texto nunca conta: antes dela não há o que separar.
 */
function blankLinesBetween(sql: string, from: number, to: number, dialect: Dialect): { first: number; loose: number | null } | null {
  // O começo da linha em que a leitura está enquanto ela só tem espaços; -1 quando ela já tem outra coisa (o pedaço de cima, um comentário).
  let line = -1;
  let first: number | null = null;
  let loose: number | null = null;
  let commented = false;

  const spans = spanReader(sql, dialect);
  let position = from;
  while (position < to) {
    const code = sql.charCodeAt(position);
    if (code === 10) {
      if (line >= 0) {
        first ??= line;
        if (commented) loose = line;
      }
      line = ++position;
      continue;
    }

    const span = spans.at(position);
    if (span === null) position++;
    else {
      commented = true;
      line = sql.charCodeAt(span.end - 1) === 10 ? span.end : -1;
      position = span.end;
    }
  }
  return first === null ? null : { first, loose };
}

/**
 * Onde a linha em branco separa os comandos (RN-SQL-018), em ordem: o começo da primeira linha em branco entre o comando de cima e o de baixo, e
 * o da última antes do comando de baixo quando há comentário entre elas (o comentário logo acima do comando vai com ele; o que tem uma linha em
 * branco antes do comando, não). Nunca dentro de texto, de nome entre aspas, de comentário nem de `$tag$ ... $tag$` (os pedaços de `tokens` já
 * os pulam), nem dentro de um bloco com `;` no corpo: o corpo é o mesmo de `statementCount`, que só recomeça num `;` fora dele (no Db2, o bloco
 * vai até o fim do texto, e começa também no `BEGIN` que não é a primeira palavra do comando).
 */
function blankLineCuts(sql: string, dialect: Dialect): number[] {
  return itemCuts(sql, dialect, undefined, true).cuts;
}

/** Se depois dos espaços e das tabulações a partir de `at` vem um `=`: a pergunta barata antes de ler uma reatribuição. */
function followedByEquals(sql: string, at: number): boolean {
  let position = at;
  while (sql.charCodeAt(position) === 32 || sql.charCodeAt(position) === 9) position++;
  return sql.charCodeAt(position) === 61;
}

/**
 * Onde a declaração que começa em `at` começa de fato: os comentários `//` das linhas logo acima dela vão com ela (RN-VAR-001), até `floor`, onde o pedaço de cima
 * acaba. A linha em branco entre eles vale se ainda há um `//` mais acima.
 */
function regionStart(sql: string, at: number, floor: number): number {
  let accepted = at;
  let cursor = sql.lastIndexOf("\n", at - 1) + 1;
  while (cursor > floor) {
    // `lastIndexOf` com posição negativa vale 0: sem este cuidado a primeira linha do texto voltaria a si mesma.
    const previous = cursor < 2 ? 0 : sql.lastIndexOf("\n", cursor - 2) + 1;
    if (previous < floor || previous >= cursor) break;
    const line = sql.slice(previous, cursor - 1);
    const trimmed = line.trimStart();
    if (trimmed.startsWith("//")) accepted = previous + line.length - trimmed.length;
    else if (trimmed.trim() !== "") break;
    cursor = previous;
  }
  return accepted;
}

/**
 * As linhas em branco que separam (`blankLineCuts`) e, com o leitor das declarações, onde elas estão (RN-VAR-001). Cada declaração termina o comando de cima como um
 * `;` e recomeça a leitura do zero depois dela: o comando e o corpo de antes não passam por ela. O texto dela foi lido pelo SQL e pode ter pedaços que ele lê de outro
 * jeito (um `\'` de JavaScript), por isso, se um pedaço atravessa o fim dela, o resto do texto se lê de novo dali.
 */
function itemCuts(sql: string, dialect: Dialect, reader: DeclarationReader | undefined, blankLines: boolean): { cuts: number[]; slashes: number[]; regions: Region[] } {
  const list: SqlToken[] = [];
  for (const token of tokens(sql, dialect)) list.push(token);
  const cuts: number[] = [];
  const slashes: number[] = [];
  const regions: Region[] = [];
  let body = dialect.body();
  // Depois de um `BEGIN` que não começou o comando (abaixo).
  let begun = false;
  let started = false;
  // Onde o espaço entre dois pedaços começa: o fim do pedaço de cima, ou o fim da última declaração.
  let floor = 0;
  // Se um item pode começar aqui: no começo do texto, depois do `;` que fecha um comando e depois de uma declaração.
  let boundary = true;

  for (let index = 0; index < list.length; index++) {
    const token = list[index];
    const from = floor;
    const gap = token.start - from > 1;

    if (dialect.slashEndsBlock && token.text === "/" && (begun || body.open()) && isAloneInLine(sql, token.start)) {
      cuts.push(token.start);
      slashes.push(token.start);
      floor = token.end;
      boundary = true;
      body = dialect.body();
      begun = started = false;
      continue;
    }
    if (begun) continue;

    if (reader !== undefined && token.word && !body.open()) {
      const lexeme = sql.slice(token.start, token.end);
      const keyword = lexeme === "let" || lexeme === "const" || lexeme === "interface";
      // A linha que começa por `let`, `const` ou `interface` termina o comando de cima; a reatribuição e o `type Nome =` só começam um item no começo, depois do `;`,
      // depois de outra declaração e depois da linha em branco que separa (RN-SQL-018).
      let reassignment = boundary;
      if (!reassignment && !keyword && blankLines && gap && started && (followedByEquals(sql, token.end) || lexeme === "type"))
        reassignment = blankLinesBetween(sql, from, token.start, dialect) !== null;

      if ((keyword && (boundary || startsLine(sql, token.start))) || (!keyword && reassignment) || (keyword && reassignment)) {
        const read = reader(sql, token.start, reassignment);
        if (read !== null) {
          regions.push({ start: regionStart(sql, token.start, from), end: read.end, kind: read.kind });
          floor = read.end;
          boundary = true;
          body = dialect.body();
          started = false;

          let next = index + 1;
          while (next < list.length && list[next].end <= read.end) next++;
          if (next < list.length && list[next].start < read.end) {
            list.length = next;
            for (const again of tokens(sql, dialect, read.end)) list.push(again);
          }
          index = next - 1;
          continue;
        }
      }
    }

    // Uma linha em branco precisa de duas quebras de linha: fora de strings, comentários e blocos abertos (procedures/BEGIN), ela sempre separa o comando.
    if (blankLines && gap && started && !body.open() && token.text !== ";") {
      const blank = blankLinesBetween(sql, from, token.start, dialect);
      if (blank !== null) {
        cuts.push(blank.first);
        body = dialect.body();
        started = false;
      }
    }

    if (blankLines && !started && !body.open() && token.text !== ";") {
      const loose = blankLinesBetween(sql, from, token.start, dialect)?.loose ?? null;
      if (loose !== null && loose > (cuts.at(-1) ?? 0)) cuts.push(loose);
    }

    // O `routineBody` só vê o bloco nas primeiras palavras do comando, e o `BEGIN` não começa comando: depois de uma linha em branco (`SELECT …`, a
    // linha em branco e `BEGIN … END`), de um rótulo (`nome: BEGIN`) ou do `ALTER MODULE … ADD PROCEDURE`, o primeiro `;` do bloco recomeçaria a
    // conta, e a linha em branco seguinte separaria o `DELETE` de dentro dele. O bloco vai até o fim do texto: dali em diante, nada separa (no Oracle, até a linha da barra).
    if (dialect.beginBlock && token.text === "begin") {
      if (!dialect.slashEndsBlock) return { cuts, slashes, regions };
      begun = true;
      continue;
    }

    body.next(token);
    if (token.text === ";") {
      if (!body.open()) body = dialect.body();
      started = false;
      boundary = !body.open();
    } else {
      started = true;
      boundary = false;
    }
    floor = token.end;
  }
  return { cuts, slashes, regions };
}

/** Se o caractere em `at` é o único da linha dele, além de espaços. */
function isAloneInLine(sql: string, at: number): boolean {
  let before = at - 1;
  while (before >= 0 && sql[before] !== "\n" && isWhitespace(sql.charCodeAt(before))) before--;
  let after = at + 1;
  while (after < sql.length && sql[after] !== "\n" && isWhitespace(sql.charCodeAt(after))) after++;
  return (before < 0 || sql[before] === "\n") && (after === sql.length || sql[after] === "\n");
}

/** Se de `from` até `to` só há espaços e quebras de linha. */
function onlyWhitespace(sql: string, from: number, to: number): boolean {
  for (let position = from; position < to; position++) if (!isWhitespace(sql.charCodeAt(position))) return false;
  return true;
}

/** Se a linha em que está `offset` só tem espaços (RN-SQL-018). */
function isBlankLine(sql: string, offset: number): boolean {
  const start = offset === 0 ? 0 : sql.lastIndexOf("\n", offset - 1) + 1;
  const found = sql.indexOf("\n", offset);
  return onlyWhitespace(sql, start, found < 0 ? sql.length : found);
}

/** Se entre `from` e `to` há um `;` fora de texto, de nome entre aspas, de comentário e de `$tag$`. */
function hasSemicolonBetween(sql: string, from: number, to: number, dialect: Dialect): boolean {
  for (const token of tokens(sql, dialect, from)) {
    if (token.start >= to) return false;
    if (token.text === ";") return true;
  }
  return false;
}

/** Avança pelos espaços e tabulações do resto da mesma linha depois de uma declaração, sem invadir `limit`. */
function endOfDeclarationLine(sql: string, end: number, limit: number): number {
  let position = end;
  while (position < limit && (sql.charCodeAt(position) === 32 || sql.charCodeAt(position) === 9 || sql.charCodeAt(position) === 13)) position++;
  return position;
}

/**
 * O comando onde está o cursor (RN-SQL-001): o primeiro que termina no cursor ou depois dele,
 * contando o `;` como parte do comando (logo depois do `;`, ainda é o comando que ele fecha). Com
 * o cursor depois do último comando, é o último. `null` quando o texto não tem comando.
 *
 * Com `blankLines` (RN-SQL-018), a linha em branco também separa. O cursor numa das linhas em branco que terminaram o comando de cima fica com ele,
 * como no DBeaver (também com um comentário solto no meio). Na linha em branco sem comando nenhum acima (no começo do texto, ou só com comentários
 * acima), `null`, mesmo que haja um abaixo: "se não há nada acima, nada abaixo também". Nas outras linhas em branco fora de comando (depois de um
 * comando terminado no `;`) a resposta é a de antes, o comando seguinte: o `;` não muda de resposta com a preferência ligada.
 */
export function statementAt(sql: string, offset: number, engine?: Engine, options: StatementOptions = {}): SqlStatement | null {
  const found = itemAt(sql, offset, engine, options);
  return found === null ? null : { text: found.text, start: found.start, end: found.end };
}

/** Onde o primeiro comando começa de fato: depois dos `//` do topo do script, que são comentário (RN-VAR-001). */
function afterTopComments(sql: string, first: SqlStatement, dialect: Dialect): number {
  let start = first.start;
  for (;;) {
    let position = start;
    while (position < first.end && isWhitespace(sql.charCodeAt(position))) position++;
    if (sql.startsWith("//", position) && startsLine(sql, position)) start = lineComment(sql, position + 2, dialect).end;
    else return position;
  }
}

/** Os itens do texto com onde cada um acaba, para achar o do cursor: os comandos de `scan` e as declarações (que acabam onde acabam). */
type Located = Scanned & { kind: ScriptItem["kind"] };

function locatedItems(sql: string, view: ReturnType<typeof viewOf>): Located[] {
  const statements: Located[] = scan(view.text, view.dialect, view.cuts).map((statement) => ({ ...statement, kind: "statement" }));
  // O `//` do topo é comentário, e não faz parte do primeiro comando (o mesmo de `scriptItems`); só com as declarações ligadas.
  const first = statements[0];
  if (first !== undefined && view.dialect.slashComments) {
    const start = afterTopComments(sql, first, view.dialect);
    if (start !== first.start) statements[0] = { ...first, text: sql.slice(start, first.end), start };
  }
  if (view.regions.length === 0) return statements;

  // O `;` que a leitura põe no lugar de uma declaração fecha o comando de cima um caractere depois do começo dela: o cursor no começo da declaração é dela, e não
  // do comando de cima.
  const closers = new Set(view.regions.map((region) => region.start + 1));
  for (let index = 0; index < statements.length; index++) {
    const statement = statements[index];
    if (closers.has(statement.boundary)) statements[index] = { ...statement, boundary: Math.max(statement.end, statement.boundary - 2) };
  }
  const merged = mergeItems(sql, statements, view.regions, (region) => ({ ...declarationItem(sql, region), boundary: region.end, cut: false }));
  for (let index = 0; index < merged.length; index++) {
    const item = merged[index];
    if (item.kind !== "statement") {
      const limit = merged[index + 1]?.start ?? sql.length;
      merged[index] = { ...item, boundary: endOfDeclarationLine(sql, item.end, limit) };
    }
  }
  return merged;
}

/** O item de uma declaração: o texto desde o primeiro caractere que não é espaço (os `//` de cima vão com ela). */
function declarationItem(sql: string, region: Region): ScriptItem {
  return { kind: region.kind, text: sql.slice(region.start, region.end), start: region.start, end: region.end };
}

/** Junta, na ordem do texto, os comandos e as declarações. */
function mergeItems<T extends { start: number }>(sql: string, statements: readonly T[], regions: readonly Region[], make: (region: Region) => T): T[] {
  const merged: T[] = [];
  let next = 0;
  for (const statement of statements) {
    while (next < regions.length && regions[next].start < statement.start) merged.push(make(regions[next++]));
    merged.push(statement);
  }
  while (next < regions.length) merged.push(make(regions[next++]));
  return merged;
}

/**
 * O item onde está o cursor (RN-SQL-001): o mesmo de `statementAt`, com a declaração como um item (RN-VAR-020). Com o cursor numa linha em branco logo depois de uma
 * declaração, é a declaração, tenha ela `;` ou não.
 */
export function itemAt(sql: string, offset: number, engine?: Engine, options: StatementOptions = {}): ScriptItem | null {
  const { blankLines = false } = options;
  const view = viewOf(sql, dialectOf(engine), options);
  const items = locatedItems(sql, view);
  const found = items.find((item) => offset <= item.boundary) ?? items.at(-1);
  if (found === undefined) return null;

  const result = (item: Located): ScriptItem => ({ kind: item.kind, text: item.text, start: item.start, end: item.end });

  if ((offset < found.start || offset > found.end) && isBlankLine(sql, offset)) {
    const previous = items.findLast((item) => item.end <= offset);
    if (previous === undefined) return blankLines ? null : result(found);
    if (
      previous.kind !== "statement" &&
      (onlyWhitespace(sql, previous.end, offset) || (!previous.text.trimEnd().endsWith(";") && !hasSemicolonBetween(sql, previous.end, offset, view.dialect)))
    ) {
      return result(previous);
    }
    // O de cima que terminou no `;` não é desta regra: vale a resposta de antes.
    if (blankLines && !hasSemicolonBetween(sql, previous.end, offset, view.dialect) && (previous.cut || found.kind !== "statement")) {
      return result(previous);
    }
    // Sem a preferência a resposta é a de antes: o comando seguinte.
  }

  // Comentário no topo do arquivo separado do primeiro comando por linha em branco (ex.: consulta comentada com Ctrl+/): não há comando acima nem abaixo.
  if (blankLines && offset < found.start && items.findLast((item) => item.end <= offset) === undefined && view.cuts.some((cut) => cut >= offset && cut <= found.start)) {
    return null;
  }

  return result(found);
}

/**
 * Os `;` que ficam no corpo de um bloco e não separam (RN-SQL-001): o corpo é o mesmo de `statementCount` (`dialect.body()`), que recomeça no `;` que
 * fecha e em cada corte da linha em branco (RN-SQL-018: `blankLineCuts` nunca corta com o corpo aberto, e o comando de baixo começa um corpo novo, como
 * lá). Um corpo que chega aberto ao fim do texto prende os `;` dele, menos quando o banco diz que eles separam (`extra`: a rotina do Informix sem o
 * `END PROCEDURE`, em que todo `;` separa, a mesma conta de `statementCount`).
 */
function innerSemicolons(sql: string, dialect: Dialect, cuts: readonly number[]): Set<number> {
  const inner = new Set<number>();
  let held: number[] = [];
  let body = dialect.body();
  let cut = 0;

  for (const token of tokens(sql, dialect)) {
    if (cut < cuts.length && token.start >= cuts[cut]) {
      while (cut < cuts.length && token.start >= cuts[cut]) cut++;
      for (const position of held) inner.add(position);
      held = [];
      body = dialect.body();
    }

    body.next(token);
    if (token.text !== ";") continue;
    if (body.open()) held.push(token.start);
    else {
      for (const position of held) inner.add(position);
      held = [];
      body = dialect.body();
    }
  }
  if (body.extra() === 0) for (const position of held) inner.add(position);
  return inner;
}

/**
 * Os comandos do script (RN-SQL-019), na ordem: o texto inteiro do editor, ou a seleção, dividido pelas regras do Ctrl+Enter, com o mesmo leitor
 * (`scan`): o `;` (RN-SQL-002) e, com `blankLines`, a linha em branco (RN-SQL-018), que no script divide também a seleção. Ao contrário de
 * `splitStatements`, o bloco com `;` no corpo (rotina, gatilho, bloco composto; no Db2, até o fim do texto) é um comando só, pela conta de
 * `statementCount`: cada comando daqui conta 1 lá, e a API, que repete a conferência, o aceita. O pedaço só com espaços, `;` e comentários não é
 * comando. `start` e `end` são posições em `sql`.
 */
export function scriptStatements(sql: string, engine?: Engine, options: StatementOptions = {}): SqlStatement[] {
  const view = viewOf(sql, dialectOf(engine), options);
  return scan(view.text, view.dialect, view.cuts, innerSemicolons(view.text, view.dialect, view.cuts)).map(toStatement);
}

/**
 * Os itens do script (RN-VAR-019), na ordem do texto: os comandos de `scriptStatements` e as declarações e reatribuições, cada uma um item (RN-VAR-001). O `//` do
 * começo do primeiro comando é comentário (RN-VAR-001) e não faz parte dele. Sem `declarations`, são só os comandos.
 */
export function scriptItems(sql: string, engine?: Engine, options: StatementOptions = {}): ScriptItem[] {
  const view = viewOf(sql, dialectOf(engine), options);
  const statements: ScriptItem[] = scan(view.text, view.dialect, view.cuts, innerSemicolons(view.text, view.dialect, view.cuts)).map((statement) => ({ ...toStatement(statement), kind: "statement" }));

  // No topo do script, antes do primeiro comando, o `//` é comentário (RN-VAR-001): o primeiro comando começa depois deles.
  const first = statements[0];
  if (first !== undefined && options.declarations !== undefined) {
    const start = afterTopComments(sql, first, view.dialect);
    if (start !== first.start) statements[0] = { kind: "statement", text: sql.slice(start, first.end), start, end: first.end };
  }
  return mergeItems(sql, statements, view.regions, (region) => declarationItem(sql, region));
}

/**
 * Se o texto tem algum comando: algo além de espaços, `;` e comentários. É a pergunta do botão
 * "Executar", feita a cada tecla, e por isso para no primeiro caractere de comando que achar.
 */
export function hasStatement(sql: string, engine?: Engine): boolean {
  const spans = spanReader(sql, dialectOf(engine));

  let position = 0;
  while (position < sql.length) {
    const code = sql.charCodeAt(position);
    const span = spans.at(position);

    if (span?.kind === "comment") position = span.end;
    else if (code === 59 || isWhitespace(code)) position++;
    else return true;
  }
  return false;
}

/**
 * Onde o texto do comando começa, depois dos espaços e dos comentários de cima, pelas regras do banco (as de `splitStatements`: o comentário de bloco
 * aninhado do PostgreSQL e do Db2, o primeiro fecho no Informix, o `{ … }` só no Informix, e o `--` que no PostgreSQL acaba também no retorno de carro). Quem
 * pergunta é quem mostra o começo do comando (o título da aba do resultado do script e a coluna das Estatísticas, RN-SQL-020). Só espaço e comentário: o
 * tamanho do texto.
 */
export function commandStart(sql: string, engine?: Engine): number {
  const spans = spanReader(sql, dialectOf(engine));

  let position = 0;
  while (position < sql.length) {
    const span = spans.at(position);
    if (span?.kind === "comment") position = span.end;
    else if (isWhitespace(sql.charCodeAt(position))) position++;
    else return position;
  }
  return sql.length;
}

/**
 * Se o caractere em `index` é de um comentário, pelas regras do banco (as mesmas de `splitStatements`): `-- até o fim da linha`, o de bloco
 * e, no Informix, `{ ... }`. Quem pergunta é o editor, para o que a gramática dele não lê: o `lang-sql` não conhece o `{ ... }` do Informix, e
 * a palavra-chave escrita ali parece código. A chave dentro de texto entre aspas, de nome entre aspas duplas, de `$tag$ ... $tag$` ou de outro
 * comentário não abre nada: o texto é lido desde o começo, como em `scan`, e pára no primeiro trecho que cobre `index`.
 */
export function isInsideComment(sql: string, index: number, engine?: Engine): boolean {
  const spans = spanReader(sql, dialectOf(engine));

  let position = 0;
  while (position <= index && position < sql.length) {
    const span = spans.at(position);
    const end = span?.end ?? position + 1;
    if (index < end) return span?.kind === "comment";
    position = end;
  }
  return false;
}

/**
 * Chama `visit` para cada caractere do texto que é SQL de verdade, pelas regras do banco: fora de texto entre aspas (também o `E'...'`), de nome entre aspas
 * duplas, de comentário (também o `{ ... }` do Informix) e de `$tag$ ... $tag$` (RN-SQL-002). É a pergunta do `@nome` (RN-VAR-015) e do marcador de parâmetro
 * (RN-VAR-032): quem quer achar um caractere no SQL a faz por aqui, e não com outro leitor.
 */
export function visitCode(sql: string, engine: Engine | undefined, visit: (position: number, code: number) => void): void {
  const spans = spanReader(sql, dialectOf(engine));

  let position = 0;
  while (position < sql.length) {
    const span = spans.at(position);
    if (span === null) {
      visit(position, sql.charCodeAt(position));
      position++;
    } else position = span.end;
  }
}

/**
 * Os trechos do texto que não são código, na ordem, pelas regras do banco (RN-SQL-002): o texto, o nome entre delimitadores, o comentário e o `$tag$`. O comentário
 * executável do MySQL vem inteiro, da marca ao fecho. Quem pergunta é quem reescreve o comando (o "Formatar SQL"), que não pode mexer no que está dentro deles.
 */
export function opaqueSpans(sql: string, engine?: Engine): { kind: Unclosed; start: number; end: number }[] {
  const spans = spanReader(sql, dialectOf(engine));
  const list: { kind: Unclosed; start: number; end: number }[] = [];

  let position = 0;
  while (position < sql.length) {
    const inside = spans.open();
    const span = spans.at(position);
    if (span !== null) {
      if (inside) list[list.length - 1].end = span.end;
      else list.push({ kind: span.kind, start: position, end: span.end });
    }
    position = span?.end ?? position + 1;
  }
  if (spans.open()) list[list.length - 1].end = sql.length;
  return list;
}

/**
 * Se o texto, lido sozinho pelas regras do banco, termina dentro de um texto, de um nome entre aspas, de um comentário (de linha ou de bloco) ou de um `$tag$`
 * (RN-VAR-004): o valor `sql` que faria isso engoliria o resto do comando. Nulo quando tudo o que abre fecha.
 */
export function unclosedConstruct(sql: string, engine?: Engine): Unclosed | null {
  return unclosedIn(sql, dialectOf(engine));
}

function unclosedIn(sql: string, dialect: Dialect): Unclosed | null {
  const spans = spanReader(sql, dialect);

  let position = 0;
  while (position < sql.length) {
    const span = spans.at(position);
    if (span?.closed === false) return span.kind;
    position = span?.end ?? position + 1;
  }
  return spans.open() ? "comment" : null;
}

/**
 * Se o comando tem um corpo que o banco guarda e executa depois: a rotina, o gatilho e o bloco composto (RN-VAR-001 e 015). Ali o `@nome` vai como está. É o corpo de
 * `statementCount` aberto em algum ponto do texto, ou um `CREATE [OR REPLACE] [DBA] PROCEDURE|FUNCTION|TRIGGER`.
 */
export function statementHasBody(sql: string, engine?: Engine): boolean {
  const dialect = dialectOf(engine);
  const body = dialect.body();
  const words: string[] = [];

  for (const token of tokens(sql, dialect)) {
    body.next(token);
    if (body.open()) return true;
    if (token.word && !beforeKind.has(token.text) && words.length < 2) {
      words.push(token.text);
      if (words.length === 2 && words[0] === "create" && (isRoutine(words[1]) || words[1] === "trigger")) return true;
    }
  }
  return false;
}

/**
 * A posição do `)` que fecha o `(` em `open`, ou `null` quando ele não fecha, lendo o SQL pelas regras do banco (RN-VAR-011): o `)` dentro de texto entre aspas
 * (também o `E'...'`), de nome entre aspas duplas, de comentário (também o `{ ... }` do Informix) e de `$tag$ ... $tag$` não conta.
 */
export function matchingParenthesis(sql: string, open: number, engine?: Engine): number | null {
  const spans = spanReader(sql, dialectOf(engine));
  let depth = 1;

  let position = open + 1;
  while (position < sql.length) {
    const span = spans.at(position);
    if (span !== null) {
      position = span.end;
      continue;
    }

    const code = sql.charCodeAt(position);
    if (code === 40) depth++;
    else if (code === 41 && --depth === 0) return position;
    position++;
  }
  return null;
}

/**
 * Onde, no texto do editor, está a `position` que o banco informou no erro (RN-SQL-009). O banco
 * conta em caracteres, de 1 em diante; o editor, em unidades UTF-16, de 0 em diante: cada emoji (ou
 * outro caractere fora do plano básico) antes do erro vale um para o banco e dois para o editor, e
 * sem esta conversa a marca cai um caractere antes por emoji. Uma posição depois do fim do texto
 * para no fim.
 */
export function utf16IndexOf(text: string, position: number): number {
  let index = 0;
  for (let characters = 1; characters < position && index < text.length; characters++) index += (text.codePointAt(index) ?? 0) > 0xffff ? 2 : 1;
  return index;
}
