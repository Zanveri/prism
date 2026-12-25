import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { connectionsQuery } from "@/app/connections/_lib/connections.service";
import { preferencesStore } from "@/app/settings/_lib/preferences";
import { pathsConfig } from "@/config/paths.config";
import { createQueryClient } from "@/lib/api/query-client";
import { vaultLock } from "@/lib/api/vault-lock";

import { openFromNotice, tellCommandFinished } from "./command-notice";
import type { FinishedCommand } from "./use-query-runner";

const tabId = "0b9f2c1e-8a4d-4f6b-9c3e-1d2a3b4c5d6e";
const end: FinishedCommand = { outcome: "done", elapsedMs: 42_000, rows: { count: 3, more: false } };

let counter = 0;
function setup(longCommandSeconds?: 0 | 10 | 30 | 60 | 300) {
  const userName = `aviso.${++counter}`;
  preferencesStore.get(userName);
  if (longCommandSeconds !== undefined) preferencesStore.set(userName, { notices: { longCommandSeconds } });
  const tell = vi.fn<(notice: unknown) => Promise<void>>(async () => {});
  vi.stubGlobal("window", { prism: { commandNotices: { tell } } });
  const queryClient = createQueryClient({ success: () => {}, warning: () => {}, error: () => {} });
  queryClient.setQueryData(connectionsQuery.queryKey, [{ id: "c1", name: "Produção" }] as never);
  return { queryClient, tell };
}

beforeEach(() => vi.spyOn(vaultLock, "isLocked").mockReturnValue(false));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a tela conta ao processo principal que um comando demorado terminou (RN-NOTIF-001 e 002)", () => {
  it("passou do tempo escolhido (30 segundos de saída): conta a aba, a conexão pelo nome, a duração e as linhas, e nada mais", () => {
    const { queryClient, tell } = setup();

    tellCommandFinished(queryClient, { tabId, connectionId: "c1" }, end);

    expect(tell.mock.calls).toEqual([[{ tabId, outcome: "done", connectionName: "Produção", elapsedMs: 42_000, rows: { count: 3, more: false } }]]);
  });

  it("não passou do tempo: nada; desligado: nunca", () => {
    const { queryClient, tell } = setup(60);
    tellCommandFinished(queryClient, { tabId, connectionId: "c1" }, end);
    tellCommandFinished(queryClient, { tabId, connectionId: "c1" }, { ...end, elapsedMs: 60_000 });
    expect(tell).not.toHaveBeenCalled();
    tellCommandFinished(queryClient, { tabId, connectionId: "c1" }, { ...end, elapsedMs: 60_001 });
    expect(tell).toHaveBeenCalledTimes(1);

    const off = setup(0);
    tellCommandFinished(off.queryClient, { tabId, connectionId: "c1" }, { ...end, elapsedMs: 3_600_000 });
    expect(off.tell).not.toHaveBeenCalled();
  });

  it("com o cofre bloqueado, ou a conexão que não está mais na lista, vai sem o nome", () => {
    const { queryClient, tell } = setup();
    tellCommandFinished(queryClient, { tabId, connectionId: "excluida" }, end);
    vi.mocked(vaultLock.isLocked).mockReturnValue(true);
    tellCommandFinished(queryClient, { tabId: null, connectionId: "c1" }, end);

    expect(tell.mock.calls.map(([notice]) => notice)).toEqual([
      expect.objectContaining({ tabId, connectionName: null }),
      expect.objectContaining({ tabId: null, connectionName: null }),
    ]);
  });
});

describe("o clique no aviso (RN-NOTIF-003)", () => {
  const click = (over: Partial<Parameters<typeof openFromNotice>[0]> = {}) => {
    const setActiveTab = vi.fn();
    const goToWorkbench = vi.fn();
    openFromNotice({ tabId, tabs: [{ id: "outra" }, { id: tabId }], pathname: pathsConfig.workbench, setActiveTab, goToWorkbench, ...over });
    return { setActiveTab, goToWorkbench };
  };

  it("ativa a aba do comando", () => {
    const { setActiveTab, goToWorkbench } = click();

    expect(setActiveTab).toHaveBeenCalledWith(tabId);
    expect(goToWorkbench).not.toHaveBeenCalled();
  });

  it("de outra tela (as Configurações, o Construir), volta antes à área de trabalho", () => {
    const { setActiveTab, goToWorkbench } = click({ pathname: pathsConfig.build });

    expect(goToWorkbench).toHaveBeenCalledTimes(1);
    expect(setActiveTab).toHaveBeenCalledWith(tabId);
  });

  it("a aba fechou: nada muda (a janela já veio à frente)", () => {
    const { setActiveTab, goToWorkbench } = click({ tabs: [{ id: "outra" }], pathname: pathsConfig.build });

    expect(setActiveTab).not.toHaveBeenCalled();
    expect(goToWorkbench).not.toHaveBeenCalled();
  });
});
