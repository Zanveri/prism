import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";

export type RichTokenKind = "table" | "column" | "fn" | "op" | "bool" | "type";

export type RichToken = { from: number; to: number; kind: RichTokenKind };

const clauseKeywords = new Set([
  "select", "distinct", "all", "from", "where", "join", "inner", "left", "right", "full", "outer", "cross", "natural",
  "on", "using", "group", "order", "by", "having", "limit", "offset", "fetch", "first", "next", "rows", "only", "top",
  "union", "intersect", "except", "with", "recursive", "as", "into", "values", "insert", "update", "set", "delete",
  "merge", "returning", "create", "alter", "drop", "truncate", "table", "view", "index", "schema", "database", "temp",
  "temporary", "if", "exists", "not", "and", "or", "in", "is", "like", "ilike", "similar", "between", "case", "when",
  "then", "else", "end", "asc", "desc", "nulls", "last", "over", "partition", "window", "filter", "within", "laterally",
  "lateral", "for", "share", "nowait", "skip", "locked", "conflict", "do", "nothing", "constraint", "primary", "foreign",
  "key", "references", "unique", "check", "default", "cascade", "restrict", "grant", "revoke", "to", "begin", "commit",
  "rollback", "savepoint", "explain", "analyze", "interval", "let", "const", "declare", "returning", "returning",
]);

const boolLiterals = new Set(["true", "false", "null"]);

const sqlTypes = new Set([
  "json", "jsonb", "varchar", "char", "character", "text", "citext", "int", "int2", "int4", "int8", "integer", "smallint",
  "bigint", "serial", "bigserial", "numeric", "decimal", "real", "float", "float4", "float8", "double", "boolean", "bool",
  "date", "time", "timetz", "timestamp", "timestamptz", "uuid", "bytea", "blob", "clob", "lvarchar", "nvarchar", "nchar",
  "money", "inet", "cidr", "macaddr", "xml", "regclass",
]);

const tableIntroducers = new Set(["from", "join", "into", "update", "table", "truncate", "references"]);

const nonFunctionKeywords = new Set([
  "in", "not", "and", "or", "where", "on", "using", "values", "exists", "as", "set", "from", "join", "having", "when",
  "then", "else", "case", "select", "with", "check", "unique", "primary", "foreign", "references", "over", "filter",
  "returning", "distinct", "between",
]);

const tableContextBreakers = new Set([
  "where", "on", "using", "set", "values", "select", "group", "order", "having", "limit", "offset", "fetch", "union",
  "intersect", "except", "returning", "inner", "left", "right", "full", "outer", "cross", "natural", "join", "for",
  "window", "into", "from", "update", "delete", "insert",
]);

type RawToken = {
  kind: "word" | "quoted" | "op" | "dot" | "comma" | "lparen" | "rparen" | "semi" | "other";
  text: string;
  lower: string;
  from: number;
  to: number;
};

const isIdentStart = (ch: string) => /[A-Za-z_]/.test(ch);
const isIdentPart = (ch: string) => /[A-Za-z0-9_$]/.test(ch);

const multiCharOps = ["->>>", "->>", "#>>", "->", "#>", "@>", "<@", "::", "||", "!=", "<>", "<=", ">=", "?&", "?|", "~*", "!~*", "!~"];
const singleCharOps = new Set(["=", "<", ">", "+", "-", "*", "/", "%", "?", "~", "@", "&", "|", "^", "#"]);

/**
 * Quebra um trecho de SQL em tokens léxicos pulando strings (`'...'`, `$tag$...$tag$`),
 * comentários (`--`, `/* ... *\/`), números e variáveis (`@nome`).
 */
function lexSql(sql: string): RawToken[] {
  const tokens: RawToken[] = [];
  const n = sql.length;
  let i = 0;

  while (i < n) {
    const ch = sql[i];

    // Espaços em branco
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      i++;
      continue;
    }

    // Comentário de linha --
    if (ch === "-" && sql[i + 1] === "-") {
      i += 2;
      while (i < n && sql[i] !== "\n") i++;
      continue;
    }

    // Comentário de bloco /* ... */
    if (ch === "/" && sql[i + 1] === "*") {
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        if (sql[i] === "/" && sql[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (sql[i] === "*" && sql[i + 1] === "/") {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      continue;
    }

    // String entre aspas simples
    if (ch === "'") {
      i++;
      while (i < n) {
        if (sql[i] === "'") {
          i++;
          if (sql[i] === "'") i++;
          else break;
        } else {
          i++;
        }
      }
      tokens.push({ kind: "other", text: "''", lower: "''", from: i, to: i });
      continue;
    }

    // Dollar-quoted string ($tag$...$tag$)
    if (ch === "$") {
      const match = /^\$[A-Za-z_0-9]*\$/.exec(sql.slice(i));
      if (match) {
        const tag = match[0];
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? n : end + tag.length;
        tokens.push({ kind: "other", text: tag, lower: tag, from: i, to: i });
        continue;
      }
      // $1 parameter placeholder — pula
      if (i + 1 < n && /[0-9]/.test(sql[i + 1])) {
        i++;
        while (i < n && /[0-9]/.test(sql[i])) i++;
        tokens.push({ kind: "other", text: "$", lower: "$", from: i, to: i });
        continue;
      }
    }

    // Variável @nome (deixada para a cor de variável do Prism)
    if (ch === "@" && i + 1 < n && isIdentStart(sql[i + 1])) {
      i++;
      while (i < n && isIdentPart(sql[i])) i++;
      tokens.push({ kind: "other", text: "@var", lower: "@var", from: i, to: i });
      continue;
    }

    // Identificador entre aspas duplas ou crase
    if (ch === '"' || ch === "`") {
      const start = i;
      const quote = ch;
      i++;
      while (i < n) {
        if (sql[i] === quote) {
          i++;
          if (sql[i] === quote) i++;
          else break;
        } else {
          i++;
        }
      }
      const text = sql.slice(start, i);
      tokens.push({ kind: "quoted", text, lower: text.slice(1, -1).toLowerCase(), from: start, to: i });
      continue;
    }

    // Números (deixados para syntax-number)
    if (/[0-9]/.test(ch)) {
      const start = i;
      i++;
      while (i < n && /[0-9._eE]/.test(sql[i])) i++;
      tokens.push({ kind: "other", text: sql.slice(start, i), lower: "", from: start, to: i });
      continue;
    }

    // Palavra / identificador
    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < n && isIdentPart(sql[i])) i++;
      const text = sql.slice(start, i);
      tokens.push({ kind: "word", text, lower: text.toLowerCase(), from: start, to: i });
      continue;
    }

    // Pontuação estrutural
    if (ch === ".") {
      tokens.push({ kind: "dot", text: ".", lower: ".", from: i, to: i + 1 });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ kind: "comma", text: ",", lower: ",", from: i, to: i + 1 });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen", text: "(", lower: "(", from: i, to: i + 1 });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen", text: ")", lower: ")", from: i, to: i + 1 });
      i++;
      continue;
    }
    if (ch === ";") {
      tokens.push({ kind: "semi", text: ";", lower: ";", from: i, to: i + 1 });
      i++;
      continue;
    }

    // Operadores compostos (ex.: ->>, ->, ::, @>, !=, >=)
    let matchedOp: string | null = null;
    for (const op of multiCharOps) {
      if (sql.startsWith(op, i)) {
        matchedOp = op;
        break;
      }
    }
    if (matchedOp !== null) {
      tokens.push({ kind: "op", text: matchedOp, lower: matchedOp, from: i, to: i + matchedOp.length });
      i += matchedOp.length;
      continue;
    }

    if (singleCharOps.has(ch)) {
      tokens.push({ kind: "op", text: ch, lower: ch, from: i, to: i + 1 });
      i++;
      continue;
    }

    i++;
  }

  return tokens;
}

/**
 * Classifica tokens SQL em papéis semânticos estilo DBeaver: tabelas, colunas, funções,
 * operadores, booleanos/nulos e tipos de dados.
 */
export function classifyRichSql(sql: string): RichToken[] {
  const tokens = lexSql(sql);
  const result: RichToken[] = [];

  let expectingTable = false;
  let inFromList = false;
  let expectingAlias = false;
  let expectingCastType = false;
  let afterDot = false;
  let inTableRefDot = false;
  let inVarDecl = false;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1];

    if (token.kind === "semi") {
      expectingTable = false;
      inFromList = false;
      expectingAlias = false;
      expectingCastType = false;
      afterDot = false;
      inTableRefDot = false;
      inVarDecl = false;
      continue;
    }

    if (token.kind === "dot") {
      afterDot = true;
      continue;
    }

    if (token.kind === "comma") {
      afterDot = false;
      inTableRefDot = false;
      expectingAlias = false;
      expectingCastType = false;
      if (inFromList) expectingTable = true;
      continue;
    }

    if (token.kind === "lparen" || token.kind === "rparen") {
      afterDot = false;
      inTableRefDot = false;
      expectingAlias = false;
      expectingCastType = false;
      if (token.kind === "lparen" && expectingTable) {
        // Subconsulta em FROM (SELECT ...)
        expectingTable = false;
      }
      continue;
    }

    if (token.kind === "op") {
      afterDot = false;
      inTableRefDot = false;
      expectingAlias = false;
      expectingCastType = token.text === "::";
      result.push({ from: token.from, to: token.to, kind: "op" });
      continue;
    }

    if (token.kind === "other") {
      afterDot = false;
      inTableRefDot = false;
      expectingAlias = false;
      expectingCastType = false;
      continue;
    }

    const isWord = token.kind === "word";
    const lower = token.lower;

    // Após `let` ou `const`: o nome da variável é deixado para a cor de variável do Prism.
    if (inVarDecl) {
      inVarDecl = false;
      continue;
    }
    if (isWord && (lower === "let" || lower === "const")) {
      inVarDecl = true;
      continue;
    }

    // Cast PostgreSQL (`::jsonb`, `::varchar`, etc.)
    if (expectingCastType) {
      expectingCastType = false;
      result.push({ from: token.from, to: token.to, kind: "type" });
      continue;
    }

    // Booleanos e NULL
    if (isWord && boolLiterals.has(lower) && !afterDot) {
      expectingAlias = false;
      result.push({ from: token.from, to: token.to, kind: "bool" });
      continue;
    }

    // Palavras-chave que introduzem nomes de tabela (FROM, JOIN, INTO, UPDATE, TABLE, TRUNCATE)
    if (isWord && tableIntroducers.has(lower) && !afterDot) {
      expectingTable = true;
      inFromList = lower === "from";
      expectingAlias = false;
      inTableRefDot = false;
      continue;
    }

    // Palavras-chave que encerram o contexto de tabela (WHERE, ON, SET, ORDER, GROUP…)
    if (isWord && tableContextBreakers.has(lower) && !afterDot) {
      expectingTable = false;
      inFromList = false;
      expectingAlias = false;
      inTableRefDot = false;
      continue;
    }

    // `AS`: próximo identificador é apelido (coluna/tabela)
    if (isWord && lower === "as" && !afterDot) {
      expectingAlias = true;
      continue;
    }

    // Função SQL: identificador seguido de `(` (não sendo palavra de cláusula como IN, EXISTS, VALUES…)
    if (isWord && next?.kind === "lparen" && !nonFunctionKeywords.has(lower)) {
      if (!expectingTable) {
        result.push({ from: token.from, to: token.to, kind: "fn" });
        afterDot = false;
        expectingAlias = false;
        continue;
      }
    }

    // Outras palavras-chave SQL (SELECT, AND, OR, INTERVAL, DESC…) -> ficam com a cor de keyword do tema
    if (isWord && clauseKeywords.has(lower) && !afterDot) {
      expectingAlias = false;
      continue;
    }

    // Nome de tabela (incluindo `schema.tabela` quando `next` é `.` ou após `.` de tabela)
    if (expectingTable || inTableRefDot) {
      result.push({ from: token.from, to: token.to, kind: "table" });
      if (next?.kind === "dot") {
        inTableRefDot = true;
        expectingTable = false;
      } else {
        inTableRefDot = false;
        expectingTable = false;
        expectingAlias = true;
      }
      afterDot = false;
      continue;
    }

    // Tipos SQL fora de contexto de coluna qualificada (`col.tipo` é coluna)
    if (isWord && sqlTypes.has(lower) && !afterDot && !expectingAlias) {
      result.push({ from: token.from, to: token.to, kind: "type" });
      continue;
    }

    // Demais identificadores (colunas, apelidos de tabela/coluna, nomes entre aspas)
    result.push({ from: token.from, to: token.to, kind: "column" });
    afterDot = false;
    expectingAlias = false;
  }

  return result;
}

const markByKind: Record<RichTokenKind, Decoration> = {
  table: Decoration.mark({ class: "cm-rich-table" }),
  column: Decoration.mark({ class: "cm-rich-column" }),
  fn: Decoration.mark({ class: "cm-rich-fn" }),
  op: Decoration.mark({ class: "cm-rich-op" }),
  bool: Decoration.mark({ class: "cm-rich-bool" }),
  type: Decoration.mark({ class: "cm-rich-type" }),
};

function buildDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc.toString();
  // Limite de segurança para scripts gigantes: se > 200k chars, classifica apenas os intervalos visíveis com folga.
  if (doc.length <= 200_000) {
    for (const token of classifyRichSql(doc)) {
      builder.add(token.from, token.to, markByKind[token.kind]);
    }
    return builder.finish();
  }

  for (const { from, to } of view.visibleRanges) {
    const start = Math.max(0, from - 2000);
    const end = Math.min(doc.length, to + 2000);
    const slice = doc.slice(start, end);
    for (const token of classifyRichSql(slice)) {
      const absFrom = start + token.from;
      const absTo = start + token.to;
      if (absTo >= from && absFrom <= to) {
        builder.add(absFrom, absTo, markByKind[token.kind]);
      }
    }
  }
  return builder.finish();
}

/**
 * Extensão do CodeMirror que pinta tabelas, colunas, funções, operadores, booleanos e tipos
 * com as variáveis CSS `--rich-syntax-*` do tema ativo.
 */
export const richSqlHighlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
