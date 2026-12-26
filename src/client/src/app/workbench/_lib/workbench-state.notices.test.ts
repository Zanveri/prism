import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FinishedCommand } from "./use-query-runner";

// Quem termina conta ao aviso do sistema (RN-NOTIF-001): o `WorkbenchProvider` liga o executor de cada aba, as exportações e as importações da janela a
// `tellCommandFinished`, com os ganchos do React simulados, como no teste da troca de banco (`workbench-state.database.test.ts`). O tempo, o bloqueio e o
// nome da conexão estão em `command-notice.test.ts`.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");
  type Options = { onFinished?: (end: unknown) => void };
  const created: Options[] = [];
  return {
    ...createHookRuntime(),
    created,
    queryClient: { removeQueries: vi.fn(), getQueryData: vi.fn() },
    toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
    tell: vi.fn(),
    transfer: vi.fn(),
  };
});

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: undefined }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }),
  useQueryClient: () => rt.queryClient,
}));
vi.mock("@/components/ui", () => ({ useToast: () => rt.toast }));
vi.mock("@/app/_components/vault-lock", () => ({ VaultLock: () => null }));
vi.mock("./command-notice", () => ({ tellCommandFinished: rt.tell }));
vi.mock("./data-export/transfers.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./data-export/transfers.service")>()),
  getTransfer: rt.transfer,
  forgetTransfer: vi.fn(async () => ({ ok: true, data: undefined })),
}));
vi.mock("./use-query-runner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-query-runner")>()),
  createQueryRunner: (options: (typeof rt.created)[number]) => {
    rt.created.push(options);
    return { getState: () => ({ status: "idle" }), retire: () => ({ sessionId: null, busy: false }), release: () => ({ sessionId: null, busy: false }) };
  },
}));

import { exportTracker } from "./data-export/data-exports";
import { loadTracker } from "./data-import/data-imports";
import { WorkbenchProvider, type useWorkbench } from "./workbench-state";

const render = () => (rt.render(() => WorkbenchProvider({ children: null })) as unknown as { props: { value: ReturnType<typeof useWorkbench> } }).props.value;

beforeEach(() => {
  rt.created.length = 0;
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  rt.unmount();
  vi.useRealTimers();
});

describe("WorkbenchProvider: quem termina conta ao aviso do sistema (RN-NOTIF-001)", () => {
  it("o comando de uma aba vai com a aba e a conexão dela", () => {
    render().openQueryTab("c1", "select 1");
    const [tab] = render().tabs;
    const end: FinishedCommand = { outcome: "done", elapsedMs: 42_000, rows: null };

    rt.created[0].onFinished?.(end);

    expect(rt.tell.mock.calls).toEqual([[rt.queryClient, { tabId: tab.id, connectionId: "c1" }, end]]);
  });

  it("a exportação e a importação da janela vão sem aba, com a conexão delas", async () => {
    render();
    rt.transfer.mockImplementation(async (id: string) => ({ ok: true, data: { id, state: "failed", phase: null, rows: 0, bytes: 0, error: null } }));
    exportTracker.start({
      id: "exportacao",
      name: "pedido",
      subject: { subject: "Tabela pedido", feminine: true },
      connectionId: "c1",
      format: "csv",
      clipboard: false,
      reveal: false,
      destinationId: null,
      fileName: null,
      suggested: null,
    });
    loadTracker.start({ id: "importacao", kind: "import", sourceName: "pedidos.csv", format: "csv", sheet: null, table: { connectionId: "c2", schema: "estoque", name: "pedido" }, oneAtATime: false, empty: false, single: false });

    await vi.advanceTimersByTimeAsync(1_000);

    const end = { outcome: "error", elapsedMs: expect.any(Number), rows: null };
    expect(rt.tell.mock.calls).toEqual([
      [rt.queryClient, { tabId: null, connectionId: "c1" }, end],
      [rt.queryClient, { tabId: null, connectionId: "c2" }, end],
    ]);
  });
});
