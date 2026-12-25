import { commandNoticeCopyEn } from "./command-notice.copy.en";
import { commandNoticeCopyEs } from "./command-notice.copy.es";
import { defaultLocale, pickCopy, type Locale, type Localized } from "./locale";

/**
 * Os textos do aviso do sistema (`command-notice.ts`). Ele aparece também na tela de bloqueio: aqui não entra SQL, mensagem do banco nem dado. As contas
 * chegam já escritas no idioma (`toLocaleString`).
 */
const pt = {
  done: "Comando concluído",
  error: "Comando com erro",
  rows: (count: number, text: string) => (count === 1 ? "1 linha" : `${text} linhas`),
  firstRows: (count: number, text: string) => (count === 1 ? "primeira linha" : `primeiras ${text} linhas`),
} as const;

export type CommandNoticeCopy = Localized<typeof pt>;

/** Os textos no idioma desta abertura do app (`main.ts`); sem idioma, os do português. */
export function commandNoticeCopy(locale: Locale = defaultLocale): CommandNoticeCopy {
  return pickCopy(locale, { "pt-BR": pt, en: commandNoticeCopyEn, es: commandNoticeCopyEs });
}
