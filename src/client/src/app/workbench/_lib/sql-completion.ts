import { autocompletion, CompletionContext, type Completion, type CompletionResult, type CompletionSource } from "@codemirror/autocomplete";
import { keywordCompletionSource, schemaCompletionSource, StandardSQL, type SQLDialect, type SQLNamespace } from "@codemirror/lang-sql";
import { syntaxTree } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import type { QueryClient } from "@tanstack/react-query";

import type { SchemaCompletionMode } from "@/app/settings/_lib/preferences";
import type { Engine } from "@/components/ui";

import type { ObjectNames } from "./database-sessions.schema";
import { databaseOfKey } from "./database-sessions.service";
import { containingNames, type CatalogCompletion } from "./name-completion";
import type { NavNode } from "./navigator-model";
import { levelPathOf, type CachedLevel } from "./navigator-search";
import { getSharedSchemaCompletion } from "./sql-catalog-cache";
import { completionCopy as copy } from "./sql-completion.copy";
import { uppercaseWords } from "./sql-keyword-case";
import { analyzeAt, statementUsesSchema } from "./sql-references";
import { nameClosings } from "./sql-statements";
import { hasSchemas, quoteIdentifier, quoteOpened } from "./table-sql";

const postgres: Engine = 1;
const db2: Engine = 2;

/** O nome simples que o PostgreSQL e o Informix leem como está escrito, porque dobram o nome sem aspas para minúsculas: letras, números, `_` e o cifrão, sem começar por número. */
const simpleLower = /^[a-z_][a-z0-9_$]*$/;
/** O mesmo para o Db2, que dobra o nome sem aspas para MAIÚSCULAS: `CLIENTES` cru acha a tabela CLIENTES, e `clientes` cru acharia outra. */
const simpleUpper = /^[A-Z_][A-Z0-9_$]*$/;

/**
 * As palavras reservadas, em minúsculas: as da conversão para maiúsculas (`uppercaseWords`) mais as reservadas do PostgreSQL que ela não tem de propósito (nome
 * comum de coluna fica fora dela), `user` à frente, que o servidor lê como função e não como nome. Com as duas, estão aqui TODAS as que o PostgreSQL reserva: as
 * "reservadas" e as "reservadas, podem ser função ou tipo" da tabela "SQL Key Words" da documentação (o teste as confere contra o que um PostgreSQL 18 devolve em
 * `pg_get_keywords()`). Uma lista fixa e a mesma nos três bancos: a palavra que só o Db2 ou o Informix reservam e que não está aqui vai como está, e o servidor
 * responde com a mensagem dele.
 */
const reservedWords: ReadonlySet<string> = new Set([
  ...uppercaseWords,
  // reservadas
  ..."analyse array asymmetric both collate current_catalog current_role deferrable do initially leading localtime localtimestamp placing session_user symmetric system_user trailing user variadic window".split(" "),
  // reservadas, podem ser função ou tipo: `select verbose from t` não é um nome de coluna para o servidor
  ..."authorization binary collation concurrently current_schema freeze isnull notnull overlaps similar tablesample verbose".split(" "),
]);

/** A palavra que o servidor não lê como nome sem aspas (`select`, `user`, `order`): a lista é a de `reservedWords`. */
export function isReservedWord(word: string): boolean {
  return reservedWords.has(word.toLowerCase());
}

/**
 * O nome como vai ao SQL (RN-TABELA-002): cru só quando o banco o lê como está escrito, e por `quoteIdentifier`, a função que o resto do app já usa, em todo outro
 * caso. O PostgreSQL e o Informix dobram o nome sem aspas para minúsculas, então vai cru o nome simples em minúsculas; o Db2 dobra para MAIÚSCULAS, então vai cru o
 * simples em maiúsculas. Em qualquer dos três, a palavra reservada entra entre aspas (`user`, `order` e `select` não são nomes para o servidor), e o nome comum que o
 * dialeto só marca como palavra-chave (`id`, `name`, `type`, `count`, `public`) vai como está.
 *
 * O Informix não é exceção: o driver abre a sessão com identificadores delimitados (sonda de 2026-10-09), então as aspas duplas são identificador, `Clientes` cru viraria
 * `clientes`, e um nome com `;` ou `--` cru viraria outro comando ou um comentário que engole o resto. Fora das duas formas simples o nome sempre passa por
 * `quoteIdentifier`, e é isso que o impede de mudar o comando.
 */
export function sqlName(name: string, engine: Engine | undefined): string {
  const simple = engine === db2 ? simpleUpper : simpleLower;
  return simple.test(name) && !reservedWords.has(name.toLowerCase()) ? name : quoteIdentifier(name, engine);
}

/**
 * O que a árvore já carregou de um banco da conexão (esquemas, tabelas, visões, colunas): só lê o cache, e só o que já chegou. `getQueriesData` não busca
 * nada, e o que ainda não foi aberto na árvore simplesmente não existe aqui; as colunas de `tabela.` e as chaves da junção que faltam são buscadas por
 * `sql-catalog-completion.ts` (RN-CONFIG-004), e chegam aqui pelo mesmo cache. `database` é o
 * outro banco do servidor da aba (RN-ARVORE-006): cada banco completa com os nomes dele, e a lista dos bancos não é nome de nada.
 *
 * Só os NÍVEIS da família `["tree", conexão]` (`levelPathOf`): o índice de nomes da busca (RN-BUSCA-002) mora nela, mas não é `NavNode[]`, e o autocompletar não o usa.
 */
export function cachedLevels(queryClient: QueryClient, connectionId: string, database?: string): CachedLevel[] {
  return queryClient
    .getQueriesData<NavNode[]>({
      queryKey: ["tree", connectionId],
      predicate: (query) => {
        const path = levelPathOf(query.queryKey);
        return path !== null && path.type !== "connection" && databaseOfKey(query.queryKey) === database;
      },
    })
    .flatMap(([key, nodes]) => (nodes === undefined ? [] : [{ key, nodes }]));
}

type Item = { name: string; view: boolean };

const tableKey = (schema: string, table: string) => JSON.stringify([schema, table]);

/** As sugestões das colunas de uma tabela ou visão, a partir das linhas da árvore (o nome como `sqlName` o escreve e o tipo ao lado). */
export function columnOptions(nodes: readonly NavNode[], engine: Engine | undefined): NameCompletion[] {
  return nodes.filter((node) => node.kind === "column").map((node) => named({ label: node.label, type: "property", ...(node.detail === undefined ? {} : { detail: node.detail }) }, sqlName(node.label, engine)));
}

/** O `lang-sql` abre um nível a cada ponto do nome: o ponto que faz parte do nome leva a barra. */
const escapeDots = (name: string) => name.replaceAll(".", "\\.");

/**
 * A estrutura que o `lang-sql` completa (`esquema.tabela.coluna`) a partir dos níveis da árvore: cada esquema com as tabelas e visões dele, e
 * cada tabela com as colunas que já foram carregadas. Rotinas e índices não entram. Além disso, as tabelas e visões de TODOS os esquemas
 * carregados entram também no nível de cima, para `from cli` achar `clientes` sem o esquema: com `qualifyTopLevel` falso (padrão no modo automático
 * quando o comando ainda não especificou esquema, ou no modo "nunca"), entra só o nome da tabela; com `qualifyTopLevel` verdadeiro, entra com o
 * esquema na frente (`esquema.tabela`). Se o mesmo nome está em dois esquemas, vale o primeiro (o padrão, e depois a ordem da árvore).
 */
export function completionNamespace(levels: readonly CachedLevel[], engine: Engine | undefined, objectNames?: ObjectNames, qualifyTopLevel = false): SQLNamespace {
  const written = (name: string) => sqlName(name, engine);
  const schemas: string[] = [];
  const known = new Set<string>();
  const see = (schema: string) => {
    if (known.has(schema)) return;
    known.add(schema);
    schemas.push(schema);
  };
  const objects = new Map<string, Item[]>();
  const seenObjects = new Map<string, Set<string>>();
  const addObject = (schema: string, item: Item) => {
    see(schema);
    let bucket = seenObjects.get(schema);
    if (bucket === undefined) {
      bucket = new Set<string>();
      seenObjects.set(schema, bucket);
    }
    const id = `${item.view ? "v" : "t"}:${item.name}`;
    if (bucket.has(id)) return;
    bucket.add(id);
    const list = objects.get(schema) ?? [];
    list.push(item);
    objects.set(schema, list);
  };
  const columns = new Map<string, Completion[]>();

  // A lista de esquemas primeiro: ela traz a ordem da árvore (os comuns antes dos de sistema).
  for (const { key, nodes } of levels) if (levelPathOf(key)?.type === "database") for (const node of nodes) if (node.kind === "schema") see(node.label);

  for (const { key, nodes } of levels) {
    const path = levelPathOf(key);
    if (path?.type === "objects" && (path.objects === "tables" || path.objects === "views")) {
      for (const node of nodes) addObject(path.schema, { name: node.label, view: path.objects === "views" });
    }
    if (path?.type === "tableLevel" && path.level === "columns") {
      columns.set(tableKey(path.schema, path.table), columnOptions(nodes, engine));
    }
  }

  // Inclui também as tabelas e visões do índice de nomes do banco quando já buscado (mesmo sem expandir a barra lateral).
  if (objectNames !== undefined) {
    for (const schema of objectNames.schemas) {
      for (const tableName of schema.tables) addObject(schema.name, { name: tableName, view: false });
      for (const viewName of schema.views) addObject(schema.name, { name: viewName, view: true });
    }
  }

  const defaultSchema = engine === postgres && known.has("public") ? "public" : null;
  const kind = (item: Item) => (item.view ? copy.view : copy.table);
  const table = (schema: string, item: Item, completion: Completion): SQLNamespace => ({ self: completion, children: columns.get(tableKey(schema, item.name)) ?? [] });
  const nested = (schema: string, item: Item) => table(schema, item, named({ label: item.name, type: item.view ? "interface" : "class", detail: kind(item) }, written(item.name)));
  const topLevel = (schema: string, item: Item) => {
    const prefix = qualifyTopLevel && hasSchemas(engine) ? `${written(schema)}.` : "";
    return table(schema, item, named({ label: item.name, type: item.view ? "interface" : "class", detail: copy.inSchema(schema, kind(item)) }, prefix + written(item.name), prefix));
  };

  const namespace = new Map<string, SQLNamespace>();
  for (const schema of schemas) {
    const children = Object.fromEntries((objects.get(schema) ?? []).map((item) => [escapeDots(item.name), nested(schema, item)]));
    namespace.set(escapeDots(schema), { self: named({ label: schema, type: "namespace", detail: copy.schema }, written(schema)), children });
  }

  const order = defaultSchema === null ? schemas : [defaultSchema, ...schemas.filter((schema) => schema !== defaultSchema)];
  for (const schema of order) {
    for (const item of objects.get(schema) ?? []) {
      const key = escapeDots(item.name);
      if (!namespace.has(key)) namespace.set(key, topLevel(schema, item));
    }
  }

  return Object.fromEntries(namespace);
}

/**
 * A sugestão de um nome do catálogo. `raw` é o nome como o catálogo o devolve (o rótulo) e `prefix`, o que vai antes dele no texto (o esquema, no nível de
 * cima); ficam na sugestão para a pessoa que já abriu as aspas receber a mesma coisa bem escrita (`namesSource`).
 */
export type NameCompletion = CatalogCompletion & { prefix: string };

/** A sugestão de um nome, com o que ela insere (`apply`) quando é outra coisa que o nome dela: o nome entre aspas, ou com o esquema na frente. */
function named(completion: Completion, apply: string, prefix = ""): NameCompletion {
  return { ...(apply === completion.label ? completion : { ...completion, apply }), raw: completion.label, prefix };
}

export const sameLevels = (a: readonly CachedLevel[], b: readonly CachedLevel[]) => a.length === b.length && a.every((level, index) => level.key === b[index].key && level.nodes === b[index].nodes);

/** O nome em que o cursor está, com o que vem antes dele, ponto a ponto: letras (com acento ou não), números, `_` e `$`. */
const nameBeforeCursor = /(?:[\p{L}\p{N}_$]+\.)*[\p{L}\p{N}_$]*/u;
/** A palavra que o `lang-sql` lê inteira: ele não começa um nome por `_` nem por número, e não aceita letra com acento nem `$`. */
const readWhole = (word: string) => /^(?:[a-z]\w*)?$/i.test(word);
const wordChars = /^[\p{L}\p{N}_$]*$/u;
/** Os nós do `lang-sql` em que um nome não começa: texto, comentário, a variável com `@` e o nome entre aspas, que ele já lê inteiro. */
const notAWord = new Set(["String", "LineComment", "BlockComment", "SpecialVar", "QuotedIdentifier"]);

/**
 * A resposta de `source` (a do `lang-sql`) para a palavra inteira do cursor. Ele divide a que não lê (`_prisma` é um sinal e `prisma`; `ação`, duas palavras), e a
 * sugestão entraria só no lugar do último pedaço: `__prisma_migrations`. Aí ele é perguntado no começo dela, onde diz o que vale depois do ponto ou sem ele.
 */
function forWholeWord(source: CompletionSource, context: CompletionContext, engine: Engine | undefined, blankLines: boolean): CompletionResult | null {
  // A fonte do `lang-sql` é síncrona.
  const result = source(context) as CompletionResult | null;
  const path = (context.matchBefore(nameBeforeCursor)?.text ?? "").split(".");
  const from = context.pos - path[path.length - 1].length;
  if (path.every(readWhole) && (result === null || result.from <= from)) return result;

  const node = syntaxTree(context.state).resolveInner(context.pos, -1);
  if ((notAWord.has(node.name) && node.from <= from) || (node.name === "Number" && !context.explicit)) return result;

  // O nome de antes do ponto que ele não lê (`_interno.`) vai entre aspas, num texto à parte. O texto é lido no SQL padrão, em que a aspa dupla é sempre de nome:
  // no do Oracle e no do MySQL do `lang-sql`, ela é de texto, e a resposta seria a lista inteira.
  const parents = path.slice(0, -1);
  if (!parents.every(readWhole)) {
    const doc = parents.map((parent) => `"${parent}".`).join("");
    const nested = source(new CompletionContext(EditorState.create({ doc, extensions: StandardSQL.extension }), doc.length, true)) as CompletionResult | null;
    return nested === null ? null : { ...nested, from, validFor: wordChars };
  }

  const whole = source(new CompletionContext(context.state, from, true)) as CompletionResult | null;
  if (whole === null) return null;
  // Os apelidos (`constant`) ele também divide: valem os que o leitor do projeto acha. Depois de um ponto, também o de um nome entre aspas, não há apelido.
  const afterDot = context.state.sliceDoc(Math.max(from - 1, 0), from) === ".";
  const analysis = afterDot ? null : analyzeAt(context.state.doc.toString(), context.pos, engine, blankLines);
  const aliases = new Set([analysis?.references ?? [], ...(analysis?.outerReferences ?? [])].flat().flatMap(({ aliasText }) => aliasText ?? []));
  return { ...whole, options: [...whole.options.filter((option) => option.type !== "constant"), ...[...aliases].map((label): Completion => ({ label, type: "constant" }))], validFor: wordChars };
}

export type SharedCompletionCache = {
  queryClient: QueryClient;
  connectionId: () => string | null;
  database: () => string | undefined;
};

/**
 * Os nomes da árvore, na hora de pedir a sugestão: lê o cache a cada pedido (o usuário abre nós da árvore enquanto escreve) e só refaz a
 * estrutura quando algum nível mudou. Quando `shared` é informado, a estrutura compilada é compartilhada entre todas as abas do mesmo banco
 * e descartada assim que a árvore da conexão sai do cache (Desconectar, Atualizar, bloqueio).
 */
export function namesSource(
  read: () => readonly CachedLevel[],
  dialect: SQLDialect,
  engine: Engine | undefined,
  readObjectNames?: () => ObjectNames | undefined,
  readSchemaCompletion?: () => SchemaCompletionMode,
  readBlankLines?: () => boolean,
  shared?: SharedCompletionCache,
): CompletionSource {
  let built: {
    levels: readonly CachedLevel[];
    objectNames: ObjectNames | undefined;
    plain: CompletionSource | null;
    qualified: CompletionSource | null;
  } | null = null;

  return (context) => {
    const levels = read();
    const objectNames = readObjectNames?.();
    const mode = readSchemaCompletion?.() ?? "auto";
    const qualify =
      mode === "always"
        ? true
        : mode === "never"
          ? false
          : statementUsesSchema(context.state.doc.toString(), context.pos, engine, readBlankLines?.() ?? false);

    let source: CompletionSource;
    const connectionId = shared?.connectionId() ?? null;
    if (shared !== undefined && connectionId !== null) {
      built = null;
      source = getSharedSchemaCompletion(
        shared.queryClient,
        connectionId,
        shared.database(),
        dialect,
        engine,
        levels,
        objectNames,
        qualify,
        (qualifyTopLevel) => completionNamespace(levels, engine, objectNames, qualifyTopLevel),
      );
    } else if (levels.length === 0 && objectNames === undefined) {
      built = null;
      source = schemaCompletionSource({ dialect, schema: completionNamespace(levels, engine, objectNames, qualify) });
    } else {
      if (built === null || built.objectNames !== objectNames || !sameLevels(built.levels, levels)) {
        built = { levels, objectNames, plain: null, qualified: null };
      }
      source = qualify
        ? (built.qualified ??= schemaCompletionSource({ dialect, schema: completionNamespace(levels, engine, objectNames, true) }))
        : (built.plain ??= schemaCompletionSource({ dialect, schema: completionNamespace(levels, engine, objectNames, false) }));
    }

    const result = forWholeWord(source, context, engine, readBlankLines?.() ?? false);
    const opening = result === null ? "" : context.state.sliceDoc(result.from, result.from + 1);
    if (result === null || nameClosings[opening] === undefined) return result;

    // A pessoa já abriu as aspas: a biblioteca troca o rótulo por `"` + nome + `"` sem dobrar a aspa de dentro (`a"b` viraria `"a"b"`, e um nome com `;`
    // sairia do nome) e deixa de lado o esquema do nível de cima. Cada sugestão volta a ser o nome como `quoteOpened` o escreve, com o esquema na frente quando ativo.
    return { ...result, options: result.options.map((option) => requoted(option, engine, opening)) };
  };
}

/** A sugestão de um nome que a pessoa já abriu com `opening`: o nome inteiro entre os delimitadores (`quoteOpened`). */
export function requoted(option: Completion, engine: Engine | undefined, opening: string): Completion {
  const { raw, prefix } = option as Partial<NameCompletion>;
  if (raw === undefined || prefix === undefined) return option;

  const label = quoteOpened(raw, engine, opening);
  return { ...option, label, apply: prefix === "" ? undefined : prefix + label };
}

type SqlCompletionOptions = {
  dialect: SQLDialect;
  engine: Engine | undefined;
  /** Os níveis da árvore da conexão da aba, lidos a cada pedido. */
  levels: () => readonly CachedLevel[];
  /** Índice de nomes do banco da aba (`objectNamesKey`), quando já carregado (permite sugerir tabelas mesmo com a barra lateral fechada). */
  objectNames?: () => ObjectNames | undefined;
  /** Preferência de qualificação do esquema no autocompletar (`auto`, `always` ou `never`). Padrão: `auto`. */
  schemaCompletion?: () => SchemaCompletionMode;
  /** Se a linha em branco separa os comandos (RN-SQL-018), usada no modo `auto` para isolar o comando do cursor. */
  blankLines?: () => boolean;
  /** Cache compartilhado entre abas do mesmo banco, descartado automaticamente quando a árvore da conexão sai do cache. */
  shared?: SharedCompletionCache;
  /** As colunas de `nome.` e a junção (RN-SQL-025), que buscam no banco o que a árvore ainda não trouxe (`sql-catalog-completion.ts`); sem isto, só o que a árvore já carregou. */
  catalog?: { sources: readonly CompletionSource[]; owns: (context: CompletionContext) => boolean };
  /**
   * As variáveis (seção 41, RN-CONFIG-004): as fontes dos nomes declarados e, onde o SQL não completa (dentro de uma declaração, depois do `@` de uma variável), a
   * pergunta que cala as palavras-chave e os nomes da árvore.
   */
  variables?: { sources: readonly CompletionSource[]; quietsSql: (state: EditorState, position: number) => boolean };
};

/** A fonte que se cala onde `quiet` diz que o SQL não completa. */
const unlessQuiet = (source: CompletionSource, quiet: (state: EditorState, position: number) => boolean): CompletionSource => (context) => (quiet(context.state, context.pos) ? null : source(context));

/** A fonte que se cala onde `owns` diz que outra fonte completa. */
const unlessOwned = (source: CompletionSource, owns: (context: CompletionContext) => boolean): CompletionSource => (context) => (owns(context) ? null : source(context));

/** A palavra em que o cursor está: letras (com acento ou não), números, `_` e `$`. Vazia logo depois de um ponto ou de um espaço. */
const wordBeforeCursor = /[\p{L}\p{N}_$]*/u;

/**
 * As palavras-chave do dialeto, menos depois de um ponto (E3). Depois de `tabela.`, `apelido.` ou `esquema.` só valem os nomes daquele objeto, e esses são da
 * fonte de nomes: a do `lang-sql` só se cala com o cursor encostado no ponto, e bastava uma letra (`pedidos.i`) para a lista misturar as colunas com `if`,
 * `ignore`, `identity`… e repetir `id`, que o dialeto do PostgreSQL também conta como palavra-chave. O ponto que conta é o que encosta na palavra em que o cursor
 * está: em `tabela.coluna f` a palavra seguinte volta a ter palavras-chave.
 */
function keywordsSource(dialect: SQLDialect): CompletionSource {
  const keywords = keywordCompletionSource(dialect);

  return (context) => {
    const start = context.matchBefore(wordBeforeCursor)?.from ?? context.pos;
    if (start > 0 && context.state.sliceDoc(start - 1, start) === ".") return null;

    // Ela só lê letra sem acento: em `ação` sobraria o `o`, que traria `object` para depois do `açã`.
    const result = keywords(context) as CompletionResult | null;
    return result !== null && result.from > start ? null : result;
  };
}

/**
 * Autocompletar ao digitar (RN-CONFIG-004): palavras-chave do banco da aba, os nomes que a árvore já carregou e, com `catalog`, as colunas de `nome.` e a junção
 * (RN-SQL-025). Nenhuma tecla muda
 * de significado: a lista abre sem nada escolhido (`selectOnOpen: false`), então Enter continua pulando linha e Tab, recuando, até a
 * pessoa descer com as setas até uma sugestão; Esc fecha a lista, e Ctrl+Espaço a abre. Sem ícones: o texto da sugestão (esquema, tabela, tipo
 * da coluna) já diz o que é, e o leitor de tela o lê.
 */
export function sqlCompletion({ dialect, engine, levels, objectNames, schemaCompletion, blankLines, shared, catalog, variables }: SqlCompletionOptions): Extension {
  // Onde a fonte das colunas completa `nome.`, a de nomes se cala: as colunas do cache saem de lá, com o tipo, e não duas vezes.
  const names = namesSource(levels, dialect, engine, objectNames, schemaCompletion, blankLines, shared);
  // Os nomes do catálogo se acham também pelo meio (RN-SQL-026); as palavras-chave, só pelo começo.
  const catalogNames = [catalog === undefined ? names : unlessOwned(names, catalog.owns), ...(catalog?.sources ?? [])].map(containingNames);
  const sql = [keywordsSource(dialect), ...catalogNames];

  return [
    autocompletion({
      // As palavras-chave do dialeto da aba (`lang-sql`, por baixo dos nomes: `boost` negativo; nenhuma depois de um ponto) e os nomes da árvore. Aceitar `select`
      // escreve em minúsculas; com a conversão para maiúsculas ligada, a palavra vira `SELECT` quando a pessoa digita o que vem depois (`sql-keyword-case.ts`).
      override: variables === undefined ? sql : [...sql.map((source) => unlessQuiet(source, variables.quietsSql)), ...variables.sources],
      selectOnOpen: false,
      // Só o que começa com o que foi digitado: a busca aproximada traria `var_pop` e `snapshot` para `apo`, e ruído demais para quem sabe o que escreve. O nome do
      // catálogo que só contém o digitado passa por aqui com o rótulo cortado no trecho (`containingNames`).
      filterStrict: true,
      icons: false,
      optionClass: (completion) => (completion.type === "keyword" || completion.type === "type" ? "cm-completion-keyword" : ""),
      // O espaço entre o nome e o que vem ao lado (o tipo da coluna, o esquema): a margem só separa o desenho, e o leitor de tela leria `idbigint`.
      addToOptions: [{ position: 79, render: (completion) => (completion.detail === undefined ? null : document.createTextNode(" ")) }],
    }),
    EditorState.phrases.of({ Completions: copy.listLabel }),
  ];
}
