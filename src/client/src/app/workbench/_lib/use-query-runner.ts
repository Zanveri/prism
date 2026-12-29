import { useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { connectionsQuery } from "@/app/connections/_lib/connections.service";
import { driverIdOf, driverNotInstalledCode } from "@/app/drivers/_lib/drivers.model";
import { defaultPreferences, preferencesStore } from "@/app/settings/_lib/preferences";
import { sessionQuery } from "@/app/sign-in/_lib/sign-in.service";
import type { Engine } from "@/components/ui/engine-tag";
import type { useToast } from "@/components/ui/toast";
import { throughMutationCache } from "@/lib/api/mutation-cache";
import { allowRefusal, ApiRequestError, type ApiError, type ApiResult } from "@/lib/api/prism-api";

import { createAutoRefresh, type AutoRefreshControl } from "./auto-refresh";
import { confirmedOf, queryParamsOf, sentTextOf } from "./command-wire";
import { itemQuestion, numberedScriptQuestion, type ConfirmedTarget } from "./command-confirmation";
import type { MakeQuestion } from "./use-command-confirmation";
import { credentialsMissingField, credentialsRequests } from "./credentials-missing";
import { changeTransactionMode, closeDatabaseSession, endTransaction, getColumns, getObjectNames, openDatabaseSession } from "./database-sessions.service";
import { queryOutcomeCopy } from "./query-outcome.copy";
import { createScriptRun, finishRun, keptResultIds, platformScriptShortcut, scriptEndToast, scriptResultCap, scriptTotals, startEntry, withEntry, withSavedResult, type ScriptChoice, type ScriptError, type ScriptRun } from "./script-run";
import { scriptRunCopy } from "./script-run.copy";
import { scriptsCopy } from "./scripts.copy";
import { gridFilterCopy } from "./grid-filter.copy";
import { sqlErrorDetails, type FilterApplied, type QueryColumn, type QueryPage, type QueryResult, type QueryRow } from "./query.schema";
import { cancelQuery, countQueryTotal, executeQuery, executeVariableQuery, fetchNextPage, getColumnValues, type ColumnValuesRequest, type ExecuteQueryJournal, type QueryOrigin, type QueryParam } from "./query.service";
import { statementCount, utf16IndexOf } from "./sql-statements";
import { bindItem, databaseDependent, isUnvalued, knownConfirmed, planItem, planScript, queryTextOf, scopeBefore, usesVariables, type Plan, type ScriptDoc } from "./variable-execution";
import { fieldsOf, fullFieldsOf, type ValuesQuestion } from "./variable-fields";
import { closedTransaction, createTransactionStore, fromWire, transactionOf, withUncommitted, type IsolationLevel, type TabTransaction, type TransactionMode, type TransactionStore } from "./transaction";
import { transactionCopy } from "./transaction.copy";
import { variableRunCopy } from "./variable-run.copy";
import { defaultSchemasOf } from "./table-links";
import { requestParams, type BoundCommand } from "./variables/bind";
import { columnRefsOf, columnTypesOf, readColumns, type ColumnRead } from "./variables/column-types";
import { createEvaluatorHost, type Evaluator } from "./variables/evaluator-host";
import { locate, VariableError } from "./variables/errors";
import { queryValue } from "./variables/query-value";
import { samplePositions, sampleValue } from "./variables/sample";
import { listValue, type Value } from "./variables/values";
import { phrase } from "./variables/variables.copy";
import { productionSeed, Random } from "./variables/random";
import { ScriptRun as VariableRun, type StoredValue } from "./variables/run";
import type { ItemDiagnostic, ScriptModel } from "./variables/script";
import { createRevealStore, createTabValuesStore, type RevealStore, type TabValuesSnapshot, type TabValuesStore } from "./variables/tab-values";
import { columnsToWire, storedToWire, toWire } from "./variables/wire";
import { editorOffset } from "./variables/positions";
import { workbenchCopy } from "./workbench.copy";

const copy = workbenchCopy.toasts;
const resultCopy = workbenchCopy.result;
const outcomeCopy = queryOutcomeCopy.toasts;

/**
 * RN-SQL-010 (Ruling 135): o desfecho que a API diz, na extensão `outcome` do `SQL_EXECUTION_FAILED`, do comando que terminou depois de um pedido de
 * cancelamento. `canceled`: ele não terminou e nada dele ficou. `unknown`: a API não sabe se ele foi concluído. `partial`: o que ele gravou até o
 * cancelamento ficou. A tela decide por ela, e nunca pelo SQLSTATE nem pelo texto da mensagem.
 */
type CancelOutcome = "canceled" | "unknown" | "partial";

/** Um valor que a tela não conhece vira nulo: o erro aparece como erro do banco, e nunca como "Comando cancelado.". */
const cancelOutcomeSchema = z.object({ outcome: z.enum(["canceled", "unknown", "partial"]).nullish().catch(null) });

/** RN-SESSAO-005: `executed: true` no `TRANSACTION_CONTROL_NOT_SUPPORTED` diz que o comando rodou e a API desfez a transação que ele deixou aberta. */
const executedSchema = z.object({ executed: z.boolean().nullish().catch(null) });

/** O desfecho do cancelamento, ou `null` quando o erro não diz nenhum: sem a extensão, é um erro comum do banco (RN-SQL-009). */
function cancelOutcomeOf(error: ApiError): CancelOutcome | null {
  if (error.code !== "SQL_EXECUTION_FAILED") return null;
  return cancelOutcomeSchema.parse(error.extensions).outcome ?? null;
}

/** O comando recusado com `TRANSACTION_CONTROL_NOT_SUPPORTED` rodou (e o cursor anterior fechou), ou foi recusado antes de executar. */
function wasExecuted(error: ApiError): boolean {
  return error.code === "TRANSACTION_CONTROL_NOT_SUPPORTED" && executedSchema.parse(error.extensions).executed === true;
}

/** As recusas que a aba trata no lugar, pelo código. */
const codes =
  (...handled: string[]) =>
  (error: ApiError) =>
    handled.includes(error.code);

/**
 * O que o editor manda executar: o texto, como está (RN-SQL-003); onde ele começa no editor, para
 * marcar a posição do erro (RN-SQL-009); e o banco da aba, que diz como separar os comandos
 * (RN-SQL-002). Sem o banco, vale o PostgreSQL.
 */
export type RunTarget = {
  sql: string;
  offset: number;
  engine?: Engine;
  /**
   * RN-GRADE-011: o texto do campo de filtro do resultado (a condição, a ordem ou as duas), que a API junta ao comando. O texto do editor não muda, e
   * "Executar de novo" repete o comando COM o filtro, porque ele viaja aqui. Sem filtro, o campo não existe.
   */
  filter?: string;
  /**
   * RN-VAR-033: o comando com variáveis, trocado pelos marcadores (`sql` do editor segue o texto da pessoa). `sent.sql` é o texto que vai à API, `sent.params` os
   * valores (a tela manda só `type` e `value`) e `sent.replacements` o mapa das posições entre os dois (RN-SQL-009). Tudo o que executa de novo a partir do
   * resultado usa estes, e nunca avalia as variáveis de novo. Sem variáveis, não existe.
   */
  sent?: BoundCommand;
};

/** RN-GRADE-011: a API recusou o filtro do resultado (422 `FILTER_INVALID`), sem executar nada; a frase vai ao campo, como veio. */
export type FilterRefusal = { code: "FILTER_INVALID"; message: string };

/** RN-VAR-012: um erro das variáveis, com a linha dele (a lista "Erros nas variáveis"). `offset` é a posição no texto do editor, para o cursor ir até ele. */
export type VariableErrorLine = { line: number; column: number; message: string; offset: number };

/**
 * RN-VAR-012: a conferência de antes de executar achou erros, e nada foi executado. A área de resultado mostra "Erros nas variáveis", a lista deles, cada um com
 * a linha e a frase. `subject` diz o que não foi executado (o script, o comando ou a declaração do Ctrl+Enter).
 */
export type VariableErrorsState = { status: "variableErrors"; errors: readonly VariableErrorLine[]; subject: "script" | "command" | "declaration" };

export type RowsState = {
  status: "rows";
  /**
   * Muda a cada execução, e não a cada página: é a chave da grade. A execução automática (RN-GRADE-014) que traz as mesmas colunas fica com a de antes: a
   * grade não é refeita, e a rolagem fica onde estava.
   */
  id: number;
  /**
   * O comando que deu este resultado. É ele que "executar de novo" repete: o comando viaja com as
   * linhas, e uma tentativa recusada depois (que deixa estas linhas na tela) não toma o lugar dele.
   */
  target: RunTarget;
  columns: QueryColumn[];
  /** As páginas lidas, uma depois da outra. "Carregar mais" acrescenta; as linhas que já estavam são os mesmos objetos. */
  rows: QueryRow[];
  /** As células que chegaram cortadas (RN-SQL-011): por linha do resultado, as colunas. */
  truncated: ReadonlyMap<number, ReadonlySet<number>>;
  hasMore: boolean;
  /**
   * Preenchido quando o comando gravou e devolveu linhas (RN-SQL-013): ele foi até o fim, esse é o
   * total que devolveu, e não há cursor para "carregar mais" nem o que "contar".
   */
  totalRows: number | null;
  /** O tempo do comando: o da primeira página. */
  elapsedMs: number;
  pages: number;
  loadingMore: boolean;
  cancelling: boolean;
  /** "Carregar mais" encontrou o cursor fechado (RN-SQL-007): a área de resultado oferece executar de novo. */
  cursorClosed: boolean;
  /** Só existe depois de "Contar total" (RN-SQL-006). Enquanto conta de novo, fica o de antes, até chegar o novo. */
  total: number | null;
  counting: boolean;
  /** RN-EDIT-002: o resultado da API a que estas linhas pertencem; é por ele que a edição dos Registros pergunta e grava. */
  resultId?: string | null;
  /**
   * RN-SQL-024: a sessão da API em que o resultado foi lido, e em que a edição dele pergunta e grava. A sessão que o F5 ou o filtro reabriram depois (a de
   * antes tinha caído) não conhece os resultados da anterior: a aba guardada do script responde, ao editar, que a sessão com o banco não existe mais, como
   * a sessão que caiu, e não que outro comando rodou depois dela. Sem ela (os testes), vale a sessão da aba.
   */
  sessionId?: string | null;
  /** RN-EDIT-002: o motivo de o resultado inteiro ser só leitura, quando a página já o trouxe. */
  readOnly?: string | null;
  /** RN-EDIT-009: as colunas de cada linha nova salva na aba de consulta que o banco preencheu, e cujo valor a tela não sabe. */
  generated?: ReadonlyMap<number, ReadonlySet<number>>;
  /** RN-SQL-017: depois de um Salvar da aba de consulta, a linha do resultado na API de cada linha da grade (`SavedResult.sourceRows`). */
  sourceRows?: readonly (number | null)[];
  /** RN-GRADE-011: como o filtro do resultado entrou no comando (`merged` ou `wrapped`); nulo sem filtro. */
  filterApplied?: FilterApplied | null;
  /** RN-EXPORT-002: o comando deste resultado, com o filtro, é só leitura e não gravou: o "Exportar…" vale. Nulo quando a página não o disse. */
  read?: boolean | null;
  /** RN-SQL-024: quantos comandos que podem trocar o esquema ou o banco a sessão já tinha executado; ausente sem nenhum. Entra na identidade do alvo do SQL. */
  schemaChanges?: number;
};

/**
 * O que um "Carregar mais" fez: trouxe a página (`loaded`); não havia o que ler (`end`, sem `hasMore`); não leu porque a aba estava ocupada (`busy`); achou o
 * cursor fechado ou a sessão caída (`closed`); a leitura falhou (`failed`, com a mensagem do banco, como veio, ou a da API; nula quando foi cancelada); ou a
 * aba saiu de cena, outro comando tomou o lugar, ou nada estava na tela (`gone`).
 */
export type LoadMoreOutcome = { kind: "loaded" } | { kind: "end" } | { kind: "busy" } | { kind: "closed" } | { kind: "failed"; message: string | null } | { kind: "gone" };

export type AffectedState = { status: "affected"; rowsAffected: number; elapsedMs: number };

/**
 * O comando foi cancelado e nada dele ficou (RN-SQL-010): não é erro, e a área de resultado só diz que foi
 * cancelado. Quem diz é a API, com `outcome: "canceled"` (Ruling 135), e não o SQLSTATE nem o texto, que
 * mudam de banco para banco.
 */
export type CancelledState = { status: "cancelled" };

/**
 * `database`: o banco executou o comando e respondeu com erro; a mensagem dele, como veio, com o
 * SQLSTATE e a posição quando há. `connection`: a mensagem do banco para a conexão que não abriu.
 * `api`: a frase da API (`title` e `detail`) para o comando que ela não aceita (RN-SQL-003).
 * `driver`: o driver do banco da conexão não está instalado (RN-DRIVER-006); a frase é da API e a área de resultado
 * oferece "Instalar driver". Como `connection`, não é resultado de comando.
 * `errorAt` é a posição do erro no texto do editor, enquanto ele não for editado.
 */
export type ErrorState = {
  status: "error";
  source: "database" | "connection" | "api" | "driver";
  title: string;
  message: string | null;
  sqlState: string | null;
  errorAt: number | null;
  /** Só em `driver`: o driver que falta, quando a API o diz (seção 16); a tela de Drivers aponta a linha dele. */
  driverID?: string;
  /**
   * Só em `api`: o comando rodou e a API desfez a transação que ele deixou aberta (`executed`, RN-SESSAO-005). Ao contrário da recusa antes de
   * executar, é resultado de um comando aceito: ele tomou o lugar do resultado anterior, cujo cursor fechou.
   */
  executed?: true;
};

/**
 * O resultado de um comando que a API aceitou: as linhas, as linhas afetadas, ou o erro com que o
 * banco respondeu. É o que fica na tela até a API aceitar outro comando.
 */
export type ResultState = RowsState | AffectedState | CancelledState | ErrorState;

export type RunnerState =
  | { status: "idle" }
  /**
   * `previous` é o resultado que estava na tela quando o comando começou: ele continua lá até a API
   * aceitar o comando novo, e volta a ser o estado se ela não aceitar. `auto`: é a execução da atualização automática (RN-GRADE-014), que a área de
   * resultado não esmaece e que não ocupa a aba para a pessoa nem para o bloqueio por inatividade (`isPersonBusy`).
   */
  | { status: "running"; cancelling: boolean; previous: ResultState | null; auto?: true }
  | RowsState
  | AffectedState
  | CancelledState
  /** O comando não foi enviado, e a área de resultado diz por quê (RN-SQL-001: mais de um comando na seleção). */
  | { status: "notice"; message: string }
  | VariableErrorsState
  | ErrorState;

/**
 * O estado, se ele é o resultado de um comando que a API aceitou (o cancelado também: ele rodou; e o controle de
 * transação que rodou e foi desfeito, `executed`). A frase de "N comandos", a da API para o controle de transação
 * recusado antes de executar e a mensagem da conexão que não abriu dizem por que um comando não rodou: não são
 * resultado, e a recusa seguinte ocupa o lugar delas.
 */
function resultOf(state: RunnerState): ResultState | null {
  if (state.status === "rows" || state.status === "affected" || state.status === "cancelled") return state;
  return state.status === "error" && (state.source === "database" || state.executed === true) ? state : null;
}

/**
 * Há comando em andamento na aba: executar, "carregar mais" ou "contar total" (RN-SESSAO-002). A contagem roda em conexão
 * separada, mas é "Cancelar" que a interrompe (RN-SQL-010): enquanto ela roda a aba também está ocupada. É também o que o
 * bloqueio por inatividade (RN-SEG-001) chama de comando em andamento.
 */
export function isBusyState(state: RunnerState): boolean {
  return state.status === "running" || (state.status === "rows" && (state.loadingMore || state.counting));
}

/** A execução da atualização automática (RN-GRADE-014) está em andamento. */
export function isAutoRun(state: RunnerState): boolean {
  return state.status === "running" && state.auto === true;
}

/**
 * Há um comando DA PESSOA em andamento: o que ela pediu (executar, "carregar mais", contar). É o "ocupado" da tela (os botões que viram "Cancelar", o
 * que se desabilita, as teclas que não fazem nada) e do bloqueio por inatividade (RN-SEG-001). A execução da atualização automática (RN-GRADE-014) não
 * conta: a tela não pode mudar a cada 5 s, o que a pessoa pede enquanto ela roda é atendido (o comando da pessoa toma o lugar dela; "carregar mais" e
 * contar esperam por ela), e uma consulta repetida a cada 5 s recomeçaria a contagem do bloqueio a cada execução, e o Prism nunca bloquearia.
 */
export function isPersonBusy(state: RunnerState): boolean {
  return isBusyState(state) && !isAutoRun(state);
}

/**
 * RN-NOTIF-001: um comando da pessoa terminou (executar, o script, contar o total; "carregar mais" não conta). `elapsedMs` é o que ela esperou, da ordem ao
 * fim, com a abertura da sessão, e não o tempo que o banco mediu; `rows`, a conta de linhas quando há uma (`more`: o banco tem mais do que as lidas). Nada do
 * comando nem da mensagem do banco vem aqui.
 */
export type FinishedCommand = { outcome: "done" | "error"; elapsedMs: number; rows: { count: number; more: boolean } | null };

/** O resultado de antes da execução automática que a pessoa interrompeu: o banco executou o comando novo, e o cursor dele fechou (RN-SQL-007). */
function withCursorClosed(result: ResultState | null): ResultState | null {
  return result?.status === "rows" && result.hasMore && !result.cursorClosed ? { ...result, cursorClosed: true } : result;
}

/** As mesmas colunas, na mesma ordem, com o mesmo tipo: a grade de antes serve às linhas novas. */
function sameColumns(a: readonly QueryColumn[], b: readonly QueryColumn[]): boolean {
  return a.length === b.length && a.every((column, index) => column.name === b[index].name && column.type === b[index].type && column.kind === b[index].kind);
}

/**
 * RN-SQL-021: as recusas da API que são do comando, e não da sessão nem da API: o script pergunta o que fazer, como no erro do banco. As outras (a sessão
 * ocupada, a conexão que não abre, a API fora do ar) param o script sem perguntar. Na conexão somente leitura, o comando que não é leitura também
 * (`CONNECTION_READ_ONLY`, RN-PROT-002). RN-VAR-022: os `params` que a API recusa (`QUERY_INVALID`, `QUERY_PARAMETERS_MISMATCH`) são erros do comando, que a
 * conferência da RN-VAR-012 deveria evitar e que chegam com a mensagem da API.
 */
const scriptCommandRefusals = ["TRANSACTION_CONTROL_NOT_SUPPORTED", "COMMAND_NOT_ALLOWED_IN_TRANSACTION", "MULTIPLE_STATEMENTS_NOT_SUPPORTED", "CONNECTION_READ_ONLY", "QUERY_PARAMETERS_MISMATCH", "QUERY_INVALID"] as const;

/** O erro de um comando do script como as Estatísticas e a pergunta o mostram (RN-SQL-009 e 021): o do banco, como veio, ou a frase da API. */
function scriptErrorOf(error: ApiError): ScriptError {
  if (error.code !== "SQL_EXECUTION_FAILED") return { title: error.title, message: error.detail, sqlState: null };
  const outcome = cancelOutcomeOf(error);
  return { title: outcome === null || outcome === "canceled" ? resultCopy.errorTitle : outcomeCopy[outcome], message: error.detail ?? error.title, sqlState: sqlErrorDetails(error.extensions).sqlState };
}

/**
 * RN-VAR-019 e 020: o que o editor entrega à execução com variáveis. `doc` é o texto inteiro do editor (as declarações de cima valem), e `from` a `to` o que vai:
 * a seleção, o texto inteiro (Alt+X) ou o cursor (`from` igual a `to`, no Ctrl+Enter). O banco da aba diz como o texto é lido.
 */
export type DocRange = { doc: ScriptDoc; engine?: Engine; from: number; to: number };

/**
 * Os ganchos da tela na execução com variáveis. A pergunta da proteção (RN-PROT-001) vem no meio dela, depois da avaliação e com os valores calculados, e por isso
 * a tela a entrega ao executor: `confirm` devolve `true` quando nada pergunta, ou a resposta da pessoa. `begin` roda quando a execução vai mesmo começar (o filtro
 * do resultado sai, a área recolhida volta): cancelada a pergunta, ou recusada a execução, não roda.
 */
export type RunHooks = {
  confirm?: (make: MakeQuestion) => true | Promise<boolean>;
  begin?: () => void;
  /** O item do texto que o Ctrl+Enter com variáveis avaliou ou vai enviar (a declaração também): o editor o destaca por um instante (RN-SQL-018, RN-VAR-025). */
  flash?: (item: { offset: number; text: string }) => void;
  /**
   * RN-VAR-021: a pergunta dos valores que faltam, antes de avaliar: os campos das declarações sem valor do que vai, com os valores da aba para preencher. Devolve
   * o valor de cada campo, pelo índice da declaração, ou nulo (o Esc): nada roda.
   */
  ask?: (question: ValuesQuestion) => Promise<ReadonlyMap<number, Value> | null>;
  /**
   * RN-VAR-026 e 027: o "Executar com valores…" pela barra do editor: a pergunta é o diálogo inteiro (`ask`, no modo `full`), com um campo por declaração do topo, e o
   * valor escrito num campo vale no lugar da expressão (a origem "diálogo").
   */
  withValues?: boolean;
};

/**
 * O que a avaliação de uma atribuição na vez dela deu (RN-VAR-022): o valor, com as linhas que a consulta leu (`rows`, só na consulta, RN-VAR-011); o erro da
 * declaração (só "Parar" e "Tentar de novo"); ou o fim do script sem perguntar (`end`): o que não é da declaração (a sessão que caiu, a API fora do ar) e o "Cancelar"
 * durante a consulta (RN-SQL-022). `reached`: a consulta chegou à sessão, e daí em diante ela não reabre em silêncio (RN-SQL-021).
 */
type DeclarationOutcome = ({ ok: true; stored: StoredValue; rows?: number } | { ok: false; error: ScriptError; end?: "stopped" | "cancelled" }) & { reached?: boolean };

/**
 * RN-VAR-022: uma declaração ou reatribuição do script. `stored` é o valor que a avaliação de antes da pergunta já deu (RN-VAR-012), e o laço só o toma; sem ele
 * (a que depende do banco, e o "Tentar de novo" depois de um erro), `evaluate` a avalia agora, na vez dela. Nulo: a aba foi solta, ou o "Cancelar" chegou antes de
 * a consulta sair. `reopen` diz se a sessão que caiu ainda reabre (nada do script foi respondido).
 */
type DeclarationStep = { stored: StoredValue | null; evaluate: (reopen: boolean) => Promise<DeclarationOutcome | null> };

/** RN-VAR-019 e 022: o comando que usa um valor do banco só se troca pelos marcadores na vez dele; o que não pôde ser montado é um erro do comando. */
type LateBind = () => { ok: true; target: RunTarget } | { ok: false; error: ScriptError };

/** RN-VAR-022 e 034: as recusas da consulta da variável que são erros da declaração (só "Parar" e "Tentar de novo"); as outras param o script sem perguntar. */
const variableQueryRefusals = ["SQL_EXECUTION_FAILED", "VARIABLE_QUERY_NOT_READ", "VARIABLE_QUERY_TOO_LARGE", "QUERY_INVALID", "QUERY_PARAMETERS_MISMATCH", "MULTIPLE_STATEMENTS_NOT_SUPPORTED"];
/** RN-VAR-022: as recusas da rota dos valores que são erros da declaração do `random.of`, com "Parar" e "Tentar de novo". */
const sampleRefusals = ["SQL_EXECUTION_FAILED", "VALUES_INVALID", "VALUES_TABLE_NOT_FOUND"];

/** O que a avaliação das declarações deu (RN-VAR-012): o valor de cada atribuição avaliada, na ordem; ou os erros, com a linha de cada um. */
type Evaluated = { ok: true; results: Map<number, StoredValue> } | { ok: false; errors: VariableErrorLine[] };

const lineOf = (error: Pick<ItemDiagnostic, "message" | "offset" | "line" | "column">): VariableErrorLine => ({ line: error.line, column: error.column, message: error.message, offset: error.offset });

export type QueryRunner = {
  /**
   * RN-VAR-023: os valores das variáveis da aba. O executor os escreve; o painel Variáveis, o editor e a passagem da aba para outra janela os leem. Saem quando o
   * executor é aposentado (`retire`: aba fechada, banco ou conexão trocados, bloqueio).
   */
  values: TabValuesStore;
  /** RN-VAR-020 e 024: o pedido de trazer o painel Variáveis à frente (o Ctrl+Enter numa declaração, o script sem comando). */
  reveal: RevealStore;
  /**
   * RN-VAR-020: o Ctrl+Enter com variáveis: o item do cursor (ou da seleção). A declaração é avaliada, com as de que depende; o comando é executado com os
   * valores da aba, depois de avaliar o que ela não tem em dia. O resultado que estava na tela fica quando só uma declaração foi avaliada.
   */
  runItem: (request: DocRange, hooks?: RunHooks) => Promise<void>;
  /** RN-VAR-019: o Alt+X com variáveis: os itens da seleção ou do texto inteiro, na ordem, com a conferência, a avaliação e a pergunta da proteção antes do primeiro. */
  runScriptDoc: (request: DocRange, hooks?: RunHooks) => Promise<void>;
  subscribe: (listener: () => void) => () => void;
  getState: () => RunnerState;
  /**
   * Devolve a recusa do filtro do resultado (`FILTER_INVALID`), quando é ela; o resto vai à área de resultado e aos avisos, como sempre. O comando aceito
   * troca os resultados de um script (RN-SQL-020), menos com `keepScript`: o filtro do resultado do último comando do script muda só ele.
   */
  run: (target: RunTarget, options?: { keepScript?: boolean; confirmed?: boolean }) => Promise<FilterRefusal | void>;
  /**
   * RN-SQL-019: executa os comandos, um por vez, na ordem, na sessão da aba. O estado do script (as abas, as Estatísticas, a pergunta de erro) está em
   * `script`; o do executor fica "executando" enquanto ele roda, e no fim é o do último comando executado.
   */
  runScript: (commands: readonly RunTarget[], options?: { confirmed?: boolean }) => Promise<void>;
  /**
   * RN-SQL-020: "Executar este comando", de uma aba guardada do script: executa só ele, como o Ctrl+Enter nele, e troca os resultados do script pelo dele. O
   * lugar no texto é o de quando o script rodou: o texto editado depois disso não ganha a marca do erro.
   */
  runCommand: (target: RunTarget, options?: { confirmed?: boolean }) => Promise<void>;
  /** RN-SQL-019 a 022: o script da aba (nulo sem script), e a resposta da pergunta de erro. */
  script: { subscribe: (listener: () => void) => () => void; getState: () => ScriptRun | null; decide: (choice: ScriptChoice) => void };
  /**
   * RN-TX-001 a 014: o modo de transação da aba e a transação manual dela, que cada resposta da API atualiza. `setMode` troca o modo (na sessão aberta,
   * pela API; sem ela, vale na abertura) e diz se trocou: sair do Commit manual com a transação aberta é recusado, e quem chama pergunta antes (RN-TX-005).
   * `end` é o "Commit" (`true`) e o "Rollback" (`false`) da barra do editor, e diz se a transação acabou. `note` recebe o `transaction` de uma resposta que não
   * passa pelo executor (o "Salvar" da grade, RN-EDIT-005).
   */
  transaction: Pick<TransactionStore, "subscribe" | "getState"> & { setMode: (mode: TransactionMode) => Promise<boolean>; setIsolationLevel: (isolationLevel: IsolationLevel) => Promise<boolean>; end: (commit: boolean) => Promise<boolean>; note: (wire: unknown) => void };
  /** Executa de novo o comando das linhas que estão na tela, e nunca outro: é o que o aviso de cursor fechado oferece. */
  rerun: (options?: { confirmed?: boolean }) => Promise<void>;
  cancel: () => Promise<void>;
  /**
   * RN-GRADE-014: resolve quando não há execução automática em andamento, nem a que a pessoa interrompeu e ainda ocupa a sessão. "Exportar CSV" espera por
   * ela (as linhas e os valores completos são os do resultado novo), e levar a aba para outra janela também (`handOffTab`: a outra janela recebe a sessão
   * livre, com o resultado e o cursor que a tela mostra).
   */
  autoRunSettled: () => Promise<void>;
  /**
   * "Carregar mais" (RN-SQL-005): a página seguinte do cursor. Diz o que houve (`LoadMoreOutcome`), para quem carrega as linhas que faltam de uma vez
   * (RN-GRADE-023, `useRecordEdits`) seguir, parar ou recusar com o motivo; os avisos de sempre (o cursor fechado, a falha do banco) saem como antes.
   */
  loadMore: () => Promise<LoadMoreOutcome>;
  countTotal: () => Promise<void>;
  /**
   * O texto do editor mudou: a posição do erro era a do texto enviado. Desfaz a marca que estiver
   * na tela, e o erro do comando que ainda roda chega sem posição.
   */
  textEdited: () => void;
  /** A sessão da aba na API, ou nula antes da primeira execução e depois de solta: a edição das células grava nela (seção 22). */
  sessionOf: () => string | null;
  /**
   * RN-EDIT-009: um Salvar da edição gravou tudo no resultado `resultId`, e a grade fica com o que foi salvo, sem executar de novo (a aba de
   * consulta). Salvar é um comando na sessão: o cursor que estava aberto fechou, e "carregar mais" dá lugar a "executar de novo". Com outro
   * resultado na tela, ou um comando em andamento, nada muda. RN-SQL-023: o resultado pode ser o de uma aba guardada do script, que fica com o que foi
   * salvo; o cursor que fecha é o do resultado do último comando, e a aba dele passa ao "executar de novo".
   */
  keepSaved: (resultId: string, saved: { rows: QueryRow[]; truncated: ReadonlyMap<number, ReadonlySet<number>>; generated: ReadonlyMap<number, ReadonlySet<number>>; sourceRows?: readonly (number | null)[] }) => void;
  /**
   * Solta a aba da sessão dela (fechar a aba, desconectar, conexão excluída) e devolve o que há
   * para encerrar na API. O que estava a caminho chega e não muda mais nada.
   */
  release: () => { sessionId: string | null; busy: boolean };
  /**
   * A atualização automática da aba (RN-GRADE-014): ligar com um intervalo, trocá-lo, desligar (o que abandona a execução dela em andamento), e as pausas que
   * a vista pede. Soltar e aposentar o executor a desligam; um comando da pessoa que não é o mesmo também, e a sessão que cai e fica caída.
   */
  autoRefresh: AutoRefreshControl;
  /**
   * Tira o executor de cena de vez (a aba fechou, o cofre bloqueou, o provedor saiu): como `release()`, e além disso ele volta ao
   * começo, sem resultado, e **recusa** `run`, `loadMore` e `countTotal` (não executa nada, não abre sessão, não avisa). Um painel que
   * ainda o segure por um instante, antes de redesenhar com o executor novo, não consegue rodar um comando órfão: que a tela não
   * mostra, que Cancelar não alcança e que o bloqueio por inatividade não vê. Não serve ao "Desconectar", que solta a sessão mas
   * continua usando o executor: ali é `release()`.
   */
  retire: () => { sessionId: string | null; busy: boolean };
};

type QueryRunnerOptions = {
  /** Nulo na aba de um script cuja conexão não existe mais (RN-SCRIPT-003): ela não executa nada até a pessoa escolher uma, e quem escolhe troca o executor. */
  connectionId: string | null;
  /** RN-ARVORE-006: outro banco do servidor da conexão, de onde a aba foi aberta; sem ele, o banco da conexão. */
  database?: string;
  queryClient: QueryClient;
  toast: ReturnType<typeof useToast>;
  /** A sessão da aba mudou: aberta na primeira execução, trocada quando cai, nula quando a API já não a tem. */
  onSession: (sessionId: string | null) => void;
  /**
   * RN-ABAS-002: a aba chegou de outra janela, com o resultado que estava na tela (parado: a aba ocupada não muda de janela) e a sessão que já tinha,
   * com o cursor aberto nela. Nada é executado: "Carregar mais" continua de onde parou.
   */
  initial?: { state?: RunnerState; sessionId?: string | null; /** RN-VAR-023: os valores das variáveis que vieram com a aba. */ values?: TabValuesSnapshot; transaction?: Partial<Pick<TabTransaction, "mode" | "isolationLevel">> };
  /** RN-VAR-014: quem avalia as declarações (o Worker). Sem ele, o hospedeiro do pacote, aberto no primeiro uso; os testes passam um que avalia no mesmo processo. */
  evaluator?: Evaluator;
  /** O nome da aba agora (ela pode ter sido renomeada ou salva como script): o aviso do fim do script o diz (RN-SQL-020). Sem ele, o aviso não diz a aba. */
  title?: () => string | null;
  /** Grava a origem do comando no diário e invalida a lista do histórico (RN-HIST-002). */
  journal?: boolean;
  /** RN-NOTIF-001: um comando da pessoa terminou, bem ou com erro. O que ela cancelou, e o da aba que saiu de cena, não chegam aqui. */
  onFinished?: (end: FinishedCommand) => void;
};

function withTruncated(current: ReadonlyMap<number, ReadonlySet<number>>, cells: [number, number][], rowOffset: number): ReadonlyMap<number, ReadonlySet<number>> {
  if (cells.length === 0) return current;

  const next = new Map(current);
  const owned = new Set<number>();
  // Os índices da API são relativos à página (seção 6).
  for (const [row, column] of cells) {
    const absolute = rowOffset + row;
    let set = next.get(absolute) as Set<number> | undefined;
    if (set === undefined) {
      set = new Set<number>();
      next.set(absolute, set);
      owned.add(absolute);
    } else if (!owned.has(absolute)) {
      set = new Set(set);
      next.set(absolute, set);
      owned.add(absolute);
    }
    set.add(column);
  }
  return next;
}

/**
 * O que uma aba executa e mostra (RN-SQL-001 a 013): a sessão dela, o comando em andamento e o
 * resultado. É um objeto fora do React, guardado pelo `WorkbenchProvider`, acima das rotas: trocar
 * de aba ou ir a Conexões não interrompe o comando nem apaga o resultado, e duas abas rodam ao
 * mesmo tempo, cada uma na sua sessão (RN-SESSAO-001).
 *
 * As chamadas passam pelo cache de mutações, como qualquer `mutationFn`: a falha que a aba não
 * trata no lugar chega ao aviso central (RN-AVISO-004). As que ela trata voltam como valor
 * (`allowRefusal`) e viram o estado da área de resultado, com o aviso próprio de cada uma.
 *
 * O resultado que está na tela só é substituído quando a API aceitou um comando novo. O que é
 * recusado antes disso (seleção com mais de um comando, nada para enviar, `SESSION_BUSY`, controle
 * de transação recusado antes de executar, API fora do ar, resposta inválida) deixa o resultado e o
 * cursor dele como estavam, e avisa.
 */
export function createQueryRunner({ connectionId, database, queryClient, toast, onSession, initial, title, evaluator, journal = false, onFinished }: QueryRunnerOptions): QueryRunner {
  let state: RunnerState = initial?.state ?? { status: "idle" };
  /**
   * Buffer mutável de linhas do resultado atual: `loadMore` acrescenta com `push` (crescimento geométrico amortizado O(N) no V8)
   * em vez de `[...current.rows, ...rows]` (que copiava todo o array a cada página em O(N²/P) e fragmentava o Large Object Space).
   */
  let ownedRows: QueryRow[] | null = null;
  let historyTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const values = createTabValuesStore(initial?.values);
  const reveal = createRevealStore();
  const transaction = createTransactionStore(initial?.transaction);
  /** O hospedeiro do Worker, aberto no primeiro uso (RN-VAR-014). */
  let host: Evaluator | null = evaluator ?? null;
  const evaluatorHost = () => (host ??= createEvaluatorHost());
  /** A execução com variáveis avalia e confere antes de o executor ficar "executando" (RN-VAR-019): um pedido só por vez nesse meio-tempo. */
  let preparing = false;

  let sessionId: string | null = initial?.sessionId ?? null;
  /**
   * Cresce quando a aba é solta, e quando o comando da pessoa interrompe a execução automática (RN-GRADE-014): a resposta que chegar depois não acha mais
   * quem a esperava.
   */
  let epoch = 0;
  /** `retire()` foi chamado: o executor saiu de cena e não executa mais nada. */
  let retired = false;
  /** As operações que o executor aposentado já recusou e avisou: cada uma avisa uma vez, para um laço que insista não inundar o registro. */
  const refusedWhenRetired = new Set<string>();

  /**
   * Recusar o que um executor aposentado é pedido é o certo (um painel que ainda o segure não roda comando órfão), mas calado esconderia a regressão:
   * o painel que segura o executor velho e a pessoa que aperta Ctrl+Enter sem que nada aconteça. Fica no registro do processo, e o texto não leva
   * SQL nem dado de banco, só qual operação foi recusada.
   */
  function refuse(operation: "run" | "runScript" | "loadMore" | "countTotal"): void {
    if (refusedWhenRetired.has(operation)) return;

    refusedWhenRetired.add(operation);
    console.warn(`[prism] o executor de uma aba que já saiu de cena (bloqueio, aba fechada ou conexão removida) recusou "${operation}": o painel segurou o executor velho, e nada foi enviado ao banco.`);
  }
  // A chave da grade continua a contar do resultado que veio com a aba.
  let resultId = state.status === "rows" ? state.id : 0;
  /**
   * O usuário pediu o cancelamento do que está em andamento: o comando que ainda não foi enviado não sai, e não se pede duas vezes. O
   * desfecho do comando não é decidido por isto, e sim pelo `outcome` da API (RN-SQL-010, Ruling 135).
   */
  let cancelRequested = false;
  // O aviso das células cortadas já saiu na janela de onde a aba veio.
  let truncationWarned = state.status === "rows" && state.truncated.size > 0;
  /**
   * O texto mudou depois de o comando do editor ser enviado: a posição que o banco apontar já não é a do texto na tela. Só o comando que vem do editor
   * (`run`) o zera: "executar de novo" (o F5) e a execução automática repetem o comando de quando ele foi enviado, com o lugar no texto daquele instante.
   */
  let editedSinceRun = false;
  /**
   * RN-GRADE-014: a execução automática em andamento, ou a que o comando da pessoa interrompeu e que ainda ocupa a sessão (a resposta dela e a do
   * cancelamento ainda não chegaram). O comando da pessoa, "carregar mais", contar, exportar e levar a aba para outra janela esperam por ela.
   */
  let autoBusy: Promise<void> | null = null;
  /** Os erros inesperados que o aviso central já mostrou: a rede de segurança não avisa de novo. */
  const reported = new WeakSet<object>();

  /** RN-SQL-019 a 022: o script da aba (as abas de resultado, as Estatísticas, a pergunta de erro), ou nulo. Tem os seus ouvintes: o relógio da atualização automática não precisa dele. */
  let script: ScriptRun | null = null;
  const scriptListeners = new Set<() => void>();
  let scriptSerial = 0;
  /**
   * A pergunta de erro do script espera a resposta (RN-SQL-021): quem a resolve é a tela (`decide`), a aba solta (`release`, que para o script) ou uma
   * execução nova na aba (`stopPausedScript`, que a responde "Parar").
   */
  let deciding: ((choice: ScriptChoice) => void) | null = null;
  /** O laço do script em andamento (`runScript`), para quem precisa esperar o fim dele: a execução nova que para o script parado na pergunta de erro. */
  let scriptLoop: Promise<void> | null = null;

  function publishScript(next: ScriptRun | null) {
    if (next === script) return;
    script = next;
    for (const listener of scriptListeners) listener();
  }

  /** Um comando novo foi aceito (RN-SQL-020): os resultados do script saem com o resultado que ele substitui. */
  function dropScript() {
    publishScript(null);
  }

  /**
   * RN-NOTIF-001: desde quando a pessoa espera o comando em andamento; nulo quando o fim dele já foi contado, e na execução da atualização automática, que
   * ninguém espera. `sameWait`: as consultas das variáveis terminaram (`assignOutside`), e o comando que as usa vem em seguida: para ela é uma espera só.
   */
  let awaitedSince: number | null = null;
  let sameWait = false;

  function set(next: RunnerState) {
    if (isAutoRun(next)) awaitedSince = null;
    else if (isPersonBusy(next) && !isPersonBusy(state)) {
      if (!sameWait) awaitedSince = performance.now();
      sameWait = false;
    }
    state = next;
    for (const listener of listeners) listener();
  }

  /** RN-NOTIF-001: o comando da pessoa terminou. O que ela cancelou não conta, nem quando o cancelamento chegou tarde. */
  function finished(outcome: FinishedCommand["outcome"], rows: FinishedCommand["rows"] = null) {
    const since = awaitedSince;
    awaitedSince = null;
    sameWait = false;
    if (since !== null && !cancelRequested) onFinished?.({ outcome, elapsedMs: performance.now() - since, rows });
  }

  function patchRows(patch: Partial<RowsState>) {
    if (state.status === "rows") set({ ...state, ...patch });
  }

  function setSession(id: string | null) {
    sessionId = id;
    onSession(id);
  }

  /**
   * A sessão caiu e fica caída (a API já não a conhece, e ninguém a reabre agora): a atualização automática para, com a nota, e não abre outra sozinha
   * (RN-GRADE-014, RN-SESSAO-004). O comando da pessoa que a reabre e executa não chama isto: o mesmo comando (o F5) a mantém ligada.
   */
  function sessionLost() {
    // RN-TX-008: a transação manual some com a sessão; a aba diz quantos comandos não foram confirmados.
    const lost = transaction.getState();
    if (lost.open) toast.warning(transactionCopy.toasts.lost(lost.commands));
    transaction.set(closedTransaction);
    setSession(null);
    autoRefresh.lost();
  }

  /**
   * RN-TX-003, 008 e 009: o estado da transação que a resposta (ou a recusa) traz vira o da aba. A transação que estava aberta e foi desfeita sem a pessoa
   * pedir (`transactionUndone`) é avisada aqui, uma vez, com os comandos que se perderam.
   */
  function noteTransaction(result: ApiResult<unknown>) {
    const carried = (result.ok ? result.data : result.error.extensions) as { transaction?: unknown; transactionUndone?: unknown } | null | undefined;
    const before = transaction.getState();
    const wire = transactionOf(carried?.transaction);
    if (carried?.transactionUndone === true && before.open) toast.warning(transactionCopy.toasts.undone(before.commands));
    if (wire !== null) transaction.set(fromWire(wire));
    else if (carried?.transactionUndone === true) transaction.set(closedTransaction);
  }

  /**
   * RN-SESSAO-002: a sessão executa um comando por vez, e "carregar mais" é um comando. A contagem
   * deixa a aba ocupada também, para o botão de cancelar ter uma coisa só a cancelar.
   */
  const isBusy = () => isBusyState(state);

  /**
   * Tira a aba do que estava em andamento: o comando que rodava volta ao resultado que estava na
   * tela (ou ao começo, sem resultado); a página e a contagem, ao resultado como estava.
   */
  function settle() {
    if (state.status === "running") set(state.previous ?? { status: "idle" });
    else if (state.status === "rows" && (state.loadingMore || state.counting || state.cancelling)) set({ ...state, loadingMore: false, counting: false, cancelling: false });
  }

  /**
   * A rede de segurança de executar, carregar mais e contar: um erro que ninguém previu (o que não
   * é recusa da API) não deixa a aba em "Executando…" para sempre. Ela volta ao que mostrava, e o
   * aviso sai uma vez só: pelo aviso central, se o erro passou por ele, ou daqui.
   */
  async function guarded(work: () => Promise<void>): Promise<void> {
    const started = epoch;
    try {
      await work();
    } catch (error) {
      // A aba foi solta depois de este comando começar: o que estiver em andamento agora é de outro comando, e não é dele que o erro fala.
      if (started !== epoch) return;
      const awaited = isPersonBusy(state);
      settle();
      if (awaited) finished("error");
      if (!(typeof error === "object" && error !== null && reported.has(error))) toast.error(copy.unexpectedError);
    }
  }

  /**
   * Uma chamada da aba. `handled` diz, quando a resposta chega, se a recusa é das que a aba trata no
   * lugar; as demais lançam dentro da mutação, viram o aviso central e voltam aqui como valor, só
   * para o estado sair de "executando". Com a aba já solta, nada é avisado.
   */
  async function call<T>(request: () => Promise<ApiResult<T>>, handled: (error: ApiError) => boolean = () => false): Promise<ApiResult<T>> {
    const started = epoch;
    try {
      return await throughMutationCache(queryClient, async () => {
        const result = await request();
        if (started === epoch) noteTransaction(result);
        // `allowRefusal` sem códigos lança a recusa que a aba não trata.
        return started !== epoch || result.ok || handled(result.error) ? result : allowRefusal(result);
      });
    } catch (error) {
      if (error instanceof ApiRequestError) return { ok: false, error: error.error };
      if (typeof error === "object" && error !== null) reported.add(error);
      throw error;
    }
  }

  /**
   * Abre a sessão da aba na primeira execução (RN-SESSAO-001) e envia o comando. Se a API já não
   * conhece a sessão (ela caiu), abre outra e repete uma vez (seção 7). `null` quando não há o que
   * mostrar: a aba foi solta, ou o comando foi cancelado antes de ser enviado. `reopen` falso é a execução automática (RN-GRADE-014) e o script depois
   * do primeiro comando respondido (RN-SQL-021): a sessão que caiu fica caída, e a resposta é a da API. `handled`: as recusas que quem chama trata a mais
   * (as do comando, no script). `keep`: os resultados das abas do script que ficam na tela, e que a API continua guardando para a edição (RN-SQL-024).
   */
  function journalInfo(target: RunTarget, origin: QueryOrigin, wasConfirmed?: boolean, scriptRunID?: string): ExecuteQueryJournal | undefined {
    const historyText = target.sent !== undefined && target.sql !== target.sent.sql ? target.sql : undefined;
    if (!journal && wasConfirmed !== true) return undefined;
    return {
      ...(journal ? { origin } : {}),
      ...(journal && historyText !== undefined ? { historyText } : {}),
      ...(wasConfirmed === true ? { confirmed: true } : {}),
      ...(journal && scriptRunID !== undefined ? { scriptRunID } : {}),
    };
  }

  function clearHistoryTimer() {
    if (historyTimer !== null) {
      clearTimeout(historyTimer);
      historyTimer = null;
    }
  }

  function refreshHistory(origin?: QueryOrigin) {
    clearHistoryTimer();
    if (!journal || origin === "auto-refresh") return;
    if (typeof (queryClient as { invalidateQueries?: unknown }).invalidateQueries === "function") {
      void queryClient.invalidateQueries({ queryKey: ["journal", "history"] });
      void queryClient.invalidateQueries({ queryKey: ["user-journal"] });
    }
  }

  /** Durante paginações seguidas (`loadMore`), agrupa a invalidação do Histórico para evitar milhares de refetches por segundo. */
  function scheduleLoadMoreHistoryRefresh(hasMore: boolean) {
    if (!journal) return;
    if (!hasMore) {
      refreshHistory();
      return;
    }
    if (historyTimer !== null) return;
    historyTimer = setTimeout(() => {
      historyTimer = null;
      refreshHistory();
    }, 1500);
  }

  function rowsPerPagePreference(): number {
    const userName = typeof (queryClient as { getQueryData?: unknown }).getQueryData === "function" ? queryClient.getQueryData(sessionQuery.queryKey)?.userName : undefined;
    return (userName === undefined || userName === null ? defaultPreferences : preferencesStore.get(userName)).results.rowsPerPage;
  }

  function execute(connection: string, sql: string, started: number, filter: string | undefined, reopen: boolean, handled: readonly string[] = [], keep: readonly string[] = [], params: readonly QueryParam[] = [], meta?: ExecuteQueryJournal): Promise<ApiResult<QueryResult> | null> {
    return inSession(
      connection,
      started,
      reopen,
      ["SQL_EXECUTION_FAILED", "TRANSACTION_CONTROL_NOT_SUPPORTED", "CONNECTION_READ_ONLY", ...handled, ...(filter === undefined ? [] : ["FILTER_INVALID"])],
      async (session) => {
        const rowsPerPage = rowsPerPagePreference();
        const pageSize = rowsPerPage === defaultPreferences.results.rowsPerPage ? undefined : rowsPerPage;
        const result = await executeQuery(session, sql, filter, keep, params, meta, pageSize);
        refreshHistory(meta?.origin);
        return result;
      },
    );
  }

  /**
   * O pedido `request` na sessão da aba, que abre na primeira vez (RN-SESSAO-001) e reabre uma vez quando caiu (o que `execute` diz). `handled`: as recusas que quem
   * chama trata no lugar. A consulta de uma variável (RN-VAR-034) também vai por aqui.
   */
  async function inSession<T>(connection: string, started: number, reopen: boolean, handled: readonly string[], request: (session: string) => Promise<ApiResult<T>>): Promise<ApiResult<T> | null> {
    for (let reopened = false; ; reopened = true) {
      let id = sessionId;

      if (id === null) {
        // RN-TX-001: a sessão começa no modo da aba; sem o Commit manual, o pedido vai como sempre foi.
        const opened = await call(() => openDatabaseSession(connection, database, transaction.getState().mode === "manual" ? "manual" : undefined, transaction.getState().isolationLevel !== "default" ? transaction.getState().isolationLevel : undefined));
        if (started !== epoch) {
          // A aba foi solta enquanto a sessão abria: ninguém mais a usaria nem a fecharia.
          if (opened.ok) void call(() => closeDatabaseSession(opened.data.id), codes("DATABASE_SESSION_NOT_FOUND")).catch(() => undefined);
          return null;
        }
        if (!opened.ok) {
          // RN-TX-013: o banco sem log de transação não tem Commit manual. O comando não foi executado; a aba passa a Auto-commit (o aviso central diz por quê).
          if (opened.error.code === "TRANSACTIONS_NOT_AVAILABLE") transaction.set({ mode: "autoCommit", isolationLevel: "default", available: false });
          // A sessão que caiu não reabriu: a aba segue sem ela.
          if (reopened) autoRefresh.lost();
          // RN-TRANSF-016: a conexão sem usuário ou sem senha não chega ao driver. A aba fica com o resultado de antes e o comando sem executar (o erro de
          // campo não vira aviso), e o "Editar conexão" dela abre, com o que falta.
          const missingField = credentialsMissingField(opened.error);
          if (missingField !== null) credentialsRequests.request(connection, missingField);
          return opened;
        }

        id = opened.data.id;
        setSession(id);
        transaction.set({ available: opened.data.transactionsAvailable ?? true });
        if (reopened) toast.warning(copy.sessionReopened);
        if (cancelRequested) {
          settle();
          return null;
        }
      }

      const session = id;
      // RN-PROT-002: a recusa do somente leitura é tratada no lugar, como a do controle de transação: a frase da API, e o resultado de antes fica.
      const result = await call(() => request(session), codes(...handled, ...(reopened ? [] : ["DATABASE_SESSION_NOT_FOUND"])));
      if (started !== epoch) return null;
      if (result.ok || result.error.code !== "DATABASE_SESSION_NOT_FOUND") return result;

      // Reabrir é do comando da pessoa (`reopen`), uma vez; fora isso a sessão fica caída. RN-TX-008: no Commit manual com a transação aberta, a sessão
      // perdida não é reaberta em silêncio, e o comando não é repetido: os de antes dele se perderam, e a pessoa executa de novo numa transação nova.
      if (!reopen || reopened || cancelRequested || transaction.getState().open) {
        sessionLost();
        return result;
      }
      setSession(null);
    }
  }

  /**
   * O que fica na área de resultado quando o comando não deu resultado. `previous` é o resultado
   * que estava na tela: linhas, linhas afetadas ou um erro de SQL.
   *
   * O erro de SQL substitui o que estava lá: o banco executou o comando novo e fechou o cursor
   * anterior. É a mensagem dele, como veio (decisão 4 da seção 8), com as linhas de detalhe e de
   * dica que mandar. Depois de um pedido de cancelamento, quem diz o desfecho é a API (`outcome`,
   * RN-SQL-010 e Ruling 135): com `canceled` fica "Comando cancelado."; com `unknown` e `partial` o
   * detalhe dela fica como erro do banco, e o aviso diz que o desfecho é incerto ou que o que o
   * comando gravou ficou. Nunca o SQLSTATE nem o texto: cada banco tem os seus.
   *
   * O controle de transação que rodou (`executed`, RN-SESSAO-005) também substitui: a API desfez a
   * transação que ele deixou aberta, e o cursor anterior fechou.
   *
   * A recusa do somente leitura (`CONNECTION_READ_ONLY`, RN-PROT-002) é como a do controle de transação
   * antes de executar: nada foi ao banco, o cursor anterior continua aberto e o resultado de antes fica, com
   * a frase da API no aviso; sem resultado na tela, a frase vai à área de resultado.
   *
   * Nos outros casos a API não aceitou comando nenhum, e `previous` continua na tela: o aviso diz
   * o que houve. Sem resultado na tela, a área de resultado mostra a frase da API para o controle
   * de transação (RN-SQL-003) e a mensagem do banco para a conexão que não abriu (seção 7).
   */
  function failed(error: ApiError, target: RunTarget, previous: ResultState | null, notify = true): RunnerState {
    const message = error.detail ?? error.title;

    if (error.code === "SQL_EXECUTION_FAILED") {
      const outcome = cancelOutcomeOf(error);
      if (outcome === "canceled") {
        if (notify) toast.warning(copy.commandCancelled);
        return { status: "cancelled" };
      }

      const { sqlState, position } = sqlErrorDetails(error.extensions);
      // O script (RN-SQL-021) diz o erro na pergunta e nas Estatísticas, e avisa uma vez, no fim.
      if (notify) {
        if (outcome === null) toast.error(copy.commandFailed);
        else toast.warning(outcomeCopy[outcome]);
      }
      // RN-GRADE-011: com o filtro do resultado, o banco executou o comando que a API montou, e a posição é dele, e não do texto do editor.
      // RN-SQL-009: a posição é a do texto enviado; com variáveis, o mapa das posições a leva ao texto do editor.
      const where = position === null ? null : target.sent === undefined ? target.offset + utf16IndexOf(target.sql, position) : editorOffset(target.offset, target.sent, position);
      const marked = where === null || editedSinceRun || target.filter !== undefined ? null : where;
      return { status: "error", source: "database", title: resultCopy.errorTitle, message, sqlState, errorAt: marked };
    }

    if (error.code === "TRANSACTION_CONTROL_NOT_SUPPORTED") {
      const executed = wasExecuted(error);
      if (previous !== null && !executed) {
        if (notify) toast.error(error.title, error.detail ?? undefined);
        return previous;
      }
      if (notify) toast.error(copy.commandFailed);
      return { status: "error", source: "api", title: error.title, message: error.detail, sqlState: null, errorAt: null, ...(executed ? { executed: true as const } : {}) };
    }

    // RN-PROT-002: o comando que não é leitura numa conexão somente leitura. A API recusou antes de ir ao banco: o resultado e o cursor dele ficam.
    if (error.code === "CONNECTION_READ_ONLY") {
      if (previous !== null) {
        if (notify) toast.error(error.title, error.detail ?? undefined);
        return previous;
      }
      if (notify) toast.error(copy.commandFailed);
      return { status: "error", source: "api", title: error.title, message: error.detail, sqlState: null, errorAt: null };
    }

    // Daqui em diante o aviso central já disse o que houve.
    if (previous !== null) return previous;
    if (error.code === "DATABASE_CONNECTION_FAILED") return { status: "error", source: "connection", title: resultCopy.errorTitle, message, sqlState: null, errorAt: null };
    if (error.code === driverNotInstalledCode) return { status: "error", source: "driver", title: resultCopy.driverMissingTitle, message, sqlState: null, errorAt: null, driverID: driverIdOf(error.extensions) };
    return { status: "idle" };
  }

  /** RN-AVISO-003: valores cortados avisam uma vez por resultado, e não a cada página. */
  function warnTruncated(page: QueryPage) {
    if (page.truncatedCells.length === 0 || truncationWarned) return;
    truncationWarned = true;
    toast.warning(copy.valuesTruncated);
  }

  function closeCursor() {
    patchRows({ cursorClosed: true });
    toast.warning(copy.cursorClosed);
  }

  /**
   * O aviso de "carregar mais" e de "contar total" que terminaram depois de um pedido de cancelamento (RN-SQL-010): a API diz o desfecho
   * (`outcome`), e as linhas ficam na tela. `canceled` é "Comando cancelado."; `unknown` e `partial` levam o detalhe da API no aviso, porque aqui
   * não há área de resultado para ele. Sem `outcome` o erro é do banco, e o aviso central já o mostrou.
   */
  function warnOutcome(error: ApiError) {
    const outcome = cancelOutcomeOf(error);
    if (outcome === "canceled") toast.warning(copy.commandCancelled);
    else if (outcome !== null) toast.warning(outcomeCopy[outcome], error.detail ?? undefined);
  }

  function setCancelling(cancelling: boolean) {
    if (state.status === "running") set({ ...state, cancelling });
    else patchRows({ cancelling });
  }

  /**
   * RN-GRADE-014: o comando da pessoa toma o lugar da execução automática em andamento. Ela é abandonada: a resposta dela não acha mais quem a esperava
   * (`epoch`), e não muda a tela nem avisa; o relógio esquece dela (`yielded`); e a API recebe o cancelamento, calado (o que ele responder não interessa à
   * pessoa). Devolve quando a sessão estiver livre: a resposta dela e a do cancelamento chegaram, e o cancelamento não alcança o comando da pessoa.
   */
  function abandonAuto(): Promise<void> {
    const running = autoBusy ?? Promise.resolve();
    epoch++;
    autoRefresh.yielded();
    const session = sessionId;
    const cancelled =
      session === null
        ? Promise.resolve()
        : call(
            () => cancelQuery(session),
            () => true,
          ).then(
            () => undefined,
            () => undefined,
          );
    return holdAuto(Promise.all([running, cancelled]).then(() => undefined));
  }

  /**
   * RN-GRADE-014: a pessoa desligou ("Desligar", o X) com a execução automática em andamento. Ela é abandonada como quando o comando da pessoa toma o lugar
   * dela (`abandonAuto`): a resposta não muda mais a tela nem avisa, e a API recebe o cancelamento, calado. O resultado de antes volta já, com o cursor
   * fechado (o banco executou o comando dela, RN-SQL-007). Sem isso, ela seguia sem nada na tela dizer, a aba ficava ocupada, e o resultado (ou o erro, com
   * o aviso) chegava depois de desligada.
   */
  function stopAuto() {
    autoRefresh.stop();
    if (!isAutoRun(state)) return;

    const shown = withCursorClosed(state.status === "running" ? state.previous : null);
    void abandonAuto();
    set(shown ?? { status: "idle" });
  }

  /** Junta `work` ao que ocupa a sessão em nome da atualização automática (`autoBusy`), e devolve o todo. */
  function holdAuto(work: Promise<void>): Promise<void> {
    const all = autoBusy === null ? work : Promise.all([autoBusy, work]).then(() => undefined);
    autoBusy = all;
    void all.then(() => {
      if (autoBusy === all) autoBusy = null;
    });
    return all;
  }

  /**
   * Executa o comando. `person`: o do editor (e o dos Registros, do filtro do resultado). `again`: "executar de novo" (o F5), o comando das linhas na tela,
   * com o lugar no texto de quando ele foi enviado. `auto`: a execução da atualização automática (RN-GRADE-014), que não repete o aviso de valores cortados
   * e mantém a grade quando as colunas são as mesmas. O comando da pessoa (`person` e `again`) avisa o relógio antes de enviar (outro comando a desliga) e,
   * com a execução automática em andamento, toma o lugar dela: a aba o mostra rodando desde já, e ele sai quando a sessão estiver livre. `clearsScript`: o
   * comando aceito troca os resultados do script que estiver na tela (RN-SQL-020: o Ctrl+Enter, "Executar este comando"); o F5, o filtro e a execução
   * automática no resultado do último comando do script mudam só ele.
   */
  const runWith = async (target: RunTarget, kind: "person" | "again" | "auto", clearsScript = false, meta?: { origin?: QueryOrigin; confirmed?: boolean }): Promise<FilterRefusal | void> => {
    const auto = kind === "auto";
    let refusal: FilterRefusal | undefined;
    await guarded(async () => {
      if (retired) return refuse("run");
      // RN-SESSAO-002: um comando por vez. A execução automática não segura o comando da pessoa (`isPersonBusy`): ele toma o lugar dela, abaixo.
      if (auto ? isBusy() : isPersonBusy(state) || preparing) return;

      // RN-SQL-001: uma execução leva um comando só. O comando do cursor é sempre um; a seleção pode ter mais, ou nenhum.
      const statements = statementCount(sentTextOf(target), target.engine);
      // O que está na tela: com a execução automática rodando, o resultado de antes dela.
      const previous = state.status === "running" ? state.previous : resultOf(state);
      if (statements === 0) {
        toast.warning(copy.nothingToSend);
        return;
      }
      if (statements > 1) {
        // Nada foi enviado. Com um resultado na tela, ele e o cursor dele ficam: basta o aviso.
        // RN-SQL-019: os dois avisos ensinam o "Executar script", que executa todos.
        if (previous === null) set({ status: "notice", message: resultCopy.tooManyStatements(statements, platformScriptShortcut) });
        toast.warning(copy.tooManyStatements(platformScriptShortcut));
        return;
      }

      // RN-SCRIPT-003: sem conexão não há sessão a abrir. A aba pede uma conexão; nada foi enviado.
      if (connectionId === null) {
        if (previous === null) set({ status: "notice", message: scriptsCopy.toasts.noConnection });
        toast.warning(scriptsCopy.toasts.noConnection);
        return;
      }

      // RN-GRADE-014: a execução automática em andamento cede o lugar ao comando da pessoa (antes de `started`: a resposta dela já não é desta execução); a
      // que já foi abandonada (desligada no meio) e ainda ocupa a sessão é esperada, pelo comando da pessoa e pela execução automática seguinte.
      const yielding = !auto && isAutoRun(state) ? abandonAuto() : autoBusy;
      const started = epoch;
      cancelRequested = false;
      if (kind === "person") editedSinceRun = false;
      if (!auto) autoRefresh.ranByPerson(target);
      set({ status: "running", cancelling: false, previous: yielding === null ? previous : withCursorClosed(previous), ...(auto ? { auto: true as const } : {}) });

      if (yielding !== null) {
        await yielding;
        if (started !== epoch) return;
        // Cancelado enquanto a sessão se livrava: nada foi enviado, e o resultado de antes volta.
        if (cancelRequested) return settle();
      }

      // RN-SQL-024: o comando que troca os resultados do script não guarda nenhum; o F5, o filtro e a execução automática do resultado do último comando
      // guardam os das outras abas, que continuam se editando.
      const origin: QueryOrigin = meta?.origin ?? (auto ? "auto-refresh" : kind === "again" ? "rerun" : target.filter !== undefined || !clearsScript ? "filter" : "editor");
      const result = await execute(connectionId, sentTextOf(target), started, target.filter, !auto, [], clearsScript ? [] : keptResultIds(script), queryParamsOf(target), journalInfo(target, origin, meta?.confirmed));
      if (result === null) return;
      // RN-GRADE-011: a API recusou o filtro antes de executar: o resultado e o cursor de antes ficam como estavam, e a frase vai ao campo de filtro.
      if (!result.ok && result.error.code === "FILTER_INVALID" && target.filter !== undefined) {
        refusal = { code: "FILTER_INVALID", message: result.error.detail ?? result.error.title };
        settle();
        finished("error");
        return;
      }
      // O que está na tela agora, e não o de quando o comando começou: uma edição no meio já tirou a posição de um erro.
      if (!result.ok) {
        const shown = state.status === "running" ? state.previous : null;
        const next = failed(result.error, target, shown);
        // O que a API não aceitou deixa na tela o que estava, com o script dele (RN-SQL-020).
        if (clearsScript && next !== shown) dropScript();
        set(next);
        return finished("error");
      }

      if (clearsScript) dropScript();
      const data = result.data;
      if (data.kind === "affected") {
        set({ status: "affected", rowsAffected: data.rowsAffected, elapsedMs: data.elapsedMs });
        finished("done", data.rowsAffected < 0 ? null : { count: data.rowsAffected, more: false });
        toast.success(uncommitted(copy.commandExecuted(data.rowsAffected)));
        return;
      }

      // RN-AVISO-003: o aviso é um por resultado, e o resultado que a atualização automática refaz é o mesmo: quem já foi avisado não é de novo (nem pelo
      // "carregar mais" que vem depois dela).
      if (!auto) truncationWarned = false;
      ownedRows = data.rows;
      set({
        status: "rows",
        id: auto && previous?.status === "rows" && sameColumns(previous.columns, data.columns) ? previous.id : ++resultId,
        target,
        columns: data.columns,
        rows: data.rows,
        truncated: withTruncated(new Map(), data.truncatedCells, 0),
        // Com o total, o comando já acabou e não há cursor: nada a carregar, diga a resposta o que disser.
        hasMore: data.totalRows === null && data.hasMore,
        totalRows: data.totalRows,
        elapsedMs: data.elapsedMs,
        pages: 1,
        loadingMore: false,
        cancelling: false,
        cursorClosed: false,
        total: null,
        counting: false,
        resultId: data.resultId ?? null,
        sessionId,
        // RN-GRADE-011: o resultado embrulhado pelo filtro é só leitura, e diz por quê (a API pode já dizer; senão, a frase da tela).
        readOnly: data.readOnly ?? (data.filterApplied === "wrapped" ? gridFilterCopy.result.wrapped : null),
        filterApplied: data.filterApplied ?? null,
        read: data.read ?? null,
        ...(data.schemaChanges === undefined ? {} : { schemaChanges: data.schemaChanges }),
      });
      finished("done", { count: data.totalRows ?? data.rows.length, more: data.totalRows === null && data.hasMore });
      // RN-SQL-013 e RN-AVISO-002: o comando gravou e está confirmado; as linhas são o que ele devolveu.
      if (data.totalRows !== null) toast.success(uncommitted(copy.commandCompleted(data.totalRows)));
      // RN-GRADE-014: a execução automática não repete o aviso de valores cortados; as células seguem marcadas, e "carregar mais" ainda avisa.
      if (!auto) warnTruncated(data);
    });
    return refusal;
  };

  /**
   * RN-SQL-020 e 021: uma execução nova na aba (o Ctrl+Enter, "Executar este comando", outro script, o F5) com a pergunta de erro do script esperando a
   * resposta é a resposta "Parar": o script para com o que já rodou (as Estatísticas e o aviso do fim, como no "Parar" da pergunta), e só depois de ele
   * terminar a execução nova segue, e troca os resultados dele quando a API a aceitar. Sem isso o laço do script esperava para sempre uma resposta que a
   * tela, sem o script na tela, não daria mais, e uma resposta atrasada o retomaria por cima do comando novo. `sends` diz se a execução vai mesmo sair: a
   * que o executor recusaria antes de enviar (nada a enviar, mais de um comando, a aba sem conexão) só avisa, e a pergunta continua esperando. Sem pergunta
   * esperando, nada muda: quem chama vê a aba ocupada na mesma chamada, como antes.
   */
  function afterPausedScript<T>(sends: boolean, next: () => Promise<T>): Promise<T> {
    if (deciding === null || !sends) return next();
    return stopPausedScript().then(next);
  }

  /** Responde "Parar" à pergunta de erro do script que espera e devolve o fim do laço dele (RN-SQL-021). */
  function stopPausedScript(): Promise<void> {
    const answer = deciding;
    deciding = null;
    answer?.("stop");
    return scriptLoop ?? Promise.resolve();
  }

  /** O comando vai mesmo à API: um comando só, e a aba com conexão (o resto o executor recusa antes, só com o aviso). */
  const sends = (target: RunTarget) => connectionId !== null && statementCount(sentTextOf(target), target.engine) === 1;

  const run = (target: RunTarget, options?: { keepScript?: boolean; confirmed?: boolean }) =>
    afterPausedScript(sends(target), () => runWith(target, "person", options?.keepScript !== true, { origin: options?.keepScript || target.filter !== undefined ? "filter" : "editor", confirmed: options?.confirmed }));

  /**
   * O "Executar script" (seção 31, RN-SQL-019 a 022): os comandos, um por vez, na ordem, pela sessão da aba e pelo mesmo caminho de `run` (`execute`: a
   * sessão abre no primeiro, e a API recebe um comando por pedido). O executor fica "executando" do primeiro ao último (a aba ocupada para a pessoa e
   * para o bloqueio, RN-SEG-001), menos na pergunta de erro, que espera a resposta com o resultado do comando que falhou (não segura o bloqueio). O que
   * cada comando deixou é o `previous` do seguinte, como numa execução, e o executor termina com o do último; o script guarda as abas e as Estatísticas.
   *
   * O que a API não aceitou no primeiro comando, sem resposta sobre comando nenhum (a conexão que não abre, a sessão ocupada, a API fora do ar, o cancelamento
   * antes do primeiro), deixa a tela como estava: o script de antes volta, e o executor faz o que faria com o Ctrl+Enter. Depois do primeiro, a sessão que
   * cai não é reaberta: o que os comandos de antes deixaram nela (uma tabela temporária, um SET) se perdeu.
   */
  const runScript = (commands: readonly RunTarget[], options?: { confirmed?: boolean }): Promise<void> =>
    afterPausedScript(connectionId !== null && commands.length > 0, () => runScriptNow(commands, new Map(), undefined, options?.confirmed));

  /**
   * O laço do script (RN-SQL-019 a 022). `declarations` (RN-VAR-019 e 022) diz quais itens são declarações ou reatribuições, por posição: elas não vão à API, tomam
   * o valor que a avaliação de antes da pergunta já deu (ou o avaliam agora, no "Tentar de novo"), atualizam os valores da aba e entram nas Estatísticas. O erro
   * numa declaração só deixa "Parar" e "Tentar de novo". `closing` roda no fim do script (o painel Variáveis vem à frente no script sem comandos).
   */
  /** RN-VAR-023: a atribuição avaliada deixa o valor na aba, e o painel e o editor o veem. O contador é o da avaliação. */
  function applyStored(stored: StoredValue) {
    const snapshot = values.snapshot();
    const next = new Map(snapshot.values);
    next.set(stored.name, stored);
    values.replace(next, Math.max(snapshot.counter, stored.order));
  }

  /**
   * RN-VAR-012: a conferência achou erros, e nada foi executado. A área de resultado mostra a lista, com a linha de cada um, e o aviso diz quantos. O script na tela
   * sai com o resultado que este substitui; a execução automática em andamento é abandonada, como quando o comando da pessoa toma o lugar dela.
   */
  function refuseVariables(errors: readonly VariableErrorLine[], subject: VariableErrorsState["subject"]) {
    // RN-SQL-021: a pergunta de erro do script que espera segue esperando, com o script na tela que a pessoa responde: a execução recusada só avisa.
    if (deciding !== null) return void toast.error(variableRunCopy.refused[subject](errors.length));
    if (isAutoRun(state)) {
      autoRefresh.halt();
      void abandonAuto();
    }
    dropScript();
    set({ status: "variableErrors", errors, subject });
    toast.error(variableRunCopy.refused[subject](errors.length));
  }

  /**
   * RN-VAR-014: avalia as atribuições `indices` do texto lido, na ordem, no Worker, com os valores que a aba tem. Devolve o valor de cada uma, ou os erros: o da
   * primeira que falhou (a avaliação para nela) ou o do Worker que passou do tempo ou caiu. Os valores só vão para a aba quando quem chama os aplica.
   */
  async function evaluateIndices(plan: Plan, doc: ScriptDoc, engine: Engine | undefined, indices: readonly number[]): Promise<Evaluated> {
    const snapshot = values.snapshot();
    const [a, b, c, d] = productionSeed();
    const outcome = await evaluatorHost().evaluate({
      source: plan.model.source,
      engine: engine ?? null,
      blankLines: doc.blankLines,
      indices: [...indices],
      tab: [...snapshot.values.values()].map(storedToWire),
      counter: snapshot.counter,
      seed: [a, b, c, d],
      now: Date.now(),
      ...(plan.columns === undefined ? {} : { columns: columnsToWire(plan.columns) }),
      ...(plan.answers === undefined ? {} : { answers: [...plan.answers].map(([index, answer]) => ({ index, value: toWire(answer.value), origin: answer.origin })) }),
    });

    const results = new Map<number, StoredValue>();
    for (const item of outcome.items) {
      if (item.result.ok) results.set(item.index, item.result.stored);
      else return { ok: false, errors: [lineOf(item.result.error)] };
    }
    if (outcome.kind === "done") return { ok: true, results };

    // O Worker passou do tempo ou caiu: a frase vai no item em que parou, ou no primeiro.
    const at = plan.model.items[outcome.kind === "timeout" ? (outcome.index ?? indices[0]) : indices[0]]?.start ?? 0;
    return { ok: false, errors: [{ ...locate(plan.model.source, at), message: outcome.message, offset: at }] };
  }

  /**
   * RN-VAR-004 e 019: o tipo de cada coluna que as atribuições `indices` citam, lido no catálogo pela sessão da aba (que abre aqui, se ainda não abriu), com a tabela
   * sem esquema no esquema padrão da sessão (RN-LINK-001). Nulo quando o catálogo não respondeu (a sessão que não abriu, a API que recusou: o aviso central já
   * disse por quê) ou a aba foi solta: nada roda, e a área fica como estava. A falha não é da coluna, e por isso não vira erro de declaração.
   */
  async function readColumnTypes(model: ScriptModel, engine: Engine | undefined, indices: readonly number[], started: number): Promise<Map<string, ColumnRead> | null> {
    const refs = columnRefsOf(model, indices);
    const connection = connectionId;
    if (refs.length === 0 || connection === null) return new Map();
    const userName = queryClient.getQueryData<{ id: string; userName: string }[]>(connectionsQuery.queryKey)?.find((candidate) => candidate.id === connection)?.userName;
    let failed = false;
    const ask = async <T>(request: (session: string) => Promise<ApiResult<T>>): Promise<T | { error: string }> => {
      const result = failed ? null : await inSession(connection, started, true, [], request);
      if (result?.ok === true) return result.data;
      failed = true;
      return { error: "" };
    };
    const reads = await readColumns(refs, engine, defaultSchemasOf(engine, userName), {
      tables: async () => {
        const names = await ask((session) => getObjectNames(session));
        return "error" in names ? names : new Map(names.schemas.map((schema) => [schema.name, new Set([...schema.tables, ...schema.views])] as const));
      },
      columns: (schema, table) => ask((session) => getColumns(session, schema, table)),
    });
    return failed || started !== epoch ? null : reads;
  }

  /**
   * O que vem antes da pergunta da proteção (RN-VAR-019): a leitura dos tipos de coluna das atribuições `all` (RN-VAR-004) e a avaliação de `indices`, as que não
   * dependem do banco. Devolve o plano com os tipos lidos, que as avaliações na vez de cada item também usam; nulo quando o catálogo não respondeu.
   */
  async function prepare(
    plan: Plan,
    doc: ScriptDoc,
    engine: Engine | undefined,
    all: readonly number[],
    indices: readonly number[],
    started: number,
    hooks: RunHooks | undefined,
  ): Promise<{ plan: Plan; evaluated: Evaluated } | null> {
    preparing = true;
    try {
      const reads = await readColumnTypes(plan.model, engine, all, started);
      if (reads === null) return null;
      let read: Plan = reads.size === 0 ? plan : { ...plan, columns: columnTypesOf(reads), reads };
      // RN-VAR-021: as declarações sem valor do que vai são perguntadas num diálogo só, antes de avaliar; o tipo de coluna que não se resolveu é erro antes da pergunta.
      // RN-VAR-027: no "Executar com valores…", a pergunta é o diálogo inteiro, com os campos do topo.
      const full = hooks?.withValues === true;
      const missing = all.filter((index) => isUnvalued(read.model, index));
      if ((full || missing.length > 0) && hooks?.ask !== undefined && started === epoch) {
        const asked = full ? fullFieldsOf(read.model, engine, read.columns, databaseDependent(read.model)) : { ...fieldsOf(read.model, missing, read.columns), calculated: [] };
        if (asked.errors.length > 0) return { plan: read, evaluated: { ok: false, errors: asked.errors } };
        const tab = values.snapshot().values;
        const answers = await hooks.ask({ mode: full ? "full" : "ask", model: read.model, engine, fields: asked.fields, calculated: asked.calculated, tab, ...(read.reads === undefined ? {} : { reads: read.reads }) });
        if (answers === null || started !== epoch) return null;
        const origin = full ? ("diálogo" as const) : ("pergunta" as const);
        read = { ...read, answers: new Map([...answers].map(([index, value]) => [index, { value, origin }])) };
      }
      const evaluated: Evaluated = indices.length === 0 || started !== epoch ? { ok: true, results: new Map() } : await evaluateIndices(read, doc, engine, indices);
      return { plan: read, evaluated };
    } finally {
      preparing = false;
    }
  }

  /** RN-VAR-022: o erro de uma declaração, como a pergunta de erro do script e as Estatísticas o mostram. */
  const declarationError = (message: string | null): ScriptError => ({ title: variableRunCopy.errors.title, message, sqlState: null });

  /** A atribuição `index` avaliada agora no Worker, com os valores que a aba tem (o laço do script os aplica na ordem, RN-VAR-012). */
  async function evaluateNow(plan: Plan, doc: ScriptDoc, engine: Engine | undefined, index: number): Promise<DeclarationOutcome> {
    const again = await evaluateIndices(plan, doc, engine, [index]);
    const stored = again.ok ? again.results.get(index) : undefined;
    if (stored !== undefined) return { ok: true, stored };
    return { ok: false, error: declarationError(again.ok ? null : again.errors[0].message) };
  }

  /**
   * RN-VAR-011 e 034: a consulta da atribuição `index`, na sessão da aba e na vez dela, com os `@nome` trocados pelos valores que a aba tem agora. O resultado vira o
   * valor pela forma dele e pela anotação, e é conferido e guardado como a avaliação guarda. Nulo quando a aba foi solta ou o "Cancelar" chegou antes de o pedido sair.
   */
  async function evaluateQuery(plan: Plan, engine: Engine | undefined, index: number, started: number, reopen: boolean): Promise<DeclarationOutcome | null> {
    const connection = connectionId;
    const name = plan.model.items[index].parsed?.name ?? "";
    const snapshot = values.snapshot();
    const config = { engine, random: new Random(productionSeed()), clock: () => performance.now(), now: () => Date.now(), ...(plan.columns === undefined ? {} : { columns: plan.columns }) };
    const run = new VariableRun(plan.model, config, snapshot.values, snapshot.counter);
    const bound = run.bindQuery(index);
    if (!bound.ok) return { ok: false, error: declarationError(bound.error.message) };
    if (connection === null) return null;

    const result = await inSession(connection, started, reopen, variableQueryRefusals, (session) => executeVariableQuery(session, bound.command.sql, requestParams(bound.command.params)));
    if (result === null) return null;
    if (!result.ok) {
      // RN-VAR-013: a frase do limite tem o nome da variável, que a API não sabe.
      const reason = result.error.extensions.reason;
      if (result.error.code === "VARIABLE_QUERY_TOO_LARGE" && (reason === "rows" || reason === "columns" || reason === "bytes")) return { ok: false, error: declarationError(phrase.queryTooLarge(name, reason)), reached: true };
      return readFailure(result.error, variableQueryRefusals);
    }

    try {
      const assigned = run.assign(index, queryValue(name, result.data, run.annotationOf(index), engine), "consulta", result.data.elapsedMs);
      if (!assigned.ok) return { ok: false, error: declarationError(assigned.error.message), reached: true };
      return { ok: true, stored: assigned.stored, rows: result.data.rows.length, reached: true };
    } catch (error) {
      if (error instanceof VariableError) return { ok: false, error: declarationError(error.message), reached: true };
      throw error;
    }
  }

  /**
   * A recusa de uma leitura de variável (RN-VAR-022): a cancelada (RN-SQL-022); a da declaração (`refusals`), com "Parar" e "Tentar de novo"; e o que não é da
   * declaração, que para o script sem perguntar (o aviso central já disse o que houve).
   */
  function readFailure(error: ApiError, refusals: readonly string[]): DeclarationOutcome {
    if (cancelOutcomeOf(error) === "canceled") return { ok: false, error: scriptErrorOf(error), end: "cancelled", reached: true };
    if (refusals.includes(error.code)) return { ok: false, error: scriptErrorOf(error), reached: true };
    const lost = error.code === "DATABASE_SESSION_NOT_FOUND" ? { title: error.title, message: scriptRunCopy.error.sessionLost, sqlState: null } : scriptErrorOf(error);
    return { ok: false, error: lost, end: "stopped" };
  }

  /**
   * RN-VAR-010: o `random.of` da atribuição `index`, na sessão da aba e na vez dela: a rota dos valores (RN-VAR-035) diz quantos valores diferentes a coluna tem, o
   * gerador sorteia as posições, e cada posição é uma leitura, em sequência. O valor tem o tipo da coluna, lido antes de avaliar (RN-VAR-004). Nulo como na consulta.
   */
  async function evaluateSample(plan: Plan, engine: Engine | undefined, index: number, started: number, reopen: boolean): Promise<DeclarationOutcome | null> {
    const connection = connectionId;
    const snapshot = values.snapshot();
    // ponytail: um gerador por `random.of`, com a semente da produção; o "um só por execução" da RN-VAR-010 só pesa nas sequências de ouro, que são do Worker.
    const random = new Random(productionSeed());
    const config = { engine, random, clock: () => performance.now(), now: () => Date.now(), ...(plan.columns === undefined ? {} : { columns: plan.columns }) };
    const run = new VariableRun(plan.model, config, snapshot.values, snapshot.counter);
    const sample = run.sampleOf(index);
    if (!sample.ok) return { ok: false, error: declarationError(sample.error.message) };
    const read = plan.reads?.get(sample.column.text);
    if (read?.ok !== true) return { ok: false, error: declarationError(read?.ok === false ? read.message : phrase.columnNotRead(sample.column.text)) };
    if (connection === null) return null;

    const begun = performance.now();
    const ask = (request: ColumnValuesRequest) => inSession(connection, started, reopen, sampleRefusals, (session) => getColumnValues(session, read.schema, read.table, request));
    const counted = await ask({ column: read.column, limit: 0, total: true });
    if (counted === null) return null;
    if (!counted.ok) return readFailure(counted.error, sampleRefusals);
    try {
      const positions = samplePositions(sample.written, counted.data.total ?? 0, sample.count, random);
      const items: Value[] = [];
      for (const position of positions) {
        if (cancelRequested) return { ok: false, error: { title: copy.commandCancelled, message: null, sqlState: null }, end: "cancelled", reached: true };
        const page = await ask({ column: read.column, offset: position, limit: 1 });
        if (page === null) return null;
        if (!page.ok) return readFailure(page.error, sampleRefusals);
        const entry = page.data.values[0];
        if (entry === undefined) return { ok: false, error: declarationError(phrase.sampleChanged(sample.written)), reached: true };
        items.push(sampleValue(sample.written, entry, read, engine));
      }
      const assigned = run.assign(index, sample.count === null ? items[0] : listValue(items), "random", Math.round(performance.now() - begun));
      if (!assigned.ok) return { ok: false, error: declarationError(assigned.error.message), reached: true };
      return { ok: true, stored: assigned.stored, reached: true };
    } catch (error) {
      if (error instanceof VariableError) return { ok: false, error: declarationError(error.message), reached: true };
      throw error;
    }
  }

  /** A atribuição `index` na vez dela: a consulta (RN-VAR-011) e o `random.of` (RN-VAR-010) leem o banco; as outras se avaliam no Worker. */
  function evaluateAt(plan: Plan, doc: ScriptDoc, engine: Engine | undefined, index: number, started: number, reopen: boolean): Promise<DeclarationOutcome | null> {
    const kind = plan.model.items[index].parsed?.value?.t;
    if (kind === "query") return evaluateQuery(plan, engine, index, started, reopen);
    if (kind === "sample") return evaluateSample(plan, engine, index, started, reopen);
    return evaluateNow(plan, doc, engine, index);
  }

  /** RN-PROT-001: a pergunta da proteção com os valores já calculados. Verdadeiro quando nada pergunta ou a pessoa confirma. */
  async function confirmed(hooks: RunHooks | undefined, make: MakeQuestion): Promise<{ ok: boolean; asked: boolean }> {
    if (hooks?.confirm === undefined) return { ok: true, asked: false };
    const answer = hooks.confirm(make);
    return answer === true ? { ok: true, asked: false } : { ok: await answer, asked: true };
  }

  /** Nada a executar, ou a seleção com mais de um item (RN-SQL-001 e RN-VAR-020): os avisos de sempre. */
  function refusePlan(planned: { reason: "nothing" } | { reason: "tooMany"; count: number }) {
    const previous = state.status === "running" ? state.previous : resultOf(state);
    if (planned.reason === "nothing") return void toast.warning(copy.nothingToSend);
    if (previous === null) set({ status: "notice", message: resultCopy.tooManyStatements(planned.count, platformScriptShortcut) });
    toast.warning(copy.tooManyStatements(platformScriptShortcut));
  }

  /** RN-SCRIPT-003: sem conexão não há sessão a abrir. A aba pede uma conexão; nada foi enviado. */
  function refuseWithoutConnection(): boolean {
    if (connectionId !== null) return false;
    const previous = state.status === "running" ? state.previous : resultOf(state);
    if (previous === null) set({ status: "notice", message: scriptsCopy.toasts.noConnection });
    toast.warning(scriptsCopy.toasts.noConnection);
    return true;
  }

  /**
   * RN-VAR-020: o Ctrl+Enter com variáveis. A conferência vale só para o item e para as atribuições de que ele depende; essas são avaliadas antes, as que a aba não
   * tem em dia, na ordem do texto. A declaração só é avaliada (o resultado na tela fica, e o painel Variáveis vem à frente); o comando é trocado pelos marcadores
   * com os valores deste ponto, passa pela pergunta da proteção e vai à API como qualquer comando.
   */
  const runItemNow = async (request: DocRange, hooks?: RunHooks): Promise<void> => {
    await guarded(async () => {
      if (retired) return refuse("run");
      if (isPersonBusy(state) || preparing) return;

      const planned = planItem(request.doc, request.engine, request.from, request.to, values.snapshot().values);
      if (!planned.ok) return refusePlan(planned);
      if (refuseWithoutConnection()) return;

      const item = planned.plan.items[0];
      const subject = item.kind === "declaration" ? "declaration" : "command";
      if (planned.plan.errors.length > 0) return refuseVariables(planned.plan.errors.map(lineOf), subject);

      const started = epoch;
      const dependent = databaseDependent(planned.plan.model);
      const all = [...new Set([...planned.plan.outer, ...(item.kind === "declaration" ? [item.index] : [])])].sort((x, y) => x - y);
      // RN-VAR-019: antes da pergunta, só o que não depende do banco; a consulta e o que usa o valor dela, depois, na vez deles.
      const prepared = await prepare(planned.plan, request.doc, request.engine, all, all.filter((index) => !dependent.has(index)), started, hooks);
      if (prepared === null || started !== epoch || retired) return;
      const { plan, evaluated } = prepared;
      if (!evaluated.ok) return refuseVariables(evaluated.errors, subject);
      const results = evaluated.results;
      const late = all.filter((index) => dependent.has(index));

      if (item.kind === "declaration" && late.length === 0) {
        for (const stored of results.values()) applyStored(stored);
        reveal.reveal(plan.model.items[item.index].parsed?.name ?? null);
        hooks?.flash?.({ offset: item.offset, text: item.text });
        return;
      }

      const engineField = request.engine === undefined ? {} : { engine: request.engine };
      const queries = late.flatMap((index) => {
        const sql = queryTextOf(plan.model.items[index]);
        return sql === null ? [] : [{ sql, ...engineField }];
      });
      const base: RunTarget = { sql: item.text, offset: item.offset, ...engineField };
      let target = base;
      const lateBind = item.kind === "statement" && dependent.has(item.index);
      if (item.kind === "statement" && !lateBind && usesVariables(plan.model.items[item.index])) {
        const bound = bindItem(plan.model, item.index, scopeBefore(plan.model, item.index, results, values.snapshot().values), request.engine);
        if (!bound.ok) return refuseVariables([lineOf(bound.error)], "command");
        target = { ...base, sent: bound.command };
      }

      // RN-PROT-001 e RN-VAR-020: uma pergunta só, com as consultas de variável que vão rodar e o comando, com os valores que já se sabem.
      const shown = item.kind === "declaration" ? null : lateBind ? knownConfirmed(plan.model, item.index, dependent, results, values.snapshot().values, request.engine) : confirmedOf(target);
      const confirmResult = await confirmed(hooks, (protections) => itemQuestion(protections, queries, shown));
      if (!confirmResult.ok) return;
      if (started !== epoch || retired) return;
      // RN-SQL-021: só o que vai mesmo ao banco responde "Parar" à pergunta de erro do script que espera; o que foi recusado até aqui a deixou esperando.
      if (deciding !== null) {
        await stopPausedScript();
        if (started !== epoch || retired) return;
      }
      hooks?.flash?.({ offset: item.offset, text: item.text });

      if (late.length > 0) {
        if (!(await assignOutside(plan, request.doc, request.engine, all, results, dependent, subject))) return;
      } else for (const stored of results.values()) applyStored(stored);

      if (item.kind === "declaration") {
        finished("done");
        return reveal.reveal(plan.model.items[item.index].parsed?.name ?? null);
      }
      if (lateBind) {
        const bound = bindItem(plan.model, item.index, scopeBefore(plan.model, item.index, new Map(), values.snapshot().values), request.engine);
        if (!bound.ok) {
          refuseVariables([lineOf(bound.error)], "command");
          return finished("error");
        }
        target = { ...base, sent: bound.command };
      }
      hooks?.begin?.();
      await runWith(target, "person", true, { origin: "editor", confirmed: confirmResult.asked });
    });
  };

  /**
   * RN-VAR-019 e 020: as atribuições `indices`, na ordem do texto, depois da pergunta da proteção: a que não depende do banco toma o valor já avaliado (`results`), e
   * a que depende é avaliada agora (a consulta, na sessão da aba). Cada valor vai para a aba na hora, para a seguinte o ver. Para no primeiro erro. `reached`: alguma
   * consulta chegou à sessão (e fechou o cursor do resultado na tela).
   */
  async function assignInOrder(plan: Plan, doc: ScriptDoc, engine: Engine | undefined, indices: readonly number[], results: ReadonlyMap<number, StoredValue>, dependent: ReadonlySet<number>, started: number): Promise<{ reached: boolean } & ({ kind: "ok" | "cancelled" } | { kind: "error"; index: number; error: ScriptError; stop: boolean })> {
    let reached = false;
    for (const index of indices) {
      if (!dependent.has(index)) {
        const stored = results.get(index);
        if (stored !== undefined) applyStored(stored);
        continue;
      }
      const outcome = await evaluateAt(plan, doc, engine, index, started, true);
      if (outcome?.reached === true) reached = true;
      if (started !== epoch || outcome === null || (!outcome.ok && (cancelRequested || outcome.end === "cancelled"))) return { kind: "cancelled", reached };
      if (!outcome.ok) return { kind: "error", index, error: outcome.error, stop: outcome.end === "stopped", reached };
      applyStored(outcome.stored);
      if (cancelRequested) return { kind: "cancelled", reached };
    }
    return { kind: "ok", reached };
  }

  /**
   * As atribuições que dependem do banco fora do laço do script (o Ctrl+Enter, RN-VAR-020, e as de fora da seleção no Alt+X, RN-VAR-019), com a aba ocupada como num
   * comando (RN-SESSAO-002): o "Cancelar" interrompe a consulta, e a execução automática em andamento cede o lugar. O resultado na tela fica, com o cursor fechado
   * quando uma consulta chegou ao banco (RN-SQL-007). O erro vai à lista de erros, na linha da declaração; o que não é da declaração já foi avisado. Verdadeiro quando
   * tudo foi avaliado e a execução segue.
   */
  async function assignOutside(plan: Plan, doc: ScriptDoc, engine: Engine | undefined, indices: readonly number[], results: ReadonlyMap<number, StoredValue>, dependent: ReadonlySet<number>, subject: VariableErrorsState["subject"]): Promise<boolean> {
    const previous = state.status === "running" ? state.previous : resultOf(state);
    if (isAutoRun(state)) await abandonAuto();
    if (retired) return false;
    const turn = epoch;
    cancelRequested = false;
    set({ status: "running", cancelling: false, previous });
    const assigned = await assignInOrder(plan, doc, engine, indices, results, dependent, turn);
    if (turn !== epoch) return false;
    set((assigned.reached ? withCursorClosed(previous) : previous) ?? { status: "idle" });
    if (assigned.kind === "cancelled") {
      toast.warning(copy.commandCancelled);
      return false;
    }
    if (assigned.kind === "error") {
      const at = plan.model.items[assigned.index].start;
      if (!assigned.stop) refuseVariables([{ ...locate(plan.model.source, at), message: assigned.error.message ?? assigned.error.title, offset: at }], subject);
      finished("error");
      return false;
    }
    sameWait = true;
    return true;
  }

  /**
   * RN-VAR-019: o Alt+X com variáveis, na ordem: as conferências, a avaliação do que não depende do banco (uma vez só, na ordem do texto), a pergunta da proteção
   * com os valores calculados e então cada item na vez dele. Erro numa dessas etapas, ou a pergunta cancelada: nada roda, e a área fica como estava (com a lista
   * dos erros, no primeiro caso).
   */
  const runScriptDocNow = async (request: DocRange, hooks?: RunHooks): Promise<void> => {
    await guarded(async () => {
      if (retired) return refuse("runScript");
      if (isPersonBusy(state) || preparing) return;

      const planned = planScript(request.doc, request.engine, request.from, request.to, values.snapshot().values);
      if (!planned.ok) return void toast.warning(copy.nothingToSend);
      if (refuseWithoutConnection()) return;

      if (planned.plan.errors.length > 0) return refuseVariables(planned.plan.errors.map(lineOf), "script");

      const started = epoch;
      // RN-VAR-019: antes da pergunta, só o que não depende do banco; a consulta e o que usa o valor dela, na vez deles.
      const dependent = databaseDependent(planned.plan.model);
      const all = [...new Set([...planned.plan.outer, ...planned.plan.items.filter((item) => item.kind === "declaration").map((item) => item.index)])].sort((x, y) => x - y);
      const prepared = await prepare(planned.plan, request.doc, request.engine, all, all.filter((index) => !dependent.has(index)), started, hooks);
      if (prepared === null || started !== epoch || retired) return;
      const { plan, evaluated } = prepared;
      if (!evaluated.ok) return refuseVariables(evaluated.errors, "script");
      const results = evaluated.results;

      const engineField = request.engine === undefined ? {} : { engine: request.engine };
      const targets: RunTarget[] = [];
      const steps = new Map<number, DeclarationStep>();
      const binds = new Map<number, LateBind>();
      const asked: (ConfirmedTarget & { number: number })[] = [];
      const bindErrors: VariableErrorLine[] = [];
      for (const [position, item] of plan.items.entries()) {
        const base: RunTarget = { sql: item.text, offset: item.offset, ...engineField };
        const number = position + 1;
        if (item.kind === "declaration") {
          targets.push(base);
          const query = queryTextOf(plan.model.items[item.index]);
          // RN-VAR-019: a consulta da variável entra na pergunta da proteção, com o número dela no script; ela é uma leitura.
          if (query !== null) asked.push({ number, sql: query, ...engineField, irreversible: null });
          steps.set(position, {
            stored: dependent.has(item.index) ? null : (results.get(item.index) ?? null),
            evaluate: (reopen) => evaluateAt(plan, request.doc, request.engine, item.index, epoch, reopen),
          });
          continue;
        }

        if (!usesVariables(plan.model.items[item.index])) {
          targets.push(base);
          asked.push({ number, ...confirmedOf(base) });
          continue;
        }
        // RN-VAR-019 e 022: o comando que usa um valor do banco é montado na vez dele, com os valores que a aba tem então; a pergunta o mostra com os `@nome`.
        if (dependent.has(item.index)) {
          targets.push(base);
          asked.push({ number, ...knownConfirmed(plan.model, item.index, dependent, results, values.snapshot().values, request.engine) });
          binds.set(position, () => {
            const bound = bindItem(plan.model, item.index, scopeBefore(plan.model, item.index, new Map(), values.snapshot().values), request.engine);
            return bound.ok ? { ok: true, target: { ...base, sent: bound.command } } : { ok: false, error: { title: variableRunCopy.errors.title, message: bound.error.message, sqlState: null } };
          });
          continue;
        }
        const bound = bindItem(plan.model, item.index, scopeBefore(plan.model, item.index, results, values.snapshot().values), request.engine);
        if (!bound.ok) {
          bindErrors.push(lineOf(bound.error));
          continue;
        }
        const target = { ...base, sent: bound.command };
        targets.push(target);
        asked.push({ number, ...confirmedOf(target) });
      }
      if (bindErrors.length > 0) return refuseVariables(bindErrors, "script");

      // RN-PROT-001: uma vez, antes do primeiro item, com a lista dos comandos que pedem confirmação e os valores já calculados.
      const outerQueries = plan.outer.flatMap((index) => {
        const sql = queryTextOf(plan.model.items[index]);
        return sql === null ? [] : [{ sql, ...engineField, irreversible: null }];
      });
      const confirmResult = await confirmed(hooks, (protections) => {
        const question = numberedScriptQuestion(protections, asked, plan.items.length);
        // As consultas de fora da seleção (RN-VAR-019, "A seleção") rodam antes do primeiro item, sem número no script.
        return question?.kind === "script" && outerQueries.length > 0 && protections.confirm?.level === "all"
          ? { ...question, commands: [...outerQueries.map((query) => ({ number: null, sql: query.sql, irreversible: null })), ...question.commands] }
          : question;
      });
      if (!confirmResult.ok) return;
      if (started !== epoch || retired) return;
      // RN-SQL-021: só o script que vai mesmo ao banco responde "Parar" à pergunta de erro do script que espera.
      if (deciding !== null) {
        await stopPausedScript();
        if (started !== epoch || retired) return;
      }

      // As atribuições de fora do que vai (RN-VAR-019, "A seleção") aparecem no painel, e não nas Estatísticas; a que depende do banco é avaliada agora.
      if (plan.outer.some((index) => dependent.has(index))) {
        if (!(await assignOutside(plan, request.doc, request.engine, plan.outer, results, dependent, "script"))) return;
      } else {
        for (const index of plan.outer) {
          const stored = results.get(index);
          if (stored !== undefined) applyStored(stored);
        }
      }
      hooks?.begin?.();
      await ((closing: () => void) => runScriptNow(targets, steps, closing, confirmResult.asked, binds))(() => {
        if (steps.size === targets.length) reveal.reveal(null);
      });
    });
  };

  const runScriptNow = async (commands: readonly RunTarget[], declarations: ReadonlyMap<number, DeclarationStep> = new Map(), closing?: () => void, wasConfirmed?: boolean, binds: ReadonlyMap<number, LateBind> = new Map()): Promise<void> => {
    const loop = guarded(async () => {
      if (retired) return refuse("runScript");
      if (isPersonBusy(state)) return;

      const previous = state.status === "running" ? state.previous : resultOf(state);
      if (commands.length === 0) {
        toast.warning(copy.nothingToSend);
        return;
      }
      // RN-SCRIPT-003: sem conexão não há sessão a abrir. A aba pede uma conexão; nada foi enviado.
      if (connectionId === null) {
        if (previous === null) set({ status: "notice", message: scriptsCopy.toasts.noConnection });
        toast.warning(scriptsCopy.toasts.noConnection);
        return;
      }

      // RN-GRADE-014: o script é outro comando: a execução automática em andamento cede o lugar, e a atualização automática desliga.
      const yielding = isAutoRun(state) ? abandonAuto() : autoBusy;
      const started = epoch;
      const before = script;
      const scriptRunID = journal && typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : undefined;
      cancelRequested = false;
      editedSinceRun = false;
      truncationWarned = false;
      autoRefresh.halt();
      publishScript(
        createScriptRun(
          ++scriptSerial,
          commands,
          commands.map((_, index) => (declarations.has(index) ? "declaration" : "statement")),
        ),
      );
      set({ status: "running", cancelling: false, previous: yielding === null ? previous : withCursorClosed(previous) });

      // O resultado na tela agora: o de antes do script, e depois o que cada comando deixou.
      let shown: ResultState | null = state.status === "running" ? state.previous : null;
      /** A API respondeu sobre algum comando (deu certo, ou o erro foi dele): daí em diante o script tem o que mostrar. */
      let answered = false;
      /** O comando cujo resultado de linhas é o `shown`, com o cursor aberto (RN-SQL-007). */
      let live: number | null = null;
      let kept = 0;
      let skipAll = false;

      const patch = (change: (run: ScriptRun) => ScriptRun) => {
        if (script !== null && started === epoch) publishScript(change(script));
      };
      // O fim: o executor fica com o que o último comando deixou, e o aviso sai uma vez (RN-SQL-020). A aba do último comando executado fica sempre,
      // quando ele devolveu linhas, também depois do limite: é a do cursor aberto, e a aba dela mostra o executor.
      const finish = (phase: "done" | "stopped" | "cancelled") => {
        if (state.status === "running") set(shown ?? { status: "idle" });
        const last = shown?.status === "rows" ? live : null;
        const rows = shown;
        patch((run) => {
          const ended = { ...finishRun(run, phase), live: last };
          if (last === null || rows?.status !== "rows" || ended.results.some((result) => result.entry === last)) return ended;
          return { ...withEntry(ended, last, { kept: true }), results: [...ended.results, { entry: last, rows }] };
        });
        const end = script === null ? null : scriptEndToast(script, title?.() ?? null);
        if (end !== null) toast[end.tone](end.message);
        if (phase !== "cancelled") finished(phase === "stopped" || (script !== null && scriptTotals(script).errors > 0) ? "error" : "done");
        closing?.();
      };
      // Nada chegou ao banco nem foi respondido sobre um comando: a tela volta ao que estava, com o script de antes.
      const untouched = () => {
        publishScript(before);
        settle();
      };

      try {
        if (yielding !== null) {
          await yielding;
          if (started !== epoch) return;
          if (cancelRequested) return untouched();
        }

        for (let index = 0; index < commands.length; ) {
          let target = commands[index];
          patch((run) => startEntry(run, index));
          set({ status: "running", cancelling: false, previous: shown });

          // RN-VAR-019 e 022: a declaração toma o valor já avaliado, ou o avalia agora (a consulta, na sessão da aba, RN-VAR-011); só a consulta vai à API.
          const step = declarations.get(index);
          if (step !== undefined) {
            const outcome: DeclarationOutcome | null = step.stored !== null ? { ok: true, stored: step.stored } : await step.evaluate(!answered);
            if (started !== epoch) return;
            if (outcome?.reached === true) answered = true;
            // A consulta fecha o cursor do resultado na tela, como todo comando (RN-SQL-007 e RN-VAR-034).
            if (outcome?.reached === true) shown = withCursorClosed(shown);
            if (outcome === null || (!outcome.ok && (cancelRequested || outcome.end === "cancelled"))) {
              if (outcome !== null) patch((run) => withEntry(run, index, { status: "cancelled" }));
              return finish("cancelled");
            }
            if (outcome.ok) {
              applyStored(outcome.stored);
              // As linhas que a consulta leu vão para as Estatísticas (RN-VAR-022).
              const rows = outcome.rows;
              patch((run) => withEntry(run, index, { status: "ok", elapsedMs: outcome.stored.ms, ...(rows === undefined ? {} : { rows: { read: rows, more: false, total: null } }) }));
              // RN-SQL-022: o cancelamento chegou depois de a declaração terminar: ela fica como concluída, e o script para.
              if (cancelRequested) return finish("cancelled");
              index++;
              continue;
            }
            // O que não é da declaração (a sessão que caiu, a API fora do ar) para o script sem perguntar, como num comando.
            if (outcome.end === "stopped") {
              set(shown ?? { status: "idle" });
              patch((run) => withEntry(run, index, { status: "error", error: outcome.error }));
              return finish("stopped");
            }

            // RN-VAR-022: só "Parar" (o padrão) e "Tentar de novo". Sem o valor, os comandos que o usam não têm como rodar.
            step.stored = null;
            set(shown ?? { status: "idle" });
            patch((run) => ({ ...withEntry(run, index, { status: "error", error: outcome.error }), phase: "paused", current: index }));
            finished("error");
            const decision = await new Promise<ScriptChoice>((resolve) => (deciding = resolve));
            if (started !== epoch) return;
            if (decision === "retry") continue;
            return finish("stopped");
          }

          // RN-VAR-022: o comando que usa um valor do banco é montado agora; o que não pôde ser montado é um erro do comando, com as quatro escolhas.
          const bind = binds.get(index);
          if (bind !== undefined) {
            const bound = bind();
            if (!bound.ok) {
              if (skipAll) {
                patch((run) => withEntry(run, index, { status: "skipped", error: bound.error }));
                index++;
                continue;
              }
              set(shown ?? { status: "idle" });
              patch((run) => ({ ...withEntry(run, index, { status: "error", error: bound.error }), phase: "paused", current: index }));
              finished("error");
              const choice = await new Promise<ScriptChoice>((resolve) => (deciding = resolve));
              if (started !== epoch) return;
              if (choice === "stop") return finish("stopped");
              if (choice === "retry") continue;
              if (choice === "skipAll") skipAll = true;
              patch((run) => withEntry(run, index, { status: "skipped" }));
              index++;
              continue;
            }
            const sent = bound.target;
            target = sent;
            patch((run) => withEntry(run, index, { target: sent }));
          }

          // RN-SQL-024: cada comando (e o "Tentar de novo") manda os resultados das abas que o script já tem: a API continua guardando o que a edição deles
          // precisa. O primeiro comando de um script novo não manda nenhum, e a API esquece os do script de antes quando ele vai ao banco.
          const result = await execute(connectionId, sentTextOf(target), started, undefined, !answered, scriptCommandRefusals, keptResultIds(script), queryParamsOf(target), journalInfo(target, "script", wasConfirmed, scriptRunID));
          // A aba foi solta (desconectar, fechar, trocar de banco, o bloqueio): `release` já parou o script.
          if (started !== epoch) return;
          // Cancelado antes de o comando sair (a sessão abria): nada dele rodou, e o executor já voltou ao que mostrava.
          if (result === null) {
            if (!answered) return untouched();
            return finish("cancelled");
          }

          if (result.ok) {
            answered = true;
            const data = result.data;
            if (data.kind === "affected") {
              shown = { status: "affected", rowsAffected: data.rowsAffected, elapsedMs: data.elapsedMs };
              live = null;
              patch((run) => withEntry(run, index, { status: "ok", affected: data.rowsAffected, elapsedMs: data.elapsedMs }));
            } else {
              ownedRows = data.rows;
              const rows: RowsState = {
                status: "rows",
                id: ++resultId,
                target,
                columns: data.columns,
                rows: data.rows,
                truncated: withTruncated(new Map(), data.truncatedCells, 0),
                hasMore: data.totalRows === null && data.hasMore,
                totalRows: data.totalRows,
                elapsedMs: data.elapsedMs,
                pages: 1,
                loadingMore: false,
                cancelling: false,
                cursorClosed: false,
                total: null,
                counting: false,
                resultId: data.resultId ?? null,
                sessionId,
                readOnly: data.readOnly ?? null,
                filterApplied: data.filterApplied ?? null,
                read: data.read ?? null,
                ...(data.schemaChanges === undefined ? {} : { schemaChanges: data.schemaChanges }),
              };
              shown = rows;
              live = index;
              // RN-SQL-020: as abas dos primeiros comandos que devolvem linhas; a do último é guardada no fim, se passou do limite.
              const keep = kept < scriptResultCap;
              if (keep) kept++;
              patch((run) => ({
                ...withEntry(run, index, { status: "ok", rows: { read: data.rows.length, more: rows.hasMore, total: data.totalRows }, elapsedMs: data.elapsedMs, kept: keep }),
                results: keep ? [...run.results, { entry: index, rows }] : run.results,
              }));
              // RN-AVISO-003: uma vez por script.
              warnTruncated(data);
            }
            // RN-SQL-022: o cancelamento chegou depois de o comando terminar: ele fica como concluído, e o script para.
            if (cancelRequested) return finish("cancelled");
            index++;
            continue;
          }

          const error = result.error;
          const outcome = cancelOutcomeOf(error);
          const commandError = error.code === "SQL_EXECUTION_FAILED" || (scriptCommandRefusals as readonly string[]).includes(error.code);
          if (!commandError && !answered) {
            // Nada foi respondido sobre um comando: o que o Ctrl+Enter faria (o aviso central já disse o que houve), e a tela como estava.
            publishScript(before);
            set(failed(error, target, shown));
            return finished("error");
          }

          answered = true;
          const next = failed(error, target, shown, false);
          if (next !== shown) live = null;
          shown = resultOf(next);
          const reason = error.code === "DATABASE_SESSION_NOT_FOUND" ? { title: error.title, message: scriptRunCopy.error.sessionLost, sqlState: null } : scriptErrorOf(error);

          // RN-SQL-022: cancelado pela pessoa. Com o desfecho do cancelamento (`canceled`) ele fica cancelado; incerto ou parcial, com o erro e a frase da API.
          if (outcome === "canceled") {
            set(next);
            patch((run) => withEntry(run, index, { status: "cancelled" }));
            return finish("cancelled");
          }
          if (cancelRequested || outcome !== null) {
            set(next);
            patch((run) => withEntry(run, index, { status: "error", error: reason }));
            return finish("cancelled");
          }
          // O que não é do comando (a sessão que caiu, ocupada, a API fora do ar) para o script sem perguntar.
          if (!commandError) {
            set(next);
            patch((run) => withEntry(run, index, { status: "error", error: reason }));
            return finish("stopped");
          }

          if (skipAll) {
            patch((run) => withEntry(run, index, { status: "skipped", error: reason }));
            index++;
            continue;
          }

          // RN-SQL-021: a pergunta. O executor mostra o erro (e o editor, a posição dele) e não está ocupado enquanto ela espera. RN-NOTIF-001: é a vez da pessoa,
          // que pode estar longe; o tempo dela não conta, e o relógio recomeça quando o script segue.
          set(next);
          patch((run) => ({ ...withEntry(run, index, { status: "error", error: reason }), phase: "paused", current: index }));
          finished("error");
          const choice = await new Promise<ScriptChoice>((resolve) => (deciding = resolve));
          if (started !== epoch) return;
          if (choice === "stop") return finish("stopped");
          if (choice === "retry") continue;
          if (choice === "skipAll") skipAll = true;
          patch((run) => withEntry(run, index, { status: "skipped" }));
          index++;
        }

        finish("done");
      } finally {
        // Um erro que ninguém previu (a rede de segurança, `guarded`) não deixa o script "executando" para sempre.
        if (started === epoch && script !== null && (script.phase === "running" || script.phase === "paused")) publishScript(finishRun(script, "stopped", "error"));
      }
    });
    scriptLoop = loop;
    await loop;
    if (scriptLoop === loop) scriptLoop = null;
  };

  /** RN-GRADE-014: o que a pessoa pede sobre o resultado na tela espera a execução automática em andamento, e segue sobre o resultado novo. */
  const afterAuto = async () => {
    while (autoBusy !== null) await autoBusy;
  };

  /**
   * Espera a execução automática em andamento (`afterAuto`) e diz se o executor saiu de cena NESSE meio-tempo: trocar o banco ou a conexão da aba (ou fechá-la)
   * com ela rodando a desliga e aposenta o executor, e o "Carregar mais" ou o "Contar total" que esperavam desistem calados, porque o painel não segurava um
   * executor velho. A recusa com o registro (`refuse`) fica para o pedido que chega a um executor já aposentado.
   */
  const retiredWhileWaiting = async () => {
    const before = retired;
    await afterAuto();
    return retired && !before;
  };

  const loadMore = async (): Promise<LoadMoreOutcome> => {
    // Sem a espera, tudo até o envio acontece já na chamada: quem chama vê a aba ocupada na hora.
    if (autoBusy !== null && (await retiredWhileWaiting())) return { kind: "gone" };
    let outcome: LoadMoreOutcome = { kind: "gone" };
    await guarded(async () => {
      if (retired) return refuse("loadMore");
      if (state.status !== "rows") return;
      if (!state.hasMore) return void (outcome = { kind: "end" });
      if (state.cursorClosed) return void (outcome = { kind: "closed" });
      if (isBusy()) return void (outcome = { kind: "busy" });
      // Aba desconectada: o cursor foi fechado com a sessão.
      if (sessionId === null) {
        outcome = { kind: "closed" };
        return closeCursor();
      }

      const session = sessionId;
      const started = epoch;
      cancelRequested = false;
      patchRows({ loadingMore: true });

      // Cancelado no meio, o erro que traz o desfecho do cancelamento (`outcome`) não é uma falha a avisar; o que não traz é erro do banco.
      const page = await call(
        () => fetchNextPage(session),
        (error) => codes("NO_OPEN_CURSOR", "DATABASE_SESSION_NOT_FOUND")(error) || cancelOutcomeOf(error) !== null,
      );
      const current = state;
      if (started !== epoch || current.status !== "rows") return;

      if (page.ok) {
        const { rows, truncatedCells, hasMore } = page.data;
        const previousLength = current.rows.length;
        if (ownedRows !== current.rows) ownedRows = current.rows.slice();
        for (let i = 0; i < rows.length; i++) ownedRows.push(rows[i]);
        set({ ...current, rows: ownedRows, truncated: withTruncated(current.truncated, truncatedCells, previousLength), hasMore, pages: current.pages + 1, loadingMore: false, cancelling: false });
        warnTruncated(page.data);
        if (rows.length > 0) scheduleLoadMoreHistoryRefresh(hasMore);
        outcome = { kind: "loaded" };
        return;
      }

      patchRows({ loadingMore: false, cancelling: false });
      if (page.error.code === "DATABASE_SESSION_NOT_FOUND") sessionLost();
      if (page.error.code === "NO_OPEN_CURSOR" || page.error.code === "DATABASE_SESSION_NOT_FOUND") {
        outcome = { kind: "closed" };
        closeCursor();
      } else {
        outcome = { kind: "failed", message: cancelOutcomeOf(page.error) === null ? (page.error.detail ?? page.error.title) : null };
        if (page.error.code === "SQL_EXECUTION_FAILED") {
          // A leitura falhou ou foi cancelada: o comando morreu e a API fechou o cursor (o pedido seguinte já responderia 409
          // `NO_OPEN_CURSOR`), então as linhas ficam e a tela oferece executar de novo, em vez de um "Carregar mais" que não leva a nada.
          // O aviso é o da falha, que o aviso central já deu, ou o do desfecho do cancelamento.
          patchRows({ cursorClosed: true });
          warnOutcome(page.error);
        }
      }
    });
    return outcome;
  };

  const countTotal = async () => {
    if (autoBusy !== null && (await retiredWhileWaiting())) return;
    return guarded(async () => {
      // Só há o que contar quando há linhas que a tela não leu (RN-SQL-006): com o resultado inteiro
      // na tela, o total é o que está nela, e o comando que gravou já o trouxe (RN-SQL-013). O total
      // já contado se conta de novo (issue #10), mesmo que as linhas tenham chegado ao fim depois.
      if (retired) return refuse("countTotal");
      if (state.status !== "rows" || (!state.hasMore && state.total === null) || sessionId === null || isBusy()) return;

      const session = sessionId;
      const started = epoch;
      cancelRequested = false;
      patchRows({ counting: true });

      // Recusado pelo banco (ou por qualquer outro motivo), o aviso central leva a mensagem (RN-SQL-006).
      // Cancelada no meio, o erro que traz o desfecho do cancelamento (`outcome`) não é uma falha a avisar.
      const counted = await call(
        () => countQueryTotal(session),
        (error) => cancelOutcomeOf(error) !== null,
      );
      if (started !== epoch || state.status !== "rows") return;

      if (!counted.ok && counted.error.code === "DATABASE_SESSION_NOT_FOUND") sessionLost();
      if (!counted.ok) warnOutcome(counted.error);
      // Cancelar a contagem não mexe no resultado nem no cursor (RN-SQL-010); a que terminou antes mostra o total. A que falhou, ou foi
      // cancelada, deixa o total de antes à vista (o de uma contagem anterior, quando é "Contar de novo").
      patchRows({ counting: false, cancelling: false, ...(counted.ok ? { total: counted.data.total } : {}) });
      finished(counted.ok ? "done" : "error", counted.ok ? { count: counted.data.total, more: false } : null);
    });
  };

  async function cancel(): Promise<void> {
    if (!isBusy() || cancelRequested) return;

    cancelRequested = true;
    setCancelling(true);
    // A sessão ainda está abrindo: basta não enviar o comando quando ela abrir.
    if (sessionId === null) return;

    const session = sessionId;
    const started = epoch;
    const delivered = await call(() => cancelQuery(session), codes("DATABASE_SESSION_NOT_FOUND")).then(
      (result) => result.ok || result.error.code === "DATABASE_SESSION_NOT_FOUND",
      () => false,
    );

    // O pedido não chegou à sessão (o aviso central já disse por quê): o comando segue, e dá para pedir de novo.
    if (!delivered && started === epoch && isBusy()) {
      cancelRequested = false;
      setCancelling(false);
    }
  }

  function release() {
    const released = { sessionId, busy: isBusy() };

    // Desconectar, fechar a aba, trocar de banco, ir para outra janela, o bloqueio: a atualização automática desliga antes de o comando sair de cena.
    autoRefresh.halt();
    epoch++;
    sessionId = null;
    cancelRequested = false;
    transaction.set({ ...closedTransaction, pending: false });
    settle();
    // RN-SQL-022: o script para com a sessão. O comando que rodava fica cancelado (a sessão fecha com ele), e o que esperava a pergunta, com o erro dele.
    if (script !== null && (script.phase === "running" || script.phase === "paused")) publishScript(finishRun(script, script.phase === "paused" ? "stopped" : "cancelled", "cancelled"));
    const answer = deciding;
    deciding = null;
    answer?.("stop");
    clearHistoryTimer();
    // Encerra o Worker dedicado do navegador ao desconectar (ele reabre sob demanda na próxima avaliação); os valores da aba ficam até `retire()` (RN-VAR-023).
    if (evaluator === undefined && host !== null) {
      host.dispose();
      host = null;
    }

    return released;
  }

  function retire() {
    const released = release();

    retired = true;
    ownedRows = null;
    clearHistoryTimer();
    // RN-VAR-023 e RN-SEG-001: os valores saem com o executor (aba fechada, banco ou conexão trocados, bloqueio), e o Worker também.
    values.clear();
    host?.dispose();
    host = null;
    truncationWarned = false;
    editedSinceRun = false;
    set({ status: "idle" });
    publishScript(null);

    return released;
  }

  /**
   * RN-TX-001 e 005: troca o modo da aba. Sem sessão, o modo vale na abertura dela. Com a sessão aberta, a API confere (a transação aberta impede a saída
   * do Commit manual: quem chama pergunta antes) e responde o estado, que `call` já pôs na aba.
   */
  async function setMode(mode: TransactionMode): Promise<boolean> {
    const current = transaction.getState();
    if (current.mode === mode) return true;
    if (retired || current.pending || isBusy()) return false;

    const id = sessionId;
    if (id === null) {
      transaction.set({ mode });
      return true;
    }

    const started = epoch;
    transaction.set({ pending: true });
    const changed = await call(() => changeTransactionMode(id, mode), codes("DATABASE_SESSION_NOT_FOUND"));
    if (started !== epoch) return false;
    transaction.set({ pending: false });
    if (changed.ok) return true;

    // A sessão caiu: o modo vale na próxima, que abre com ele.
    if (changed.error.code === "DATABASE_SESSION_NOT_FOUND") {
      sessionLost();
      transaction.set({ mode });
      return true;
    }
    if (changed.error.code === "TRANSACTIONS_NOT_AVAILABLE") transaction.set({ available: false });
    return false;
  }

  /** RN-TX-002 e 014: o "Commit" e o "Rollback" da barra do editor. A recusa do banco vai ao aviso central, e a transação que ele desfez, ao aviso da aba. */
  async function end(commit: boolean): Promise<boolean> {
    const id = sessionId;
    if (id === null || retired || transaction.getState().pending || isBusy()) return false;

    const started = epoch;
    transaction.set({ pending: true });
    const ended = await call(() => endTransaction(id, commit), codes("NO_OPEN_TRANSACTION", "DATABASE_SESSION_NOT_FOUND"));
    if (started !== epoch) return false;
    transaction.set({ pending: false });

    if (ended.ok) {
      toast.success(commit ? transactionCopy.toasts.committed(ended.data.commands) : transactionCopy.toasts.rolledBack(ended.data.commands));
      return true;
    }
    if (ended.error.code === "DATABASE_SESSION_NOT_FOUND") sessionLost();
    if (ended.error.code === "NO_OPEN_TRANSACTION") transaction.set(closedTransaction);
    return ended.error.code !== "TRANSACTION_FAILED" && !transaction.getState().open;
  }

  /** RN-TX-014: no Commit manual, o aviso do comando diz que ele ficou sem commit. */
  function uncommitted(text: string): string {
    return withUncommitted(text, transaction.getState());
  }

  function noteWire(value: unknown) {
    const wire = transactionOf(value);
    if (wire !== null && !retired) transaction.set(fromWire(wire));
  }

  // RN-GRADE-014: o relógio da atualização automática observa este executor e executa por ele, como execução automática.
  const autoRefresh = createAutoRefresh({
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    isBusy: isBusyState,
    connected: () => sessionId !== null && !retired,
    run: (target) => holdAuto(runWith(target, "auto").then(() => undefined)),
  });

  return {
    values,
    reveal,
    runItem: runItemNow,
    runScriptDoc: runScriptDocNow,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,
    run,
    runScript,
    runCommand: (target, options) => afterPausedScript(sends(target), () => runWith(target, "again", true, { origin: "statement", confirmed: options?.confirmed }).then(() => undefined)),
    script: {
      subscribe: (listener) => {
        scriptListeners.add(listener);
        return () => void scriptListeners.delete(listener);
      },
      getState: () => script,
      decide: (choice) => {
        const answer = deciding;
        deciding = null;
        answer?.(choice);
      },
    },
    transaction: {
      subscribe: transaction.subscribe,
      getState: transaction.getState,
      setMode,
      setIsolationLevel: async (isolationLevel: IsolationLevel): Promise<boolean> => {
        const current = transaction.getState();
        if (current.isolationLevel === isolationLevel) return true;
        if (retired || current.pending || isBusy()) return false;
        const id = sessionId;
        if (id === null) {
          transaction.set({ isolationLevel });
          return true;
        }
        const started = epoch;
        transaction.set({ pending: true });
        const changed = await call(() => changeTransactionMode(id, current.mode, isolationLevel), codes("DATABASE_SESSION_NOT_FOUND"));
        if (started !== epoch) return false;
        transaction.set({ pending: false });
        if (changed.ok) return true;
        if (changed.error.code === "DATABASE_SESSION_NOT_FOUND") {
          sessionLost();
          transaction.set({ isolationLevel });
          return true;
        }
        if (changed.error.code === "TRANSACTIONS_NOT_AVAILABLE") transaction.set({ isolationLevel: "default", available: false });
        return false;
      },
      end,
      note: noteWire,
    },
    rerun: (options) => {
      // Com a execução automática em andamento, o resultado na tela é o de antes dela, e o comando dele é o que se executa de novo.
      const shownTarget = () => {
        const shown = state.status === "running" ? state.previous : state;
        return shown?.status === "rows" ? shown.target : null;
      };
      const before = shownTarget();
      return afterPausedScript(before !== null && sends(before), async () => {
        const target = shownTarget();
        if (target !== null) await runWith(target, "again", false, { origin: "rerun", confirmed: options?.confirmed });
      });
    },
    cancel,
    autoRunSettled: afterAuto,
    loadMore,
    countTotal,
    textEdited: () => {
      editedSinceRun = true;
      if (state.status === "error" && state.errorAt !== null) set({ ...state, errorAt: null });
      // O erro que está na tela enquanto outro comando roda também perde a posição: ela não pode voltar, velha, se ele for restaurado.
      else if (state.status === "running" && state.previous?.status === "error" && state.previous.errorAt !== null) set({ ...state, previous: { ...state.previous, errorAt: null } });
    },
    sessionOf: () => sessionId,
    keepSaved: (savedIn, { rows, truncated, generated, sourceRows }) => {
      const saved = { rows, truncated, generated, ...(sourceRows === undefined ? {} : { sourceRows }) };
      if (state.status === "rows" && state.resultId === savedIn) {
        if (!isBusy()) set({ ...state, ...saved, cursorClosed: state.cursorClosed || state.hasMore });
        return;
      }
      // RN-SQL-023: o Salvar de uma aba guardada do script. Ele foi um comando na sessão, e o cursor aberto do resultado do último comando fechou.
      const next = script === null ? null : withSavedResult(script, savedIn, saved);
      if (next === null || next === script) return;
      publishScript(next);
      if (state.status === "rows" && state.hasMore && !state.cursorClosed && !isBusy()) set({ ...state, cursorClosed: true });
    },
    release,
    retire,
    autoRefresh: { subscribe: autoRefresh.subscribe, getState: autoRefresh.getState, blocker: autoRefresh.blocker, start: autoRefresh.start, stop: stopAuto, pause: autoRefresh.pause },
  };
}

/** O estado do que a aba executa, para o componente que o desenha. */
export function useQueryRunner(runner: QueryRunner): RunnerState {
  return useSyncExternalStore(runner.subscribe, runner.getState);
}

/** O script da aba (RN-SQL-019 a 022), para o componente que desenha as abas, as Estatísticas e a pergunta. */
export function useScriptRun(runner: QueryRunner): ScriptRun | null {
  return useSyncExternalStore(runner.script.subscribe, runner.script.getState);
}
