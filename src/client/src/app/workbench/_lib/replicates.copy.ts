import { pickCopy, type Localized } from "@/lib/i18n";
import { formatCount } from "@/lib/utils/format";

import { replicatesCopyEn } from "./replicates.copy.en";
import { replicatesCopyEs } from "./replicates.copy.es";

/** Os textos dos replicates do Informix (RN-REPL-001 a 009): o grupo da árvore, a vista da aba do banco e a seção da Estrutura. */
const pt = {
  title: "Replicates",
  emptyDatabase: "Nenhum replicate neste banco.",
  emptyServer: "Nenhum replicate neste servidor.",
  emptyTable: "Nenhum replicate usa esta tabela.",
  notConfigured: "Este servidor não usa replicação (Enterprise Replication).",
  noLog: "Este banco não tem log, e o Informix só mostra os replicates a partir de um banco com log.",
  stopped: "A replicação está parada neste servidor: nada é enviado nem recebido. O que aparece aqui é a definição de cada replicate.",
  stoppedShort: "A replicação está parada neste servidor.",

  // O menu e a dica da linha, na árvore.
  openDetails: "Ver detalhes",
  openHint: "Duplo clique abre os detalhes do replicate",

  // A vista da aba do banco.
  filter: "Filtrar replicates…",
  noMatch: "Nenhum replicate com esse texto.",
  scope: { label: "Quais replicates mostrar", database: "Deste banco", server: "Todos do servidor" },
  count: (shown: number, total: number) => (shown === total ? formatCount(total, "replicate", "replicates") : `${shown} de ${formatCount(total, "replicate", "replicates")}`),
  localServer: (name: string) => `Este servidor: ${name}`,
  list: "Lista de replicates",
  columns: { name: "Nome", state: "Estado", table: "Tabela", servers: "Servidores", conflict: "Conflito", frequency: "Frequência", kind: "Tipo" },
  choose: "Escolha um replicate para ver os detalhes.",

  // O detalhe do escolhido.
  details: (name: string) => `Detalhes de ${name}`,
  fields: {
    state: "Estado",
    kind: "Tipo",
    conflict: "Conflito",
    frequency: "Frequência",
    scope: "Escopo do conflito",
    ats: "Guarda as transações recusadas (ATS)",
    ris: "Guarda as linhas recusadas (RIS)",
    fireTriggers: "Dispara os gatilhos no destino",
    fullRow: "Envia a linha inteira",
    sets: "Conjuntos",
    createdAt: "Criado em",
    modifiedAt: "Alterado em",
    id: "Identificador",
  },
  yes: "Sim",
  no: "Não",
  noSets: "Nenhum",
  unknown: "O banco não informou",
  participants: "Participantes",
  noParticipants: "Este replicate não tem participantes.",
  participantFields: { state: "Estado", mode: "Modo", table: "Tabela", applies: "Aplica as alterações como" },
  appliesAsOwner: "o dono da tabela",
  appliesAsInformix: "o usuário informix",
  thisServer: "este servidor",
  select: "SELECT",
  copySelect: "Copiar",
  copySelectOf: (server: string) => `Copiar o SELECT de ${server}`,
  selectCopied: "SELECT copiado",
  selectNotCopied: "Não foi possível copiar o SELECT.",
  noSelect: "O banco não informou o SELECT deste participante.",

  // O que o banco guarda em código, por extenso. O código que não está aqui aparece como veio.
  states: { Active: "Ativo", Inactive: "Inativo", Suspend: "Suspenso", "Definition failed": "Definição falhou", "Pending Delete": "Exclusão pendente", Quiescent: "Em repouso", Catalog: "Só no catálogo" },
  kinds: { master: "Mestre", common: "Comum", shadow: (name: string) => `Sombra de ${name}` },
  conflicts: { A: "Sempre aplica", T: "Pela data e hora", I: "Ignora a alteração em conflito", D: "A exclusão vence" },
  conflictRoutine: (routine: string | null) => (routine === null ? "Por uma rotina" : `Pela rotina ${routine}`),
  conflictWithSecond: (first: string, second: string) => `${first}; no empate: ${second.charAt(0).toLowerCase()}${second.slice(1)}`,
  scopes: { T: "A transação inteira", R: "Linha a linha" },
  modes: { P: "Envia e recebe", R: "Só recebe", S: "Só envia" },
  frequency: {
    immediate: "Imediata",
    every: (parts: string) => `A cada ${parts}`,
    and: " e ",
    days: (count: number) => formatCount(count, "dia", "dias"),
    hours: (count: number) => formatCount(count, "hora", "horas"),
    minutes: (count: number) => formatCount(count, "minuto", "minutos"),
    daily: (time: string) => `Todo dia às ${time}`,
    // De segunda-feira (1) a domingo (7), como o Informix os conta.
    weekdays: ["Toda segunda-feira", "Toda terça-feira", "Toda quarta-feira", "Toda quinta-feira", "Toda sexta-feira", "Todo sábado", "Todo domingo"],
    weekly: (weekday: string, time: string) => `${weekday} às ${time}`,
    monthly: (day: number, time: string) => `Todo dia ${day} do mês às ${time}`,
  },

  // A seção da Estrutura da tabela.
  openReplicate: (name: string) => `Abrir ${name} na aba do banco`,
} as const;

export type ReplicatesCopy = Localized<typeof pt>;
export const replicatesCopy = pickCopy({ "pt-BR": pt, en: replicatesCopyEn, es: replicatesCopyEs });
