import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { databaseSessionKey, treeKey } from "./database-sessions.service";
import { navKey, type NavPath } from "./navigator-model";
import { replicatesKey, structureKey } from "./table-structure.service";
import { connectedConnectionIds, connectionOwnedFamilies, forgetMissingConnections, isConnected, isDatabaseTab, isRoutineTab, isSameRoutine, isSchemaTab, isTableTab, nextActiveTab, ownedByMissingConnection, pruneWorkbench, purgeDisconnectedCaches, type QueryTab, type RoutineTarget } from "./workbench-model";

function tab(id: string, connectionId: string): QueryTab {
  return { id, title: `consulta-${id}.sql`, connectionId, sessionId: `sessao-${id}`, sql: `select '${id}'` };
}

const key = (path: NavPath) => navKey(path);

describe("pruneWorkbench (conexão que some)", () => {
  const tabs = [tab("a", "c1"), tab("b", "c2"), tab("c", "c2"), tab("d", "c1")];
  const expanded = new Set([
    key({ type: "connection", connectionId: "c1" }),
    key({ type: "database", connectionId: "c1" }),
    key({ type: "connection", connectionId: "c2" }),
    key({ type: "schema", connectionId: "c2", schema: "public" }),
    key({ type: "table", connectionId: "c2", schema: "public", table: "t" }),
  ]);

  it("com todas as conexões na lista, não há o que podar", () => {
    expect(pruneWorkbench({ tabs, activeTabId: "b", expanded }, new Set(["c1", "c2"]))).toBeNull();
  });

  it("com a lista ainda sem chegar (nula), não poda nada: lista vazia seria outra coisa", () => {
    expect(pruneWorkbench({ tabs, activeTabId: "b", expanded }, null)).toBeNull();
  });

  it("tira as abas da conexão que sumiu e deixa as outras como estavam, texto incluído", () => {
    const pruned = pruneWorkbench({ tabs, activeTabId: "a", expanded }, new Set(["c1"]));

    expect(pruned?.tabs.map((remaining) => remaining.id)).toEqual(["a", "d"]);
    expect(pruned?.tabs[0]).toBe(tabs[0]);
    expect(pruned?.activeTabId).toBe("a");
  });

  it("a aba ativa que sumiu passa para a vizinha da direita entre as que ficam", () => {
    expect(pruneWorkbench({ tabs, activeTabId: "b", expanded }, new Set(["c1"]))?.activeTabId).toBe("d");
  });

  it("sem vizinha à direita, passa para a da esquerda", () => {
    expect(pruneWorkbench({ tabs: [tab("a", "c1"), tab("b", "c2")], activeTabId: "b", expanded: new Set() }, new Set(["c1"]))?.activeTabId).toBe("a");
  });

  it("sem nenhuma aba que reste, nenhuma fica ativa", () => {
    const pruned = pruneWorkbench({ tabs: [tab("a", "c1")], activeTabId: "a", expanded: new Set() }, new Set(["c9"]));

    expect(pruned?.tabs).toEqual([]);
    expect(pruned?.activeTabId).toBeNull();
  });

  it("os nós abertos da conexão que sumiu saem, e os das outras ficam", () => {
    const pruned = pruneWorkbench({ tabs, activeTabId: "a", expanded }, new Set(["c1"]));

    expect([...(pruned?.expanded ?? [])]).toEqual([key({ type: "connection", connectionId: "c1" }), key({ type: "database", connectionId: "c1" })]);
  });

  it("só nós abertos de uma conexão que sumiu, sem aba nenhuma: ainda há o que podar", () => {
    const pruned = pruneWorkbench({ tabs: [], activeTabId: null, expanded }, new Set(["c1"]));

    expect(pruned?.expanded.size).toBe(2);
    expect(pruned?.tabs).toEqual([]);
  });
});

describe("nextActiveTab (fechar aba)", () => {
  const tabs = [tab("a", "c1"), tab("b", "c1"), tab("c", "c1")];

  it("fechou uma que não era a ativa: a ativa continua", () => {
    expect(nextActiveTab(tabs, "a", [tabs[0], tabs[2]])).toBe("a");
  });

  it("fechou a ativa do meio: vai para a da direita", () => {
    expect(nextActiveTab(tabs, "b", [tabs[0], tabs[2]])).toBe("c");
  });

  it("fechou a última ativa: vai para a da esquerda", () => {
    expect(nextActiveTab(tabs, "c", [tabs[0], tabs[1]])).toBe("b");
  });
});

describe("ownedByMissingConnection (cache da árvore)", () => {
  const existing = new Set(["c1"]);

  it("a sessão e os níveis de uma conexão que não está na lista são dela", () => {
    expect(ownedByMissingConnection(["database-session", "c9"], existing)).toBe(true);
    expect(ownedByMissingConnection(["tree", "c9", "schemas"], existing)).toBe(true);
  });

  it("os de uma conexão que continua na lista não são", () => {
    expect(ownedByMissingConnection(["database-session", "c1"], existing)).toBe(false);
    expect(ownedByMissingConnection(["tree", "c1", "schema", "public", "objects", "tables"], existing)).toBe(false);
  });
});

describe("forgetMissingConnections (o cache de uma conexão que some da lista)", () => {
  /** Uma consulta de cada família de dado de conexão, com as chaves de verdade (se a forma de uma mudar, o teste enxerga). */
  const familiesOf = (connectionId: string) => [
    databaseSessionKey(connectionId),
    treeKey({ type: "database", connectionId }),
    treeKey({ type: "tableLevel", connectionId, schema: "public", table: "clientes", level: "columns" }),
    structureKey(connectionId, "public", "clientes", "columns"),
    structureKey(connectionId, "public", "clientes", "foreignKeys"),
  ];

  function cacheWith(keys: (readonly unknown[])[]) {
    const queryClient = new QueryClient();
    for (const queryKey of keys) queryClient.setQueryData(queryKey, { dado: "de banco" });
    return queryClient;
  }

  const keysIn = (queryClient: QueryClient) => queryClient.getQueryCache().getAll().map((query) => JSON.stringify(query.queryKey)).sort();

  it("a sessão da árvore, os níveis dela e a estrutura das tabelas (as vistas da aba) de uma conexão excluída saem do cache, e as das que ficam não", () => {
    const queryClient = cacheWith([...familiesOf("excluida"), ...familiesOf("fica")]);

    forgetMissingConnections(queryClient, new Set(["fica"]));

    expect(keysIn(queryClient)).toEqual(familiesOf("fica").map((queryKey) => JSON.stringify(queryKey)).sort());
  });

  it("o id da conexão está na posição 1 da chave das três famílias: é o que o esquecer procura", () => {
    for (const queryKey of familiesOf("c7")) expect(queryKey[1]).toBe("c7");
  });

  it("o que não é de uma conexão (as listas do cofre, a sessão do usuário, os drivers) não é tocado", () => {
    const others = [["connections"], ["folders"], ["session"], ["drivers"]];
    const queryClient = cacheWith([...others, ...familiesOf("excluida")]);

    forgetMissingConnections(queryClient, new Set());

    expect(keysIn(queryClient)).toEqual(others.map((queryKey) => JSON.stringify(queryKey)).sort());
  });

  it("sem conexão nenhuma na lista, todas saem; com todas na lista, nada sai", () => {
    const keys = [...familiesOf("a"), ...familiesOf("b")];
    const all = cacheWith(keys);
    const none = cacheWith(keys);

    forgetMissingConnections(all, new Set(["a", "b"]));
    forgetMissingConnections(none, new Set());

    expect(all.getQueryCache().getAll()).toHaveLength(keys.length);
    expect(none.getQueryCache().getAll()).toHaveLength(0);
  });
});

describe("isConnected (a definição única de conexão conectada)", () => {
  const open = tab("a", "c1");
  const closed: QueryTab = { ...tab("b", "c2"), sessionId: null };

  it("com a sessão da árvore aberta, está conectada, com ou sem aba", () => {
    expect(isConnected("c1", [], true)).toBe(true);
    expect(isConnected("c2", [closed], true)).toBe(true);
  });

  it("com a árvore fechada e uma aba com sessão, está conectada: há o que desconectar", () => {
    expect(isConnected("c1", [open, closed], false)).toBe(true);
  });

  it("aba sem sessão, ou aba com sessão de outra conexão, não conecta", () => {
    expect(isConnected("c2", [open, closed], false)).toBe(false);
    expect(isConnected("c3", [open], false)).toBe(false);
  });
});

describe("connectedConnectionIds: as conexões conectadas, para a lista da troca da conexão (RN-ARVORE-008) e o script genérico (RN-SCRIPT-005)", () => {
  it("é a mesma definição de isConnected, na ordem recebida: a sessão da árvore, ou a de uma aba", () => {
    const tabs = [tab("a", "c3"), { ...tab("b", "c2"), sessionId: null }];

    expect(connectedConnectionIds(["c1", "c2", "c3", "c4"], tabs, (connectionId) => connectionId === "c4" || connectionId === "c1", new Set())).toEqual(["c1", "c3", "c4"]);
    expect(connectedConnectionIds(["c2"], tabs, () => false, new Set())).toEqual([]);
  });

  it("a que a verificação achou sem sessão na API (“Sem sessão aberta”) não conta, nem com a sessão da árvore em cache nem com a da aba (RN-NAV-013)", () => {
    const tabs = [tab("a", "c3")];

    expect(connectedConnectionIds(["c1", "c3", "c4"], tabs, (connectionId) => connectionId === "c1" || connectionId === "c4", new Set(["c1", "c3"]))).toEqual(["c4"]);
    // A que não está conectada continua de fora, com ou sem a resposta.
    expect(connectedConnectionIds(["c2"], tabs, () => false, new Set(["c2"]))).toEqual([]);
  });
});

describe("isTableTab, isSchemaTab e isDatabaseTab", () => {
  const queryTab = tab("q1", "c1");
  const tableTab: QueryTab = { ...tab("t1", "c1"), table: { schema: "public", name: "pedido", view: "data" } };
  const schemaTab: QueryTab = { ...tab("s1", "c1"), schemaTarget: { schema: "public", view: "diagram" } };
  const databaseTab: QueryTab = { ...tab("d1", "c1"), databaseTarget: { name: "mes", view: "diagram" } };

  it("distingue aba de consulta, tabela, esquema e banco sem sobreposição", () => {
    expect([isTableTab(queryTab), isSchemaTab(queryTab), isDatabaseTab(queryTab)]).toEqual([false, false, false]);
    expect([isTableTab(tableTab), isSchemaTab(tableTab), isDatabaseTab(tableTab)]).toEqual([true, false, false]);
    expect([isTableTab(schemaTab), isSchemaTab(schemaTab), isDatabaseTab(schemaTab)]).toEqual([false, true, false]);
    expect([isTableTab(databaseTab), isSchemaTab(databaseTab), isDatabaseTab(databaseTab)]).toEqual([false, false, true]);
  });

  it("a aba de uma rotina é só dela (RN-ROTINA-005)", () => {
    const routineTab: QueryTab = { ...tab("r1", "c1"), routineTarget: { schema: "loja", name: "calcula", kind: "function", identifier: "16402", signature: "(integer)" } };

    expect([isRoutineTab(routineTab), isTableTab(routineTab), isSchemaTab(routineTab), isDatabaseTab(routineTab)]).toEqual([true, false, false, false]);
    expect([queryTab, tableTab, schemaTab, databaseTab].some(isRoutineTab)).toBe(false);
    expect(isRoutineTab({ ...routineTab, connectionId: null })).toBe(false);
  });
});

describe("isSameRoutine: a aba que já mostra a rotina (RN-ROTINA-005)", () => {
  const routine: RoutineTarget = { schema: "loja", name: "calcula", kind: "function", identifier: "16402", signature: "(integer)" };

  it("vale o esquema, o nome e o tipo: uma procedure e uma função podem ter o mesmo nome", () => {
    expect(isSameRoutine(routine, { ...routine })).toBe(true);
    for (const other of [{ schema: "rh" }, { name: "Calcula" }, { kind: "procedure" as const }]) expect(isSameRoutine(routine, { ...routine, ...other })).toBe(false);
  });

  it("entre sobrecargas vale a assinatura, e a rotina recriada, com outro identificador, continua a mesma", () => {
    expect(isSameRoutine(routine, { ...routine, identifier: "16999" })).toBe(true);
    expect(isSameRoutine(routine, { ...routine, identifier: "16403", signature: "(text)" })).toBe(false);
  });

  it("sem a assinatura dos dois lados, vale o identificador", () => {
    expect(isSameRoutine({ ...routine, signature: null }, { ...routine, signature: null })).toBe(true);
    expect(isSameRoutine({ ...routine, signature: null }, { ...routine, signature: null, identifier: "16403" })).toBe(false);
    expect(isSameRoutine({ ...routine, identifier: null, signature: null }, { ...routine, identifier: null, signature: null })).toBe(true);
  });
});

describe("purgeDisconnectedCaches e famílias de plugins ligadas à conexão", () => {
  it("connectionOwnedFamilies inclui as famílias de plugins ligadas à conexão", () => {
    expect(connectionOwnedFamilies).toContain("plugin-table-enrichment");
    expect(connectionOwnedFamilies).toContain("internal-table-description");
    expect(connectionOwnedFamilies).toContain("plugin-boolean-detection");
  });

  it("remove sessão, árvore e consultas inativas de estrutura/plugins ao desconectar sem derrubar vistas abertas observando", () => {
    const queryClient = new QueryClient();
    const activeStructureKey = structureKey("c1", "public", "aberta", "columns");
    const inactiveStructureKey = structureKey("c1", "public", "fechada", "columns");
    const inactivePluginKey = ["plugin-boolean-detection", "c1", 1, "public.fechada", "id:int:number", ""];
    const inactiveEnrichKey = ["plugin-table-enrichment", "c1", "public", "fechada"];
    const inactiveInternalDescKey = ["internal-table-description", "c1", "fechada"];
    const otherConnKey = structureKey("c2", "public", "outra", "columns");

    queryClient.setQueryData(databaseSessionKey("c1"), { id: "s1", database: "mes" });
    queryClient.setQueryData(treeKey({ type: "database", connectionId: "c1" }), []);
    queryClient.setQueryData(activeStructureKey, [{ name: "id" }]);
    queryClient.setQueryData(inactiveStructureKey, [{ name: "id" }]);
    queryClient.setQueryData(inactivePluginKey, ["ativo"]);
    queryClient.setQueryData(inactiveEnrichKey, { tableDescription: null, extraColumns: [], columnValues: {} });
    queryClient.setQueryData(inactiveInternalDescKey, "desc");
    queryClient.setQueryData(otherConnKey, [{ name: "id" }]);

    const observer = new QueryObserver(queryClient, { queryKey: activeStructureKey, enabled: false });
    const stop = observer.subscribe(() => {});

    purgeDisconnectedCaches(queryClient, "c1");
    stop();

    expect(queryClient.getQueryData(databaseSessionKey("c1"))).toBeUndefined();
    expect(queryClient.getQueryData(treeKey({ type: "database", connectionId: "c1" }))).toBeUndefined();
    expect(queryClient.getQueryData(activeStructureKey)).toEqual([{ name: "id" }]);
    expect(queryClient.getQueryData(inactiveStructureKey)).toBeUndefined();
    expect(queryClient.getQueryData(inactivePluginKey)).toBeUndefined();
    expect(queryClient.getQueryData(inactiveEnrichKey)).toBeUndefined();
    expect(queryClient.getQueryData(inactiveInternalDescKey)).toBeUndefined();
    expect(queryClient.getQueryData(otherConnKey)).toEqual([{ name: "id" }]);
  });

  it("os replicates voltam ao começo, mesmo com o grupo da árvore ainda os observando, e nada é buscado antes de conectar de novo (RN-REPL-006)", () => {
    const queryClient = new QueryClient();
    const queryFn = vi.fn(() => Promise.resolve("novo"));
    queryClient.setQueryData(replicatesKey("c1"), "velho");
    queryClient.setQueryData(replicatesKey("c1", "filial"), "velho");
    queryClient.setQueryData(replicatesKey("c2"), "de outra conexão");
    const observed = { queryKey: replicatesKey("c1"), queryFn, staleTime: Infinity };
    const observer = new QueryObserver(queryClient, observed);
    const stop = observer.subscribe(() => {});

    purgeDisconnectedCaches(queryClient, "c1");
    observer.setOptions(observed);

    expect([replicatesKey("c1"), replicatesKey("c1", "filial"), replicatesKey("c2")].map((queryKey) => queryClient.getQueryData(queryKey))).toEqual([undefined, undefined, "de outra conexão"]);
    expect(queryFn).not.toHaveBeenCalled();
    stop();

    // Reaberto o grupo com a conexão de pé, a lista vem de novo.
    const again = new QueryObserver(queryClient, observed).subscribe(() => {});
    expect(queryFn).toHaveBeenCalledTimes(1);
    again();
  });
});
