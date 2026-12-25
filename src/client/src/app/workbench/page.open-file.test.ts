import { afterEach, beforeEach, expect, it, vi } from "vitest";

// O Ctrl+O da página (RN-ARQUIVO-001) com os ganchos do React simulados (`createHookRuntime`: o vitest deste projeto não tem DOM): o que se confere é que a tecla,
// ouvida na janela, abre os arquivos nas abas pelo mesmo caminho do Ctrl+N, sem conexão. A decisão da tecla e o que se faz com cada arquivo são de
// `sql-files.ts`, com teste próprio; a ponte com o processo principal e o provedor das abas são de mentira.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  const { QueryClient } = await import("@tanstack/react-query");
  return { ...createHookRuntime(), queryClient: new QueryClient(), openQueryTab: vi.fn(), toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } };
});

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-query")>()), useQuery: () => ({ data: undefined }), useQueryClient: () => rt.queryClient }));
vi.mock("@/components/ui/toast", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui/toast")>()), useToast: () => rt.toast }));
vi.mock("./_lib/use-workbench-on-screen", () => ({ useWorkbenchOnScreen: () => true }));
vi.mock("./_lib/use-navigator-layout", () => ({ useNavigatorHidden: () => [false, () => {}] }));
vi.mock("./_lib/workbench-state", () => ({ useWorkbench: () => ({ tabs: [], activeTabId: null, openQueryTab: rt.openQueryTab }) }));

import { WorkbenchPage } from "./page";

/** Os ouvintes do teclado que a página pôs na janela. */
let listeners: ((event: unknown) => void)[];
const open = vi.fn();
const key = (over: Record<string, unknown> = {}) => ({ key: "o", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, defaultPrevented: false, isComposing: false, repeat: false, preventDefault: vi.fn(), ...over });
const settle = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  vi.clearAllMocks();
  listeners = [];
  open.mockResolvedValue({ status: "opened", files: [{ status: "read", name: "clientes", sql: "select 1" }] });
  vi.stubGlobal("window", {
    prism: { sqlFiles: { available: true, open } },
    addEventListener: (type: string, listener: (event: unknown) => void) => type === "keydown" && listeners.push(listener),
    removeEventListener: () => {},
  });
  vi.stubGlobal("document", { querySelectorAll: () => [] });
});

afterEach(() => {
  rt.unmount();
  vi.unstubAllGlobals();
});

it("Ctrl+O abre o diálogo uma vez, também com a tecla segurada, e cada arquivo vira uma aba sem conexão com o nome dele", async () => {
  rt.render(() => WorkbenchPage());
  const press = key();
  for (const event of [press, key({ repeat: true })]) for (const listener of listeners) listener(event);
  await settle();

  expect(press.preventDefault).toHaveBeenCalled();
  expect(open).toHaveBeenCalledTimes(1);
  expect(rt.openQueryTab).toHaveBeenCalledExactlyOnceWith(null, "select 1", undefined, "clientes");
});

it("com um diálogo aberto na página, a tecla não faz nada", async () => {
  vi.stubGlobal("document", { querySelectorAll: () => [{}] });
  rt.render(() => WorkbenchPage());
  for (const listener of listeners) listener(key());
  await settle();

  expect(open).not.toHaveBeenCalled();
});
