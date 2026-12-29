import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError } from "@/lib/api/prism-api";

import { cachedTree } from "./navigator-search";
import { columnsQuery, invalidateStructure, refreshDatabase, refreshReplicates, refreshStructure, replicatesKey, replicatesOfKey, replicatesQuery, structureKey } from "./table-structure.service";

// RN-REPL-006: uma consulta só, na família da Estrutura, para a árvore, a aba do banco e a Estrutura das tabelas; cada "Atualizar" a renova para as três.
const fakes = vi.hoisted(() => ({ openSession: vi.fn(), getReplicates: vi.fn(), getColumns: vi.fn() }));

vi.mock("./database-sessions.service", async (importOriginal) => {
  const { queryOptions } = await import("@tanstack/react-query");
  return {
    ...(await importOriginal<typeof import("./database-sessions.service")>()),
    databaseSessionQuery: (connectionId: string, database?: string) =>
      queryOptions({
        queryKey: database === undefined ? ["database-session", connectionId] : ["database-session", connectionId, { database }],
        queryFn: () => fakes.openSession(connectionId, database),
        staleTime: Infinity,
      }),
    getReplicates: fakes.getReplicates,
    getColumns: fakes.getColumns,
  };
});

const info = { configured: true, databaseLogged: true, running: true, server: "g_matriz", replicates: [] };
const ok = <T>(data: T) => Promise.resolve({ ok: true as const, data });
const lost = () => Promise.resolve({ ok: false as const, error: { status: 404, code: "DATABASE_SESSION_NOT_FOUND", title: "Sessão não encontrada.", detail: null, errors: null, extensions: {} } });

let queryClient: QueryClient;
let opened: number;

beforeEach(() => {
  vi.resetAllMocks();
  opened = 0;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  fakes.openSession.mockImplementation((_: string, database?: string) => Promise.resolve({ id: `sessao-${++opened}`, database: database ?? "loja" }));
  fakes.getReplicates.mockImplementation(() => ok(info));
  fakes.getColumns.mockImplementation(() => ok([]));
});

/** Uma tela que mostra os replicates, como a árvore, a aba do banco ou a Estrutura. */
const watch = (database?: string) => new QueryObserver(queryClient, replicatesQuery("c1", queryClient, database)).subscribe(() => {});

describe("a consulta dos replicates", () => {
  it("é uma por sessão de banco: as três telas pedem a mesma, e a API é chamada uma vez", async () => {
    await Promise.all([1, 2, 3].map(() => queryClient.fetchQuery(replicatesQuery("c1", queryClient))));
    await queryClient.fetchQuery(replicatesQuery("c1", queryClient, "filial"));

    expect(fakes.getReplicates.mock.calls).toEqual([["sessao-1"], ["sessao-2"]]);
    expect(replicatesKey("c1")).toEqual(["table-structure", "c1", { databaseView: "replicates" }]);
    expect(replicatesKey("c1", "filial")).toEqual(["table-structure", "c1", { database: "filial" }, { databaseView: "replicates" }]);
  });

  it("a chave volta a dizer a conexão e o banco, e nenhuma outra da família se passa por ela", () => {
    expect(replicatesOfKey(replicatesKey("c1"))).toEqual({ connectionId: "c1" });
    expect(replicatesOfKey(replicatesKey("c1", "filial"))).toEqual({ connectionId: "c1", database: "filial" });
    for (const key of [structureKey("c1", "s", "replicates", "columns"), ["table-structure", "c1", { databaseView: "properties" }], ["tree", "c1", { databaseView: "replicates" }], ["table-structure"]]) expect(replicatesOfKey(key)).toBeNull();
  });

  it("a busca do navegador os lê do cache, com o nome que o banco tem, e na mesma identidade enquanto nada muda", async () => {
    await queryClient.fetchQuery(replicatesQuery("c1", queryClient));
    await queryClient.fetchQuery(replicatesQuery("c1", queryClient, "filial"));

    const cached = cachedTree(queryClient);
    expect(cached.replicates).toEqual([
      { connectionId: "c1", databaseName: "loja", info },
      { connectionId: "c1", database: "filial", databaseName: "filial", info },
    ]);
    expect(cachedTree(queryClient)).toBe(cached);

    queryClient.setQueryData(replicatesKey("c1"), { ...info, server: "outro" });
    expect(cachedTree(queryClient)).not.toBe(cached);
    expect(cachedTree(queryClient).indexes).toBe(cached.indexes);
  });
});

describe("o Atualizar renova os replicates", () => {
  it("o do próprio grupo e o da vista, só eles e só naquele banco", async () => {
    await queryClient.fetchQuery(columnsQuery("c1", "s", "t", queryClient));
    const stop = [watch(), watch("filial")];
    await vi.waitFor(() => expect(fakes.getReplicates).toHaveBeenCalledTimes(2));

    expect(await refreshReplicates(queryClient, "c1")).toEqual({ sessionReopened: false });

    expect(fakes.getReplicates).toHaveBeenCalledTimes(3);
    expect(queryClient.getQueryState(structureKey("c1", "s", "t", "columns"))?.isInvalidated).toBe(false);
    stop.forEach((end) => end());
  });

  it("o da Estrutura da tabela, o da aba do banco e o do nó do banco na árvore; sem ninguém os mostrando, o da Estrutura não os pede", async () => {
    await queryClient.fetchQuery(replicatesQuery("c1", queryClient));
    await refreshStructure(queryClient, "c1", [{ schema: "s", name: "t" }]);
    expect(fakes.getReplicates).toHaveBeenCalledTimes(1);

    const stop = watch();
    await refreshStructure(queryClient, "c1", [{ schema: "s", name: "t" }]);
    expect(fakes.getReplicates).toHaveBeenCalledTimes(2);

    await refreshDatabase(queryClient, "c1");
    expect(fakes.getReplicates).toHaveBeenCalledTimes(3);

    invalidateStructure(queryClient, { type: "database", connectionId: "c1" }, new Set());
    await vi.waitFor(() => expect(fakes.getReplicates).toHaveBeenCalledTimes(4));
    stop();
  });

  it("a sessão que caiu abre de novo, uma vez, e a lista vem com ela", async () => {
    const stop = watch();
    await vi.waitFor(() => expect(queryClient.getQueryData(replicatesKey("c1"))).toEqual(info));
    fakes.getReplicates.mockImplementationOnce(lost);

    expect(await refreshReplicates(queryClient, "c1")).toEqual({ sessionReopened: true });

    expect(fakes.getReplicates.mock.calls.map(([id]) => id)).toEqual(["sessao-1", "sessao-1", "sessao-2"]);
    expect(queryClient.getQueryData(replicatesKey("c1"))).toEqual(info);
    stop();
  });

  it("a recusa do banco fica para a tela mostrar", async () => {
    fakes.getReplicates.mockImplementation(() => Promise.resolve({ ok: false as const, error: { status: 422, code: "SQL_EXECUTION_FAILED", title: "sem permissão", detail: null, errors: null, extensions: {} } }));

    await expect(queryClient.fetchQuery(replicatesQuery("c1", queryClient))).rejects.toBeInstanceOf(ApiRequestError);
    expect(fakes.openSession).toHaveBeenCalledTimes(1);
  });
});
