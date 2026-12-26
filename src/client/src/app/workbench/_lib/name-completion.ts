import type { Completion, CompletionContext, CompletionResult, CompletionSource } from "@codemirror/autocomplete";

import { findMatch, fold, type MatchRange } from "./navigator-search";
import { nameClosings } from "./sql-statements";

/**
 * Achar o nome pelo meio (RN-SQL-026): `apont` sugere `tb_apontamento`. O filtro da biblioteca (`filterStrict`) só deixa passar o que COMEÇA com o digitado, e o
 * frouxo dela traria letras soltas (`apo` acharia `snapshot`). Aqui os nomes do catálogo que só contêm o digitado passam por ele com o rótulo cortado no trecho
 * que casou; as palavras-chave, os apelidos e o que já começa pelo digitado seguem como a fonte os deu.
 */

/** A sugestão de um nome do catálogo (tabela, visão, coluna ou esquema): `raw` é o nome como o banco o devolve, sem as aspas. Sem ele, só vale o começo. */
export type CatalogCompletion = Completion & { raw: string };

/** Como o digitado casa com o nome, na ordem em que a lista mostra os grupos. */
export type NameGroup = "equal" | "start" | "word" | "inside";

const letterOrNumber = /[\p{L}\p{N}]/u;
const isUpper = (char: string) => char !== char.toLowerCase();
const isLower = (char: string) => char !== char.toUpperCase();

/** Uma palavra do nome começa em `at`: depois de um sinal (`_`, espaço, hífen) ou numa maiúscula (`tbCliente`, `IDCliente`; em `TBCLIENTE`, nenhuma). */
function startsWord(name: string, at: number): boolean {
  if (!letterOrNumber.test(name[at - 1])) return true;
  return isUpper(name[at]) && (!isUpper(name[at - 1]) || (at + 1 < name.length && isLower(name[at + 1])));
}

/** O grupo do nome e o trecho que casou, ou `null`. `needle` já passou por `fold`. Com um caractere só, vale só o começo, para não encher a lista. */
export function matchName(name: string, needle: string): { group: NameGroup; range: MatchRange } | null {
  if (needle === "") return { group: "start", range: [0, 0] };

  const first = findMatch(name, needle);
  if (first === null) return null;
  if (first[0] === 0) return { group: first[1] === name.length ? "equal" : "start", range: first };
  if (needle.length === 1) return null;

  for (let range = first; ; ) {
    if (startsWord(name, range[0])) return { group: "word", range };

    const from = range[0] + 1;
    const next = findMatch(name.slice(from), needle);
    if (next === null) return { group: "inside", range: first };
    range = [from + next[0], from + next[1]];
  }
}

/**
 * O que cada grupo soma à nota da biblioteca, que vai de 0 (igual) a -300 (começa, com outra caixa): cada grupo fica inteiro abaixo do anterior, e dentro dele
 * vale a ordem de sempre. O `equal` é só o igual com outra caixa ou acento: fica logo abaixo do idêntico (0) e acima dos que só começam (-100).
 */
const groupBoost: Record<NameGroup, number> = { equal: -50, start: 0, word: -1000, inside: -2000 };

const startsWith = (text: string, start: string) => text.toLowerCase().startsWith(start.toLowerCase());

/** A fonte com os nomes do catálogo (`raw`) achados também pelo meio. A fonte só é perguntada quando a biblioteca já a perguntaria; a cada tecla, a lista que ela deu é filtrada de novo. */
export function containingNames(source: CompletionSource): CompletionSource {
  // A sugestão escolhida com a seta só continua escolhida se for o MESMO objeto na tecla seguinte: a última de cada nome é guardada e reaproveitada.
  const latest = new WeakMap<Completion, Completion>();

  function relabeled(option: Completion, label: string, group: NameGroup): Completion {
    const boost = (option.boost ?? 0) + groupBoost[group];
    const last = latest.get(option);
    if (last !== undefined && last.label === label && last.boost === boost) return last;

    const next = { ...option, label, displayLabel: option.label, sortText: option.label, apply: option.apply ?? option.label, boost };
    latest.set(option, next);
    return next;
  }

  function filtered(result: CompletionResult, context: CompletionContext): CompletionResult {
    const { validFor, ...rest } = result;
    // O que a biblioteca compara vai até `to`, que passa do cursor quando a tela fechou as aspas sozinha (`"apo|"`); a pessoa digitou só até o cursor.
    const pattern = context.state.sliceDoc(result.from, result.to ?? context.pos);
    const typed = context.state.sliceDoc(result.from, context.pos);
    const closing = nameClosings[typed[0]];
    const opening = closing === undefined ? "" : typed[0];
    // Com as aspas já fechadas pela pessoa o nome acabou: vale só o igual, como a biblioteca faz.
    const needle = opening !== "" && typed.length > 1 && typed.endsWith(closing) ? null : fold(typed.slice(opening.length));
    const ranges = new Map<Completion, MatchRange>();

    const options = result.options.flatMap((option): Completion[] => {
      const starts = startsWith(option.label, pattern);
      const { raw } = option as Partial<CatalogCompletion>;
      const match = raw === undefined || needle === null ? null : matchName(raw, needle);
      if (raw === undefined || match === null) return starts ? [option] : [];
      // Igual em outra caixa vem antes do que só começa pelo digitado; o idêntico já é o primeiro.
      const equal = match.group === "equal" && option.label === raw && option.label !== pattern;
      if (starts && !equal) return [option];

      // O rótulo começa no trecho que casou, porque é o começo que a biblioteca confere; o espaço do fim, que não se vê, não o deixa valer como igual.
      const tail = opening + raw.slice(match.range[0]);
      const found = relabeled(option, equal ? pattern : `${startsWith(tail, pattern) ? tail : pattern} `, match.group);
      const at = option.label.indexOf(raw);
      if (at >= 0) ranges.set(found, [at + match.range[0], at + match.range[1]]);
      return [found];
    });

    return {
      ...rest,
      options,
      getMatch: (option) => ranges.get(option) ?? [],
      ...(validFor === undefined
        ? {}
        : {
            update: (_current: CompletionResult, from: number, to: number, now: CompletionContext) => {
              const text = now.state.sliceDoc(from, to);
              const valid = typeof validFor === "function" ? validFor(text, from, to, now.state) : validFor.test(text);
              return valid ? filtered({ ...result, from, ...(result.to === undefined ? {} : { to }) }, now) : null;
            },
          }),
    };
  }

  return (context) => {
    const result = source(context);
    if (result instanceof Promise) return result.then((late) => (late === null ? null : filtered(late, context)));
    return result === null ? null : filtered(result, context);
  };
}
