import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O componente com o React simulado (o vitest deste projeto não tem DOM): confere a ligação do clique no aviso com as abas e as rotas. O que o clique faz
// está em `command-notice.test.ts`.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  return createHookRuntime();
});
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));

const world = vi.hoisted(() => ({
  tabs: [] as { id: string }[],
  pathname: "/workbench",
  setActiveTab: vi.fn<(tabId: string) => void>(),
  navigate: vi.fn<(to: string) => void>(),
}));
vi.mock("@/app/workbench/_lib/workbench-state", () => ({ useWorkbench: () => ({ tabs: world.tabs, setActiveTab: world.setActiveTab }) }));
vi.mock("react-router", () => ({ useLocation: () => ({ pathname: world.pathname }), useNavigate: () => world.navigate }));

import { CommandNotices } from "./command-notices";

const tabId = "0b9f2c1e-8a4d-4f6b-9c3e-1d2a3b4c5d6e";

/** O canal do processo principal: o clique num aviso desta janela. */
let click: ((payload: unknown) => void) | null = null;
const onOpen = vi.fn((listener: (payload: unknown) => void) => {
  click = listener;
  return () => void (click = null);
});

const show = (ids: string[], pathname = "/workbench") => {
  Object.assign(world, { tabs: ids.map((id) => ({ id })), pathname });
  rt.render(() => CommandNotices());
};

beforeEach(() => {
  vi.stubGlobal("window", { prism: { commandNotices: { onOpen } } });
  vi.clearAllMocks();
});
afterEach(() => {
  rt.unmount();
  vi.unstubAllGlobals();
});

describe("CommandNotices: o clique no aviso do sistema (RN-NOTIF-003)", () => {
  it("ativa a aba do comando pelas abas de agora, com um ouvinte só, solto ao desmontar", () => {
    show([]);
    show([tabId], "/settings/results");

    click?.({ tabId });

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(world.navigate).toHaveBeenCalledWith("/workbench");
    expect(world.setActiveTab).toHaveBeenCalledWith(tabId);
    rt.unmount();
    expect(click).toBeNull();
  });

  it("a aba que fechou não muda nada", () => {
    show([tabId]);
    show([], "/settings/results");

    click?.({ tabId });

    expect(world.navigate).not.toHaveBeenCalled();
    expect(world.setActiveTab).not.toHaveBeenCalled();
  });
});
