import { pickCopy, type Localized } from "@/lib/i18n";

import { auditCopyEn } from "./audit.copy.en";
import { auditCopyEs } from "./audit.copy.es";

/** Textos da seção Configurações › Auditoria (RN-AUDIT-010 a 016 e RN-DIARIO-008). */
const pt = {
  title: "Auditoria",
  subtitle: (userName: string) =>
    `Tudo o que foi executado e as ações da conta, cifrado no diário de ${userName}. Só quem entra com esta conta vê.`,
  subtitleAnonymous: "Tudo o que foi executado e as ações da conta, cifrado no diário desta conta. Só quem entra com esta conta vê.",

  stats: {
    entries: "registros",
    oldest: "mais antigo",
    noOldest: "—",
    retentionAndSize: (sizeLabel: string) => `guarda · ${sizeLabel}`,
  },

  filters: {
    regionLabel: "Filtros da auditoria",
    searchLabel: "Buscar",
    searchPlaceholder: "Buscar no comando, na mensagem, na conexão…",
    clearFilters: "Limpar filtros",
    activePrefix: "Ativos:",
    totalFound: (total: number) =>
      total === 1 ? "1 registro encontrado" : `${total.toLocaleString("pt-BR")} registros encontrados`,
    all: "Todos",
    allFeminine: "Todas",
    periodLabel: "Período",
    connectionsLabel: "Conexões",
    connectionSearchPlaceholder: "Filtrar conexões…",
    deletedConnectionSuffix: "(excluída)",
    environmentsLabel: "Ambientes",
    noEnvironment: "Sem ambiente",
    levelsLabel: "Nível",
    highAndCriticalShortcut: "Alto e Crítico",
    kindsLabel: "Tipo",
    outcomesLabel: "Resultado",
    customFrom: "De",
    customTo: "Até",
    scriptFilterChip: "Script selecionado",
    removeFilter: (label: string) => `Tirar o filtro ${label}`,
  },

  periods: {
    "1h": "Última hora",
    today: "Hoje",
    "7d": "7 dias",
    "30d": "30 dias",
    all: "Tudo",
    custom: "Personalizado",
  },

  levels: {
    info: { mark: "•", label: "Informativo" },
    warning: { mark: "●", label: "Atenção" },
    high: { mark: "▲", label: "Alto" },
    critical: { mark: "◆", label: "Crítico" },
  },

  kinds: {
    sql: "SQL",
    edits: "Edição",
    transaction: "Transação",
    transfer: "Dados",
    security: "Segurança",
    connection: "Conexões",
  },

  outcomes: {
    inProgress: "Em andamento",
    ok: "Concluído",
    error: "Erro",
    refused: "Recusado",
    cancelled: "Cancelado",
    interrupted: "Interrompido",
  },

  origins: {
    editor: "Editor (Ctrl+Enter)",
    script: "Script (Alt+X)",
    values: "Executar com valores…",
    statement: "Executar este comando",
    rerun: "Executar de novo (F5)",
    filter: "Filtro e ordem da grade",
    "auto-refresh": "Atualização automática",
    other: "Outra origem",
  },

  table: {
    dateTime: "Data e hora",
    level: "Nível",
    event: "Evento",
    connection: "Conexão",
    environment: "Ambiente",
    outcome: "Resultado",
    duration: "Duração",
    loadMore: "Carregar mais",
    loadingMore: "Carregando…",
    loading: "Carregando os registros da auditoria…",
    empty: "Nenhum registro no diário ainda.",
    emptyFiltered: "Nenhum registro encontrado com estes filtros.",
    unavailable: "O histórico e a auditoria estão desligados: o diário não pôde ser aberto.",
    loadError: "Não foi possível carregar os registros da auditoria.",
  },

  detail: {
    ariaLabel: "Detalhe do registro",
    closeLabel: "Fechar o detalhe",
    numberLabel: (id: number) => `nº ${id.toLocaleString("pt-BR")}`,
    when: "Quando",
    connection: "Conexão",
    folder: "Pasta",
    environment: "Ambiente",
    origin: "Origem",
    protections: "Proteções",
    confirmation: "Confirmação",
    confirmedYes: "Passou pela confirmação",
    confirmedNo: "Não precisou de confirmação",
    rows: "Linhas",
    outcome: "Resultado",
    session: "Sessão",
    script: "Script",
    filterByScript: "Ver todos deste script",
    error: "Erro",
    sqlSent: "Comando enviado",
    copy: "Copiar",
    copied: "Comando copiado para a área de transferência.",
    openInEditor: "Abrir no editor",
    openedInEditor: "Comando aberto numa nova aba de consulta.",
  },

  retention: {
    label: "Guardar os registros por",
    hint: "A escolha fica dentro do diário cifrado: ninguém sem a conta consegue encurtá-la.",
    options: [
      { value: 30, label: "30 dias" },
      { value: 90, label: "90 dias" },
      { value: 180, label: "180 dias" },
      { value: 365, label: "1 ano" },
      { value: 0, label: "Sempre" },
    ] as const,
    savedToast: "Guarda do diário atualizada.",
    saveErrorToast: "Não foi possível atualizar a guarda do diário.",
    purgeButton: "Apagar registros…",
  },

  purge: {
    title: "Apagar registros da auditoria",
    description:
      "Apaga definitivamente os registros anteriores à data escolhida. Um registro Crítico anotará esta limpeza no diário.",
    beforeLabel: "Apagar tudo antes de",
    beforeRequired: "Escolha a data limite.",
    passwordLabel: "Senha do Prism",
    passwordRequired: "Digite a senha desta conta.",
    invalidPassword: "Senha incorreta.",
    cancel: "Cancelar",
    confirm: "Apagar registros",
    confirming: "Apagando…",
    successToast: (deleted: number) =>
      deleted === 1 ? "1 registro apagado do diário." : `${deleted.toLocaleString("pt-BR")} registros apagados do diário.`,
    errorToast: "Não foi possível apagar os registros do diário.",
  },
} as const;

export type AuditCopy = Localized<typeof pt>;
export const auditCopy = pickCopy({ "pt-BR": pt, en: auditCopyEn, es: auditCopyEs });
