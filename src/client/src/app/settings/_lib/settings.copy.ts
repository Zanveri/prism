import { pickCopy, type Localized } from "@/lib/i18n";

import { settingsCopyEn } from "./settings.copy.en";
import { settingsCopyEs } from "./settings.copy.es";

/** Os textos da tela de Configurações, num lugar só (RN-CONFIG-001). Os do canvas (`Configuracoes.dc.html`) estão como ele os escreve. */
const pt = {
  title: "Configurações",
  /** A dica do ícone da barra superior. */
  titleWithShortcut: "Configurações (Ctrl+,)",
  close: "Fechar",
  back: "Voltar",
  closeKey: "Esc",
  navLabel: "Seções das configurações",
  numberError: (min: number, max: number) => `Use um número inteiro de ${min} a ${max}.`,
  /** A etiqueta do cartão e a marca ao lado do nome da seção na navegação. */
  soonBadge: "Em breve",
  soonNav: "em breve",

  /** O nome de cada seção na navegação. */
  sections: {
    appearance: "Aparência",
    editor: "Editor SQL",
    updates: "Atualizações",
    drivers: "Drivers",
    about: "Sobre",
    plugins: "Plugins",
    results: "Resultados",
    account: "Conta",
    import: "Importar",
    transactions: "Transações",
    security: "Segurança",
    audit: "Auditoria",
  },

  appearance: {
    // RN-CONFIG-008: a seção do canvas era só o tema; com as fontes, o título é o da seção.
    title: "Aparência",
    themeGroup: "Tema",
    variantGroup: "Variante do tema",
    themes: {
      dark: { name: "Prism Escuro", kind: "escuro" },
      light: { name: "Prism Claro", kind: "claro" },
      monokai: { name: "Monokai", kind: "escuro" },
      dracula: { name: "Dracula", kind: "escuro" },
      nord: { name: "Nord", kind: "escuro" },
      githubLight: { name: "GitHub Claro", kind: "claro" },
      kanagawa: { name: "Kanagawa", kind: "escuro" },
      anuppuccin: { name: "AnuPpuccin", kind: "escuro" },
      blueTopaz: { name: "Blue Topaz", kind: "escuro" },
      obsidianite: { name: "Obsidianite", kind: "escuro" },
      atom: { name: "Atom", kind: "escuro" },
      typewriter: { name: "Typewriter", kind: "escuro" },
      willemstad: { name: "Willemstad", kind: "escuro" },
      obsidianGruvbox: { name: "Obsidian gruvbox", kind: "escuro" },
      primary: { name: "Primary", kind: "escuro" },
      catppuccin: { name: "Catppuccin", kind: "escuro" },
      prism: { name: "Prism", kind: "escuro" },
    },
    variants: {
      dark: { label: "Dark", kind: "escuro" },
      light: { label: "Light", kind: "claro" },
      mocha: { label: "Mocha", kind: "escuro" },
      frappe: { label: "Frappé", kind: "escuro" },
      macchiato: { label: "Macchiato", kind: "escuro" },
      latte: { label: "Latte", kind: "claro" },
      rosepineLight: { label: "Rosé Pine", kind: "claro" },
      raven: { label: "Raven", kind: "escuro" },
      indigo: { label: "Indigo", kind: "escuro" },
      pine: { label: "Pine", kind: "escuro" },
      cherry: { label: "Cherry", kind: "escuro" },
      swan: { label: "Swan", kind: "claro" },
      periwinkle: { label: "Periwinkle", kind: "claro" },
      pistachio: { label: "Pistachio", kind: "claro" },
      peach: { label: "Peach", kind: "claro" },
    },
    preview: "Prévia",
    followSystem: "Seguir o modo claro ou escuro do sistema",
    richSqlHighlighting: "Colorir mais os textos SQL",
    richSqlHighlightingHint: "Desativado por padrão. Quando marcado, cada tema aplica cores próprias para tabelas, colunas, funções, operadores, tipos e booleanos no editor SQL.",
    note: "O tema vale para toda a interface: editor, grades, painéis e barras de rolagem. Seguindo o sistema, vale o Prism Escuro ou o Prism Claro.",
    // RN-CONFIG-008: a fonte do app é o padrão; as outras são as instaladas neste computador.
    fonts: {
      ui: "Fonte da interface",
      editor: "Fonte do editor SQL",
      uiHint: "Vale para todo o texto do Prism fora do código, também para o navegador e para as grades do resultado e dos Registros.",
      editorHint: "Vale para o editor SQL, o filtro dos Registros e o “Ver SQL”.",
      appFont: "do Prism",
      groups: { monospace: "Monoespaçadas", other: "Outras fontes" },
      loading: "Lendo as fontes deste computador…",
      noMatch: "Nenhuma fonte com esse nome.",
      unreadable: "Não deu para ler as fontes deste computador. Digite o nome de uma fonte instalada e tecle Enter.",
      invalidName: "Esse nome não serve. Tire as aspas, o ponto e vírgula, as chaves e a barra invertida.",
      notInstalled: "Esta fonte não está instalada neste computador. Até ela voltar, vale a do Prism.",
      editorPreview: "Prévia do editor",
    },
    // RN-ZOOM-001: o zoom do programa inteiro, que o processo principal guarda na pasta de dados (e não para o usuário do cofre). A pasta é da conta do
    // computador: no Prism instalado para todos os usuários do Windows, cada conta tem o seu zoom, e a dica não diz "todos os usuários".
    zoom: {
      label: "Zoom do programa",
      zoomOut: "Diminuir o zoom do programa",
      zoomIn: "Aumentar o zoom do programa",
      value: (zoom: number) => `${zoom}%`,
      reset: "Restaurar 100%",
      hint: (mod: string) => `${mod} + e ${mod} − mudam o zoom em qualquer tela, e ${mod} 0 volta a 100%. Vale para todas as janelas, já na abertura, e para todos que entram no Prism nesta conta do computador, não só para você.`,
    },
    // O idioma do programa: como o zoom, desta instalação (`electron/locale.ts`). Cada opção tem o nome no próprio idioma (`localeNames`).
    language: {
      label: "Idioma",
      hint: "Vale para todas as janelas e para todos que entram no Prism nesta conta do computador. Muda na próxima vez que o Prism abrir.",
      pending: "Feche e abra o Prism de novo para trocar o idioma.",
      failed: "Não foi possível gravar o idioma.",
    },
    // RN-NAV-011: a densidade do navegador, a da árvore e a da lista de scripts.
    density: {
      label: "Densidade do navegador",
      comfortable: "Confortável",
      compact: "Compacta",
      hint: "A compacta tem linhas mais baixas e menos recuo a cada nível: cabem mais itens na árvore e na lista de scripts.",
    },
    dataColors: {
      title: "Colorir dados na grade por tipo ou identificador",
      toggle: "Colorir células ou textos conforme o tipo de dado e regras avançadas",
      hint: "Desativado por padrão. Quando ligado, aplica cores automáticas baseadas no tema atual para cada tipo de dado e permite customizar cada cor ou criar regras avançadas por coluna, tipo SQL ou valor.",
      defaultTargetLabel: "Pintar por padrão",
      targets: {
        text: "Apenas o texto",
        cell: "Célula inteira",
        inherit: "Padrão",
      },
      typesTitle: "Cores por tipo de dado (baseadas no tema atual)",
      resetAll: "Restaurar cores do tema",
      resetOne: "Restaurar",
      types: {
        number: "Números (int, bigint, decimal…)",
        text: "Texto (varchar, text, char…)",
        datetime: "Data e hora (date, time, timestamp…)",
        booleanTrue: "Booleano verdadeiro ([x] / true)",
        booleanFalse: "Booleano falso ([ ] / false)",
        binary: "Binário (bytea, blob…)",
        null: "Valor nulo (NULL)",
      },
      rulesTitle: "Identificadores avançados (regras personalizadas)",
      rulesHint: "As regras avançadas têm prioridade sobre as cores por tipo. A primeira regra que casar com a célula é aplicada.",
      addRule: "Adicionar regra",
      noRules: "Nenhuma regra avançada configurada.",
      removeRule: "Remover regra",
      ruleEnabled: "Regra ativa",
      matchByLabel: "Identificador",
      matchBy: {
        columnName: "Nome da coluna",
        dataType: "Tipo SQL",
        value: "Valor da célula",
      },
      operatorLabel: "Condição",
      operators: {
        contains: "Contém",
        equals: "Igual a",
        startsWith: "Começa com",
        endsWith: "Termina com",
        regex: "Regex",
      },
      patternPlaceholder: "Ex.: status, uuid, ^ERR",
      invalidRegex: "Expressão regular inválida.",
      previewTitle: "Prévia na grade de resultados",
    },
  },

  editor: {
    title: "Editor SQL",
    fontSize: "Tamanho da fonte",
    tabSize: "Tamanho da tabulação",
    // RN-CONFIG-008: a fonte do editor foi para Aparência, ao lado da fonte da interface.
    fontNote: "A fonte do editor fica em Aparência, ao lado da fonte da interface.",
    preview: "Prévia do editor",
    formatStyle: {
      label: "Estilo de formatação SQL",
      hint: "Aplicado ao pressionar Ctrl+Shift+F no editor (no documento inteiro ou apenas no trecho selecionado). A caixa das palavras-chave segue a opção “Converter palavras-chave para maiúsculas”.",
      river: "River (rio)",
      expanded: "Expandido",
      tabular: "Alinhado à esquerda (tabular)",
      leadingComma: "Vírgula à esquerda",
      compact: "Compacto",
      modern: "Moderno (dbt / analytics)",
    },
    // RN-CONFIG-004: os dois rótulos são os do canvas; as dicas dizem o que o editor faz de fato.
    autocomplete: "Autocompletar ao digitar",
    autocompleteHint: "Sugere as palavras-chave do banco da aba e os nomes que a árvore já carregou: esquemas, tabelas, visões e colunas. Com a conexão aberta, também busca as colunas de uma tabela que você começa a escrever (tabela. ou apelido.) e as chaves estrangeiras que completam o JOIN; fora isso, não consulta o banco. As setas escolhem uma sugestão, e só então o Enter a aceita.",
    schemaCompletion: {
      label: "Esquema no autocompletar",
      hint: "Define se o autocompletar coloca o esquema na frente das tabelas e junções. No modo Automático, só completa com o esquema quando você já o especificou nas primeiras declarações do SELECT ou do FROM.",
      auto: "Automático (seguir o comando)",
      always: "Sempre completar com o schema",
      never: "Nunca completar com o schema",
    },
    uppercaseKeywords: "Converter palavras-chave para maiúsculas",
    uppercaseKeywordsHint: "Só as palavras reservadas (SELECT, FROM, WHERE…), quando você as termina com espaço, vírgula, parêntese ou Enter. Nomes de colunas, texto entre aspas, comentários e o que você cola ficam como estão.",
    // RN-SQL-018 (issue #7): como o "Smart" do DBeaver, com o cuidado de não executar metade de um comando.
    blankLineSeparates: "A linha em branco separa os comandos",
    blankLineSeparatesHint: "Sem seleção, o Ctrl+Enter executa só o comando do cursor, até o ponto e vírgula ou até uma linha em branco, como no DBeaver. A linha em branco só separa quando a de baixo começa outro comando (SELECT, INSERT, UPDATE…) e a de cima não ficou pela metade; nunca dentro de texto, comentário ou rotina. Desligada, só o ponto e vírgula separa.",
    // RN-CONFIG-004 e RN-VAR-025 (seção 41): o valor que a declaração tem na aba, apagado, depois do texto da linha.
    showVariableValues: "Mostrar o valor das variáveis no fim da linha",
    showVariableValuesHint: "Depois que uma declaração (let ou const) é avaliada, o editor escreve o valor dela, apagado, no fim da linha. Não é texto do script: não se seleciona, não se copia e não vai para o arquivo. Some quando você muda a declaração, até a próxima avaliação.",
  },

  // RN-ATUALIZA-007: o que a ponte do processo principal guarda e a tela lê e muda.
  updates: {
    title: "Atualizações",
    checkOnStartup: "Verificar atualizações ao abrir o Prism",
    checkOnStartupHint: "A verificação ao abrir acontece no máximo uma vez a cada 24 horas. “Verificar atualizações” não tem esse limite.",
    loading: "Lendo as preferências de atualização…",
    loadFailed: "Não foi possível ler as preferências de atualização.",
    retry: "Tentar de novo",
    lastChecked: "Última verificação",
    neverChecked: "O Prism ainda não verificou.",
    skipped: "Versão pulada",
    noneSkipped: "Nenhuma.",
    // Não há como desfazer o "pular": a ponte só tem `skipVersion`. A tela mostra o que está guardado, e diz o que isso muda.
    skippedHint: "A verificação ao abrir não oferece essa versão; “Verificar atualizações” oferece sempre.",
  },

  drivers: {
    title: "Drivers",
  },

  about: {
    title: "Sobre o Prism",
    description: "Cliente de banco de dados para Informix, Db2 e PostgreSQL.",
    // A pasta de dados em uso: só para ver e copiar, a tela não a abre nem a troca.
    dataFolder: "Pasta de dados",
    dataFolderHint: "Os cofres e o registro da API ficam aqui.",
  },

  plugins: {
    byAuthor: (author: string) => `por ${author}`,
    title: "Plugins de terceiros",
    subtitle: "Estenda o Prism com plugins públicos ou internos via repositório Git (HTTPS ou SSH usando as credenciais da sua máquina) ou pasta local.",
    restrictedBadge: "Modo restrito ativo",
    restrictedNote: "Por segurança, plugins de terceiros estão desativados até que você aceite o termo de responsabilidade.",
    enableButton: "Ativar plugins de terceiros…",
    disableButton: "Voltar ao modo restrito",
    disclaimerTitle: "Aviso de responsabilidade sobre plugins de terceiros",
    disclaimerParagraph1: "Plugins de terceiros executam código JavaScript diretamente no Prism e podem realizar consultas nas sessões de banco de dados abertas ou acessar recursos da sua máquina.",
    disclaimerParagraph2: "O autor e os mantenedores do Prism não auditam, não garantem a segurança e não se responsabilizam por perdas de dados, falhas, vazamentos ou qualquer dano causado por plugins externos ou internos instalados por você.",
    disclaimerCheckbox: "Compreendo os riscos e assumo total responsabilidade pelo uso de plugins de terceiros.",
    disclaimerConfirm: "Ativar plugins de terceiros",
    disclaimerCancel: "Cancelar",
    installTitle: "Instalar ou vincular plugin",
    sourceKindGit: "Repositório Git (HTTPS / SSH)",
    sourceKindLocal: "Pasta local",
    gitPlaceholder: "git@gitlab.empresa.local:equipe/plugin.git ou https://...",
    localPlaceholder: "C:\\Projetos\\PrismPlugins\\SitDescriptions",
    gitHint: "Usa o Git instalado nesta máquina com as suas chaves SSH ou credenciais HTTPS.",
    localHint: "Lê o manifest.json e o main.js diretamente da pasta informada, ideal para desenvolvimento e plugins internos.",
    browseFolderButton: "Abrir explorador de arquivos para escolher a pasta",
    installButton: "Instalar plugin",
    installingButton: "Instalando…",
    installedTitle: "Plugins instalados",
    emptyList: "Nenhum plugin instalado ainda.",
    updateButton: "Atualizar",
    updatingButton: "Atualizando…",
    removeButton: "Remover",
    enabledLabel: "Ativo",
    disabledLabel: "Inativo",
    sourceLocal: "Local",
    enableAction: "Ativar",
    disableAction: "Desativar",
    unlockedInVault: "Plugins de terceiros liberados neste cofre.",
    operationFailed: "Não foi possível concluir a operação.",
  },

  // RN-CONFIG-005: o que a grade lê. "Linhas por busca" depende da API (RN-SQL-016) e fica "em breve", sem campo.
  results: {
    title: "Resultados",
    rowsPerPage: "Linhas por busca",
    rowsPerPageHint: "De 50 a 1.000 linhas por página (padrão 200). Vale nas próximas consultas e na grade de registros.",
    nullText: "Mostrar valores nulos como",
    nullTextHint: "De 1 a 12 caracteres. A grade usa este texto no lugar do valor nulo; um texto vazio não vale, para o nulo não se confundir com um texto vazio.",
    nullTextError: "Use de 1 a 12 caracteres, que não sejam só espaços.",
    autoLoadMore: "Buscar mais linhas ao rolar até o fim da grade",
    autoLoadMoreHint: "A grade pede a página seguinte sozinha, uma por vez, e para se você cancelar.",
    longCommand: {
      label: "Avisar quando um comando demorado terminar",
      off: "Desligado",
      seconds: (count: number) => `${count} segundos`,
      minutes: (count: number) => (count === 1 ? "1 minuto" : `${count} minutos`),
      hint: "O aviso do sistema só aparece com o Prism sem foco, e nunca mostra o SQL nem os dados.",
    },
    dataFormat: {
      title: "Formatação de tipos de dados",
      hint: "Define como cada tipo de dado aparece na grade de resultados. Por padrão, apenas booleanos usam caixinha interativa ([x] / [ ], alternável com Espaço) e os demais tipos aparecem sem formatação.",
      resetAll: "Restaurar padrão",
      samplePrefix: "Exemplo:",
      boolean: {
        label: "Booleano",
        hint: "Com a caixinha, pressione Espaço sobre a célula para alternar entre [x] (verdadeiro) e [ ] (falso).",
        options: {
          checkbox: "Caixinha interativa ([x] / [ ])",
          raw: "Sem formatação (valor do banco)",
          trueFalse: "true / false",
          trueFalseUpper: "TRUE / FALSE",
          oneZero: "1 / 0",
          yesNo: "Yes / No",
          simNao: "Sim / Não",
        },
      },
      integer: {
        label: "Números inteiros (int, bigint, long)",
        groupSizeLabel: "Agrupar a cada",
        groupSizeDigits: (size: number) => `${size} dígitos`,
        options: {
          none: "Sem formatação (8443528254)",
          dot: "Ponto (8.443.528.254)",
          comma: "Vírgula (8,443,528,254)",
          space: "Espaço (8 443 528 254)",
          underscore: "Sublinhado (8_443_528_254)",
          dash: "Traço (8-443-528-254)",
        },
      },
      decimal: {
        label: "Decimais e ponto flutuante (decimal, numeric, float)",
        placesLabel: "Casas decimais",
        placesAuto: "Manter do banco",
        placesCount: (count: number) => `${count} ${count === 1 ? "casa" : "casas"}`,
        options: {
          none: "Sem formatação (1234567.89)",
          br: "Brasileiro (1.234.567,89)",
          us: "Imperial / Americano (1,234,567.89)",
          spaceComma: "Espaço e vírgula (1 234 567,89)",
          spaceDot: "Espaço e ponto (1 234 567.89)",
          scientific: "Notação científica (1.234568e+6)",
        },
      },
      date: {
        label: "Data (date)",
        options: {
          none: "Sem formatação (valor do banco)",
          iso: "ISO (2026-12-09)",
          br: "Brasileiro (09/12/2026)",
          us: "Americano (12/09/2026)",
          shortText: "Texto curto (09 dez 2026)",
        },
      },
      timestamp: {
        label: "Data e hora (timestamp, datetime)",
        options: {
          none: "Sem formatação (valor do banco)",
          iso: "ISO (2026-12-09 15:46:14)",
          isoMs: "ISO com milissegundos (2026-12-09 15:46:14.502)",
          br: "Brasileiro (09/12/2026 15:46:14)",
          brMs: "Brasileiro com ms (09/12/2026 15:46:14.502)",
          us: "Americano 12h (12/09/2026 03:46:14 PM)",
        },
      },
      time: {
        label: "Hora (time)",
        options: {
          none: "Sem formatação (valor do banco)",
          "24h": "24 horas (15:46:14)",
          "24hMs": "24 horas com ms (15:46:14.502)",
          "12h": "12 horas AM/PM (03:46:14 PM)",
        },
      },
      binary: {
        label: "Binário (bytea, blob)",
        options: {
          none: "Sem formatação (valor do banco)",
          hexUpper: "Hexadecimal maiúsculo (48 65 6C 6C 6F)",
          hexLower: "Hexadecimal minúsculo (48 65 6c 6c 6f)",
          hexPrefix: "Prefixo 0x (0x48656C6C6F)",
          base64: "Base64 (SGVsbG8=)",
        },
      },
    },
  },

  // RN-SEG-001: o bloqueio por inatividade. O texto do canvas diz também que alterar a opção "Somente leitura" pede a senha, mas essa opção
  // ainda não existe no app: a frase não diz o que o app não faz.
  security: {
    title: "Segurança",
    lockEnabled: "Bloquear o Prism após",
    minutesLabel: "Minutos sem uso até bloquear",
    minutesSuffix: "minutos sem uso",
    note: "Com o Prism bloqueado, o cofre fecha e só a sua senha o reabre. Exibir a senha de uma conexão pede a sua senha sempre.",
  },

  // RN-COFRE-013: trocar a senha do usuário do cofre aberto. Os rótulos e a frase são os do canvas; cada recusa da API aparece no campo dela.
  account: {
    title: "Conta: trocar senha",
    currentPassword: "Senha atual",
    newPassword: "Nova senha",
    newPasswordConfirmation: "Confirmar a nova senha",
    submit: "Trocar senha",
    submitting: "Trocando…",
    note: "Ao trocar, o Prism recriptografa o seu cofre de conexões com a nova senha.",
    changed: "Senha trocada.",
    changedDetail: "O cofre continua aberto, agora com a nova senha.",
    currentRequired: "Informe a senha atual.",
    invalidCurrent: "A senha atual não confere.",
    newTooShort: "A nova senha precisa ter ao menos 8 caracteres.",
    newTooLong: "A nova senha pode ter no máximo 128 caracteres.",
    newInvalid: "A nova senha precisa ter de 8 a 128 caracteres.",
    unchanged: "A nova senha precisa ser diferente da atual.",
    confirmationMismatch: "As senhas não conferem.",
    // RN-AVISO-003: o quinto erro seguido da senha atual fecha o cofre (a mesma regra da revelação de senha), e a tela volta ao login.
    vaultLockedAfterFiveAttempts: "Cofre fechado depois de cinco tentativas.",
  },

  // As seções "em breve": dizem o que virá. Nenhuma tem campo nem botão (RN-CONFIG-001): o que depende da API não finge funcionar.
  transactions: {
    title: "Transações",
    defaultMode: "Modo padrão nas novas abas",
    defaultIsolation: "Nível de isolamento padrão",
    note: "Vale para cada aba nova de consulta ou de registros. As abas já abertas continuam como estão; quando o nível escolhido não existe no banco da aba, ela abre em Padrão do banco.",
    timeouts: {
      title: "Tempos limite padrão (timeout)",
      connectLabel: "Tempo limite de conexão (segundos)",
      commandLabel: "Tempo limite de comando (segundos)",
      hint: "Conexão: 5 a 600 s (padrão 30 s). Comando: 0 a 86.400 s — use 0 para sem limite (aguarda até concluir ou cancelar). Cada conexão pode sobrescrever esses valores nas propriedades dela.",
    },
  },
} as const;

export type SettingsCopy = Localized<typeof pt>;
export const settingsCopy = pickCopy({ "pt-BR": pt, en: settingsCopyEn, es: settingsCopyEs });
