import { pickCopy, type Localized } from "@/lib/i18n";

import { routineTabCopyEn } from "./routine-tab.copy.en";
import { routineTabCopyEs } from "./routine-tab.copy.es";

/** Os textos da aba de uma rotina (RN-ROTINA-005 a 007). O nome do tipo (procedimento, função, package) é o do navegador, e os do esquema são os da aba dele. */
const pt = {
  location: (connection: string, database: string, schema: string) => `${connection} / ${database} / ${schema}`,
  actionsLabel: "Ações da rotina",
  copyCode: "Copiar código",
  copied: "Código copiado.",
  copyFailed: "Não foi possível copiar o código.",
  openInQuery: "Abrir numa aba de consulta",
  openInQueryHint: "Abre o código numa aba nova, sem executar",
  language: "Linguagem",
  returns: "Retorno",
  parameters: "Parâmetros",
  columns: { name: "Nome", type: "Tipo", mode: "Direção", defaultValue: "Padrão" },
  modes: { in: "entrada", out: "saída", inout: "entrada e saída", variadic: "vários valores", return: "retorno" },
  unnamed: "sem nome",
  unknown: "—",
  code: "Código",
  codeLabel: (name: string) => `Código de ${name}`,
  signatureChanged: (signature: string) => `A rotina mudou no banco depois que esta aba abriu. Agora ela é ${signature}.`,
  // RN-ROTINA-004: o motivo no lugar do código.
  missing: {
    external: "O banco não guarda o código desta rotina: ela é um programa externo.",
    encrypted: "O código desta rotina está cifrado no banco, e não há como mostrá-lo.",
    noPermission: "O banco não mostrou o código desta rotina. Esta conta pode não ter permissão para vê-lo.",
    notStored: "O banco não guarda o código desta rotina.",
  },
  // RN-ROTINA-002: o banco guarda só o corpo.
  note: {
    assembled: "Este banco guarda só o corpo da rotina. O Prism montou o comando de criação a partir do catálogo.",
    assembledWithoutDefaults: "O Prism montou o comando de criação a partir do catálogo. Este banco não informa o valor padrão dos parâmetros: se algum tiver, ele não aparece aqui.",
  },
} as const;

export type RoutineTabCopy = Localized<typeof pt>;
export const routineTabCopy = pickCopy({ "pt-BR": pt, en: routineTabCopyEn, es: routineTabCopyEs });
