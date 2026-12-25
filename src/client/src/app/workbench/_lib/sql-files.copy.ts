import { pickCopy, type Localized } from "@/lib/i18n";

import { sqlFilesCopyEn } from "./sql-files.copy.en";
import { sqlFilesCopyEs } from "./sql-files.copy.es";

/** Os textos de abrir e salvar arquivos .sql (RN-ARQUIVO-001 a 006). O limite de 1 MB é o do texto de uma aba (`maxSavedSqlBytes`). */
const pt = {
  open: {
    /** O botão e o item do menu na seção "Scripts". */
    action: "Abrir arquivo .sql…",
    /** A linha da lista de atalhos do Início. */
    home: "Abrir arquivo .sql",
    tooLarge: (name: string) => `${name} não foi aberto: o arquivo passa do limite de 1 MB.`,
    notText: (name: string) => `${name} não foi aberto: não é um arquivo de texto.`,
    unreadable: (name: string, reason: string) => `${name} não foi aberto: ${reason}.`,
    failed: "Não foi possível abrir o arquivo. Tente de novo.",
  },
  save: {
    /** O botão da barra do editor. */
    action: "Salvar em arquivo…",
    saved: (name: string) => `Arquivo ${name} salvo.`,
    failed: (reason: string) => `O arquivo não foi salvo: ${reason}. O texto continua na aba.`,
    /** O motivo, quando nem o sistema diz qual foi. */
    unknownReason: "erro ao gravar",
  },
} as const;

export type SqlFilesCopy = Localized<typeof pt>;
export const sqlFilesCopy = pickCopy({ "pt-BR": pt, en: sqlFilesCopyEn, es: sqlFilesCopyEs });
