import { pickCopy, type Localized } from "@/lib/i18n";
import { formatCount } from "@/lib/utils/format";

import { gridFindCopyEn } from "./grid-find.copy.en";
import { gridFindCopyEs } from "./grid-find.copy.es";

/** Os textos da barra de localizar da grade (RN-GRADE-028 e 029) e do "Localizar…" do menu dela (RN-GRADE-004). */
const pt = {
  menu: "Localizar…",
  menuShortcut: "Ctrl+F",
  menuShortcutMac: "Cmd+F",

  label: "Localizar na grade",
  field: "Localizar",
  // As opções são as da busca do editor, com os mesmos nomes e as mesmas teclas.
  matchCase: "Diferenciar maiúsculas e minúsculas (Alt+C)",
  wholeWord: "Coincidir palavra inteira (Alt+W)",
  regex: "Usar expressão regular (Alt+R)",
  previous: "Ocorrência anterior (Shift+Enter ou Shift+F3)",
  next: "Próxima ocorrência (Enter ou F3)",
  close: "Fechar (Esc)",

  inSelection: "Só na seleção",
  inSelectionHint: "Procura só nas células que estão escolhidas ao ligar.",
  inSelectionBlocked: "Escolha mais de uma célula para procurar só nelas.",
  onlyMatching: "Só as linhas que casam",
  onlyMatchingHint: (shortcut: string) => `Oculta as linhas sem nenhuma célula achada (${shortcut}).`,
  onlyMatchingShortcut: "Ctrl+Enter",
  onlyMatchingShortcutMac: "Cmd+Enter",

  invalidRegex: "Expressão inválida",
  searching: "Procurando…",
  noResults: "Nenhum resultado",
  // Sem a célula ativa entre as achadas, só quantas são.
  results: (total: number) => formatCount(total, "resultado", "resultados"),
  place: (current: number, total: number) => `${current.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")}`,
  // Com mais linhas a carregar: onde a busca procurou, logo depois da contagem ("3 de 27 nas 200 linhas carregadas").
  loadedOnly: (rows: number) => (rows === 1 ? "na linha carregada" : `nas ${formatCount(rows, "linha carregada", "linhas carregadas")}`),
  // Com linhas ocultas: quantas estão à vista.
  rows: (shown: number, of: number) => `${shown.toLocaleString("pt-BR")} de ${formatCount(of, "linha", "linhas")}`,
};

export type GridFindCopy = Localized<typeof pt>;
export const gridFindCopy = pickCopy({ "pt-BR": pt, en: gridFindCopyEn, es: gridFindCopyEs });
