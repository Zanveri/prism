import type { QueryClient } from "@tanstack/react-query";

import { connectionsQuery } from "@/app/connections/_lib/connections.service";
import { preferencesStore } from "@/app/settings/_lib/preferences";
import { pathsConfig } from "@/config/paths.config";
import { tellCommandNotice } from "@/lib/api/bridge";
import { vaultLock } from "@/lib/api/vault-lock";

import type { FinishedCommand } from "./use-query-runner";

/** De quem é o comando que terminou: a aba (nula na exportação, na importação e na cópia, que são da janela) e a conexão dele. */
type CommandOrigin = { tabId: string | null; connectionId: string | null };

/**
 * RN-NOTIF-001 e 002: um comando da pessoa terminou. Se passou do tempo escolhido nas Configurações, o processo principal fica sabendo, e é ele quem vê se o app
 * está com o foco e mostra o aviso do sistema. O aviso pode aparecer na tela de bloqueio do sistema: vai só o nome da conexão, e nem ele com o cofre bloqueado.
 */
export function tellCommandFinished(queryClient: QueryClient, { tabId, connectionId }: CommandOrigin, { outcome, elapsedMs, rows }: FinishedCommand): void {
  const { longCommandSeconds } = preferencesStore.getActive().notices;
  if (longCommandSeconds === 0 || elapsedMs <= longCommandSeconds * 1000) return;

  const connection = vaultLock.isLocked() ? undefined : queryClient.getQueryData(connectionsQuery.queryKey)?.find((candidate) => candidate.id === connectionId);
  tellCommandNotice({ tabId, outcome, connectionName: connection?.name ?? null, elapsedMs, rows });
}

/**
 * RN-NOTIF-003: a pessoa clicou no aviso, e a janela já veio à frente. A aba do comando é ativada (de outra tela, com a volta à área de trabalho antes); a
 * aba que fechou não muda nada.
 */
export function openFromNotice({ tabId, tabs, pathname, setActiveTab, goToWorkbench }: {
  tabId: string;
  tabs: readonly { id: string }[];
  pathname: string;
  setActiveTab: (tabId: string) => void;
  goToWorkbench: () => void;
}): void {
  if (!tabs.some((tab) => tab.id === tabId)) return;
  if (pathname !== pathsConfig.workbench) goToWorkbench();
  setActiveTab(tabId);
}
