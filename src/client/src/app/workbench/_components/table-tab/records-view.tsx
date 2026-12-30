import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { connectionsQuery, foldersQuery } from "@/app/connections/_lib/connections.service";
import { readOnlyHintOf } from "@/app/connections/_lib/protections";
import { usePreferences } from "@/app/settings/_lib/use-preferences";
import { useToast, type Engine } from "@/components/ui";

import { useCopyAs } from "../../_lib/copy-as/use-copy-as";
import { csvExportOf } from "../../_lib/csv";
import { openExportWizard } from "../../_lib/data-export/data-exports";
import { exportRows, recordsSource, runnerExportBlocker } from "../../_lib/data-export/export-entry";
import { openImportWizard, useImportedAfterRead } from "../../_lib/data-import/data-imports";
import { importBlockerOf } from "../../_lib/data-import/import-entry";
import { treeQuery } from "../../_lib/database-sessions.service";
import { filterHandoff } from "../../_lib/filter-handoff";
import { followOf, recordLinks } from "../../_lib/foreign-key-links";
import { allCutCells, noFullValues, withFullValues, type FullValues } from "../../_lib/full-values";
import { useGridGenerateSql } from "../../_lib/generate-sql/use-grid-generate-sql";
import { cachedObjectKind, cachedReadOnly, cachedUserName } from "../../_lib/grid-action-context";
import { inDatabase } from "../../_lib/navigator-model";
import { objectKindOf } from "../../_lib/object-kind";
import { saveText } from "../../_lib/save-file";
import { recall, remember } from "../../_lib/tab-memory";
import { useRefreshSlot, type RefreshSlot } from "../../_lib/tab-refresh";
import type { TableRef } from "../../_lib/table-diagram";
import { recordsSql, sortOf, sqlLiteral, type RecordsSort } from "../../_lib/table-sql";
import { supportsColumnComments } from "../../_lib/table-structure";
import { columnsQuery, foreignKeysQuery } from "../../_lib/table-structure.service";
import { canClear, clearRecords, filterRecords, idleNotice, needsFirstRun, orderRecords, runRecords, settleHandoff, takeHandoff } from "../../_lib/table-view";
import { saveQuestion, type WholeColumnQuestion } from "../../_lib/command-confirmation";
import { useAutoRefresh } from "../../_lib/use-auto-refresh";
import { useBooleanColumnDetection } from "../../_lib/use-boolean-column-detection";
import { useCommandConfirmation } from "../../_lib/use-command-confirmation";
import { isAutoRun, isPersonBusy, useQueryRunner, type QueryRunner } from "../../_lib/use-query-runner";
import type { TableView } from "../../_lib/workbench-model";
import { useRecordEdits, type GridFilterSource, type GridFollowSource, type GridSortSource, type SavedEdits } from "../../_lib/use-record-edits";
import { AutoRefreshControl, AutoRefreshDialog } from "../auto-refresh-control";
import { ConfirmCommandDialog } from "../confirm-command-dialog";
import { TransactionControl } from "../transaction-control";
import { EditsBanner } from "../edits-banner";
import { resultEditDialogs } from "../result-edit-dialogs";
import { ResultPanel } from "../result-panel";
import { UnsavedEditsDialog } from "../unsaved-edits-dialog";
import type { FilterFieldHandle } from "../filter-field";
import { RecordsFilter } from "./records-filter";
import { TableDescriptionBanner } from "./table-description-banner";

type RecordsViewProps = {
  /** O id da aba: o filtro e a ordem ficam lembrados por ele (`tab-memory.ts`), e sobrevivem a trocar de vista e ao bloqueio, que troca o executor. */
  tabId: string;
  /** O executor da aba: o mesmo da consulta, com a sessão, as páginas, a contagem e o cancelamento. */
  runner: QueryRunner;
  /** O banco da conexão. Sem ele não se sabe como escrever o nome da tabela, e nada é executado. */
  engine: Engine | undefined;
  /** A conexão da aba: as chaves estrangeiras da tabela e a passagem do filtro para outra aba são dela (RN-TABELA-007). */
  connectionId: string;
  /** RN-ARVORE-006: o outro banco do servidor da aba; as chaves estrangeiras e a passagem do filtro são dele. */
  database?: string;
  schema: string;
  name: string;
  /** A aba tem sessão aberta: sem ela não há sobre o que contar. */
  connected: boolean;
  /**
   * RN-AMB-002: a cor (`#RRGGBB`) do ambiente da conexão da aba, o próprio ou o herdado da pasta (`ShownEnvironment.color`); nula sem ambiente e com ambiente sem
   * cor. Vai à área de resultado, que leva os destaques dela (o sublinhado de "Registros", a célula ativa, o foco e a rolagem da grade) para essa cor.
   */
  environmentColor: string | null;
  /** A aba está À VISTA (a ativa, com a área de trabalho na tela): a escondida não executa nada, nem a primeira carga (RN-SEG-001). */
  visible: boolean;
  /** A pessoa desconectou a conexão e ainda não a reconectou: nada executa sozinho, e "Atualizar" conecta e carrega. */
  disconnected: boolean;
  /** Abre, ou traz à frente, a aba de outra tabela da mesma conexão: o clique no valor de uma chave estrangeira. */
  onOpenTable: (table: TableRef & { view?: TableView }) => void;
  /** RN-GRADE-012: onde a vista deixa o "Atualizar" para o F5 da aba. */
  refreshSlot?: RefreshSlot;
  /** RN-GRADE-018: o "Abrir numa aba de consulta" do "Gerar SQL": a aba nova da conexão e do banco desta, com o texto no editor. */
  onOpenQuery?: (connectionId: string, sql: string, database?: string) => void;
  /** RN-ABAS-019: o campo de filtro, a entrada da aba da tabela na vista Registros: a aba leva o foco a ele ao ser aberta, e ali o Ctrl+Espaço completa. */
  filterRef?: Ref<FilterFieldHandle>;
};

/**
 * A vista Registros (RN-TABELA-002, 005 e 010): executa `SELECT * FROM` a tabela pelo executor da aba, com o
 * texto do campo depois do nome dela (a condição, a ordem ou as duas), e mostra o que já existe para a consulta
 * (grade, "carregar mais", contar o total, cancelar). Só leitura. O texto do comando não passa por editor: o
 * executor recebe o comando pronto, e a tela o mostra embaixo do filtro.
 *
 * A ordem mora no texto do campo: o botão de ordenar do cabeçalho de uma coluna (RN-GRADE-021) e o "Ordenar" do menu escrevem, trocam ou tiram o
 * `ORDER BY` ali e executam (`orderRecords`, com a ordem seguinte do ciclo, que a edição decide), "Limpar" tira a condição e a ordem de uma vez
 * (`clearRecords`), e a seta do cabeçalho é lida do filtro em vigor, quando a ordem dele é de uma coluna só (`sortOf`).
 *
 * Executa ao abrir e, ao voltar a esta vista, só se a aba ainda não tem resultado nenhum: um erro, um
 * cancelamento ou as linhas que estão na tela ficam como estão, e quem as refaz é "Atualizar". A vista
 * desmonta ao trocar para outra e o resultado fica no executor: voltar não perde as linhas. O filtro e a
 * ordem ficam lembrados com a aba (`tab-memory.ts`, pelo id dela), inclusive ao ir a outra vista e voltar e ao bloquear e desbloquear.
 *
 * Só executa sozinha com a aba à vista (a escondida espera ser aberta, também ao desbloquear: RN-SEG-001) e nunca sobre uma
 * conexão que a pessoa desconectou (`needsFirstRun`): ali a vista diz que está desconectada, e "Atualizar" conecta e carrega.
 *
 * O valor de uma coluna que é chave estrangeira é um link (RN-TABELA-007): leva à aba da tabela referenciada, com o filtro
 * `"coluna" = valor` já no campo. O filtro viaja pela passagem (`filter-handoff.ts`), porque a aba de lá ainda pode não existir: esta vista,
 * quando a tabela é a dela, ela está à vista, a aba não tem nada em andamento e a conexão está de pé, o leva ao campo e o executa (`takeHandoff` e
 * `settleHandoff`, em `table-view.ts`); com algo em andamento, ou com a conexão desconectada, o pedido espera na passagem, porque o comando não seria enviado.
 * Com a conexão desconectada pela pessoa os valores deixam de ser link (`recordLinks`): nada reconecta sem o clique em "Atualizar" (RN-SESSAO-004).
 *
 * O que esta vista DECIDE (a primeira carga, enviar ou não o comando pedido, a entrega do filtro, o aviso de "Carregando…" ou "desconectada") e o que faz com
 * cada decisão está em `table-view.ts`, em funções sem React, com as peças injetadas e com teste: aqui só se entregam o estado do executor e os `setState`.
 */
export function RecordsView({ tabId, runner, engine, connectionId, database, schema, name, connected, environmentColor, visible, disconnected, onOpenTable, refreshSlot, onOpenQuery, filterRef }: RecordsViewProps) {
  const state = useQueryRunner(runner);
  const { preferences } = usePreferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const shownRows = state.status === "rows" ? state : state.status === "running" && state.previous?.status === "rows" ? state.previous : null;
  const detectedColumns = useBooleanColumnDetection({
    connectionId,
    database,
    engine,
    schema,
    table: name,
    columns: shownRows?.columns,
    rows: shownRows?.rows,
    enabled: visible && !disconnected,
  });

  const remembered = recall(tabId, "records");
  const [draft, setDraft] = useState(remembered?.draft ?? "");
  // O filtro em vigor: o texto do último comando ENVIADO (a condição, a ordem ou as duas). A memória da aba o guarda em `query.where`, o formato de quando a
  // ordem vivia fora do texto (`tab-memory.ts` é de outra frente nesta leva); `sort` vai sempre `null`.
  const [filter, setFilter] = useState(remembered?.query.where ?? "");
  const [problem, setProblem] = useState<"severalStatements" | null>(null);
  useEffect(() => remember(tabId, "records", { draft, query: { where: filter, sort: null } }), [tabId, draft, filter]);

  /** Pede ao executor o comando do filtro dado. */
  const execute = useCallback(
    (next: string) => {
      if (engine !== undefined) void runner.run({ sql: recordsSql(engine, schema, name, next), offset: 0, engine });
    },
    [runner, engine, schema, name],
  );

  /**
   * Executa o filtro dado e o lembra como o em vigor: o comando que a tela mostra é sempre o do último
   * comando ENVIADO. Só entra como aplicado o que o executor vai de fato enviar: com algo em andamento ele o recusaria (RN-SESSAO-002), e com
   * mais de um comando também (RN-SQL-001); nos dois casos nada muda (a seta do cabeçalho, o comando à vista e o filtro em vigor ficam como
   * estavam), e nos vários comandos o campo diz o que há de errado. A decisão e o que se faz com ela são de `runRecords` (`table-view.ts`, com teste).
   */
  const run = useCallback(
    (next: string) => {
      if (engine !== undefined) runRecords({ engine, schema, name }, next, runner.getState(), { setProblem, setFilter, execute });
    },
    [runner, engine, schema, name, execute],
  );

  // RN-EDIT-001 a 012: a edição das células. As ações que executam de novo (atualizar, filtrar, ordenar, limpar) perguntam antes com
  // alterações não salvas (`guard`, RN-EDIT-007); depois de um Salvar que gravou tudo, os registros são lidos de novo, sem perguntar.
  const reload = useCallback(() => run(filter), [run, filter]);
  // RN-EDIT-021: o Salvar do Informix sem log que parou no meio com a coluna inteira gravada (ou talvez gravada) deixa na grade o que foi gravado, e nada é
  // lido de novo: o cursor fechou, e "Atualizar" lê.
  const reloadAfterSave = useCallback(({ reread, partial, resultId, result }: SavedEdits) => {
    if (partial === true) return runner.keepSaved(resultId, result);
    if (reread) reload();
  }, [reload, runner]);

  // RN-GRADE-013: o "Filtrar" do menu da célula junta a condição ao texto do campo (lido na hora da escolha) e o envia como o "Aplicar", com a
  // pergunta das alterações não salvas antes (RN-EDIT-007); "Remover todos os filtros e ordenações" é o "Limpar". As funções leem o que muda por uma ref.
  const fieldNow = useRef({ draft, filter, engine });
  useEffect(() => {
    fieldNow.current = { draft, filter, engine };
  });
  const guardRef = useRef<(proceed: () => void) => void>((proceed) => proceed());
  const filterSource = useMemo<GridFilterSource>(
    () => ({
      engine,
      field: () => fieldNow.current.draft,
      removable: () => canClear(fieldNow.current.draft, fieldNow.current.filter),
      apply: (text) => {
        if (engine !== undefined) guardRef.current(() => filterRecords({ engine, schema, name }, text, runner.getState(), { setDraft, setProblem, setFilter, execute }));
      },
      clear: () => guardRef.current(() => clearRecords({ engine: fieldNow.current.engine, schema, name }, fieldNow.current.filter, runner.getState(), { setDraft, setProblem, setFilter, execute })),
    }),
    [engine, schema, name, runner, execute],
  );
  const refreshRef = useRef<() => void>(() => {});
  const menuRefresh = useCallback(() => refreshRef.current(), []);
  // RN-EXPORT-001: o "Exportar dados…" do menu da célula lê o motivo e abre o assistente pelo que está abaixo (o "Salvar" em andamento vem da edição).
  const exportRef = useRef<{ blocker: string | null; open: () => void }>({ blocker: null, open: () => {} });
  const menuExport = useMemo(() => ({ blocker: () => exportRef.current.blocker, open: () => exportRef.current.open() }), []);

  // RN-GRADE-014: a atualização automática dos registros, na barra do resultado e no menu da grade; repete o comando em vigor (o do "Atualizar"). Só com a
  // aba à vista: escondida, ou com a vista desmontada (a Estrutura, o Diagrama), ela espera.
  const auto = useAutoRefresh(runner, visible);

  // RN-PROT-001: o que o Prism monta para mostrar a tabela (os Registros, com o filtro e a ordem do campo, e a atualização automática deles) não pergunta; o
  // "Salvar" da grade, em "Todos os comandos", pergunta uma vez, com quantas alterações vão.
  const confirmation = useCommandConfirmation(connectionId, database);
  const { confirmed } = confirmation;
  const confirmSave = useCallback((count: number) => confirmed((protections) => saveQuestion(protections, count)), [confirmed]);
  // RN-EDIT-019: o "Salvar" com a coluna inteira pergunta sempre, com o ambiente e a conexão da aba, e cobre a pergunta da proteção.
  const { always } = confirmation;
  const confirmWholeColumn = useCallback((question: WholeColumnQuestion) => always(question), [always]);

  // A seta do cabeçalho é a da ordem EM VIGOR, quando ela é de uma coluna só da grade que está na tela (as linhas ficam lá, esmaecidas, enquanto outro comando roda).
  const onScreen = state.status === "running" ? state.previous : state;
  const gridColumns = onScreen?.status === "rows" ? onScreen.columns : null;
  const sort = useMemo(() => (gridColumns === null ? null : sortOf(filter, gridColumns, engine)), [filter, gridColumns, engine]);
  // RN-GRADE-004, RN-GRADE-021 e RN-TABELA-007: o "Ordenar" do menu e o botão de ordenar do cabeçalho (a ordem em vigor, desta renderização, e o que a troca)
  // e o "Ir para o registro referenciado" (as chaves estrangeiras, o seguir do link), pelo que está mais abaixo, lido na hora por uma ref.
  const gridMenuRef = useRef<{ order: (sort: RecordsSort | null) => void; links: ReadonlyMap<number, unknown> | undefined; linkable: (value: string) => boolean; follow: (column: number, value: string) => void }>({
    order: () => {},
    links: undefined,
    linkable: () => false,
    follow: () => {},
  });
  const sortSource = useMemo<GridSortSource>(() => ({ applied: () => sort, apply: (next) => gridMenuRef.current.order(next) }), [sort]);
  const followSource = useMemo<GridFollowSource>(() => ({ links: (column) => gridMenuRef.current.links?.has(column) === true, linkable: (value) => gridMenuRef.current.linkable(value), follow: (column, value) => gridMenuRef.current.follow(column, value) }), []);

  // Seção 37: o submenu "Copiar avançado" (RN-GRADE-003, 016 e 017) e o "Gerar SQL" (RN-GRADE-006 e 018) da grade, com a tabela da aba como origem: o nome
  // dela nos formatos, a tabela de destino do SQL e do DbUnit, e o tipo (tabela ou visão) que a árvore já sabe, para o CREATE. O usuário, o somente leitura
  // da conexão e o tipo são lidos do cache na hora da escolha.
  const recordsTable = useMemo(() => ({ schema, name }), [schema, name]);
  const userName = useCallback(() => cachedUserName(queryClient), [queryClient]);
  const copyAs = useCopyAs({ records: recordsTable, userName });
  const generateSql = useGridGenerateSql({
    connectionId,
    database,
    userName: cachedUserName(queryClient),
    records: () => ({ schema, name, kind: cachedObjectKind(queryClient, { connectionId, database, schema, name }) }),
    readOnlyConnection: () => cachedReadOnly(queryClient, connectionId),
    openQueryTab: (id, sql, db) => onOpenQuery?.(id, sql, db),
  });

  const edits = useRecordEdits({ tabId, runner, state, connectionId, database, displayColumns: detectedColumns, dataFormat: preferences.dataFormat, onSaved: reloadAfterSave, filter: filterSource, refresh: menuRefresh, autoRefresh: auto.source, confirmSave, confirmWholeColumn, exportData: menuExport, engine, sort: sortSource, follow: followSource, copyAs: copyAs.source, generateSql: generateSql.source });
  const { guard } = edits;
  const refresh = useCallback(() => guard(reload), [guard, reload]);
  useEffect(() => {
    guardRef.current = guard;
    refreshRef.current = refresh;
  });
  // RN-GRADE-012: F5 é o "Atualizar", com o filtro e a ordem em vigor e a pergunta das alterações não salvas; com algo da pessoa em andamento, nada (a
  // execução da atualização automática não segura: o comando toma o lugar dela, RN-GRADE-014).
  const refreshByKey = useCallback(() => {
    if (!isPersonBusy(runner.getState())) refresh();
  }, [runner, refresh]);
  useRefreshSlot(refreshSlot, refreshByKey);

  /**
   * "Exportar CSV" (RN-TABELA-006): as linhas carregadas agora, pelo download do navegador, e o aviso com quantas saíram. RN-SQL-017: a célula
   * cortada sai com o valor completo, pedido antes à API (sem célula cortada, nada é pedido e o arquivo sai na hora); cancelada a busca, nada é gravado.
   * Com a execução da atualização automática em andamento, espera por ela e exporta o resultado novo (RN-GRADE-014): o de antes já não está na API, e o
   * valor completo das células cortadas dele não viria.
   */
  const { completeValues, inView, viewSettled } = edits;
  const exportNow = useCallback(() => {
    const current = runner.getState();
    if (current.status !== "rows") return;

    const write = (full: FullValues) => {
      const { fileName, text, notice } = csvExportOf(withFullValues(current, full), schema, name, shown);
      saveText(fileName, text, "text/csv;charset=utf-8");
      toast[notice.tone](notice.text);
    };
    // RN-GRADE-024: só o que está à vista na hora do clique, na ordem da grade; os valores cortados do que está oculto não são pedidos.
    const shown = inView(current);
    const rowsShown = shown.rows === null ? null : new Set(shown.rows);
    const columnsShown = shown.columns === null ? null : new Set(shown.columns);
    const cut = allCutCells(current.truncated).filter(({ row, column }) => rowsShown?.has(row) !== false && columnsShown?.has(column) !== false);
    if (cut.length === 0) return write(noFullValues);
    void completeValues(cut, current).then((full) => {
      if (full !== null) write(full);
    });
  }, [runner, schema, name, toast, completeValues, inView]);
  const exportCsv = useCallback(() => {
    // Com "Só as linhas que casam", as linhas à vista do resultado novo só se sabem depois de a busca passar por ele.
    if (isAutoRun(runner.getState())) void runner.autoRunSettled().then(viewSettled).then(exportNow);
    else exportNow();
  }, [runner, exportNow, viewSettled]);

  /**
   * "Exportar…" (RN-EXPORT-001): todas as linhas pelo assistente, com a origem do comando que a grade mostra (o filtro e a ordem aplicados, e não o texto só
   * digitado no campo). Desabilitado, com o motivo, sem resultado, com um comando da pessoa ou o "Salvar" em andamento; a execução da atualização automática
   * não desabilita, e a origem é a grade que está na tela.
   */
  const exportBlocker = runnerExportBlocker(state, { busy: isPersonBusy(state) || edits.banner.saving });
  const { pending, checkedColumns } = edits;
  const openExport = useCallback(() => {
    const rows = exportRows(runner.getState());
    // RN-EXPORT-005: com colunas inteiras escolhidas na grade, só elas vêm marcadas na Extração; com colunas ocultas, as que estão à vista.
    if (rows !== null) openExportWizard(recordsSource(rows, { connectionId, ...inDatabase(database), schema, name, filter, unsavedEdits: pending, checked: checkedColumns() }));
  }, [runner, connectionId, database, schema, name, filter, pending, checkedColumns]);
  useEffect(() => {
    exportRef.current = { blocker: exportBlocker, open: openExport };
  });

  /**
   * "Importar…" (RN-IMPORT-001): o assistente com esta tabela de destino. Desabilitado, com o motivo, na conexão somente leitura (pela opção dela ou de uma
   * pasta acima) e na visão, que a aba sabe pelas listas que a árvore já carregou (só se lê o cache, como na Estrutura). A conexão desconectada, as alterações
   * não salvas e a aba ocupada não desabilitam: a importação tem conexão própria, e a Confirmação avisa.
   */
  const connections = useQuery(connectionsQuery);
  const folders = useQuery(foldersQuery);
  const connection = connections.data?.find((candidate) => candidate.id === connectionId);
  const readOnly = connection === undefined ? null : readOnlyHintOf(connection.protections, folders.data ?? []);
  const tables = useQuery(treeQuery({ type: "objects", connectionId, ...inDatabase(database), schema, objects: "tables" }, queryClient, false));
  const views = useQuery(treeQuery({ type: "objects", connectionId, ...inDatabase(database), schema, objects: "views" }, queryClient, false));
  const importBlocker = importBlockerOf(readOnly, objectKindOf(name, { tables: tables.data, views: views.data }));
  const openImport = useCallback(() => openImportWizard({ connectionId, ...inDatabase(database), schema, name }), [connectionId, database, schema, name]);
  // RN-IMPORT-020: uma importação nesta tabela terminou depois do começo da leitura que está na tela; a faixa diz isso até a aba ler de novo.
  const importedAfterRead = useImportedAfterRead(runner, { connectionId, ...inDatabase(database), schema, name });

  // Com identidade estável: a grade memorizada recebe isto como "cheguei ao fim" (RN-CONFIG-005).
  const loadMore = useCallback(() => void runner.loadMore(), [runner]);

  // As chaves estrangeiras da tabela: o catálogo que a Estrutura e o Diagrama também usam (mesma consulta, mesmo cache). Só com linhas na tela, a vista
  // à frente e a conexão de pé: nada se busca por conta de uma aba escondida ou de uma conexão que a pessoa desconectou.
  const shown = state.status === "rows" ? state : null;
  const foreignKeys = useQuery(foreignKeysQuery(connectionId, schema, name, queryClient, visible && !disconnected && shown !== null, database));
  const catalogColumns = useQuery(columnsQuery(connectionId, schema, name, queryClient, visible && !disconnected && shown !== null && supportsColumnComments(engine), database));
  const resultColumns = shown?.columns;
  const columnDescriptions = useMemo(() => {
    if (resultColumns === undefined || catalogColumns.data === undefined) return null;
    const byExact = new Map<string, string | null>();
    const byLower = new Map<string, string | null>();
    for (const column of catalogColumns.data) {
      const comment = column.comment?.trim() ? column.comment : null;
      byExact.set(column.name, comment);
      const lower = column.name.toLowerCase();
      if (!byLower.has(lower)) byLower.set(lower, comment);
    }
    return resultColumns.map((column) => byExact.get(column.name) ?? byLower.get(column.name.toLowerCase()) ?? null);
  }, [resultColumns, catalogColumns.data]);
  // Com a conexão desconectada nenhum valor é link (`recordLinks`): o catálogo das chaves pode seguir em cache, mas seguir a chave não enviaria nada.
  const links = useMemo(() => recordLinks(resultColumns, foreignKeys.data, disconnected), [resultColumns, foreignKeys.data, disconnected]);

  // Que valores viram link diz o mesmo `sqlLiteral` que o clique usa, com o banco da conexão (hoje só o valor com caractere de controle não vira, em banco nenhum).
  const linkable = useCallback((value: string) => engine !== undefined && sqlLiteral(engine, value, "text") !== null, [engine]);

  // RN-TABELA-011: o campo completa as colunas da tabela, que são as da grade (`SELECT *`). Um filtro errado deixa a área com o erro e sem grade: as colunas
  // que o campo sugere continuam as da última grade, para a pessoa corrigir o filtro.
  const [seenColumns, setSeenColumns] = useState<readonly { name: string; type: string }[]>([]);
  if (gridColumns !== null && gridColumns !== seenColumns) setSeenColumns(gridColumns);

  // O clique tem identidade fixa (a linha da grade é memorizada) e lê o que muda por uma ref atualizada depois de cada renderização.
  const latest = useRef({ engine, links, connectionId, database, onOpenTable });
  useEffect(() => {
    latest.current = { engine, links, connectionId, database, onOpenTable };
  });
  const follow = useCallback(
    (columnIndex: number, value: string) => {
      const current = latest.current;
      const result = runner.getState();
      const link = current.links?.get(columnIndex);
      if (current.engine === undefined || result.status !== "rows" || link === undefined) return;

      const request = followOf(current.engine, result.columns[columnIndex], link, value);
      if (request === null) return;

      // O pedido sai antes de a aba abrir: a vista de lá, ainda por montar, ou já montada e escondida, o encontra à espera.
      filterHandoff.request(current.connectionId, { ...request.table, ...inDatabase(current.database) }, request.where);
      current.onOpenTable({ ...request.table, view: "data" });
    },
    [runner],
  );

  // O filtro que outra aba pediu para esta tabela (RN-TABELA-007), levado ao campo quando esta vista está à vista, a aba não tem nada em andamento e a conexão
  // está de pé (`takeHandoff`, em `table-view.ts`). O ajuste é na renderização, e não num efeito: o campo e o comando já saem com ele, e a primeira carga de uma
  // aba nova (abaixo) executa com ele.
  const requested = useSyncExternalStore(filterHandoff.subscribe, () => filterHandoff.peek(connectionId, { ...inDatabase(database), schema, name }));
  const [applied, setApplied] = useState<number | null>(null);
  takeHandoff(requested, applied, { visible, disconnected, state, filter, engine, unsaved: edits.pending > 0 }, { setApplied, setDraft, setProblem, setFilter });
  // RN-EDIT-007: o filtro que chegou por uma chave estrangeira espera a resposta da pergunta; Cancelar o deixa para lá.
  const handoffWaits = requested !== null && requested.id !== applied && visible && !disconnected && edits.pending > 0;

  useEffect(() => {
    // `idle` é "nunca executou"; `running` (o segundo efeito do StrictMode, uma abertura em curso) não repete.
    if (needsFirstRun(runner.getState(), { engine, visible, disconnected })) execute(filter);
  }, [runner, engine, visible, disconnected, execute, filter]);

  // O pedido levado ao campo sai da passagem e, com resultado na tela, a consulta se refaz com ele (`settleHandoff`).
  useEffect(() => {
    settleHandoff(requested, applied, runner.getState(), { clear: (id) => filterHandoff.clear(connectionId, { ...inDatabase(database), schema, name }, id), execute: () => execute(filter) });
  }, [requested, applied, connectionId, database, schema, name, runner, execute, filter]);

  const notice = idleNotice(state, { engine, disconnected });

  /** "Aplicar filtro": o texto do campo, inteiro. O aviso de antes sai, e `runRecords` o põe de volta se o texto tem mais de um comando. */
  function apply() {
    guard(() => {
      setProblem(null);
      run(draft);
    });
  }

  /**
   * O "Ordenar" do menu da grade (RN-GRADE-004) e o botão de ordenar do cabeçalho (RN-GRADE-021, que pede a ordem seguinte do ciclo): a ordem escolhida para a
   * coluna, escrita no campo e executada (`orderRecords`, RN-TABELA-010).
   */
  function orderBy(next: RecordsSort | null) {
    if (engine !== undefined) guard(() => orderRecords({ engine, schema, name }, { draft, sort: next }, runner.getState(), { setDraft, setProblem, setFilter, execute }));
  }
  useEffect(() => {
    gridMenuRef.current = { order: orderBy, links, linkable, follow };
  });

  /** "Limpar" tira a condição e a ordem de uma vez (`clearRecords`, RN-TABELA-010). */
  function clear() {
    guard(() => clearRecords({ engine, schema, name }, filter, runner.getState(), { setDraft, setProblem, setFilter, execute }));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <RecordsFilter
        ref={filterRef}
        draft={draft}
        onDraft={(text) => {
          setDraft(text);
          setProblem(null);
        }}
        applied={filter}
        problem={problem}
        busy={isPersonBusy(state)}
        command={engine === undefined ? null : recordsSql(engine, schema, name, filter)}
        onApply={apply}
        onClear={clear}
        engine={engine}
        columns={gridColumns ?? seenColumns}
        autocomplete={preferences.editor.autocomplete}
        transaction={<TransactionControl transaction={runner.transaction} engine={engine} busy={isPersonBusy(state)} />}
      />
      <TableDescriptionBanner connectionId={connectionId} database={database} table={name} visible={visible && !disconnected} />
      <ResultPanel
        state={state}
        connected={connected}
        environmentColor={environmentColor}
        // As larguras das colunas (RN-GRADE-009) ficam lembradas pela aba: esta vista desmonta ao trocar para a Estrutura ou o Diagrama.
        tabId={tabId}
        columns={detectedColumns}
        columnDescriptions={columnDescriptions}
        records={{
          name: `${schema}.${name}`,
          onRefresh: refresh,
          onCancel: () => void runner.cancel(),
          onExport: exportCsv,
          links,
          onFollow: follow,
          linkable,
          // Sem resultado e sem desconexão, a primeira carga está para começar (o banco chegando, a aba sendo aberta): "Carregando…".
          waiting: notice.waiting,
          disconnected: notice.disconnected,
        }}
        editing={edits.editing}
        banner={<EditsBanner {...edits.banner} onImportedRefresh={importedAfterRead ? refresh : null} />}
        // No rodapé, ao lado de "Atualizar": o menu dos intervalos abre para cima.
        autoRefresh={<AutoRefreshControl state={auto.state} blocker={auto.blocker} opensUp onChoose={auto.choose} />}
        exporter={{ blocker: exportBlocker, onExport: openExport }}
        importer={{ blocker: importBlocker, onImport: openImport }}
        engine={engine}
        nullText={preferences.results.nullText}
        // RN-CONFIG-005 e RN-GRADE-014: com a atualização automática ligada, a página seguinte espera o botão (cada execução volta à primeira página).
        autoLoadMore={preferences.results.autoLoadMore && auto.state.status !== "on"}
        onLoadMore={loadMore}
        onCount={() => void runner.countTotal()}
        onRerun={refresh}
      />
      {resultEditDialogs(edits, { copyAs, generateSql, engine, connectionId, database })}
      {auto.asking === null ? null : <AutoRefreshDialog everyMs={auto.state.status === "on" ? auto.state.everyMs : null} error={auto.asking.error} onSubmit={auto.submitCustom} onCancel={auto.closeCustom} />}
      {confirmation.open === null ? null : <ConfirmCommandDialog {...confirmation.open} onViewSql={edits.banner.onViewSql} />}
      {edits.question === null && handoffWaits ? (
        <UnsavedEditsDialog
          count={edits.pending}
          canSave
          saving={edits.banner.saving}
          // Salvo ou descartado, a pendência zera, e o pedido é levado ao campo na renderização seguinte (`takeHandoff`).
          onSave={edits.saveOnly}
          onDiscard={edits.discard}
          onCancel={() => filterHandoff.clear(connectionId, { ...inDatabase(database), schema, name }, requested.id)}
        />
      ) : null}
    </div>
  );
}
