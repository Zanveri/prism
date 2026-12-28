import { memo, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ShownEnvironmentPill } from "@/app/connections/_components/shown-environment-pill";
import type { Connection } from "@/app/connections/_lib/connections.schema";
import type { ShownEnvironment } from "@/app/connections/_lib/environment";
import { Button, EngineTag, RefreshIcon, useToast, type Engine } from "@/components/ui";

import type { Routine, RoutineParameter } from "../../_lib/database-sessions.schema";
import { routineTabCopy as copy } from "../../_lib/routine-tab.copy";
import { tabEntries } from "../../_lib/tab-focus";
import { createRefreshSlot, refreshFromKey, useRefreshSlot, type RefreshSlot } from "../../_lib/tab-refresh";
import { levelView } from "../../_lib/table-structure";
import { refreshRoutine, routineQuery } from "../../_lib/table-structure.service";
import type { RoutineTab, RoutineTarget } from "../../_lib/workbench-model";
import { workbenchCopy } from "../../_lib/workbench.copy";
import { DisconnectedView } from "../table-tab/disconnected-view";
import { RoutineCode, type RoutineCodeHandle } from "./routine-code";

/** Os textos que a aba divide com a do esquema: atualizar, carregando, tentar de novo e a sessão que caiu. */
const shared = workbenchCopy.schemaTab;
const kinds = workbenchCopy.navigator.routineKinds;

const compact = "h-7 px-2.5 text-xs";
const headCell = "px-3 py-1.5 font-medium";
const cell = "px-3 py-1.5 align-top";

/**
 * RN-ROTINA-006: os parâmetros na ordem do banco, e depois as colunas do que ela devolve. A coluna "Padrão" só aparece quando o banco diz o padrão de algum: vários não
 * o guardam fora do código, e a coluna vazia diria que não há nenhum.
 */
export function RoutineParameters({ parameters }: { parameters: readonly RoutineParameter[] }) {
  const titleId = useId();
  if (parameters.length === 0) return null;
  const withDefault = parameters.some((parameter) => parameter.defaultValue !== null);

  return (
    <section aria-labelledby={titleId} className="flex max-h-[40%] flex-none flex-col border-b border-border">
      <h3 id={titleId} className="flex-none px-3 pt-2 pb-1 text-xs font-semibold text-ink">
        {copy.parameters}
      </h3>
      {/* A lista comprida rola aqui dentro, e o teclado chega a ela. */}
      <div tabIndex={0} role="group" aria-labelledby={titleId} className="min-h-0 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <table aria-labelledby={titleId} className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-panel text-muted">
            <tr className="border-b border-border">
              <th scope="col" className={headCell}>{copy.columns.name}</th>
              <th scope="col" className={headCell}>{copy.columns.type}</th>
              <th scope="col" className={headCell}>{copy.columns.mode}</th>
              {withDefault ? <th scope="col" className={headCell}>{copy.columns.defaultValue}</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {parameters.map((parameter) => (
              <tr key={`${parameter.mode === "return" ? "return" : "parameter"}:${parameter.position}`}>
                {parameter.name === null ? <td className={`${cell} text-subtle italic`}>{copy.unnamed}</td> : <td className={`${cell} font-mono font-medium text-ink`}>{parameter.name}</td>}
                <td className={`${cell} font-mono text-body`}>{parameter.type ?? copy.unknown}</td>
                <td className={`${cell} text-muted`}>{copy.modes[parameter.mode]}</td>
                {withDefault ? <td className={`${cell} font-mono text-muted`}>{parameter.defaultValue ?? copy.unknown}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export type RoutineBodyProps = {
  routine: Routine;
  /** A assinatura que a aba tem no cabeçalho, a de quando ela abriu. */
  openedSignature?: string | null;
  engine: Engine | undefined;
  fetching: boolean;
  onRefresh: () => void;
  onCopy: (code: string) => void;
  onOpenQuery: (code: string) => void;
  codeRef?: Ref<RoutineCodeHandle>;
};

/** O que a aba mostra com a rotina na mão (RN-ROTINA-006): a barra, a descrição, os parâmetros e o código ou, sem ele, o motivo (RN-ROTINA-004). */
export function RoutineBody({ routine, openedSignature = null, engine, fetching, onRefresh, onCopy, onOpenQuery, codeRef }: RoutineBodyProps) {
  const { definition } = routine;
  // A rotina recriada com outros parâmetros, ou outra com o mesmo nome que ficou no lugar dela: o cabeçalho é o de antes, e a aba o diz.
  const signatureNow = openedSignature !== null && routine.signature !== openedSignature ? routine.signature : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border bg-panel px-3 py-1.5 text-xs">
        <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
          {routine.language === null ? null : (
            <div className="flex gap-1.5">
              <dt className="text-muted">{copy.language}</dt>
              <dd className="font-mono text-ink">{routine.language}</dd>
            </div>
          )}
          {routine.returns === null ? null : (
            <div className="flex min-w-0 gap-1.5">
              <dt className="text-muted">{copy.returns}</dt>
              <dd className="min-w-0 font-mono break-words text-ink">{routine.returns}</dd>
            </div>
          )}
        </dl>
        <div role="group" aria-label={copy.actionsLabel} className="flex flex-wrap gap-1.5">
          <Button type="button" variant="secondary" size="compact" className={compact} onClick={() => definition !== null && onCopy(definition)} disabled={definition === null}>
            {copy.copyCode}
          </Button>
          <Button type="button" variant="secondary" size="compact" className={compact} title={copy.openInQueryHint} onClick={() => definition !== null && onOpenQuery(definition)} disabled={definition === null}>
            {copy.openInQuery}
          </Button>
          <Button type="button" variant="secondary" size="compact" className={compact} onClick={onRefresh} disabled={fetching}>
            <RefreshIcon />
            {shared.refresh}
          </Button>
        </div>
      </div>

      {signatureNow === null ? null : (
        <p role="status" className="flex-none border-b border-border px-3 py-1.5 text-xs text-warning">
          {copy.signatureChanged(signatureNow)}
        </p>
      )}
      {routine.comment === null ? null : <p className="max-h-24 flex-none overflow-auto border-b border-border px-3 py-1.5 text-xs whitespace-pre-wrap text-muted">{routine.comment}</p>}
      <RoutineParameters parameters={routine.parameters} />

      {definition === null || engine === undefined ? (
        <p className="p-4 text-muted">{copy.missing[routine.definitionMissing ?? "notStored"]}</p>
      ) : (
        <section aria-label={copy.code} className="flex min-h-0 flex-1 flex-col">
          {routine.definitionNote === null ? null : <p className="flex-none border-b border-border px-3 py-1.5 text-xs text-muted">{copy.note[routine.definitionNote]}</p>}
          <RoutineCode ref={codeRef} text={definition} engine={engine} language={routine.language} label={copy.codeLabel(routine.name)} />
        </section>
      )}
    </div>
  );
}

function RoutineView({ tab, engine, visible, onOpenQuery, refreshSlot, codeRef }: { tab: RoutineTab; engine: Engine | undefined; visible: boolean; onOpenQuery: RoutineTabPanelProps["onOpenQuery"]; refreshSlot: RefreshSlot; codeRef: Ref<RoutineCodeHandle> }) {
  const { connectionId, database, routineTarget } = tab;
  const queryClient = useQueryClient();
  const toast = useToast();
  const query = useQuery(routineQuery(connectionId, routineTarget, queryClient, visible, database));

  const refresh = useCallback(() => {
    void refreshRoutine(queryClient, connectionId, routineTarget, database).then(({ sessionReopened }) => {
      if (sessionReopened) toast.warning(workbenchCopy.toasts.sessionReopened);
    });
  }, [queryClient, toast, connectionId, routineTarget, database]);
  useRefreshSlot(refreshSlot, refresh);

  function copyCode(code: string) {
    void navigator.clipboard.writeText(code).then(
      () => toast.success(copy.copied),
      () => toast.error(copy.copyFailed),
    );
  }

  const state = levelView({ data: query.data?.parameters, error: query.error, isError: query.isError, isFetching: query.isFetching });
  if (state.kind === "error") {
    return (
      <div className="flex flex-col items-start gap-3 p-4">
        <p className="break-words whitespace-pre-wrap text-danger">{state.message}</p>
        {state.sessionLost ? <p className="text-xs text-muted">{shared.sessionLost}</p> : null}
        <Button type="button" variant="secondary" size="compact" className={compact} onClick={refresh}>
          {shared.retry}
        </Button>
      </div>
    );
  }

  if (query.data === undefined) {
    return (
      <p role="status" className="p-4 text-muted">
        {shared.loading}
      </p>
    );
  }

  return <RoutineBody routine={query.data} openedSignature={routineTarget.signature} engine={engine} fetching={query.isFetching} onRefresh={refresh} onCopy={copyCode} onOpenQuery={(code) => onOpenQuery(connectionId, code, database)} codeRef={codeRef} />;
}

type RoutineTabPanelProps = {
  tab: RoutineTab;
  routineTarget: RoutineTarget;
  connection: Connection | undefined;
  environment: ShownEnvironment | null;
  visible: boolean;
  disconnected: boolean;
  /** "Abrir numa aba de consulta": o código numa aba nova da mesma conexão e do mesmo banco, sem executar (RN-ROTINA-007). */
  onOpenQuery: (connectionId: string, sql: string, database?: string) => void;
};

/** A aba de uma rotina (RN-ROTINA-005 e 006): o cabeçalho das outras abas de objeto e, dentro dela, o que o banco conta da rotina. Só lê o catálogo. */
export const RoutineTabPanel = memo(function RoutineTabPanel({ tab, routineTarget, connection, environment, visible, disconnected, onOpenQuery }: RoutineTabPanelProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const code = useRef<RoutineCodeHandle>(null);
  const wasDisconnected = useRef(disconnected);
  useEffect(() => {
    if (wasDisconnected.current && !disconnected && document.activeElement === document.body) panel.current?.focus({ preventScroll: true });
    wasDisconnected.current = disconnected;
  }, [disconnected]);

  useEffect(
    () =>
      tabEntries.register(tab.id, () => {
        if (panel.current === null) return false;
        panel.current.focus({ preventScroll: true });
        return true;
      }),
    [tab.id],
  );

  const [refreshSlot] = useState(createRefreshSlot);
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (refreshFromKey(event, refreshSlot)) return;
    // O Ctrl+F vale na aba inteira; com o foco no código, é o próprio editor que o trata.
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "f" || code.current === null) return;
    event.preventDefault();
    code.current.openFind();
  }

  return (
    <div onKeyDown={handleKeyDown} className="flex min-h-0 flex-1 flex-col text-sm">
      <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-panel px-3 py-1.5">
        {connection ? <EngineTag engine={connection.engine} /> : null}
        <h2 id={titleId} className="min-w-0 font-mono text-[15px] leading-[22px] font-semibold break-words text-ink">
          {routineTarget.name}
          {routineTarget.signature === null ? null : <span className="text-xs font-normal text-muted"> {routineTarget.signature}</span>}
        </h2>
        <span className="text-xs text-muted">{kinds[routineTarget.kind]}</span>
        {connection ? <span className="text-xs text-muted">{copy.location(connection.name, tab.database ?? connection.database, routineTarget.schema)}</span> : null}
        {connection ? <ShownEnvironmentPill environment={environment} /> : null}
      </header>

      <div ref={panel} tabIndex={-1} role="group" aria-labelledby={titleId} className="flex min-h-0 flex-1 flex-col">
        {disconnected ? <DisconnectedView connectionId={tab.connectionId} database={tab.database} /> : <RoutineView tab={tab} engine={connection?.engine} visible={visible} onOpenQuery={onOpenQuery} refreshSlot={refreshSlot} codeRef={code} />}
      </div>
    </div>
  );
});
