import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ShownEnvironmentPill } from "@/app/connections/_components/shown-environment-pill";
import { isFileBasedEngine, type Connection } from "@/app/connections/_lib/connections.schema";
import type { ShownEnvironment } from "@/app/connections/_lib/environment";
import { PrismMark } from "@/components/layout/prism-mark";
import { useToast } from "@/components/ui";
import { EngineTag } from "@/components/ui/engine-tag";
import { ChartIcon, DocumentIcon, LightningIcon, LockIcon, PlugIcon, PlusIcon } from "@/components/ui/icons";
import { throughMutationCache } from "@/lib/api/mutation-cache";
import { allowRefusal } from "@/lib/api/prism-api";

import { databaseSessionKey } from "../_lib/database-sessions.service";
import { getHistoryPage, MAX_HISTORY_PAGE_LIMIT } from "../_lib/history.service";
import { inDatabase } from "../_lib/navigator-model";
import { scriptIconOf, scriptPlace } from "../_lib/saved-scripts";
import { scriptsCopy } from "../_lib/scripts.copy";
import type { ScriptSummary } from "../_lib/scripts.schema";
import { getScript, scriptsQuery } from "../_lib/scripts.service";
import {
  formatShortDate,
  homeShortcuts,
  loadRecentHistory,
  pickRecentConnections,
  pickRecentScripts,
  RECENT_QUERY_WINDOW_DAYS,
  summarizeRecentQueries,
} from "../_lib/workbench-home";
import { useWorkbench } from "../_lib/workbench-state";
import { ScriptIconView } from "./script-icon";

type WorkbenchHomeProps = {
  connections: readonly Connection[];
  scripts: readonly ScriptSummary[];
  environmentOf: (connectionId: string | null) => ShownEnvironment | null;
};

/**
 * Tela inicial da área de trabalho quando nenhuma aba está aberta: mostra atalho para novo script,
 * contagem decorativa das consultas recentes do histórico local, últimas conexões, últimos scripts
 * e os principais atalhos do programa.
 */
export function WorkbenchHome({ connections, scripts, environmentOf }: WorkbenchHomeProps) {
  const { openQueryTab, openScriptTab } = useWorkbench();
  const queryClient = useQueryClient();
  const toast = useToast();

  const historyQuery = useQuery({
    queryKey: ["journal", "history", "home"],
    queryFn: () =>
      loadRecentHistory((before) => getHistoryPage({ limit: MAX_HISTORY_PAGE_LIMIT, before }), RECENT_QUERY_WINDOW_DAYS),
    staleTime: 0,
    retry: false,
  });

  const connectedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const conn of connections) {
      if (queryClient.getQueryData(databaseSessionKey(conn.id)) !== undefined) ids.add(conn.id);
    }
    return ids;
  }, [connections, queryClient]);

  const historyItems = useMemo(() => historyQuery.data ?? [], [historyQuery.data]);
  const activity = useMemo(() => summarizeRecentQueries(historyItems, RECENT_QUERY_WINDOW_DAYS), [historyItems]);
  const recentConnections = useMemo(
    () => pickRecentConnections(connections, historyItems, connectedIds, 6),
    [connections, historyItems, connectedIds],
  );
  const recentScripts = useMemo(() => pickRecentScripts(scripts, 6), [scripts]);
  const connectionNameById = useMemo(
    () => new Map(connections.map((conn) => [conn.id, conn.name])),
    [connections],
  );

  const isMac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
  const shortcuts = useMemo(() => homeShortcuts(isMac), [isMac]);
  const newScriptKey = isMac ? "⌘+N" : "Ctrl+N";

  async function handleOpenScript(summary: ScriptSummary) {
    const read = await throughMutationCache(queryClient, async () =>
      allowRefusal(await getScript(summary.id), "SCRIPT_NOT_FOUND"),
    ).catch(() => null);
    if (read === null) return;
    if (!read.ok) {
      toast.warning(scriptsCopy.toasts.deleted(summary.name));
      void queryClient.invalidateQueries({ queryKey: scriptsQuery.queryKey });
      return;
    }
    const known = new Set(connections.map((conn) => conn.id));
    const where = scriptPlace(read.data, known, [...connectedIds]);
    openScriptTab(read.data, { connectionId: where.connectionId, ...inDatabase(where.database), saved: where.saved });
  }

  return (
    <div className="flex flex-1 overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-8 py-8">
        {/* Destaque centralizado para o logo da aplicação, acima do card de estatísticas */}
        <header className="flex flex-col items-center gap-2.5 pt-2 pb-1 text-center">
          <PrismMark height={88} animated className="mx-auto" />
          <div className="flex flex-col items-center gap-0.5">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Área de trabalho</h2>
            <p className="text-xs text-muted">
              Retome uma conexão ou script recente, ou abra uma nova consulta para começar.
            </p>
          </div>
        </header>

        {/* Card único de estatísticas recentes + CTA de novo script */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-panel px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex size-9 flex-none items-center justify-center rounded-lg bg-selected text-accent">
              <ChartIcon />
            </span>

            <div className="flex flex-col">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-lg leading-none font-semibold text-ink tabular-nums">
                  {historyQuery.isPending ? "…" : activity.total.toLocaleString("pt-BR")}
                </span>
                <span className="text-xs text-muted">
                  {activity.total === 1 ? "consulta" : "consultas"} nos últimos {activity.days} dias
                </span>
              </div>
              <span className="text-[11px] text-subtle">
                {activity.activeDays > 0
                  ? `em ${activity.activeDays} ${activity.activeDays === 1 ? "dia ativo" : "dias ativos"} no histórico local`
                  : "com base no seu histórico local"}
              </span>
            </div>

            <span aria-hidden className="hidden h-8 w-px bg-border sm:block" />

            <div className="flex flex-col">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-lg leading-none font-semibold text-ink tabular-nums">
                  {historyQuery.isPending ? "…" : activity.totalRows.toLocaleString("pt-BR")}
                </span>
                <span className="text-xs text-muted">
                  {activity.totalRows === 1 ? "linha retornada" : "linhas retornadas"}
                </span>
              </div>
              <span className="text-[11px] text-subtle">no mesmo período</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openQueryTab(null)}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-accent px-3.5 text-xs font-semibold text-panel transition-[filter] hover:brightness-110"
          >
            <PlusIcon className="size-3.5" />
            <span>Novo script</span>
            <kbd className="rounded bg-panel/20 px-1.5 py-0.5 font-mono text-[10px] leading-none">{newScriptKey}</kbd>
          </button>
        </div>

        {/* Cartões principais: Últimas conexões e Últimos scripts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Últimas conexões */}
          <section className="flex flex-col rounded-xl border border-border bg-panel p-4">
            <header className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PlugIcon className="size-4 text-accent" />
                <h3 className="text-sm font-semibold text-ink">Últimas conexões</h3>
              </div>
              <span className="text-[11px] text-subtle tabular-nums">
                {connections.length} {connections.length === 1 ? "conexão" : "conexões"}
              </span>
            </header>

            {recentConnections.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">
                Nenhuma conexão cadastrada ainda. Use o navegador à esquerda para criar a primeira.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {recentConnections.map(({ connection, connected }) => (
                  <li key={connection.id}>
                    <button
                      type="button"
                      onClick={() => openQueryTab(connection.id)}
                      className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-selected"
                    >
                      <EngineTag engine={connection.engine} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-ink">{connection.name}</span>
                          <ShownEnvironmentPill environment={environmentOf(connection.id)} className="h-4 px-1.5 leading-4" />
                          {connection.readOnly ? <LockIcon className="size-3 flex-none text-subtle" /> : null}
                        </div>
                        <span className="block truncate font-mono text-[11px] text-subtle">
                          {isFileBasedEngine(connection.engine) ? (
                            connection.database
                          ) : (
                            <>
                              {connection.database ? `${connection.database} · ` : ""}
                              {connection.host}:{connection.port}
                            </>
                          )}
                        </span>
                      </div>
                      {connected ? (
                        <span
                          title="Conectada"
                          className="size-2 flex-none rounded-full bg-success"
                        />
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Últimos scripts */}
          <section className="flex flex-col rounded-xl border border-border bg-panel p-4">
            <header className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <DocumentIcon className="size-4 text-accent" />
                <h3 className="text-sm font-semibold text-ink">Últimos scripts</h3>
              </div>
              <button
                type="button"
                onClick={() => openQueryTab(null)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted transition-colors hover:bg-selected hover:text-ink"
              >
                <PlusIcon className="size-3" />
                <span>Novo</span>
              </button>
            </header>

            {recentScripts.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">
                Nenhum script salvo ainda. Crie um novo script com {newScriptKey} e salve para encontrá-lo aqui.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {recentScripts.map((summary) => {
                  const linkedConnection = summary.connectionID ? connectionNameById.get(summary.connectionID) : undefined;
                  return (
                    <li key={summary.id}>
                      <button
                        type="button"
                        onClick={() => void handleOpenScript(summary)}
                        className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-selected"
                      >
                        <ScriptIconView icon={scriptIconOf(summary)} color={summary.color} className="size-4 flex-none" />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-ink">{summary.name}</span>
                          <span className="block truncate text-[11px] text-subtle">
                            {linkedConnection ?? (summary.connectionID === null ? "Script genérico" : "Conexão removida")}
                            {summary.database ? ` · ${summary.database}` : ""}
                          </span>
                        </div>
                        <span className="flex-none text-[11px] text-subtle tabular-nums">
                          {formatShortDate(summary.updatedAt)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Cartão de atalhos do programa */}
        <section className="rounded-xl border border-border bg-panel p-4">
          <header className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LightningIcon className="size-4 text-accent" />
              <h3 className="text-sm font-semibold text-ink">Atalhos do programa</h3>
            </div>
            <span className="text-[11px] text-subtle">Navegue sem tirar as mãos do teclado</span>
          </header>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {shortcuts.map((shortcut) => (
              <div key={shortcut.label} className="flex items-center justify-between gap-3 rounded-md px-2 py-1 text-xs">
                <dt className="truncate text-muted">{shortcut.label}</dt>
                <dd className="flex-none">
                  <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-ink">
                    {shortcut.keys}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
