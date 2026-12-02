import type { Completion, CompletionContext, CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import type { EditorState, Text } from "@codemirror/state";

import type { Engine } from "@/components/ui/engine-tag";

import { visitCode } from "./sql-statements";
import type { Node } from "./variables/ast";
import { allowedBefore } from "./variables/at-names";
import { closedNames, namespaceMembers } from "./variables/catalog";
import { methodNames } from "./variables/functions";
import { membersAt } from "./variables/named-types";
import { readScript, type ModelItem, type ScriptModel } from "./variables/script";
import { analysisMaxChars } from "./variables-analysis";
import { variablesEditorCopy as copy } from "./variables-editor.copy";
import type { VariableEntry, VariableFieldInfo } from "./variables-extension";

/*
 * O autocompletar das variáveis (RN-CONFIG-004 e RN-VAR-025). Depois de um `@` no SQL completa os nomes declarados acima do cursor; dentro das declarações, os nomes
 * declarados, os da lista fechada (`Math.`, `random.`, `date.`, `Date.now`, `Number`, `String`) e, depois de um `.`, os métodos da espécie do valor quando ela se
 * sabe. Nunca consulta o banco. Lê o script de novo a cada pedido (uma vez por versão do texto): o nome que a pessoa acabou de declarar tem de aparecer, e a leitura
 * em segundo plano do editor ainda pode não ter rodado.
 */

/** Acima disto o autocompletar não lê o script para as variáveis: cada pedido leria o texto inteiro. */
const completionMaxChars = Math.min(analysisMaxChars, 200_000);

export type VariablesCompletionOptions = {
  engine: () => Engine | undefined;
  blankLines: () => boolean;
  /** Os valores da aba (o tipo de cada variável que já foi avaliada), ou nulo sem armazém. */
  values: () => ReadonlyMap<string, VariableEntry> | null;
};

/** A espécie do valor de um tipo escrito como o painel o escreve (`number`, `string[]`, `Date (dia)`, `number | null`), ou nula quando não se sabe. */
export function kindOfType(type: string | null): "number" | "string" | "list" | "date" | null {
  if (type === null) return null;
  const base = type.replace(/\s*\|\s*null\s*$/, "").trim();
  if (base.endsWith("[]")) return "list";
  if (base === "number" || base === "string") return base;
  if (base.startsWith("Date")) return "date";
  return null;
}

/** Quando o cursor está dentro do valor de uma declaração: o que há antes dele na declaração, depois do `=`. Nulo no nome, na anotação, dentro de um texto ou de um comentário. */
export function valueBefore(declarationText: string): string | null {
  let index = 0;
  let equals = -1;
  let quote: string | null = null;
  let comment: "line" | "block" | null = null;
  const length = declarationText.length;

  // Antes do `=`: o `let`, o nome e a anotação. Tudo isso é nome e tipo, e nada se completa ali.
  for (; index < length; index++) {
    const character = declarationText[index];
    if (comment === "line") {
      if (character === "\n") comment = null;
    } else if (comment === "block") {
      if (character === "*" && declarationText[index + 1] === "/") {
        comment = null;
        index++;
      }
    } else if ((character === "/" && declarationText[index + 1] === "/") || (character === "-" && declarationText[index + 1] === "-")) comment = "line";
    else if (character === "/" && declarationText[index + 1] === "*") comment = "block";
    else if (character === "=") {
      equals = index;
      break;
    }
  }
  if (equals < 0) return null;

  // Depois do `=`: dentro de um texto (`'`, `"`, crase) ou de um comentário não se completa nada.
  comment = null;
  for (index = equals + 1; index < length; index++) {
    const character = declarationText[index];
    if (quote !== null) {
      if (character === "\\") index++;
      else if (character === quote) quote = null;
      else if (character === "\n" && quote !== "`") quote = null;
    } else if (comment === "line") {
      if (character === "\n") comment = null;
    } else if (comment === "block") {
      if (character === "*" && declarationText[index + 1] === "/") {
        comment = null;
        index++;
      }
    } else if ((character === "/" && declarationText[index + 1] === "/") || (character === "-" && declarationText[index + 1] === "-")) comment = "line";
    else if (character === "/" && declarationText[index + 1] === "*") comment = "block";
    else if (character === "'" || character === '"' || character === "`") quote = character;
  }
  return quote === null && comment === null ? declarationText.slice(equals + 1) : null;
}

/** O nome (a palavra) antes do cursor e, antes dele, o nome com o ponto que o abre: `Math.ma` → `{ owner: "Math", partial: "ma" }`. */
export function memberContext(valueText: string): { owner: string | null; partial: string } {
  const match = /(?:([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*\.\s*)?([\p{ID_Continue}$]*)$/u.exec(valueText);
  return match === null ? { owner: null, partial: "" } : { owner: match[1] ?? null, partial: match[2] };
}

function itemAtPosition(model: ScriptModel, position: number): ModelItem | null {
  for (const item of model.items) if (item.start <= position && position <= item.end) return item;
  return null;
}

/** O script lido uma vez por versão do texto: o pedido seguinte, na mesma versão, reaproveita. */
function createModelCache() {
  let held: { doc: Text; engine: Engine | undefined; blankLines: boolean; model: ScriptModel | null } | null = null;

  return (state: EditorState, engine: Engine | undefined, blankLines: boolean): ScriptModel | null => {
    if (held !== null && held.doc === state.doc && held.engine === engine && held.blankLines === blankLines) return held.model;

    let model: ScriptModel | null = null;
    if (state.doc.length <= completionMaxChars) {
      const text = state.doc.toString();
      // Sem `let`, `const` nem `@` não há variável a completar: o texto comum de SQL nem passa pelo leitor.
      if (/\b(?:let|const)\b|@/.test(text)) {
        try {
          model = readScript(text, engine, { blankLines });
        } catch {
          model = null;
        }
      }
    }
    held = { doc: state.doc, engine, blankLines, model };
    return model;
  };
}

const variable = (name: string, detail: string): Completion => ({ label: name, type: "variable", detail });

const word = /^[\p{ID_Continue}$]*$/u;

/** O caminho de campos (com índices `[0]` opcionais) antes do cursor num valor: `c[0].endereco.ci` → root + chain + partial; nulo sem ponto. */
const valueChain = /([\p{ID_Start}_$][\p{ID_Continue}$]*)(?:\[\s*\d+\s*\])*((?:\.[\p{ID_Start}_$][\p{ID_Continue}$]*(?:\[\s*\d+\s*\])*)*)\.([\p{ID_Continue}$]*)$/u;

/** O mesmo depois do `@` no SQL, colado ao nome como a troca o lê (RN-VAR-016): `@c.endereco.ci` ou `@integration[0].id`. */
const atChain = /@([\p{ID_Start}_$][\p{ID_Continue}$]*)(?:\[\s*\d+\s*\])*((?:\.[\p{ID_Continue}$]*(?:\[\s*\d+\s*\])*)+)$/u;

const stripIndex = (segment: string) => segment.replace(/\[\s*\d+\s*\]/g, "");

export type VariablesCompletion = {
  /** As fontes que entram na lista do autocompletar. */
  sources: CompletionSource[];
  /** Se o cursor está onde o SQL não completa: dentro de uma declaração, ou logo depois do `@` de uma variável. As palavras-chave e os nomes da árvore se calam ali. */
  quietsSql: (state: EditorState, position: number) => boolean;
};

function inferredDetailOf(node: Node): string {
  switch (node.t) {
    case "number":
      return "number";
    case "string":
    case "template":
      return "string";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "newDate":
      return "Date";
    case "list":
      return "list";
    case "object":
      return "objeto";
    case "query":
      return "sql";
    default:
      return copy.completion.variable;
  }
}

/**
 * Extrai colunas/aliases de alto nível de um `SELECT ... FROM` simples em variáveis de consulta
 * (`let row = (SELECT id, nome AS label FROM ...)`), permitindo sugerir campos antes mesmo da primeira execução.
 */
function extractSelectColumns(sqlText: string): string[] {
  const cleaned = sqlText
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim();
  const selectMatch = /^select\b/i.exec(cleaned);
  if (selectMatch === null) return [];

  let i = selectMatch[0].length;
  let depth = 0;
  let quote: string | null = null;
  let fromIndex = -1;

  for (; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (quote !== null) {
      if (ch === quote) {
        if (cleaned[i + 1] === quote) i++;
        else quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === "(") {
      depth++;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0 && /\bfrom\b/i.test(cleaned.slice(i, i + 6)) && (i === 0 || !/[\w$]/.test(cleaned[i - 1])) && !/[\w$]/.test(cleaned[i + 4] ?? "")) {
      fromIndex = i;
      break;
    }
  }

  let listText = (fromIndex < 0 ? cleaned.slice(selectMatch[0].length) : cleaned.slice(selectMatch[0].length, fromIndex)).trim();
  listText = listText.replace(/^(?:distinct|all)\b\s*/i, "");
  listText = listText.replace(/^(?:first|top)\s+\d+\s+/i, "");
  if (listText === "") return [];

  // Divide pelos `,` no nível 0 (fora de parênteses e aspas).
  const parts: string[] = [];
  let start = 0;
  depth = 0;
  quote = null;
  for (let p = 0; p < listText.length; p++) {
    const ch = listText[p];
    if (quote !== null) {
      if (ch === quote) {
        if (listText[p + 1] === quote) p++;
        else quote = null;
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      depth = Math.max(0, depth - 1);
    } else if (ch === "," && depth === 0) {
      parts.push(listText.slice(start, p).trim());
      start = p + 1;
    }
  }
  parts.push(listText.slice(start).trim());

  const seen = new Set<string>();
  const columns: string[] = [];
  for (const part of parts) {
    if (part === "" || part === "*" || /\.\*$/.test(part)) continue;
    const asMatch = /\bas\s+(?:"([^"]+)"|([\p{ID_Start}_$][\p{ID_Continue}$]*))\s*$/iu.exec(part);
    const trailingAlias =
      asMatch === null
        ? /\s+(?:"([^"]+)"|([\p{ID_Start}_$][\p{ID_Continue}$]*))\s*$/u.exec(part)
        : null;
    const simpleCol =
      asMatch === null && trailingAlias === null
        ? /(?:^|\.)(?:"([^"]+)"|([\p{ID_Start}_$][\p{ID_Continue}$]*))\s*$/u.exec(part)
        : null;

    const name = asMatch?.[1] ?? asMatch?.[2] ?? trailingAlias?.[1] ?? trailingAlias?.[2] ?? simpleCol?.[1] ?? simpleCol?.[2];
    if (name && !seen.has(name)) {
      seen.add(name);
      columns.push(name);
    }
  }
  return columns;
}

function fieldsFromRuntime(fields: ReadonlyMap<string, VariableFieldInfo> | undefined, path: readonly string[]): Completion[] | null {
  let current = fields;
  for (const segment of path) {
    const next = current?.get(segment);
    if (next === undefined) return null;
    current = next.fields;
  }
  if (current === undefined || current.size === 0) return null;
  return [...current.values()].map((field): Completion => ({ label: field.name, type: "property", detail: field.type }));
}

function latestAssignedNode(model: ScriptModel, name: string, beforeItemIndex: number): Node | null {
  for (let i = Math.min(beforeItemIndex - 1, model.items.length - 1); i >= 0; i--) {
    const parsed = model.items[i].parsed;
    if (parsed === null || parsed.name !== name) continue;
    if (parsed.value !== null) return parsed.value;
  }
  return null;
}

export function variablesCompletion(options: VariablesCompletionOptions): VariablesCompletion {
  const modelOf = createModelCache();
  const read = (state: EditorState) => modelOf(state, options.engine(), options.blankLines());

  /** O tipo que se mostra de uma variável: o do armazém (o que foi avaliado), ou a anotação. */
  const typeOf = (model: ScriptModel, name: string): string | null => options.values()?.get(name)?.type ?? model.declarations.get(name)?.annotation?.text ?? null;

  const declaredAbove = (model: ScriptModel, item: ModelItem) => [...model.declarations.values()].filter((declaration) => declaration.itemIndex < item.index);

  function fieldsFromNode(model: ScriptModel, node: Node, beforeItemIndex: number, path: readonly string[], seen: Set<string>): Completion[] | null {
    if (node.t === "object") {
      if (path.length === 0) {
        const byKey = new Map<string, Node>();
        for (const pair of node.pairs) byKey.set(pair.key, pair.value);
        if (byKey.size === 0) return null;
        return [...byKey.entries()].map(([key, value]): Completion => ({ label: key, type: "property", detail: inferredDetailOf(value) }));
      }
      let matched: Node | null = null;
      for (const pair of node.pairs) if (pair.key === path[0]) matched = pair.value;
      return matched === null ? null : fieldsFromNode(model, matched, beforeItemIndex, path.slice(1), seen);
    }

    if (node.t === "list") {
      for (const entry of node.items) {
        if (entry.spread) continue;
        const fromItem = fieldsFromNode(model, entry.node, beforeItemIndex, path, seen);
        if (fromItem !== null) return fromItem;
      }
      return null;
    }

    if (node.t === "index") {
      return fieldsFromNode(model, node.object, beforeItemIndex, path, seen);
    }

    if (node.t === "name") {
      return resolveFields(model, beforeItemIndex, node.name, path, seen);
    }

    if (node.t === "member") {
      const chain: string[] = [node.name];
      let root: Node = node.object;
      while (root.t === "member") {
        chain.unshift(root.name);
        root = root.object;
      }
      return fieldsFromNode(model, root, beforeItemIndex, [...chain, ...path], seen);
    }

    if (node.t === "query" && path.length === 0) {
      const cols = extractSelectColumns(node.sql);
      return cols.length === 0 ? null : cols.map((col): Completion => ({ label: col, type: "property", detail: copy.completion.variable }));
    }

    return null;
  }

  function resolveFields(model: ScriptModel, beforeItemIndex: number, name: string, path: readonly string[], seen: Set<string>): Completion[] | null {
    const key = `${name}:${path.join(".")}`;
    if (seen.has(key)) return null;
    seen.add(key);

    const declaration = model.declarations.get(name);
    if (declaration === undefined || declaration.itemIndex >= beforeItemIndex) return null;

    // 1. Tipo anotado (`interface`, `type`, lista de objetos `Integration[]` ou objeto inline).
    if (declaration.annotation !== null) {
      const targetAnnotation = declaration.annotation.list ? { ...declaration.annotation, list: false } : declaration.annotation;
      const members = membersAt(model, targetAnnotation, path);
      if (members !== null && members.length > 0) {
        return members.map((member): Completion => ({ label: member.name, type: "property", detail: member.type.text }));
      }
    }

    // 2. Objeto literal / alias / projeção / SELECT estático na declaração ou reatribuição acima.
    const assigned = latestAssignedNode(model, name, beforeItemIndex);
    if (assigned !== null) {
      const fromAst = fieldsFromNode(model, assigned, beforeItemIndex, path, seen);
      if (fromAst !== null) return fromAst;
    }

    // 3. Campos reais avaliados em tempo de execução (ex.: resultado de consulta ou struct já executada).
    return fieldsFromRuntime(options.values()?.get(name)?.fields, path);
  }

  /**
   * RN-VAR-025 e 040: os campos da struct/objeto declarada acima no fim do caminho (`@productionPlans.`,
   * `c.endereco.`), resolvidos pela anotação, pelo literal de objeto no script ou pelo valor já avaliado.
   */
  function fieldOptions(model: ScriptModel, item: ModelItem, name: string, path: readonly string[]): Completion[] | null {
    return resolveFields(model, item.index, name, path, new Set<string>());
  }

  /** O `@nome` no SQL: os nomes declarados acima do comando. */
  function afterAt(context: CompletionContext, model: ScriptModel, item: ModelItem): CompletionResult | null {
    const match = context.matchBefore(/@[\p{ID_Continue}$]*(?:\[\s*\d+\s*\])*(?:\.[\p{ID_Continue}$]*(?:\[\s*\d+\s*\])*)*/u);
    if (match === null || item.atScan === null || item.atScan.inBody) return null;

    // O `@` tem de ser SQL de verdade: dentro de um texto, de um comentário ou de um nome entre aspas ele não é variável.
    let isCode = false;
    visitCode(item.text, options.engine(), (position, code) => {
      if (code === 64 && item.start + position === match.from) isCode = true;
    });
    // E o caractere de antes tem de deixar o `@` ser variável: no PostgreSQL o `<@x` é o operador `<@` (RN-VAR-015), e ali não há nome a completar.
    if (!isCode || !allowedBefore(item.text, match.from - item.start, options.engine())) return null;

    // `@c.`, `@c.endereco.`, `@integration.` e `@integration[0].`: os campos do tipo ou da lista de objetos (RN-VAR-040).
    const rawParts = match.text.slice(1).split(".");
    const name = stripIndex(rawParts[0]);
    const path = rawParts.slice(1);
    if (path.length > 0) {
      const partial = path.pop() ?? "";
      const fields = fieldOptions(model, item, name, path.map(stripIndex));
      return fields === null ? null : { from: match.to - partial.length, options: fields, validFor: word };
    }

    const options_ = declaredAbove(model, item).map((declaration) => variable(declaration.name, typeOf(model, declaration.name) ?? copy.completion.variable));
    return options_.length === 0 ? null : { from: match.from + 1, options: options_, validFor: /^[\p{ID_Continue}$]*$/u };
  }

  /** Dentro do valor de uma declaração: os nomes, a lista fechada e os membros. */
  function insideValue(context: CompletionContext, model: ScriptModel, item: ModelItem): CompletionResult | null {
    const valueText = valueBefore(context.state.sliceDoc(item.start, context.pos));
    if (valueText === null) return null;

    const { owner, partial } = memberContext(valueText);
    const from = context.pos - partial.length;

    // `c.`, `c.endereco.` e `integration[0].`: os campos do tipo ou objeto.
    const chain = valueChain.exec(valueText);
    const fields =
      chain === null
        ? null
        : fieldOptions(model, item, chain[1], chain[2] === "" ? [] : chain[2].slice(1).split(".").map(stripIndex));
    if (fields !== null) return { from, options: fields, validFor: word };

    if (owner !== null) {
      const members = namespaceMembers.get(owner);
      if (members !== undefined) {
        const completions: Completion[] = [
          ...[...members.functions].map((name): Completion => ({ label: name, type: "function", detail: copy.completion.function })),
          ...[...members.constants].map((name): Completion => ({ label: name, type: "constant", detail: copy.completion.constant })),
        ];
        return { from, options: completions, validFor: /^[\p{ID_Continue}$]*$/u };
      }

      const declaration = model.declarations.get(owner);
      const kind = declaration !== undefined && declaration.itemIndex < item.index ? kindOfType(typeOf(model, owner)) : null;
      const methods = kind === null ? undefined : methodNames.get(kind);
      return methods === undefined ? null : { from, options: methods.map((name): Completion => ({ label: name, type: "method", detail: copy.completion.method })), validFor: /^[\p{ID_Continue}$]*$/u };
    }

    // Sem ponto: só com uma palavra começada (ou pedido com Ctrl+Espaço), e que não começa por número.
    if ((partial === "" && !context.explicit) || /^\p{Nd}/u.test(partial)) return null;
    const names = declaredAbove(model, item).map((declaration) => variable(declaration.name, typeOf(model, declaration.name) ?? copy.completion.variable));
    const closed = [...closedNames].map((name): Completion => ({ label: name, type: "namespace", detail: copy.completion.namespace }));
    return { from, options: [...names, ...closed], validFor: /^[\p{ID_Continue}$]*$/u };
  }

  const source: CompletionSource = (context) => {
    const model = read(context.state);
    if (model === null) return null;

    const item = itemAtPosition(model, context.pos);
    if (item === null) return null;
    return item.kind === "statement" ? afterAt(context, model, item) : insideValue(context, model, item);
  };

  const quietsSql = (state: EditorState, position: number): boolean => {
    const model = read(state);
    if (model === null) return false;

    const item = itemAtPosition(model, position);
    if (item === null) return false;
    if (item.kind !== "statement") return true;

    // Depois de `@c.`, `@integration.` ou `@integration[0].`, com campos a propor: o que vem é campo da variável, e não coluna (RN-VAR-040).
    const chain = atChain.exec(state.sliceDoc(Math.max(0, position - 400), position));
    if (
      chain !== null &&
      item.atScan?.inBody !== true &&
      allowedBefore(item.text, position - chain[0].length - item.start, options.engine()) &&
      fieldOptions(model, item, chain[1], chain[2].slice(1).split(".").slice(0, -1).map(stripIndex)) !== null
    )
      return true;

    // Depois do `@`, com variáveis declaradas: o nome é de uma variável (sem variáveis, `@coluna` é o valor absoluto do PostgreSQL, e as colunas continuam a completar).
    const start = position - (/[\p{ID_Continue}$]*$/u.exec(state.sliceDoc(Math.max(0, position - 80), position))?.[0].length ?? 0);
    return model.declaredNames.size > 0 && start > 0 && state.sliceDoc(start - 1, start) === "@" && item.atScan?.inBody !== true && allowedBefore(item.text, start - 1 - item.start, options.engine());
  };

  return { sources: [source], quietsSql };
}
