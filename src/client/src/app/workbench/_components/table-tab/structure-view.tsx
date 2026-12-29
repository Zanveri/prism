import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useToast, type Engine } from "@/components/ui";
import { throughMutationCache } from "@/lib/api/mutation-cache";
import { unwrap } from "@/lib/api/prism-api";

import { cachedReadOnly } from "../../_lib/grid-action-context";
import { inDatabase } from "../../_lib/navigator-model";
import { noticeOf } from "../../_lib/navigator-replicates";
import { objectKindOf } from "../../_lib/object-kind";
import { replicatesOfTable, supportsReplicates } from "../../_lib/replicates";
import { replicatesCopy } from "../../_lib/replicates.copy";
import { firstSection, type StructureSection } from "../../_lib/structure-sections";
import { useRefreshSlot, type RefreshSlot } from "../../_lib/tab-refresh";
import { recall, remember } from "../../_lib/tab-memory";
import { ddlState } from "../../_lib/table-ddl";
import { tablePermissionsCopy } from "../../_lib/table-permissions.copy";
import { levelView, structureColumns, structureForeignKeys, structureIndexes, supportsColumnComments, supportsTablePermissions } from "../../_lib/table-structure";
import { checksQuery, columnsQuery, foreignKeysQuery, indexesQuery, permissionsQuery, replicatesQuery, viewDefinitionQuery } from "../../_lib/table-structure.service";
import { applyTablePermissions, databaseNameOf, databaseSessionQuery, previewTablePermissions, treeQuery } from "../../_lib/database-sessions.service";
import type { TablePermissionChange } from "../../_lib/database-sessions.schema";
import { useTableStructureEnrichment } from "../../_lib/use-table-structure-enrichment";
import { workbenchCopy } from "../../_lib/workbench.copy";
import { StructureSections } from "./structure-sections";
import { useStructureActions } from "./use-structure-actions";

/** O replicate a abrir: o nome do banco como a árvore o mostra, o outro banco do servidor (RN-ARVORE-006) e o nome dele. */
export type ReplicateTarget = { name: string; database?: string; replicate: string };

type StructureViewProps = {
  /** O id da aba: a seção da lista lateral fica lembrada por ele (`tab-memory.ts`) e sobrevive a trocar de vista e ao bloqueio por inatividade. */
  tabId: string;
  connectionId: string;
  /** RN-ARVORE-006: o outro banco do servidor da aba; sem ele, o banco da conexão. */
  database?: string;
  /** O banco da conexão: o DDL aproximado depende dele (o Informix escreve o nome da restrição depois da definição). */
  engine: Engine | undefined;
  schema: string;
  name: string;
  /** A aba está À VISTA: a escondida não busca nada até ser aberta (RN-SEG-001). */
  visible: boolean;
  /** "Ver no diagrama", do canvas: leva à outra vista da mesma aba. */
  onOpenDiagram: () => void;
  /** RN-CAT-011: o "Abrir no editor" do código da visão: a aba nova da conexão e do banco desta, com o texto, sem executar. */
  onOpenQuery?: (connectionId: string, sql: string, database?: string) => void;
  /** RN-REPL-008: abre a aba do banco na vista Replicates, com o replicate escolhido na seção. */
  onOpenReplicate?: (connectionId: string, target: ReplicateTarget) => void;
  /** RN-GRADE-012: onde a vista deixa o "Atualizar" para o F5 da aba. */
  refreshSlot?: RefreshSlot;
};

/**
 * A vista Estrutura (RN-TABELA-003): busca as colunas, as chaves estrangeiras e os índices pelas três
 * consultas de catálogo da API (`table-structure.service.ts`), todas pela sessão da árvore, e as
 * entrega a `StructureSections`, com o DDL aproximado montado do que chegou (RN-TABELA-008). "Ao excluir" e "Método", do canvas, ficam
 * de fora. Fica guardado até o "Atualizar".
 *
 * Mostra uma seção por vez, escolhida na lista lateral (RN-TABELA-009). A escolha é desta vista e abre em Colunas, mas fica lembrada com a aba
 * (`tab-memory.ts`, pelo id dela): ir a Registros ou ao Diagrama e voltar, trocar de aba e voltar, e passar pelo bloqueio por inatividade não a perdem; fechar
 * a aba a esquece. As três consultas seguem as mesmas para qualquer seção (a contagem de cada entrada e o DDL dependem das três).
 *
 * O tipo do objeto (tabela ou visão) a aba não carrega: vem do cache da árvore da conexão, dos grupos "Tabelas" e "Visões" do esquema, que ela só lê
 * (`enabled: false`: nenhuma consulta é disparada por aqui). Uma visão não tem DDL aproximado: a seção mostra o código que o banco guarda (RN-CAT-011), que só
 * se pede com ela à vista. Sem saber o tipo, o código também se pede, e é a resposta que diz se o objeto é uma visão (`ddlState`).
 */
export function StructureView({ tabId, connectionId, database, engine, schema, name, visible, onOpenDiagram, onOpenQuery, onOpenReplicate, refreshSlot }: StructureViewProps) {
  const [section, setSection] = useState<StructureSection>(() => recall(tabId, "structure") ?? firstSection);
  const tableKey = `${schema}.${name}`;
  const [selection, setSelection] = useState<{ tableKey: string; column: string | null }>({ tableKey, column: null });
  const selectedColumn = selection.tableKey === tableKey ? selection.column : null;
  const setSelectedColumn = useCallback((column: string | null) => setSelection({ tableKey, column }), [tableKey]);
  useEffect(() => remember(tabId, "structure", section), [tabId, section]);

  const queryClient = useQueryClient();
  const { refresh } = useStructureActions(connectionId, database);
  const canShowPermissions = supportsTablePermissions(engine);
  const columns = useQuery(columnsQuery(connectionId, schema, name, queryClient, visible, database));
  const foreignKeys = useQuery(foreignKeysQuery(connectionId, schema, name, queryClient, visible, database));
  const indexes = useQuery(indexesQuery(connectionId, schema, name, queryClient, visible, database));
  const checks = useQuery({ ...checksQuery(connectionId, schema, name, queryClient, visible, database), meta: { silent: true } });
  const permissions = useQuery({ ...permissionsQuery(connectionId, schema, name, queryClient, visible && canShowPermissions, database), meta: { silent: true } });
  const canShowReplicates = supportsReplicates(engine);
  // RN-REPL-006: a mesma consulta da árvore e da aba do banco. A falha aparece na seção, e por isso sem aviso.
  const replicates = useQuery({ ...replicatesQuery(connectionId, queryClient, database, visible && canShowReplicates), meta: { silent: true } });
  const subscribeConnections = useCallback((notify: () => void) => (typeof queryClient.getQueryCache === "function" ? queryClient.getQueryCache().subscribe(notify) : () => {}), [queryClient]);
  const getReadOnly = () => (typeof queryClient.getQueryData === "function" ? cachedReadOnly(queryClient, connectionId) : false);
  const readOnly = useSyncExternalStore(subscribeConnections, getReadOnly, getReadOnly) === true;
  const enrichment = useTableStructureEnrichment({
    connectionId,
    database,
    engine,
    schema,
    table: name,
    columns: columns.data,
    visible,
  });
  const table = [{ schema, name }];
  const toast = useToast();
  // RN-GRADE-012: F5 recarrega a vista, como o "Atualizar" dela.
  const refreshByKey = useCallback(() => void refresh([{ schema, name }]), [refresh, schema, name]);
  useRefreshSlot(refreshSlot, refreshByKey);

  // Tabela ou visão, pelo que a árvore já carregou. Só lê o cache: `enabled: false` nunca busca, e a árvore que abrir o grupo depois o preenche.
  const tables = useQuery(treeQuery({ type: "objects", connectionId, ...inDatabase(database), schema, objects: "tables" }, queryClient, false));
  const views = useQuery(treeQuery({ type: "objects", connectionId, ...inDatabase(database), schema, objects: "views" }, queryClient, false));
  const kind = objectKindOf(name, { tables: tables.data, views: views.data });

  // RN-CAT-011: a falha aparece na seção (ou, num objeto que pode ser uma tabela, não é falha nenhuma), e por isso sem aviso.
  const definition = useQuery({ ...viewDefinitionQuery(connectionId, schema, name, queryClient, visible && section === "ddl" && kind !== "table", database), meta: { silent: true } });
  const { data: definitionData, error: definitionError, isError: definitionFailed, isFetching: definitionFetching } = definition;

  // RN-TABELA-008: só com as três listas na mão (uma que falhou, ou que ainda carrega, deixa o DDL de fora e a seção diz por quê); uma visão tem o código dela.
  const ddl = useMemo(
    () =>
      ddlState({
        engine,
        schema,
        name,
        kind,
        columns: columns.data,
        foreignKeys: foreignKeys.data,
        indexes: indexes.data,
        checks: checks.data,
        definition: { data: definitionData, error: definitionError, isError: definitionFailed, isFetching: definitionFetching },
      }),
    [engine, schema, name, kind, columns.data, foreignKeys.data, indexes.data, checks.data, definitionData, definitionError, definitionFailed, definitionFetching],
  );

  async function copyDdl(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(ddl.kind === "viewCode" ? workbenchCopy.tableTab.structure.ddl.view.copied : workbenchCopy.tableTab.structure.ddl.copied);
    } catch {
      toast.warning(workbenchCopy.tableTab.structure.ddl.notCopied);
    }
  }

  async function handlePreviewPermissionsSql(changes: readonly TablePermissionChange[]): Promise<string[] | null> {
    try {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      const preview = await throughMutationCache(queryClient, async () => unwrap(await previewTablePermissions(id, schema, name, changes)));
      return preview.statements;
    } catch {
      return null;
    }
  }

  async function handleApplyPermissions(changes: readonly TablePermissionChange[]): Promise<boolean> {
    try {
      const { id } = await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database));
      const applied = await throughMutationCache(queryClient, async () => unwrap(await applyTablePermissions(id, schema, name, changes)));
      toast.success(tablePermissionsCopy.saved(applied.applied));
      await refresh([{ schema, name }]);
      return true;
    } catch {
      return false;
    }
  }

  const permissionsLevelView = canShowPermissions
    ? levelView({
        data: permissions.data === undefined ? undefined : permissions.data.roles,
        error: permissions.error,
        isError: permissions.isError,
        isFetching: permissions.isFetching,
      })
    : undefined;

  /** RN-REPL-008: os replicates desta tabela, pelo nome que o banco dela tem na árvore; a lista vazia diz por quê, como nas outras telas. */
  function replicatesSection() {
    const databaseName = databaseNameOf(queryClient, connectionId, database) ?? "";
    const rows = replicates.data === undefined ? [] : replicatesOfTable(replicates.data, { database: databaseName, schema, name });
    return {
      view: levelView({ data: replicates.data === undefined ? undefined : rows, error: replicates.error, isError: replicates.isError, isFetching: replicates.isFetching }),
      rows,
      empty: (replicates.data === undefined ? null : noticeOf(replicates.data)) ?? replicatesCopy.emptyTable,
      stopped: replicates.data?.running === false,
      onOpen: (replicate: string) => onOpenReplicate?.(connectionId, { name: databaseName, replicate, ...inDatabase(database) }),
    };
  }

  return (
    <StructureSections
      section={section}
      onSection={setSection}
      columns={{ view: levelView(columns), rows: columns.data === undefined ? [] : structureColumns(columns.data, foreignKeys.data) }}
      foreignKeys={{ view: levelView(foreignKeys), rows: foreignKeys.data === undefined ? [] : structureForeignKeys(foreignKeys.data, schema) }}
      indexes={{ view: levelView(indexes), rows: indexes.data === undefined ? [] : structureIndexes(indexes.data) }}
      permissions={
        canShowPermissions && permissionsLevelView !== undefined
          ? {
              view: permissionsLevelView.kind === "empty" && permissions.data !== undefined ? { kind: "ready" } : permissionsLevelView,
              data: permissions.data,
              readOnly,
              onPreviewSql: handlePreviewPermissionsSql,
              onApply: handleApplyPermissions,
            }
          : undefined
      }
      replicates={canShowReplicates ? replicatesSection() : undefined}
      ddl={ddl}
      onCopyDdl={(text) => void copyDdl(text)}
      onOpenInEditor={(sql) => onOpenQuery?.(connectionId, sql, database)}
      fetching={columns.isFetching || foreignKeys.isFetching || indexes.isFetching || definitionFetching || (canShowPermissions && permissions.isFetching) || (canShowReplicates && replicates.isFetching)}
      onRefresh={() => void refresh(table)}
      onRetry={() => void refresh(table)}
      onOpenDiagram={onOpenDiagram}
      tableName={name}
      showDescription={supportsColumnComments(engine)}
      enrichment={enrichment}
      selectedColumn={selectedColumn}
      onSelectColumn={setSelectedColumn}
    />
  );
}
