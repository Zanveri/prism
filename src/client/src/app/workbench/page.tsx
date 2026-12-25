import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ConnectionDialog } from "@/app/connections/_components/connection-dialog";
import { ExportConnectionsDialog } from "@/app/connections/_components/export-connections-dialog";
import { ImportConnectionsDialog } from "@/app/connections/_components/import-connections-dialog";
import { ImportDbeaverDialog } from "@/app/connections/_components/import-dbeaver-dialog";
import { connectionsQuery, foldersQuery } from "@/app/connections/_lib/connections.service";
import { importableTotal, importedItems } from "@/app/connections/_lib/dbeaver-model";
import { dbeaverStateQuery, markInvited, scanDbeaver } from "@/app/connections/_lib/dbeaver.service";
import { TopBar } from "@/components/layout/top-bar";
import { releaseDbeaverSource, requestDbeaverSource } from "@/lib/api/bridge";
import { vaultLock } from "@/lib/api/vault-lock";
import { pluginBundlesQuery } from "@/lib/plugins/plugins.service";

import { ConnectionCheckLabel } from "./_components/connection-check";
import { NetworkSecretDialog } from "./_components/network-secret-dialog";
import { FirstUse } from "./_components/first-use";
import { StartHere } from "./_components/start-here";
import { Navigator } from "./_components/navigator";
import { QuickOpenDialog } from "./_components/quick-open-dialog";
import { ScriptsSection } from "./_components/scripts-section";
import { connectionReveal } from "./_lib/connection-intent";
import { keepsDialog, type ConnectionDialogOpen } from "./_lib/connection-dialog-state";
import { credentialsRequests, isNetworkSecretField, watchCredentialsMissing, type NetworkSecretField } from "./_lib/credentials-missing";
import { reopenAfterSecret } from "./_lib/database-sessions.service";
import { dbeaverEntry, inviteStep, startHerePhaseOf, type StartHerePhase } from "./_lib/dbeaver-entry";
import { hideFocusTarget, navigatorShortcut, navigatorShortcutLabels } from "./_lib/navigator-layout";
import { newGenericScriptShortcut, quickOpenShortcut } from "./_lib/quick-open";
import { openFileShortcut } from "./_lib/sql-files";
import { importedReveal, keepsTransfer, transferRequests, type TransferDialogOpen, type TransferRequest } from "./_lib/transfer-requests";
import { useNavigatorHidden } from "./_lib/use-navigator-layout";
import { useOpenSqlFiles } from "./_lib/use-open-sql-files";
import { useWorkbenchOnScreen } from "./_lib/use-workbench-on-screen";
import { useWorkbench } from "./_lib/workbench-state";
import { ExportWizardHost } from "./_components/data-export/transfer-status";
import { ImportWizardHost } from "./_components/data-import/import-wizard";
import { StatusBar } from "./_components/status-bar";
import { WorkbenchTabs } from "./_components/workbench-tabs";
import { workbenchCopy } from "./_lib/workbench.copy";

const copy = workbenchCopy.navigator;

/** A largura do navegador: 300 px no canvas, 320 aqui para os nomes de coluna caberem inteiros; ajustável entre estes limites. */
const defaultWidth = 320;
const minWidth = 200;
const maxWidth = 640;
const keyStep = 16;

const clamp = (width: number) => Math.min(maxWidth, Math.max(minWidth, width));

/** A divisória entre o navegador e as abas: arrastar com o mouse, ou setas com o foco nela. */
function ResizeHandle({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  const [drag, setDrag] = useState<{ startX: number; startWidth: number } | null>(null);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ startX: event.clientX, startWidth: width });
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag !== null) onResize(clamp(drag.startWidth + event.clientX - drag.startX));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    onResize(clamp(width + (event.key === "ArrowRight" ? keyStep : -keyStep)));
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={copy.resize}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={handleKeyDown}
      className="-mx-0.5 z-10 w-1 flex-none cursor-col-resize touch-none bg-transparent transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 data-[dragging]:bg-accent"
      data-dragging={drag === null ? undefined : ""}
    />
  );
}

/**
 * A área de trabalho, a única tela principal (RN-NAV-001): a barra superior, o navegador à esquerda (largura ajustável), a faixa de abas
 * à direita e a barra de status embaixo. O que ela guarda — abas e nós abertos — está no `WorkbenchProvider`, acima das rotas, para ir às
 * Configurações e voltar não apagar nada.
 *
 * O formulário de conexão é um diálogo sobre ela (RN-NAV-004), aberto daqui: pelo navegador ("Nova conexão" da barra de ações, do menu de
 * uma pasta e do espaço vazio; "Editar conexão" do menu da conexão) e pelo primeiro uso. Salvar fecha o diálogo e pede à árvore que mostre a
 * conexão (`connectionReveal`). O diálogo some, com o que tinha, no bloqueio por inatividade e quando a área de trabalho sai da tela
 * (`keepsDialog`). Abre sozinho, na edição, quando conectar (pela árvore, por uma aba, pela barra do editor) é recusado por faltar o usuário ou a senha
 * da conexão (RN-TRANSF-016, `credentialsRequests`); com um diálogo de conexão já aberto, não abre outro.
 *
 * O navegador é retrátil (RN-NAV-008): o botão da barra de ações e o da barra superior (sempre à vista) o escondem e mostram, Ctrl+B também, e
 * Ctrl+Shift+E o mostra e leva o foco à busca. Escondido, ele fica MONTADO (`hidden` e `inert`: fora da tela, do teclado e do leitor de tela) e a
 * área das abas ocupa a largura toda; ao voltar, a árvore está como estava (nós abertos, rolagem, item escolhido, texto da busca), porque nada dela
 * saiu da memória, e a lista virtual se redesenha pelas regras de `row-measure.ts`. A escolha é lembrada por usuário (`useNavigatorHidden`).
 */
export function WorkbenchPage() {
  const [width, setWidth] = useState(defaultWidth);
  const { tabs, activeTabId, openQueryTab } = useWorkbench();
  const openSqlFiles = useOpenSqlFiles();
  const [quickOpen, setQuickOpen] = useState(false);
  const folders = useQuery(foldersQuery);
  const connections = useQuery(connectionsQuery);
  // Mantém os pacotes de plugins ativos aquecidos na área de trabalho para o autocompletar de JOIN, detector de boolean e estrutura de tabelas.
  useQuery({ ...pluginBundlesQuery, meta: { silent: true } });
  // Sem nenhuma conexão cadastrada (RN-NAV-007), a área das abas é o primeiro uso, com "Nova conexão" (exceto quando um script genérico foi aberto por Ctrl+N).
  const firstUse = connections.data !== undefined && connections.data.length === 0 && tabs.length === 0;
  const dbeaverState = useQuery(dbeaverStateQuery);
  // RN-DBEAVER-001: o "Comece por aqui" é decidido uma vez por entrada, ao abrir a área de trabalho com o cofre aberto (nenhuma conexão e o convite do DBeaver
  // por fazer), e não relê o convite depois: ele fica à vista, mesmo com o convite gravado por um dos botões dele, até a primeira conexão ou o "Agora não".
  // Sem saber o convite (a consulta falhou), não aparece. Enquanto isso se decide, a área fica vazia, para o estado vazio não piscar antes dele.
  const [startHerePhase, setStartHerePhase] = useState<StartHerePhase>("pending");
  const decided = startHerePhaseOf({ connections: connections.data?.length, invitedAt: dbeaverState.data?.invitedAt, failed: dbeaverState.isError });
  if (startHerePhase === "pending" && decided !== "pending") setStartHerePhase(decided);
  const [startHereDismissed, setStartHereDismissed] = useState(false);
  const [startHereFocus] = useState(() => dbeaverEntry.armed() && dbeaverEntry.created());

  const onScreen = useWorkbenchOnScreen();
  const lockEpoch = useSyncExternalStore(vaultLock.subscribe, vaultLock.epoch, vaultLock.epoch);
  const connectionIds = useMemo(() => (connections.data === undefined ? null : new Set(connections.data.map((connection) => connection.id))), [connections.data]);
  const [dialog, setDialog] = useState<ConnectionDialogOpen | null>(null);
  // Ajuste durante a renderização (como no provedor): o diálogo que não deve continuar some antes de qualquer filho vê-lo.
  if (dialog !== null && !keepsDialog(dialog, { onScreen, lockEpoch, connectionIds })) setDialog(null);

  // RN-TRANSF-016: quem abre uma sessão e é recusado por faltar o usuário ou a senha pede o "Editar conexão" daquela conexão. As sessões da árvore são
  // observadas no cache; o executor de cada aba pede direto. Atende-se uma vez por pedido, com a área de trabalho na tela e a conexão na lista; com um
  // diálogo de conexão já aberto (o dela, ou outro com algo digitado), nada abre por cima.
  const queryClient = useQueryClient();
  useEffect(() => watchCredentialsMissing(queryClient), [queryClient]);
  useEffect(() => () => credentialsRequests.clear(), []);
  const credentialsRequest = useSyncExternalStore(credentialsRequests.subscribe, credentialsRequests.pending, credentialsRequests.pending);
  const [answeredCredentials, setAnsweredCredentials] = useState(0);
  // RN-REDE-006: o segredo do túnel ou do proxy que a conexão não grava é pedido num diálogo próprio, e não no "Editar conexão". Some no bloqueio, quando a
  // área de trabalho sai da tela e quando a conexão sai da lista.
  const [secret, setSecret] = useState<{ connectionId: string; field: NetworkSecretField; epoch: number } | null>(null);
  if (secret !== null && (secret.epoch !== lockEpoch || !onScreen || connectionIds?.has(secret.connectionId) === false)) setSecret(null);
  if (credentialsRequest !== null && credentialsRequest.seq !== answeredCredentials && onScreen && connectionIds !== null) {
    setAnsweredCredentials(credentialsRequest.seq);
    const { connectionId, field } = credentialsRequest;
    if (dialog === null && secret === null && connectionIds.has(connectionId)) {
      if (isNetworkSecretField(field)) setSecret({ connectionId, field, epoch: lockEpoch });
      else setDialog({ request: { mode: "edit", connectionId, missing: field }, epoch: lockEpoch });
    }
  }
  const secretConnection = secret === null ? undefined : connections.data?.find((connection) => connection.id === secret.connectionId);
  useEffect(() => {
    if (answeredCredentials !== 0) credentialsRequests.take(answeredCredentials);
  }, [answeredCredentials]);

  // RN-DBEAVER-003 e RN-TRANSF-001: o "Exportar conexões", o "Importar conexões" e o "Importar do DBeaver" são da página, um por janela, e nenhum abre junto com
  // outro: a entrada de um, com outro aberto, leva o foco ao que está aberto. Somem com o bloqueio e quando a área de trabalho sai da tela.
  const [transfer, setTransfer] = useState<TransferDialogOpen | null>(null);
  if (transfer !== null && !keepsTransfer(transfer, { onScreen, lockEpoch })) setTransfer(null);
  const openTransfer = (request: TransferRequest): boolean => {
    if (transfer !== null || dialog !== null) {
      document.querySelector<HTMLElement>('[aria-modal="true"]')?.focus();
      return false;
    }
    setTransfer({ ...request, epoch: lockEpoch });
    return true;
  };
  // O que as outras partes da tela pedem (Configurações › Importar, RN-CONFIG-011, e o convite) é atendido com a área de trabalho na tela.
  const latestOpen = useRef(openTransfer);
  useEffect(() => {
    latestOpen.current = openTransfer;
  });
  const transferRequest = useSyncExternalStore(transferRequests.subscribe, transferRequests.pending, transferRequests.pending);
  useEffect(() => {
    if (transferRequest === null || !onScreen) return;
    transferRequests.take(transferRequest.seq);
    latestOpen.current(transferRequest.value);
  }, [transferRequest, onScreen]);
  useEffect(() => () => transferRequests.clear(), []);
  useEffect(() => () => importedReveal.clear(), []);

  // RN-DBEAVER-002: o convite, uma vez por usuário, na janela em que se entrou (`dbeaverEntry`), com a área de trabalho pronta: o cofre já tem conexão e o
  // convite não foi feito. Procura o DBeaver e conta o que achou sem mostrar nada; se há o que importar, abre o diálogo com a cópia que fez, senão a solta e
  // não grava o convite (o DBeaver pode ser instalado depois). Com o cofre vazio o convite é o "Comece por aqui".
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const inviteRan = useRef(false);
  const invitedAt = dbeaverState.data?.invitedAt;
  const connectionCount = connections.data?.length;
  const stateFailed = dbeaverState.isError;
  useEffect(() => {
    if (inviteRan.current) return;
    const step = inviteStep({ armed: dbeaverEntry.armed(), onScreen, connections: connectionCount, invitedAt, failed: stateFailed });
    if (step === "wait") return;
    inviteRan.current = true;
    dbeaverEntry.done();
    if (step === "skip") return;

    const epoch = vaultLock.epoch();
    void (async () => {
      const reply = await requestDbeaverSource("find");
      if (reply.status !== "found") return;
      const scan = await scanDbeaver(reply.sourceId);
      const usable = scan.ok && importableTotal(scan.data) > 0;
      const opened =
        usable && mounted.current && !vaultLock.isLocked() && vaultLock.epoch() === epoch && latestOpen.current({ type: "dbeaver", targetFolderID: null, start: { type: "copy", sourceId: reply.sourceId, where: reply.where }, invite: true });
      if (!opened) void releaseDbeaverSource(reply.sourceId);
    })();
  }, [onScreen, connectionCount, invitedAt, stateFailed]);

  const openNew = (folderID: string | null) => setDialog({ request: { mode: "new", folderID }, epoch: lockEpoch });
  const openEdit = (connectionId: string) => setDialog({ request: { mode: "edit", connectionId }, epoch: lockEpoch });
  // O navegador retrátil (RN-NAV-008).
  const asideId = useId();
  const aside = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useNavigatorHidden();
  const shortcuts = navigatorShortcutLabels(typeof navigator === "undefined" ? "" : navigator.platform);
  // Para onde o foco vai depois de esconder ou mostrar: pedido no evento, feito depois de a tela mudar (um foco dentro de `display: none` se perde).
  const [focusRequest, setFocusRequest] = useState<{ target: "toggle" | "workArea" | "search"; seq: number } | null>(null);
  const requestFocus = (target: "toggle" | "workArea" | "search" | null) => {
    if (target !== null) setFocusRequest((current) => ({ target, seq: (current?.seq ?? 0) + 1 }));
  };

  function hideNavigator(origin: "toolbar" | "toggle" | "shortcut") {
    requestFocus(hideFocusTarget(origin, { focusInside: aside.current?.contains(document.activeElement) ?? false, hasActiveTab: activeTabId !== null }));
    setHidden(true);
  }

  function showNavigator(focusSearch: boolean) {
    setHidden(false);
    if (focusSearch) requestFocus("search");
  }

  useLayoutEffect(() => {
    if (focusRequest === null) return;

    const workArea = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden]) .cm-content') ?? document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    const target =
      focusRequest.target === "toggle"
        ? (document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(asideId)}"]`) ?? workArea())
        : focusRequest.target === "workArea"
          ? workArea()
          : // Sem conexão nenhuma não há campo de busca: o foco vai à barra de ações, que é o que o navegador tem.
            (aside.current?.querySelector<HTMLElement>('input[type="search"]') ?? aside.current?.querySelector<HTMLElement>('[role="toolbar"] [tabindex="0"]') ?? null);
    target?.focus();
  }, [focusRequest, asideId]);

  // Ctrl+B, Ctrl+Shift+E, Ctrl+R (acesso rápido), Ctrl+N (novo script genérico) e Ctrl+O (abrir arquivo .sql, RN-ARQUIVO-001) valem com o foco em
  // qualquer lugar da área de trabalho, e só com ela na tela, sem diálogo aberto e sem o bloqueio.
  const latest = useRef({ hidden, hideNavigator, showNavigator, openQueryTab, openSqlFiles });
  useEffect(() => {
    latest.current = { hidden, hideNavigator, showNavigator, openQueryTab, openSqlFiles };
  });
  useEffect(() => {
    if (!onScreen) return;

    function onKeyDown(event: globalThis.KeyboardEvent) {
      const ctx = { onScreen: true, modalOpen: document.querySelector('[aria-modal="true"], dialog[open]') !== null, locked: vaultLock.isLocked() };
      if (quickOpenShortcut(event, ctx)) {
        event.preventDefault();
        if (!event.repeat) setQuickOpen(true);
        return;
      }
      if (newGenericScriptShortcut(event, ctx)) {
        event.preventDefault();
        if (!event.repeat) latest.current.openQueryTab?.(null);
        return;
      }
      if (openFileShortcut(event, ctx)) {
        event.preventDefault();
        if (!event.repeat) latest.current.openSqlFiles();
        return;
      }
      const shortcut = navigatorShortcut(event, ctx);
      if (shortcut === null) return;

      // O Ctrl+B de um campo editável faria negrito: a tecla é do atalho, e só dele.
      event.preventDefault();
      const { hidden: isHidden, hideNavigator: hide, showNavigator: show } = latest.current;
      if (shortcut === "reveal") show(true);
      else if (isHidden) show(false);
      else hide("shortcut");
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onScreen]);

  const editingId = dialog?.request.mode === "edit" ? dialog.request.connectionId : null;
  const editing = editingId === null ? undefined : connections.data?.find((connection) => connection.id === editingId);
  const dialogRequest = dialog === null ? null : dialog.request.mode === "new" ? dialog.request : editing === undefined ? null : ({ mode: "edit", connection: editing, missing: dialog.request.missing } as const);

  /** O que a área das abas mostra sem nenhuma conexão cadastrada (RN-NAV-007): vazia, enquanto o convite não responde; depois, o painel ou o estado vazio. */
  function firstUseContent() {
    if (startHerePhase === "pending") return <div className="min-w-0 flex-1" />;
    if (startHerePhase !== "show" || startHereDismissed) {
      return (
        <FirstUse
          onNewConnection={() => openNew(null)}
          onImportPrism={() => openTransfer({ type: "import", targetFolderID: null })}
          onImportDbeaver={() => openTransfer({ type: "dbeaver", targetFolderID: null, start: { type: "find" } })}
        />
      );
    }

    return (
      // RN-DBEAVER-001: clicar em qualquer um dos três botões, ou em "Agora não", grava o convite como feito.
      <StartHere
        focusFirst={startHereFocus}
        onImportDbeaver={(start) => {
          void markInvited(queryClient);
          openTransfer({ type: "dbeaver", targetFolderID: null, start: { type: start } });
        }}
        onImportPrism={() => {
          void markInvited(queryClient);
          openTransfer({ type: "import", targetFolderID: null });
        }}
        onNewConnection={() => {
          void markInvited(queryClient);
          openNew(null);
        }}
        onDismiss={() => {
          void markInvited(queryClient);
          setStartHereDismissed(true);
        }}
      />
    );
  }

  return (
    // RN-CONFIG-009: a área de trabalho inteira na escala do canvas, 13/20 (`text-sm`), aqui e só aqui; quem tem tamanho próprio (o editor, a grade, as
    // etiquetas) fica com ele. Os diálogos abrem num portal no <body> e continuam no 14/22 dos formulários.
    <div className="flex h-full flex-col text-sm">
      <TopBar />

      <div className="flex min-h-0 flex-1">
        {/* Escondido, fica montado: a árvore, a busca, a rolagem e o item escolhido continuam onde estavam (RN-NAV-008). */}
        <aside id={asideId} ref={aside} aria-label={copy.label} hidden={hidden} inert={hidden} style={{ width }} className="flex min-h-0 flex-none flex-col border-r border-border bg-panel">
          <h1 className="px-3 pt-2.5 pb-2 text-xs font-semibold tracking-[0.06em] text-muted uppercase">{copy.title}</h1>
          <Navigator
            onNewConnection={openNew}
            onEditConnection={openEdit}
            onTransfer={openTransfer}
            onRevealed={() => {
              if (hidden) showNavigator(false);
            }}
            onHide={() => hideNavigator("toolbar")}
            hideShortcut={shortcuts.toggle}
          />
          {/* RN-SCRIPT-003: os scripts salvos, abaixo da árvore. */}
          <ScriptsSection />
        </aside>
        {hidden ? null : <ResizeHandle width={width} onResize={setWidth} />}
        {/* RN-ABAS-004: a área das abas fica sempre montada, com o primeiro uso por dentro: é ela quem responde ao fechar da janela. */}
        <WorkbenchTabs empty={firstUse ? firstUseContent() : undefined} />
      </div>

      <StatusBar />
      {quickOpen ? <QuickOpenDialog open={quickOpen} onClose={() => setQuickOpen(false)} /> : null}
      {/* RN-EXPORT-003: o assistente "Exportar dados", um por janela, aberto por qualquer entrada (RN-EXPORT-001). */}
      <ExportWizardHost />
      <ImportWizardHost />
      {transfer?.type === "export" ? <ExportConnectionsDialog origin={transfer.origin} onClose={() => setTransfer(null)} /> : null}
      {transfer?.type === "import" ? (
        <ImportConnectionsDialog
          targetFolderID={transfer.targetFolderID}
          onImported={(result, targetFolderID) => {
            if (result.folderIDs.length + result.connectionIDs.length > 0) importedReveal.request({ folderIDs: result.folderIDs, connectionIDs: result.connectionIDs, targetFolderID });
          }}
          onClose={() => setTransfer(null)}
        />
      ) : null}
      {transfer?.type === "dbeaver" ? (
        <ImportDbeaverDialog
          targetFolderID={transfer.targetFolderID}
          start={transfer.start}
          invite={transfer.invite === true}
          onImported={(result, targetFolderID) => importedReveal.request(importedItems(result, targetFolderID))}
          onClose={() => {
            setTransfer(null);
            // RN-DBEAVER-002: "Agora não", Esc, fechar e importar gravam o convite. O bloqueio e o "Sair" o fecham por fora, sem gravar.
            if (transfer.invite === true) void markInvited(queryClient);
          }}
        />
      ) : null}

      {secret === null || secretConnection === undefined ? null : (
        <NetworkSecretDialog
          key={`${secret.connectionId}:${secret.field}`}
          connection={secretConnection}
          field={secret.field}
          onConnected={() => {
            setSecret(null);
            // A árvore que pediu conecta de novo, agora com o segredo na memória da API, e a busca também. A aba e a barra do editor repetem quando a pessoa pedir.
            void reopenAfterSecret(queryClient, secret.connectionId);
          }}
          onMissing={(field) => setSecret({ ...secret, field })}
          onClose={() => setSecret(null)}
        />
      )}

      {dialogRequest === null ? null : (
        <ConnectionDialog
          request={dialogRequest}
          folders={folders.data ?? []}
          openTabs={(connectionId) => tabs.filter((tab) => tab.connectionId === connectionId).length}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null);
            connectionReveal.request(saved.id);
          }}
          checkIndicator={dialogRequest.mode === "edit" ? <ConnectionCheckLabel connectionId={dialogRequest.connection.id} /> : undefined}
        />
      )}
    </div>
  );
}
