import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ShownEnvironmentPill } from "@/app/connections/_components/shown-environment-pill";
import { connectionsQuery, foldersQuery } from "@/app/connections/_lib/connections.service";
import { environmentLookup } from "@/app/connections/_lib/environment";
import { sessionQuery } from "@/app/sign-in/_lib/sign-in.service";
import { DocumentIcon, EngineTag, PlusIcon, RoutineIcon, SearchIcon, TableIcon, useToast } from "@/components/ui";
import { throughMutationCache } from "@/lib/api/mutation-cache";
import { allowRefusal } from "@/lib/api/prism-api";
import { cn } from "@/lib/utils/cn";

import { inDatabase } from "../_lib/navigator-model";
import { buildQuickOpenGroups, quickOpenShortcutLabel, recentTablesStore, type QuickOpenItem } from "../_lib/quick-open";
import { quickOpenCopy as copy } from "../_lib/quick-open.copy";
import { scriptPlace } from "../_lib/saved-scripts";
import { scriptsCopy } from "../_lib/scripts.copy";
import { getScript, scriptsQuery } from "../_lib/scripts.service";
import { choiceKeyTarget } from "../_lib/tab-connection";
import { useConnectedIds } from "../_lib/use-connected-ids";
import { isRoutineTab, isTableTab } from "../_lib/workbench-model";
import { useWorkbench } from "../_lib/workbench-state";

type QuickOpenDialogProps = {
  open: boolean;
  onClose: () => void;
};

const emptyRecent: readonly [] = [];

/**
 * Modal central de acesso rápido (Ctrl+R, estilo VS Code): busca unificada entre scripts recentes, tabelas abertas recentemente
 * (com o servidor/ambiente escolhido), abas abertas, conexões e abertura rápida de script genérico (Ctrl+N).
 */
export function QuickOpenDialog({ open, onClose }: QuickOpenDialogProps) {
  const id = useId();
  const listId = `${id}-list`;
  const returnFocus = useRef<Element | null>(null);
  const queryClient = useQueryClient();
  const toast = useToast();
  const { tabs, activeTabId, setActiveTab, openQueryTab, openTableTab, openScriptTab } = useWorkbench();

  const session = useQuery({ ...sessionQuery, staleTime: Infinity });
  const userName = session.data?.userName ?? "";
  const connections = useQuery(connectionsQuery);
  const folders = useQuery(foldersQuery);
  const scripts = useQuery(scriptsQuery);
  const connectedIds = useConnectedIds(connections.data ?? []);
  const environments = useMemo(() => environmentLookup(folders.data ?? []), [folders.data]);

  const recentTables = useSyncExternalStore(
    recentTablesStore.subscribe,
    () => (userName === "" ? emptyRecent : recentTablesStore.get(userName)),
    () => emptyRecent,
  );

  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement;
    return () => {
      const target = returnFocus.current;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, [open]);

  const shortcuts = quickOpenShortcutLabel(typeof navigator === "undefined" ? "" : navigator.platform);
  const groups = useMemo(
    () =>
      open
        ? buildQuickOpenGroups({
            query,
            tabs,
            activeTabId,
            scripts: scripts.data ?? [],
            recentTables,
            connections: connections.data ?? [],
            folders: folders.data ?? [],
            connectedIds,
            actionTerms: `${copy.newGenericScript} ${copy.newGenericScriptHint} ${shortcuts.newGeneric}`,
          })
        : [],
    [open, query, tabs, activeTabId, scripts.data, recentTables, connections.data, folders.data, connectedIds, shortcuts.newGeneric],
  );

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const safeActive = flat.length === 0 ? -1 : Math.min(active, flat.length - 1);

  if (!open || typeof document === "undefined") return null;

  function close() {
    setQuery("");
    setActive(0);
    onClose();
  }

  async function openScript(scriptId: string, scriptName: string) {
    const read = await throughMutationCache(queryClient, async () => allowRefusal(await getScript(scriptId), "SCRIPT_NOT_FOUND")).catch(() => null);
    if (read === null) return;
    if (!read.ok) {
      toast.warning(scriptsCopy.toasts.deleted(scriptName));
      void queryClient.invalidateQueries({ queryKey: scriptsQuery.queryKey });
      return;
    }
    const known = new Set((connections.data ?? []).map((connection) => connection.id));
    const where = scriptPlace(read.data, known, [...connectedIds]);
    openScriptTab(read.data, { connectionId: where.connectionId, ...inDatabase(where.database), saved: where.saved });
  }

  function pick(item: QuickOpenItem | undefined) {
    if (item === undefined) return;
    close();
    switch (item.kind) {
      case "tab":
        setActiveTab(item.tab.id);
        return;
      case "script":
        void openScript(item.script.id, item.script.name);
        return;
      case "table":
        openTableTab(item.entry.connectionId, { schema: item.entry.schema, name: item.entry.name, view: "data", ...inDatabase(item.entry.database) });
        return;
      case "connection":
        openQueryTab(item.connection.id);
        return;
      case "newGeneric":
        openQueryTab(null);
        return;
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    event.stopPropagation();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "r") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      pick(flat[safeActive]);
      return;
    }
    const target = choiceKeyTarget(event.key, safeActive, flat.length);
    if (target !== null) {
      event.preventDefault();
      setActive(target);
      document.getElementById(`${listId}-${target}`)?.scrollIntoView({ block: "nearest" });
    }
  }

  let runningIndex = 0;

  return createPortal(
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-scrim px-4 pt-[12vh]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={copy.title}
        className="flex max-h-[72vh] w-full max-w-[640px] flex-col overflow-hidden rounded-lg border border-border-strong bg-panel shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-border bg-raised px-3 py-2.5">
          <SearchIcon className="size-4 flex-none text-subtle" />
          <input
            type="text"
            role="combobox"
            aria-label={copy.searchLabel}
            aria-autocomplete="list"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={safeActive >= 0 ? `${listId}-${safeActive}` : undefined}
            placeholder={copy.placeholder}
            value={query}
            autoFocus
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={handleKeyDown}
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-subtle"
          />
          <kbd className="rounded border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px] text-subtle">Esc</kbd>
        </div>

        <div id={listId} role="listbox" aria-label={copy.title} onMouseDown={(event) => event.preventDefault()} className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {groups.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-subtle">{copy.empty}</p>
          ) : (
            groups.map((group) => (
              <div key={group.key} role="group" aria-labelledby={`${listId}-${group.key}`} className="mb-1 last:mb-0">
                <div id={`${listId}-${group.key}`} role="presentation" className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-[0.04em] text-subtle uppercase">
                  {copy.sections[group.key]}
                </div>
                {group.items.map((item) => {
                  const index = runningIndex++;
                  const isActive = index === safeActive;
                  return (
                    <div
                      key={item.id}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={isActive}
                      onPointerEnter={() => setActive(index)}
                      onClick={() => pick(item)}
                      className={cn("flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors", isActive ? "bg-selected text-ink" : "text-body hover:bg-selected/60")}
                    >
                      {item.kind === "script" ? (
                        <>
                          <DocumentIcon className="size-4 flex-none text-subtle" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-ink">{item.script.name}</span>
                              {item.script.connectionID === null ? (
                                <span className="rounded border border-border bg-raised px-1.5 py-0.5 text-[10px] text-muted">{copy.generic}</span>
                              ) : item.connection !== null ? (
                                <ShownEnvironmentPill environment={environments.connection(item.connection)} />
                              ) : null}
                            </div>
                            {item.connection !== null ? (
                              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                                <EngineTag engine={item.connection.engine} />
                                <span className="truncate">
                                  {item.connection.name}
                                  {item.script.database ? ` / ${item.script.database}` : ""}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </>
                      ) : item.kind === "table" ? (
                        <>
                          <TableIcon className="size-4 flex-none text-subtle" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-ink">
                                {item.entry.schema}.{item.entry.name}
                              </span>
                              <ShownEnvironmentPill environment={environments.connection(item.connection)} />
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                              <EngineTag engine={item.connection.engine} />
                              <span className="truncate">
                                {item.connection.name} / {item.entry.database ?? item.connection.database}
                              </span>
                            </div>
                          </div>
                        </>
                      ) : item.kind === "tab" ? (
                        <>
                          {isTableTab(item.tab) ? <TableIcon className="size-4 flex-none text-subtle" /> : isRoutineTab(item.tab) ? <RoutineIcon className="size-4 flex-none text-subtle" /> : <DocumentIcon className="size-4 flex-none text-subtle" />}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-ink">{item.tab.title}</span>
                              {item.connection !== null ? <ShownEnvironmentPill environment={environments.connection(item.connection)} /> : null}
                            </div>
                            {item.connection !== null ? (
                              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                                <EngineTag engine={item.connection.engine} />
                                <span className="truncate">
                                  {item.connection.name} / {item.tab.database ?? item.connection.database}
                                </span>
                              </div>
                            ) : null}
                          </div>
                          <span className="flex-none rounded border border-border bg-raised px-1.5 py-0.5 text-[10px] text-subtle">{copy.openBadge}</span>
                        </>
                      ) : item.kind === "connection" ? (
                        <>
                          <EngineTag engine={item.connection.engine} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-ink">{item.connection.name}</span>
                              <ShownEnvironmentPill environment={environments.connection(item.connection)} />
                              {item.connected ? <span aria-hidden className="size-1.5 flex-none rounded-full bg-success" /> : null}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-muted">
                              {item.path !== "" ? `${item.path} · ` : ""}
                              {item.connection.database}
                            </div>
                          </div>
                          <span className="flex-none text-xs text-subtle">{copy.newQueryOn}</span>
                        </>
                      ) : (
                        <>
                          <PlusIcon className="size-4 flex-none text-accent" />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-ink">{copy.newGenericScript}</div>
                            <div className="text-xs text-muted">{copy.newGenericScriptHint}</div>
                          </div>
                          <kbd className="flex-none rounded border border-border bg-raised px-1.5 py-0.5 font-mono text-[10px] text-muted">{shortcuts.newGeneric}</kbd>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-raised/60 px-3 py-1.5 text-[11px] text-subtle">
          <span>{copy.footerHint}</span>
          <span className="font-mono">{shortcuts.open}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
