import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, useNavigate } from "react-router";

import { driversCopy } from "@/app/drivers/_lib/drivers.copy";
import { driversQuery } from "@/app/drivers/_lib/drivers.service";
import { SettingsIcon } from "@/app/settings/_components/settings-icon";
import { settingsCopy } from "@/app/settings/_lib/settings.copy";
import { signOut } from "@/app/sign-in/_lib/sign-in.service";
import { transferExits } from "@/app/workbench/_lib/data-import/data-imports";
import { countsOf, exitQuestion, type ExitQuestion } from "@/app/workbench/_lib/data-import/transfer-exits";
import { ConfirmDialog, RefreshIcon } from "@/components/ui";
import { pathsConfig } from "@/config/paths.config";
import { sharePeerEvent } from "@/lib/api/bridge";
import { unwrap } from "@/lib/api/prism-api";
import { buildModelSync } from "@/app/build/_lib/model-save";
import { workspaceSync } from "@/lib/api/workspace-sync";
import { cn } from "@/lib/utils/cn";

import { ModeMenu } from "./mode-menu";
import { PoweredByZanveri } from "./powered-by-zanveri";
import { PrismMark } from "./prism-mark";
import { layoutCopy } from "./layout.copy";

/**
 * Abaixo de 1100 px (a janela vai até 1024) a barra fica mais compacta, para caber numa linha só com o texto das Configurações
 * (RN-CONFIG-002): menos espaço dentro de cada item.
 */
const itemClassName = "flex h-7 flex-none items-center gap-1.5 rounded-md px-2.5 text-xs no-underline transition-colors max-[1100px]:px-2";

/**
 * A barra superior das telas de dentro do cofre (RN-NAV-001): a marca do Prism, parada (RN-MARCA-009), com "powered by Zanveri" centralizado abaixo
 * dentro dos mesmos 40 px de altura (sem engrossar a barra), o seletor de modo, o lembrete de reinício pendente de driver,
 * as Configurações e "Sair". A versão do app fica no rodapé, e a verificação manual de atualizações segue em Configurações › Atualizações.
 */
export function TopBar({ leading }: { leading?: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Só lê o que Configurações › Drivers ou o formulário de conexão deixaram no cache (`enabled: false` não busca nada): a barra aparece em
  // toda tela, e a lista de drivers é pedida só por quem a mostra. O lembrete fica enquanto um reinício espera (RN-DRIVER-005).
  const drivers = useQuery({ ...driversQuery, enabled: false });
  const restartPending = drivers.data?.some((driver) => driver.restartRequired) ?? false;

  // RN-EXPORT-023 e RN-IMPORT-021: a pergunta das transferências em andamento, com quantas eram de cada tipo ao clicar.
  const [asking, setAsking] = useState<ExitQuestion | null>(null);
  const [checking, setChecking] = useState(false);

  const leave = useMutation({
    // RN-ABAS-006: as abas de todas as janelas são gravadas antes de o cofre fechar (com prazo, e a falha não impede a saída). As exportações, quando a
    // pessoa confirmou sair com elas, são canceladas antes, com as importações e as cópias, e os destinos soltos.
    mutationFn: async (cancelTransfers: boolean) => {
      if (cancelTransfers) await transferExits.cancelForExit();
      await Promise.all([workspaceSync.flush(), buildModelSync.flush()]);
      return unwrap(await signOut());
    },
    onSettled: () => setAsking(null),
    onSuccess: () => {
      // RN-ABAS-004: o "Sair" vale para todas as janelas.
      sharePeerEvent("signOut");
      void navigate(pathsConfig.signIn, { replace: true });
      queryClient.clear();
    },
  });

  /** "Sair": sem transferência em andamento, sai; com alguma, pergunta antes (a resposta lenta da API não segura o botão para sempre: o pedido tem prazo). */
  async function requestLeave() {
    setChecking(true);
    const ahead = await transferExits.ahead().finally(() => setChecking(false));
    if (ahead.length === 0) leave.mutate(false);
    else setAsking(exitQuestion(countsOf(ahead), "signOut"));
  }

  return (
    // RN-JANELA-001: a barra superior é a barra da janela (`window-bar`), compacta (36 px, estilo VS Code): arrasta, maximiza no duplo clique e reserva o espaço dos botões do sistema.
    <header className="window-bar flex min-h-9 items-center gap-1.5 border-b border-border bg-panel py-1 pl-2.5 text-xs">
      <div className="flex h-7 flex-none items-center gap-2 pr-1 pl-0.5">
        <div className="flex items-center gap-1.5 text-[13px] leading-none font-semibold tracking-[0.01em]">
          <PrismMark height={20} />
          <span>Prism</span>
        </div>
        <span aria-hidden className="h-3.5 w-px bg-border max-[1100px]:hidden" />
        <PoweredByZanveri />
      </div>

      {leading}

      <nav aria-label={layoutCopy.mainNavigation} className="ml-auto flex flex-none items-center gap-1 max-[1100px]:gap-0.5">
        <ModeMenu />
        {/* O lembrete do reinício que ficou para depois (RN-DRIVER-005 e RN-NAV-006): leva a Configurações › Drivers, onde está o "Reiniciar agora". */}
        {restartPending ? (
          <Link to={pathsConfig.drivers} title={driversCopy.restart.topBarHint} className={cn(itemClassName, "text-accent hover:bg-selected")}>
            <RefreshIcon />
            <span>{driversCopy.restart.topBarBadge}</span>
          </Link>
        ) : null}
        {/* Ícone e texto, como os outros itens (RN-CONFIG-002); a dica diz que Ctrl+, também abre (`SettingsShortcut`). */}
        <NavLink to={pathsConfig.settings} title={settingsCopy.titleWithShortcut} className={({ isActive }) => cn(itemClassName, isActive ? "bg-selected text-ink" : "text-muted hover:bg-selected hover:text-ink")}>
          <SettingsIcon />
          <span>{settingsCopy.title}</span>
        </NavLink>
      </nav>

      <button type="button" onClick={() => void requestLeave()} disabled={leave.isPending || checking} className={cn(itemClassName, "cursor-pointer text-muted enabled:hover:bg-selected enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-50")}>
        {layoutCopy.signOut}
      </button>

      <ConfirmDialog
        open={asking !== null}
        tone="danger"
        title={asking?.title ?? ""}
        description={asking?.description}
        confirmLabel={asking?.confirm ?? ""}
        cancelLabel={asking?.keep}
        pendingLabel={asking?.pending}
        pending={leave.isPending}
        onConfirm={() => leave.mutate(true)}
        onCancel={() => setAsking(null)}
      />
    </header>
  );
}
