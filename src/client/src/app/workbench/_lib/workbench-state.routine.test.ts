import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Abrir a aba de uma rotina (RN-ROTINA-005) no `WorkbenchProvider`, com os ganchos do React simulados: uma aba por rotina, a que já está aberta volta à
// frente, e nenhuma sessão nem execução sai daqui. Os executores e a API são de mentira.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");

  type Fake = {
    options: { connectionId: string | null; database?: string; onSession: (sessionId: string | null) => void };
    /** `auto`: a execução da atualização automática (RN-GRADE-014). */
    state: { status: string; auto?: true };
    session: string | null;
    getState: () => { status: string; auto?: true };
    run: ReturnType<typeof vi.fn>;
    retire: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
  };
  /** Os executores de mentira que a fábrica do provedor criou, na ordem. */
  const created: Fake[] = [];
  function makeRunner(options: Fake["options"]): Fake {
    const runner: Fake = {
      options,
      state: { status: "idle" },
      session: null,
      getState: () => runner.state,
      run: vi.fn(),
      retire: vi.fn(() => ({ sessionId: runner.session, busy: false })),
      release: vi.fn(() => ({ sessionId: runner.session, busy: false })),
    };
    created.push(runner);
    return runner;
  }

  const queryClient = { removeQueries: vi.fn(), getQueryData: vi.fn() };
  const toast = { success: vi.fn(), warning: vi.fn(), error: vi.fn() };
  const sessions = { close: vi.fn(() => Promise.resolve({ ok: true, data: undefined })) };

  return { ...createHookRuntime(), created, makeRunner, queryClient, toast, sessions };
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
vi.mock("@/lib/api/mutation-cache", () => ({ throughMutationCache: (_client: unknown, run: () => Promise<unknown>) => run() }));
vi.mock("./database-sessions.service", async (importOriginal) => ({ ...(await importOriginal<typeof import("./database-sessions.service")>()), closeDatabaseSession: rt.sessions.close }));
vi.mock("./use-query-runner", async (importOriginal) => ({ ...(await importOriginal<typeof import("./use-query-runner")>()), createQueryRunner: (options: Parameters<typeof rt.makeRunner>[0]) => rt.makeRunner(options) }));

import { forgetExcept } from "./tab-memory";
import { WorkbenchProvider, type useWorkbench } from "./workbench-state";

type Value = ReturnType<typeof useWorkbench>;

function render(): Value {
  const element = rt.render(() => WorkbenchProvider({ children: null }) as ReactElement<{ value: Value }>);
  return element.props.value;
}

beforeEach(() => {
  rt.created.length = 0;
  vi.clearAllMocks();
  forgetExcept(new Set());
});

afterEach(() => rt.unmount());

describe("WorkbenchProvider.openRoutineTab (RN-ROTINA-005)", () => {
  const byInteger = { schema: "loja", name: "soma", kind: "function", identifier: "16402", signature: "(integer)" } as const;

  it("abre a aba com o nome do esquema e da rotina, sem sessão nem texto, e ela fica ativa; no outro banco do servidor, com o banco", () => {
    render().openRoutineTab("c1", byInteger);
    render().openRoutineTab("c1", { ...byInteger, database: "vendas" });
    const value = render();

    expect(value.tabs).toMatchObject([
      { title: "loja.soma", connectionId: "c1", sessionId: null, sql: "", routineTarget: byInteger },
      { title: "vendas.loja.soma", connectionId: "c1", database: "vendas", routineTarget: byInteger },
    ]);
    expect(value.tabs[0]).not.toHaveProperty("database");
    expect(value.activeTabId).toBe(value.tabs[1].id);
    expect(rt.created.every((runner) => runner.run.mock.calls.length === 0)).toBe(true);
  });

  it("a que já está aberta volta à frente; outra sobrecarga, outro tipo e outra conexão abrem a sua", () => {
    render().openRoutineTab("c1", byInteger);
    const first = render().tabs[0].id;
    render().openRoutineTab("c1", { ...byInteger, identifier: "16403", signature: "(text)" });
    render().openRoutineTab("c1", { ...byInteger, kind: "procedure" });
    render().openRoutineTab("c2", byInteger);
    expect(render().tabs).toHaveLength(4);

    render().openRoutineTab("c1", { ...byInteger });

    expect(render().tabs).toHaveLength(4);
    expect(render().activeTabId).toBe(first);
  });

  it("a rotina recriada, com outro identificador, volta para a mesma aba, que passa a pedir a nova", () => {
    render().openRoutineTab("c1", byInteger);
    render().openRoutineTab("c1", { ...byInteger, identifier: "16999" });

    expect(render().tabs).toHaveLength(1);
    expect(render().tabs[0].routineTarget?.identifier).toBe("16999");
  });
});
