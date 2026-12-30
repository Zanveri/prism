import { describe, expect, it } from "vitest";

import { defaultFindOptions, findMatches, textMatcher, type FindOptions } from "./sql-editor-vscode";

const withOptions = (over: Partial<FindOptions>): FindOptions => ({ ...defaultFindOptions, ...over });

/** O texto, a busca, as opções e se casa. A mesma entrada vai ao `textMatcher` e ao `findMatches`, que têm de concordar (RN-GRADE-028: as opções são as da busca do editor). */
const cases: readonly (readonly [why: string, text: string, query: string, options: Partial<FindOptions>, found: boolean])[] = [
  ["sem diferenciar maiúsculas", "Ana Maria", "ANA", {}, true],
  ["diferenciando, a caixa conta", "Ana Maria", "ANA", { matchCase: true }, false],
  ["diferenciando, a caixa igual casa no meio", "Ana Maria", "Mar", { matchCase: true }, true],
  ["o acento conta mesmo sem diferenciar maiúsculas", "São Paulo", "sao", {}, false],
  ["a letra acentuada muda de caixa", "SÃO PAULO", "são", {}, true],
  ["os símbolos da expressão regular são texto sem a opção", "a.c", "a.c", {}, true],
  ["o ponto não é curinga sem a opção", "abc", "a.c", {}, false],
  ["o texto do campo com barra invertida", "C:\\dados", "\\d", {}, true],
  ["espaço no texto procurado", "Ana Maria", "a m", {}, true],
  ["célula vazia", "", "a", {}, false],

  ["palavra inteira", "um item só", "item", { wholeWord: true }, true],
  ["palavra inteira não casa no meio de outra", "itens", "ite", { wholeWord: true }, false],
  ["o acento faz parte da palavra", "ação", "a", { wholeWord: true }, false],
  ["o acento do fim também", "maçã", "maç", { wholeWord: true }, false],
  ["a palavra acentuada inteira", "a ação foi", "AÇÃO", { wholeWord: true }, true],
  ["o sublinhado faz parte da palavra", "item_id", "item", { wholeWord: true }, false],
  ["a que falha não esconde a inteira que vem depois", "item_id, item", "item", { wholeWord: true }, true],
  ["palavra inteira com a caixa", "Item item", "ITEM", { wholeWord: true, matchCase: true }, false],
  ["a pontuação não tem vizinho de palavra", "a,b", ",", { wholeWord: true }, true],
  ["palavra inteira junto de um par substituto", "😀item😀", "item", { wholeWord: true }, true],

  ["expressão regular", "pedido 1234", "\\d{4}$", { regex: true }, true],
  ["expressão regular que não casa", "pedido 123", "\\d{4}$", { regex: true }, false],
  ["expressão regular sem a caixa", "ABC", "b", { regex: true }, true],
  ["expressão regular com a caixa", "ABC", "b", { regex: true, matchCase: true }, false],
  ["expressão regular com palavra inteira", "col_a col_a_old", "col_[a-z]", { regex: true, wholeWord: true }, true],
  ["expressão regular com palavra inteira, sem nenhuma", "col_a_old", "col_[a-z]", { regex: true, wholeWord: true }, false],
  ["só ocorrências vazias não casam", "abc", "^|(?=b)|$", { regex: true }, false],
  ["a vazia no começo não esconde a que vem depois", "bbbaa", "a*", { regex: true }, true],
  ["a vazia numa célula vazia", "", "^$", { regex: true }, false],
  ["a vazia passa por um par substituto", "😀😀a", "a*", { regex: true }, true],
  ["a ocorrência vazia no fim do texto", "abc", "x*$", { regex: true }, false],

  ["sem texto procurado", "abc", "", {}, false],
  ["sem texto procurado, com expressão regular", "abc", "", { regex: true }, false],
];

describe("textMatcher (a célula casa? RN-GRADE-028)", () => {
  it.each(cases)("%s", (_why, text, query, over, found) => {
    const options = withOptions(over);

    expect(textMatcher(query, options)!(text)).toBe(found);
    expect(findMatches(text, query, options).matches.length > 0).toBe(found);
  });

  it("a expressão inválida é nula, e o mesmo texto sem a opção é procurado como está", () => {
    for (const query of ["[aberto", "(", "a{2,1}", "*"]) {
      expect(textMatcher(query, withOptions({ regex: true }))).toBeNull();
      expect(textMatcher(query, withOptions({ regex: true, wholeWord: true }))).toBeNull();
      expect(textMatcher(query)!(`antes ${query} depois`)).toBe(true);
    }
  });

  it("não guarda estado: a mesma função, em textos seguidos, responde o que responderia sozinha", () => {
    const texts = ["item", "xx item", "item", "", "xxxxxxxx", "item", "item_id", "item item"];
    for (const over of [{}, { matchCase: true }, { wholeWord: true }, { regex: true }, { regex: true, wholeWord: true }]) {
      const options = withOptions(over);
      const matches = textMatcher("item", options)!;

      expect(texts.map(matches)).toEqual(texts.map((text) => textMatcher("item", options)!(text)));
      expect([matches("item"), matches("item"), matches("item")]).toEqual([true, true, true]);
    }
  });

  it("sem opções, valem as de quem abre a busca: sem maiúsculas, sem palavra inteira e sem expressão", () => {
    expect(textMatcher("A.C")!("xa.cx")).toBe(true);
    expect(textMatcher("A.C")!("abc")).toBe(false);
  });
});
