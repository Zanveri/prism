import { z } from "zod";

import { isolationLevels, transactionModes } from "@/app/workbench/_lib/transaction";

import { dataColorsFields, defaultDataColors } from "./data-colors";
import { dataFormatFields, defaultDataFormat } from "./data-format";
import { appFonts, fontNameSchema } from "./fonts";

/**
 * As preferências desta instalação (RN-CONFIG-001): o que muda só o jeito de a tela se mostrar e de se comportar. Ficam no
 * `localStorage` da janela, fora do cofre, numa chave por usuário do cofre. Nada de segredo nem de dado de conexão passa por
 * aqui; quem apagar o `localStorage` perde só o gosto, e a tela volta ao padrão.
 *
 * Quem só lê usa `usePreferences()` e o nome do campo como está aqui, em grupos: `preferences.theme`, `preferences.ui.fontFamily`, `preferences.ui.navigatorDensity`,
 * `preferences.editor.fontSize`, `preferences.results.nullText`, `preferences.transactions.mode`, `preferences.security.lockAfterMinutes`.
 */

/**
 * Os temas do Prism (RN-CONFIG-001 e RN-CONFIG-003): o Prism Escuro (`dark`) e o Prism Claro (`light`), Monokai, Dracula, Nord, GitHub Claro e Kanagawa.
 * "system" não é um tema, e sim "seguir o sistema": o CSS decide, pelo `prefers-color-scheme`, entre o Prism Escuro e o Prism Claro.
 */
export const themeModes = [
  "dark",
  "light",
  "system",
  "monokai",
  "dracula",
  "nord",
  "github-light",
  "kanagawa",
  "anuppuccin",
  "anuppuccin-frappe",
  "anuppuccin-macchiato",
  "anuppuccin-latte",
  "anuppuccin-rosepine-light",
  "blue-topaz",
  "blue-topaz-light",
  "obsidianite",
  "obsidianite-light",
  "atom",
  "atom-light",
  "typewriter",
  "typewriter-light",
  "willemstad",
  "willemstad-light",
  "obsidian-gruvbox",
  "obsidian-gruvbox-light",
  "primary",
  "primary-light",
  "catppuccin",
  "catppuccin-frappe",
  "catppuccin-macchiato",
  "catppuccin-latte",
  "prism",
  "prism-mocha",
  "prism-indigo",
  "prism-pine",
  "prism-cherry",
  "prism-swan",
  "prism-latte",
  "prism-periwinkle",
  "prism-pistachio",
  "prism-peach",
] as const;

/**
 * Os passos do zoom da grade do resultado (RN-GRADE-010), em porcentagem: 100% é o tamanho de antes do zoom existir. Uma preferência só, a mesma para as
 * duas grades (a da aba de consulta e a dos Registros). Independente do zoom do programa inteiro (RN-ZOOM-001).
 */
export const gridZoomSteps = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200] as const;

/** As densidades do navegador (RN-NAV-011): "Confortável", o desenho do canvas, e "Compacta", com linhas mais baixas. As medidas são do navegador (`navigator-density.ts`). */
export const navigatorDensities = ["comfortable", "compact"] as const;

/** Os estilos de formatação SQL aplicados por `Ctrl+Shift+F` no editor: River, Expandido (padrão), Alinhado à esquerda (tabular), Vírgula à esquerda, Compacto e Moderno (dbt / analytics). */
export const sqlFormatStyles = ["river", "expanded", "tabular", "leadingComma", "compact", "modern"] as const;
export type SqlFormatStyle = (typeof sqlFormatStyles)[number];

/** Como o autocompletar inclui o esquema na frente dos nomes de tabelas e junções: automático (segue as declarações do SELECT ou FROM), sempre ou nunca. */
export const schemaCompletionModes = ["auto", "always", "never"] as const;
export type SchemaCompletionMode = (typeof schemaCompletionModes)[number];

/**
 * RN-CONFIG-010: onde o resultado das abas de consulta novas aparece: no painel (o padrão), numa aba ou numa janela. Os mesmos três lugares da aba
 * (`resultPlaces`, em `workbench-model.ts`, RN-ABAS-011); a tela das abas é quem decide o que vale enquanto não há a janela do resultado (`newTabPlace`).
 */
export const resultPlacePreferences = ["panel", "tab", "window"] as const;

/** RN-NOTIF-004: quanto um comando tem de demorar para o sistema avisar que ele terminou, em segundos; 0 é desligado. */
export const longCommandSteps = [0, 10, 30, 60, 300] as const;

export const preferenceLimits = {
  fontSize: { min: 10, max: 24 },
  tabSize: { min: 1, max: 8 },
  rowsPerPage: { min: 50, max: 1000 },
  nullText: { max: 12 },
  lockMinutes: { min: 1, max: 240 },
  connectTimeoutSeconds: { min: 5, max: 600 },
  commandTimeoutSeconds: { min: 0, max: 86400 },
} as const;

/**
 * O texto que a grade mostra no lugar do nulo (RN-CONFIG-005): de 1 a 12 caracteres, que não sejam só espaços e não tenham
 * caractere de controle nem de direção de texto. Um texto vazio (ou de espaços) deixaria o nulo igual ao texto vazio na grade.
 *
 * O limite conta unidades UTF-16 (`length`), como o campo de texto (`maxLength`) e a grade (a largura da coluna). O `.max()` do zod conta pontos de código:
 * um emoji valeria um aqui e dois no campo, e de 7 a 12 emoji passariam por aqui sem o campo conseguir escrevê-los.
 */
const nullText = z
  .string()
  .refine((text) => text.length <= preferenceLimits.nullText.max)
  .regex(/^[^\p{C}]+$/u)
  .refine((text) => text.trim() !== "");

const fields = {
  theme: z.enum(themeModes),
  /** RN-CONFIG-008: a fonte da interface, todo o texto fora do código. A do app ou uma instalada, pelo nome (`fonts.ts`). */
  ui: {
    fontFamily: fontNameSchema,
    /** RN-NAV-011: a densidade do navegador, a da árvore e a da lista de scripts. */
    navigatorDensity: z.enum(navigatorDensities),
  },
  editor: {
    /** RN-CONFIG-008: a fonte do editor SQL. Qualquer nome que pode virar CSS: a escolha da lista fixa de antes (Consolas…) continua valendo. */
    fontFamily: fontNameSchema,
    fontSize: z.int().min(preferenceLimits.fontSize.min).max(preferenceLimits.fontSize.max),
    tabSize: z.int().min(preferenceLimits.tabSize.min).max(preferenceLimits.tabSize.max),
    /** RN-CONFIG-004: autocompletar ao digitar. */
    autocomplete: z.boolean(),
    /** Como o autocompletar escreve o esquema na frente de tabelas e junções: `auto` (segue SELECT/FROM), `always` ou `never`. */
    schemaCompletion: z.enum(schemaCompletionModes),
    /** RN-CONFIG-004: converter palavra-chave para maiúsculas ao digitar. */
    uppercaseKeywords: z.boolean(),
    /** RN-SQL-018: sem seleção, a linha em branco também termina o comando do cursor. Desligada, só o `;`, como antes. */
    blankLineSeparates: z.boolean(),
    /** RN-CONFIG-004 e RN-VAR-025: o valor da variável no fim da linha da declaração, depois de avaliada. */
    showVariableValues: z.boolean(),
    /** O estilo de formatação SQL aplicado por `Ctrl+Shift+F`. */
    formatStyle: z.enum(sqlFormatStyles),
    /** Colorização rica de sintaxe SQL (estilo DBeaver), específica de cada tema; só vale quando marcada em Aparência. */
    richSqlHighlighting: z.boolean(),
  },
  results: {
    /** RN-SQL-016: quantas linhas cada busca/página traz do banco (50 a 1.000; padrão 200). */
    rowsPerPage: z.int().min(preferenceLimits.rowsPerPage.min).max(preferenceLimits.rowsPerPage.max),
    /** RN-CONFIG-005: o texto do valor nulo na grade. */
    nullText,
    /** RN-CONFIG-005: a grade busca a página seguinte sozinha ao rolar até o fim. */
    autoLoadMore: z.boolean(),
    /** RN-CONFIG-006: o cabeçalho das colunas mostra o tipo de dado ao lado do nome. */
    showColumnTypes: z.boolean(),
    /** RN-GRADE-010: o zoom da grade, num dos passos. */
    gridZoom: z.literal(gridZoomSteps),
    /** RN-CONFIG-010: o lugar do resultado das abas de consulta novas. */
    resultPlace: z.enum(resultPlacePreferences),
  },
  transactions: {
    /** RN-CONFIG-007: o modo de transação padrão das abas novas. */
    mode: z.enum(transactionModes),
    /** RN-ISOL-006: o nível de isolamento padrão das abas novas. */
    isolationLevel: z.enum(isolationLevels),
  },
  timeouts: {
    /** Tempo limite padrão (em segundos) para abrir uma conexão com o banco (5 a 600; padrão 30). */
    connectSeconds: z.int().min(preferenceLimits.connectTimeoutSeconds.min).max(preferenceLimits.connectTimeoutSeconds.max),
    /** Tempo limite padrão (em segundos) para execução de comandos e planos (0 = sem limite, até 86.400; padrão 0). */
    commandSeconds: z.int().min(preferenceLimits.commandTimeoutSeconds.min).max(preferenceLimits.commandTimeoutSeconds.max),
  },
  notices: {
    /** RN-NOTIF-004: avisar quando um comando que demorou mais que isto terminar com o Prism sem foco (0 = desligado; padrão 30). */
    longCommandSeconds: z.literal(longCommandSteps),
  },
  security: {
    /** RN-SEG-001: bloquear o Prism depois de um tempo sem uso. */
    lockEnabled: z.boolean(),
    lockAfterMinutes: z.int().min(preferenceLimits.lockMinutes.min).max(preferenceLimits.lockMinutes.max),
  },
  /** Colorização de células e valores da grade por tipo de dado ou regra avançada (Aparência). */
  dataColors: dataColorsFields,
  /** Formatação visual dos tipos de dados na grade de resultados (Resultados). */
  dataFormat: dataFormatFields,
};

const strict = z.object({
  theme: fields.theme,
  ui: z.object(fields.ui),
  editor: z.object(fields.editor),
  results: z.object(fields.results),
  transactions: z.object(fields.transactions),
  timeouts: z.object(fields.timeouts),
  notices: z.object(fields.notices),
  security: z.object(fields.security),
  dataColors: z.object(fields.dataColors),
  dataFormat: z.object(fields.dataFormat),
});

export type Preferences = z.infer<typeof strict>;
export type ThemeMode = Preferences["theme"];
export type GridZoom = Preferences["results"]["gridZoom"];
export type NavigatorDensity = Preferences["ui"]["navigatorDensity"];

/** Uma mudança: os grupos entram pela metade (`{ results: { autoLoadMore: true } }` não toca em `results.nullText`). */
export type PreferencesPatch = { [K in keyof Preferences]?: Preferences[K] extends object ? Partial<Preferences[K]> : Preferences[K] };

function freeze<T extends object>(value: T): T {
  for (const nested of Object.values(value)) if (typeof nested === "object" && nested !== null) freeze(nested);
  return Object.freeze(value);
}

/**
 * O padrão: o do canvas (`Configuracoes.dc.html`) onde ele diz, e o combinado com as outras frentes onde o canvas não diz
 * (as fontes que o app traz: RN-CONFIG-008; maiúsculas desligadas, bloqueio ligado em 10 minutos, "buscar mais ao rolar" ligado: RN-CONFIG-005, o tipo no cabeçalho ligado, como a grade
 * sempre o mostrou: RN-CONFIG-006, o zoom da grade em 100%: RN-GRADE-010, o resultado das abas novas no painel: RN-CONFIG-010, a linha em branco separando os comandos, como no DBeaver: RN-SQL-018, o valor das variáveis no fim da linha ligado: RN-CONFIG-004, e o navegador confortável, o do canvas: RN-NAV-011). Congelado: é o mesmo objeto para
 * todo mundo que ainda não escolheu nada. A ordem dos campos é a de `fields`.
 */
export const defaultPreferences: Preferences = freeze({
  theme: "dark",
  ui: { fontFamily: appFonts.ui, navigatorDensity: "comfortable" },
  editor: {
    fontFamily: appFonts.editor,
    fontSize: 13,
    tabSize: 4,
    autocomplete: true,
    schemaCompletion: "auto",
    uppercaseKeywords: false,
    blankLineSeparates: true,
    showVariableValues: true,
    formatStyle: "expanded",
    richSqlHighlighting: false,
  },
  results: { rowsPerPage: 200, nullText: "NULL", autoLoadMore: true, showColumnTypes: true, gridZoom: 100, resultPlace: "panel" },
  transactions: { mode: "autoCommit", isolationLevel: "default" },
  timeouts: { connectSeconds: 30, commandSeconds: 0 },
  notices: { longCommandSeconds: 30 },
  security: { lockEnabled: true, lockAfterMinutes: 10 },
  dataColors: defaultDataColors,
  dataFormat: defaultDataFormat,
} as const satisfies Preferences);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type Shape = Record<string, z.ZodType>;
type Group<S extends Shape> = { [K in keyof S]: z.infer<S[K]> };

/** Um grupo lido campo a campo: o que não confere volta ao padrão dele, e um campo estragado não leva os outros junto. */
function readGroup<S extends Shape>(shape: S, defaults: Group<S>, raw: unknown): Group<S> {
  const source = isRecord(raw) ? raw : {};
  const group = {} as Group<S>;

  for (const key of Object.keys(shape) as (keyof S & string)[]) {
    const parsed = shape[key].safeParse(source[key]);
    group[key] = parsed.success ? (parsed.data as Group<S>[typeof key]) : defaults[key];
  }

  return group;
}

/**
 * A primeira versão guardava o editor em três campos soltos (`editorFontFamily`, `editorFontSize`, `editorTabSize`): quem já
 * os tinha escolhido não os perde. Com o grupo novo presente, os soltos são ignorados.
 */
function upgradeLegacy(value: Record<string, unknown>): Record<string, unknown> {
  if ("editor" in value) return value;

  const { editorFontFamily, editorFontSize, editorTabSize } = value;
  if (editorFontFamily === undefined && editorFontSize === undefined && editorTabSize === undefined) return value;

  return { ...value, editor: { fontFamily: editorFontFamily, fontSize: editorFontSize, tabSize: editorTabSize } };
}

/**
 * A revisão do que está gravado, que toda gravação leva. Serve para mudar uma vez só o que os usuários já têm (o dono pediu, RN-CONFIG-005): o que foi
 * gravado sem ela é de antes, e "buscar mais linhas ao rolar" é lido ligado. Quem o desliga depois grava com a revisão, e a escolha fica.
 */
const revision = 1;

function upgradeRevision(value: Record<string, unknown>): Record<string, unknown> {
  if (value.revision === revision) return value;

  return { ...value, results: { ...(isRecord(value.results) ? value.results : {}), autoLoadMore: true } };
}

/** O que está gravado pode ser qualquer coisa (editado à mão, de uma versão antiga, cortado): nunca lança. */
export function parsePreferences(raw: string | null): Preferences {
  if (raw === null) return defaultPreferences;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return defaultPreferences;
  }
  if (!isRecord(value)) return defaultPreferences;

  const source = upgradeRevision(upgradeLegacy(value));
  const theme = fields.theme.safeParse(source.theme);

  return {
    theme: theme.success ? theme.data : defaultPreferences.theme,
    ui: readGroup(fields.ui, defaultPreferences.ui, source.ui),
    editor: readGroup(fields.editor, defaultPreferences.editor, source.editor),
    results: readGroup(fields.results, defaultPreferences.results, source.results),
    transactions: readGroup(fields.transactions, defaultPreferences.transactions, source.transactions),
    timeouts: readGroup(fields.timeouts, defaultPreferences.timeouts, source.timeouts),
    notices: readGroup(fields.notices, defaultPreferences.notices, source.notices),
    security: readGroup(fields.security, defaultPreferences.security, source.security),
    dataColors: readGroup(fields.dataColors, defaultPreferences.dataColors, source.dataColors),
    dataFormat: readGroup(fields.dataFormat, defaultPreferences.dataFormat, source.dataFormat),
  };
}

/** O texto do nulo que um campo digitado representa, ou `null` se ele não serve (vazio, só espaços, longo, com caractere de controle). */
export function parseNullText(text: string): string | null {
  const parsed = fields.results.nullText.safeParse(text);
  return parsed.success ? parsed.data : null;
}

/** O nome como a API o grava (RN-COFRE-010): sem espaços nas pontas e em minúsculas, para a tela e a API concordarem. */
export function preferencesKey(userName: string): string {
  return `prism:preferences:${userName.trim().toLowerCase()}`;
}

export type PreferencesStorage = Pick<Storage, "getItem" | "setItem">;

/** Os grupos da mudança entram nos do que já está valendo, campo a campo; o resto substitui. */
function merge(current: Preferences, patch: PreferencesPatch): Record<string, unknown> {
  const next: Record<string, unknown> = { ...current };

  for (const [key, value] of Object.entries(patch)) {
    const base = next[key];
    next[key] = isRecord(base) && isRecord(value) ? { ...base, ...value } : value;
  }

  return next;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  }
  if (!isRecord(a) || !isRecord(b)) return a === b;

  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => sameValue(a[key], b[key]));
}

/**
 * O armazenamento das preferências. `getStorage` é chamado a cada acesso e pode devolver `null` (sem `localStorage`) ou
 * lançar (a janela recusa o acesso): nos dois casos, e quando ler ou gravar falha, as preferências vivem na memória da
 * sessão e a tela continua funcionando. Cada usuário tem o seu objeto, e é o MESMO objeto até a próxima gravação:
 * `useSyncExternalStore` compara por referência.
 */
export function createPreferencesStore(getStorage: () => PreferencesStorage | null) {
  const cache = new Map<string, Preferences>();
  const listeners = new Set<() => void>();
  let activeUserName: string | null = null;

  function storage() {
    try {
      return getStorage();
    } catch {
      return null;
    }
  }

  function get(userName: string): Preferences {
    activeUserName = userName;
    const key = preferencesKey(userName);
    let preferences = cache.get(key);

    if (preferences === undefined) {
      let raw: string | null = null;
      try {
        raw = storage()?.getItem(key) ?? null;
      } catch {
        // Leitura recusada: vale o padrão.
      }

      preferences = parsePreferences(raw);
      cache.set(key, preferences);
    }

    return preferences;
  }

  /**
   * Muda os campos do patch. Um valor que o esquema recusa não muda nada (nem o que veio junto): a tela valida antes, mas o
   * armazenamento não confia nela.
   */
  function set(userName: string, patch: PreferencesPatch): void {
    const current = get(userName);
    const merged = strict.safeParse(merge(current, patch));
    if (!merged.success || sameValue(merged.data, current)) return;

    const key = preferencesKey(userName);
    cache.set(key, merged.data);
    try {
      storage()?.setItem(key, JSON.stringify({ ...merged.data, revision }));
    } catch {
      // Cota cheia ou acesso bloqueado: a mudança vale até fechar o app.
    }

    for (const listener of listeners) listener();
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  /**
   * Outra janela do app gravou (RN-ABAS-004: as mesmas preferências em todas): o que estava guardado daquela chave sai, e quem lê lê de novo do
   * armazenamento. `null` é o armazenamento inteiro apagado. Chave que não é de preferências não muda nada.
   */
  function refresh(key: string | null): void {
    if (key === null) cache.clear();
    else if (!key.startsWith(preferencesKey(""))) return;
    else cache.delete(key);

    for (const listener of listeners) listener();
  }

  function getActive(): Preferences {
    return activeUserName === null ? defaultPreferences : get(activeUserName);
  }

  return { get, set, subscribe, refresh, getActive };
}

function browserStorage(): PreferencesStorage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

/** O armazenamento da janela: o gancho `usePreferences` e a tela de Configurações falam com este. */
export const preferencesStore = createPreferencesStore(browserStorage);

// O `storage` chega a cada janela quando OUTRA janela do app grava: o tema, o editor e o bloqueio mudam em todas ao mesmo tempo.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("storage", (event) => preferencesStore.refresh(event.key));
