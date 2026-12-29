import type { ComponentProps } from "react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newVerification, unprotected, type Connection } from "@/app/connections/_lib/connections.schema";

// O grupo Replicates na árvore (RN-REPL-005), com os ganchos do React simulados (`createHookRuntime`) e o cache de consultas de verdade: aqui se confere a LIGAÇÃO:
// em que bancos o grupo aparece e em que lugar, qual consulta ele pede, o que abrir, atualizar e tentar de novo fazem. O que cada linha diz é de
// `navigator-replicates.test.ts`, e a consulta é de `table-structure.replicates.test.ts`. A API é de mentira.
const rt = await vi.hoisted(async () => {
  const { createHookRuntime } = await import("@/lib/testing/react-hooks");

  return {
    ...createHookRuntime(),
    connections: [] as unknown[],
    queryClient: undefined as unknown as import("@tanstack/react-query").QueryClient,
    /** As consultas que o navegador observou na última renderização, com `enabled`. */
    observed: [] as { queryKey: readonly unknown[]; enabled?: boolean }[],
    expanded: new Set<string>(),
    openDatabaseTab: vi.fn(),
    warnings: vi.fn(),
  };
});

vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks, useDeferredValue: <T>(value: T) => value }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: (options: { queryKey: readonly unknown[] }) => ({
    data: { folders: [], connections: rt.connections, session: { unlocked: true, userName: "ana" } }[options.queryKey[0] as string],
    isError: false,
    isPending: false,
    isFetchedAfterMount: true,
    refetch: vi.fn(),
  }),
  useQueries: ({ queries }: { queries: { queryKey: readonly unknown[]; enabled?: boolean }[] }) => {
    rt.observed.push(...queries);
    return queries.map((query) => {
      const state = rt.queryClient.getQueryState(query.queryKey);
      return { data: state?.data, isSuccess: state?.status === "success", isError: state?.status === "error", error: state?.error, isFetching: false };
    });
  },
  useQueryClient: () => rt.queryClient,
  useMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@/app/settings/_lib/use-preferences", () => ({ usePreferences: () => ({ preferences: { ui: { navigatorDensity: "comfortable" } } }) }));
vi.mock("@/components/ui", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui")>()), useToast: () => ({ success() {}, warning: rt.warnings, error() {} }) }));
vi.mock("../_lib/workbench-state", () => ({
  useWorkbench: () => ({ tabs: [], expanded: rt.expanded, setNodeOpen: vi.fn(), openQueryTab() {}, openTableTab() {}, openSchemaTab() {}, openDatabaseTab: rt.openDatabaseTab, disconnect() {}, disconnecting: null }),
}));
vi.mock("../_lib/use-workbench-on-screen", () => ({ useWorkbenchOnScreen: () => true }));
vi.mock("../_lib/use-connection-checks", () => ({ useConnectionChecksSnapshot: () => new Map() }));

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api/prism-api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api/prism-api")>()), apiRequest: api.request }));

import { ApiRequestError } from "@/lib/api/prism-api";
import { elementsOf } from "@/lib/testing/react-tree";

import { databaseSessionKey, treeKey } from "../_lib/database-sessions.service";
import { databaseNodes, inDatabase, navKey, schemaNodes, type NavNode } from "../_lib/navigator-model";
import { replicatesKey } from "../_lib/table-structure.service";
import { Navigator, NavigatorList } from "./navigator";

const now = "2026-10-27T12:00:00Z";
const connection = (id: string, engine: Connection["engine"]): Connection => ({
  id,
  folderID: null,
  name: id,
  engine,
  host: "db.exemplo.invalid",
  port: 9089,
  database: "loja",
  userName: "prism",
  hasPassword: true,
  environmentName: null,
  environmentColor: null,
  confirmCommands: null,
  readOnly: false,
  ...newVerification,
  protections: unprotected,
  createdAt: now,
  updatedAt: now,
});

const replicate = (name: string, state: string, database: string) => ({
  ...{ id: 1, name, state, master: false, shadowOf: null, conflictRule: "A", secondaryConflictRule: null, storedProcedure: null, frequency: { type: "C", days: null, hours: null, minutes: null }, scope: "T" },
  ...{ ats: false, ris: false, fireTriggers: false, fullRow: true, createdAt: null, modifiedAt: null, sets: null },
  participants: [{ server: "g_matriz", state, mode: "P", asTableOwner: false, database, owner: "dono", table: "cliente", select: null }],
});
const info = { configured: true, databaseLogged: true, running: true, server: "g_matriz", replicates: [replicate("r_cliente", "Active", "loja"), replicate("r_filial", "Suspend", "filial")] };

const databaseKey = (id: string, database?: string) => navKey({ type: "database", connectionId: id, ...inDatabase(database) });
const groupKey = (id: string, database?: string) => navKey({ type: "replicates", connectionId: id, ...inDatabase(database) });

/** A conexão aberta na árvore, com o banco dela e o "filial" abertos, um esquema em cada um. */
function connect(id: string, engine: Connection["engine"]) {
  rt.connections = [...rt.connections, connection(id, engine)];
  rt.queryClient.setQueryData(databaseSessionKey(id), { id: `s-${id}`, database: "loja@matriz" });
  rt.queryClient.setQueryData(
    treeKey({ type: "connection", connectionId: id }),
    databaseNodes(id, [
      { name: "loja", isCurrent: true },
      { name: "filial", isCurrent: false },
    ]),
  );
  for (const database of [undefined, "filial"]) {
    rt.queryClient.setQueryData(treeKey({ type: "database", connectionId: id, ...inDatabase(database) }), schemaNodes(id, [{ name: "zelador", isSystem: false }], database));
    rt.expanded.add(databaseKey(id, database));
  }
  rt.expanded.add(navKey({ type: "connection", connectionId: id }));
}

const render = () => {
  rt.observed = [];
  return rt.render(() => Navigator({ onNewConnection() {}, onEditConnection() {}, onTransfer() {}, onRevealed() {}, onHide() {}, hideShortcut: "Ctrl+B" }));
};
const list = () => elementsOf(render()).find((element) => element.type === NavigatorList)!.props as unknown as ComponentProps<typeof NavigatorList>;
const rows = () => list().rows.map((row) => [row.label, row.detail].filter((part) => part !== undefined).join(" | "));
const rowOf = (label: string): NavNode => list().rows.find((row) => row.label === label)!;
const asked = () => rt.observed.filter((query) => JSON.stringify(query.queryKey).includes("replicates"));

beforeEach(() => {
  vi.clearAllMocks();
  rt.queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  rt.connections = [];
  rt.expanded = new Set();
  api.request.mockImplementation((path: string, options?: { method?: string }) =>
    Promise.resolve({ ok: true, data: options?.method === "POST" ? { id: "s-nova", database: "loja" } : path.endsWith("/replicates") ? info : [] }),
  );
});

afterEach(() => rt.unmount());

describe("onde o grupo Replicates aparece (RN-REPL-005)", () => {
  it("em cada banco do Informix, depois dos esquemas; nos outros bancos a árvore fica como era", () => {
    connect("ifx", 3);
    connect("pg", 1);

    expect(rows()).toEqual(["ifx", "loja", "zelador", "Replicates", "filial", "zelador", "Replicates", "pg", "loja", "zelador", "filial", "zelador"]);
    // Fechado, o grupo não pede nada ao banco.
    expect(asked()).toEqual([]);
  });

  it("aberto, pede a consulta da sessão daquele banco e mostra os replicates dele; o do banco da conexão pelo nome que a lista dos bancos dá", () => {
    connect("ifx", 3);
    rt.expanded.add(groupKey("ifx")).add(groupKey("ifx", "filial"));
    expect(rows()).toContain("Carregando…");
    expect(asked()).toMatchObject([
      { queryKey: replicatesKey("ifx"), enabled: true },
      { queryKey: replicatesKey("ifx", "filial"), enabled: true },
    ]);

    rt.queryClient.setQueryData(replicatesKey("ifx"), info);
    rt.queryClient.setQueryData(replicatesKey("ifx", "filial"), { ...info, databaseLogged: false, configured: false, replicates: [] });
    expect(rows()).toEqual(["ifx", "loja", "zelador", "Replicates | 1", "r_cliente | Ativo", "filial", "zelador", "Replicates | 0", "Este banco não tem log, e o Informix só mostra os replicates a partir de um banco com log."]);
  });
});

describe("as ações do replicate na árvore", () => {
  beforeEach(() => {
    connect("ifx", 3);
    rt.expanded.add(groupKey("ifx")).add(groupKey("ifx", "filial"));
    rt.queryClient.setQueryData(replicatesKey("ifx"), info);
    rt.queryClient.setQueryData(replicatesKey("ifx", "filial"), info);
  });

  it("o duplo clique, o Enter e o 'Ver detalhes' abrem a aba do banco na vista Replicates, com ele escolhido", () => {
    list().onOpenReplicate?.(rowOf("r_cliente"));
    list().onOpenReplicate?.(rowOf("r_filial"));
    list().onKeyAction(rowOf("r_filial"), { type: "openReplicate" });

    const filial = ["ifx", { name: "filial", view: "replicates", replicate: "r_filial", database: "filial" }];
    expect(rt.openDatabaseTab.mock.calls).toEqual([["ifx", { name: "loja", view: "replicates", replicate: "r_cliente" }], filial, filial]);
  });

  it("o Atualizar do grupo e o do replicate buscam a lista de novo, só ela e só a daquele banco", async () => {
    const refetch = vi.spyOn(rt.queryClient, "invalidateQueries");
    list().onRefresh(rowOf("r_filial"));
    await vi.waitFor(() => expect(refetch).toHaveBeenCalled());

    expect(refetch.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([replicatesKey("ifx", "filial")]);
  });

  it("'Tentar de novo' na falha do grupo é a mesma busca, e a sessão que caiu abre de novo com o aviso", async () => {
    const lost = new ApiRequestError({ status: 404, code: "DATABASE_SESSION_NOT_FOUND", title: "Sessão não encontrada.", detail: null, errors: null, extensions: {} });
    rt.queryClient.removeQueries({ queryKey: replicatesKey("ifx") });
    await rt.queryClient.prefetchQuery({ queryKey: replicatesKey("ifx"), queryFn: () => Promise.reject(lost) });
    const failed = list().rows.find((row) => row.kind === "error")!;
    expect(failed).toMatchObject({ retryKey: groupKey("ifx") });
    // Observada, como a árvore a mantém: só o erro do que se vê reabre a sessão.
    const { QueryObserver } = await import("@tanstack/react-query");
    const { replicatesQuery } = await import("../_lib/table-structure.service");
    const { databaseSessionQuery } = await import("../_lib/database-sessions.service");
    const stop = [new QueryObserver(rt.queryClient, { ...replicatesQuery("ifx", rt.queryClient), retryOnMount: false }).subscribe(() => {}), new QueryObserver(rt.queryClient, databaseSessionQuery("ifx")).subscribe(() => {})];

    list().onRetry(failed);

    await vi.waitFor(() => expect(rt.queryClient.getQueryData(replicatesKey("ifx"))).toEqual(info));
    await vi.waitFor(() => expect(rt.warnings).toHaveBeenCalledTimes(1));
    expect(api.request.mock.calls.filter(([path]) => String(path).endsWith("/replicates")).map(([path]) => path)).toEqual(["api/user/database-sessions/s-nova/replicates"]);
    stop.forEach((end) => end());
  });
});
