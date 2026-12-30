import { pickCopy, type Localized } from "@/lib/i18n";

import { recordViewCopyEn } from "./record-view.copy.en";
import { recordViewCopyEs } from "./record-view.copy.es";

/** Os textos da visão de registro (RN-GRADE-031) e de quem a abre: o botão da barra do resultado e o item do menu da grade. */
const pt = {
  button: "Registro",
  buttonTitle: "Ver uma linha por vez, na vertical (F8)",
  menu: "Ver como registro",
  menuBack: "Voltar à grade",
  shortcut: "F8",

  // O nome da tabela para o leitor de tela, e o cabeçalho da coluna dos nomes, com mais de uma linha lado a lado.
  label: "Registro do resultado",
  field: "Campo",
  // O número é o da linha no resultado; o total, o das linhas carregadas.
  position: (row: number, total: number) => `Linha ${row.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")}`,
  row: (row: number) => `Linha ${row.toLocaleString("pt-BR")}`,
  newRow: "Linha nova",
  previous: "Linha anterior",
  next: "Próxima linha",
  back: "Voltar à grade",
  firstOf: (shown: number, total: number) => `Mostrando as ${shown.toLocaleString("pt-BR")} primeiras de ${total.toLocaleString("pt-BR")} linhas escolhidas.`,
  empty: "Nenhuma linha.",
} as const;

export type RecordViewCopy = Localized<typeof pt>;
export const recordViewCopy = pickCopy({ "pt-BR": pt, en: recordViewCopyEn, es: recordViewCopyEs });
