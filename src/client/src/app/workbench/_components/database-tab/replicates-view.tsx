import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { AlertIcon, Button, DuplicateIcon, RefreshIcon, useToast } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { noticeOf } from "../../_lib/navigator-replicates";
import { conflictText, dateText, filterReplicates, frequencyText, isReplicateActive, kindText, modeText, replicatesOfDatabase, scopeText, serversText, stateText, tablesText, tableText } from "../../_lib/replicates";
import { replicatesCopy as copy } from "../../_lib/replicates.copy";
import type { Replicate, ReplicateParticipant, ReplicatesInfo } from "../../_lib/replicates.schema";
import { useRefreshSlot, type RefreshSlot } from "../../_lib/tab-refresh";
import { levelView } from "../../_lib/table-structure";
import { refreshReplicates, replicatesQuery } from "../../_lib/table-structure.service";
import { workbenchCopy } from "../../_lib/workbench.copy";
import { SqlViewer } from "../generate-sql/sql-viewer";

const tabCopy = workbenchCopy.databaseTab;

/** O estado, com um sinal quando pede atenção (RN-REPL-005): a cor sozinha não diz nada a quem não a distingue. */
export function ReplicateState({ state }: { state: string | null }) {
  if (isReplicateActive(state)) return <span>{stateText(state)}</span>;

  return (
    <span className="inline-flex items-center gap-1 font-medium text-accent">
      <AlertIcon className="flex-none" />
      {stateText(state)}
    </span>
  );
}

/** Os replicates do banco ou do servidor inteiro. */
export type ReplicatesScope = "database" | "server";

type ReplicatesBodyProps = {
  info: ReplicatesInfo;
  databaseName: string;
  scope: ReplicatesScope;
  onScopeChange: (scope: ReplicatesScope) => void;
  filter: string;
  onFilterChange: (value: string) => void;
  /** O nome do replicate escolhido; o detalhe dele aparece mesmo quando o filtro ou o escopo o tira da lista. */
  selected: string | undefined;
  onSelect: (name: string) => void;
  fetching: boolean;
  onRefresh: () => void;
  onCopySelect: (text: string) => void;
};

/** RN-REPL-007: a lista dos replicates, com o filtro e o escopo, e o detalhe do escolhido embaixo dela. */
export function ReplicatesBody({ info, databaseName, scope, onScopeChange, filter, onFilterChange, selected, onSelect, fetching, onRefresh, onCopySelect }: ReplicatesBodyProps) {
  const notice = noticeOf(info);
  const inScope = scope === "database" ? replicatesOfDatabase(info.replicates, databaseName) : info.replicates;
  const shown = filterReplicates(inScope, filter);
  const chosen = info.replicates.find((replicate) => replicate.name === selected);

  // O que se abriu pela árvore ou pela Estrutura vem à vista numa lista comprida.
  const chosenRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => chosenRow.current?.scrollIntoView({ block: "nearest" }), [selected]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-border bg-panel px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {notice === null ? (
            <>
              <input
                type="search"
                value={filter}
                onChange={(event) => onFilterChange(event.target.value)}
                placeholder={copy.filter}
                aria-label={copy.filter}
                className="h-7 w-64 rounded-md border border-border bg-background px-2 text-xs text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
              />
              <fieldset className="flex items-center gap-3">
                <legend className="sr-only">{copy.scope.label}</legend>
                {(["database", "server"] as const).map((item) => (
                  <label key={item} className="inline-flex cursor-pointer items-center gap-1.5 text-muted select-none hover:text-ink">
                    <input type="radio" name="replicates-scope" checked={scope === item} onChange={() => onScopeChange(item)} />
                    {copy.scope[item]}
                  </label>
                ))}
              </fieldset>
              <span role="status" className="text-muted">
                {copy.count(shown.length, inScope.length)}
              </span>
            </>
          ) : null}
          {info.server === null ? null : <span className="text-muted">{copy.localServer(info.server)}</span>}
        </div>
        <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" onClick={onRefresh} disabled={fetching}>
          <RefreshIcon />
          {tabCopy.refresh}
        </Button>
      </div>

      {notice !== null ? (
        <p className="p-4 text-muted">{notice}</p>
      ) : (
        <>
          {shown.length === 0 ? (
            <p className="p-4 text-muted">{inScope.length > 0 ? copy.noMatch : scope === "database" ? copy.emptyDatabase : copy.emptyServer}</p>
          ) : (
            <div className={cn("min-h-0 overflow-auto", chosen === undefined ? "flex-1" : "max-h-[45%] flex-none")}>
              <table aria-label={copy.list} className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-panel text-muted">
                  <tr className="border-b border-border">
                    {(["name", "state", "table", "servers", "conflict", "frequency", "kind"] as const).map((column) => (
                      <th key={column} className="px-3 py-2 font-medium">
                        {copy.columns[column]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {shown.map((replicate) => (
                    <tr
                      key={replicate.name}
                      ref={replicate.name === selected ? chosenRow : undefined}
                      onClick={() => onSelect(replicate.name)}
                      className={cn("cursor-pointer text-body", replicate.name === selected ? "bg-selected" : "hover:bg-selected/50")}
                    >
                      <td className="px-3 py-1.5">
                        {/* O clique na linha é do mouse; o teclado e o leitor de tela escolhem pelo botão. */}
                        <button type="button" aria-pressed={replicate.name === selected} className="cursor-pointer text-left font-mono font-medium text-ink">
                          {replicate.name}
                        </button>
                      </td>
                      <td className="px-3 py-1.5">
                        <ReplicateState state={replicate.state} />
                      </td>
                      <td className="px-3 py-1.5 font-mono">{tablesText(replicate)}</td>
                      <td className="px-3 py-1.5 font-mono">{serversText(replicate)}</td>
                      <td className="px-3 py-1.5">{conflictText(replicate)}</td>
                      <td className="px-3 py-1.5">{frequencyText(replicate.frequency)}</td>
                      <td className="px-3 py-1.5">{kindText(replicate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {chosen !== undefined ? (
            <ReplicateDetails replicate={chosen} server={info.server} onCopySelect={onCopySelect} />
          ) : shown.length > 0 ? (
            <p className="flex-none border-t border-border px-4 py-3 text-xs text-muted">{copy.choose}</p>
          ) : null}
        </>
      )}
    </div>
  );
}

const yesOrNo = (value: boolean) => (value ? copy.yes : copy.no);

/** RN-REPL-002: tudo o que o banco diz do replicate, por extenso, e o que cada servidor participante faz com ele. */
export function ReplicateDetails({ replicate, server, onCopySelect }: { replicate: Replicate; server: string | null; onCopySelect: (text: string) => void }) {
  const names = copy.fields;
  const fields = [
    [names.state, <ReplicateState key="state" state={replicate.state} />],
    [names.kind, kindText(replicate)],
    [names.conflict, conflictText(replicate)],
    [names.scope, scopeText(replicate.scope)],
    [names.frequency, frequencyText(replicate.frequency)],
    [names.fullRow, yesOrNo(replicate.fullRow)],
    [names.fireTriggers, yesOrNo(replicate.fireTriggers)],
    [names.ats, yesOrNo(replicate.ats)],
    [names.ris, yesOrNo(replicate.ris)],
    [names.sets, replicate.sets === null ? copy.unknown : replicate.sets.length === 0 ? copy.noSets : replicate.sets.join(", ")],
    [names.createdAt, dateText(replicate.createdAt)],
    [names.modifiedAt, dateText(replicate.modifiedAt)],
    [names.id, String(replicate.id)],
  ] as const;

  return (
    <section aria-label={copy.details(replicate.name)} className="min-h-0 flex-1 overflow-auto border-t border-border px-4 py-3 text-xs">
      <h3 className="font-mono text-sm font-semibold break-words text-ink">{replicate.name}</h3>
      <dl className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-x-6 gap-y-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="break-words text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <h4 className="mt-4 font-medium text-muted">{copy.participants}</h4>
      {replicate.participants.length === 0 ? (
        <p className="mt-1 text-muted">{copy.noParticipants}</p>
      ) : (
        <ul className="mt-1 flex flex-col gap-3">
          {replicate.participants.map((participant, index) => (
            // O mesmo servidor pode participar duas vezes, com tabelas diferentes.
            <li key={`${participant.server}#${index}`} className="rounded-md border border-border p-3">
              <Participant participant={participant} here={participant.server === server} onCopySelect={onCopySelect} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Participant({ participant, here, onCopySelect }: { participant: ReplicateParticipant; here: boolean; onCopySelect: (text: string) => void }) {
  const names = copy.participantFields;
  const table = tableText(participant);
  const { select } = participant;

  return (
    <>
      <p className="font-mono font-semibold text-ink">
        {participant.server}
        {here ? <span className="font-sans font-normal text-muted"> ({copy.thisServer})</span> : null}
      </p>
      <dl className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-6 gap-y-2">
        <div>
          <dt className="text-muted">{names.state}</dt>
          <dd className="text-ink">
            <ReplicateState state={participant.state} />
          </dd>
        </div>
        <div>
          <dt className="text-muted">{names.mode}</dt>
          <dd className="text-ink">{modeText(participant.mode)}</dd>
        </div>
        <div>
          <dt className="text-muted">{names.table}</dt>
          <dd className="font-mono break-words text-ink">{table === null ? copy.unknown : participant.database === null ? table : `${participant.database}:${table}`}</dd>
        </div>
        <div>
          <dt className="text-muted">{names.applies}</dt>
          <dd className="text-ink">{participant.asTableOwner ? copy.appliesAsOwner : copy.appliesAsInformix}</dd>
        </div>
      </dl>
      {select === null ? (
        <p className="mt-2 text-muted">{copy.noSelect}</p>
      ) : (
        <>
          <div className="mt-2 mb-1 flex items-center justify-between gap-2">
            <span className="text-muted">{copy.select}</span>
            <Button type="button" variant="secondary" size="compact" className="h-6 px-2 text-xs" aria-label={copy.copySelectOf(participant.server)} onClick={() => onCopySelect(select)}>
              <DuplicateIcon />
              {copy.copySelect}
            </Button>
          </div>
          {/* RN-REPL-001: só o Informix tem replicates, e o realce é o dele. */}
          <SqlViewer text={select} engine={3} label={`${copy.select}: ${participant.server}`} autoFocus={false} maxHeight="none" />
        </>
      )}
    </>
  );
}

/** A vista Replicates da aba do banco (RN-REPL-007), só no Informix. */
export function ReplicatesView({
  connectionId,
  database,
  databaseName,
  selected,
  onSelect,
  visible,
  refreshSlot,
}: {
  connectionId: string;
  database?: string;
  databaseName: string;
  selected: string | undefined;
  onSelect: (name: string) => void;
  visible: boolean;
  refreshSlot?: RefreshSlot;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [scope, setScope] = useState<ReplicatesScope>("database");
  const [filter, setFilter] = useState("");
  const query = useQuery(replicatesQuery(connectionId, queryClient, database, visible));

  const refresh = useCallback(async () => {
    const { sessionReopened } = await refreshReplicates(queryClient, connectionId, database);
    if (sessionReopened) toast.warning(workbenchCopy.toasts.sessionReopened);
  }, [queryClient, toast, connectionId, database]);
  const refreshByKey = useCallback(() => void refresh(), [refresh]);
  useRefreshSlot(refreshSlot, refreshByKey);

  async function copySelect(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(copy.selectCopied);
    } catch {
      toast.warning(copy.selectNotCopied);
    }
  }

  const state = levelView({ data: query.data?.replicates, error: query.error, isError: query.isError, isFetching: query.isFetching });
  if (state.kind === "error") {
    return (
      <div className="flex flex-col items-start gap-3 p-4">
        <p className="break-words whitespace-pre-wrap text-danger">{state.message}</p>
        <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" onClick={() => void refresh()}>
          {tabCopy.retry}
        </Button>
      </div>
    );
  }

  if (query.data === undefined) {
    return (
      <p role="status" className="p-4 text-muted">
        {tabCopy.loading}
      </p>
    );
  }

  return (
    <ReplicatesBody
      info={query.data}
      databaseName={databaseName}
      scope={scope}
      onScopeChange={setScope}
      filter={filter}
      onFilterChange={setFilter}
      selected={selected}
      onSelect={onSelect}
      fetching={query.isFetching}
      onRefresh={() => void refresh()}
      onCopySelect={(text) => void copySelect(text)}
    />
  );
}
