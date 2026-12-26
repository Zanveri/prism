import { PostgreSQL } from "@codemirror/lang-sql";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { ObjectNames } from "./database-sessions.schema";
import { objectNamesKey } from "./database-sessions.service";
import { evictSharedCatalogForConnection, getSharedLinkCatalog, getSharedSchemaCompletion } from "./sql-catalog-cache";
import { completionNamespace } from "./sql-completion";

const sampleNames: ObjectNames = {
  schemas: [{ name: "public", isSystem: false, tables: ["clientes", "pedidos"], views: ["v_resumo"] }],
  truncated: false,
};

describe("sql-catalog-cache: catálogo compartilhado entre abas e limpo ao desconectar", () => {
  it("reaproveita a mesma instância de LinkCatalog e CompletionSource entre abas do mesmo banco", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(objectNamesKey("c1"), sampleNames);

    const firstLink = getSharedLinkCatalog(queryClient, "c1", undefined, [], sampleNames);
    const secondLink = getSharedLinkCatalog(queryClient, "c1", undefined, [], sampleNames);
    expect(secondLink).toBe(firstLink);

    const firstPlain = getSharedSchemaCompletion(queryClient, "c1", undefined, PostgreSQL, 1, [], sampleNames, false, (q) => completionNamespace([], 1, sampleNames, q));
    const secondPlain = getSharedSchemaCompletion(queryClient, "c1", undefined, PostgreSQL, 1, [], sampleNames, false, (q) => completionNamespace([], 1, sampleNames, q));
    expect(secondPlain).toBe(firstPlain);
  });

  it("descarta o catálogo compilado assim que `['tree', connectionId]` sai do cache (Desconectar)", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(objectNamesKey("c1"), sampleNames);
    queryClient.setQueryData(objectNamesKey("c2"), sampleNames);

    const beforeC1 = getSharedLinkCatalog(queryClient, "c1", undefined, [], sampleNames);
    const beforeC2 = getSharedLinkCatalog(queryClient, "c2", undefined, [], sampleNames);
    const sourceBeforeC1 = getSharedSchemaCompletion(queryClient, "c1", undefined, PostgreSQL, 1, [], sampleNames, false, (q) => completionNamespace([], 1, sampleNames, q));

    queryClient.removeQueries({ queryKey: ["tree", "c1"] });

    // `c1` foi descartado e reconstruído; `c2` não foi tocado.
    const afterC1 = getSharedLinkCatalog(queryClient, "c1", undefined, [], sampleNames);
    const afterC2 = getSharedLinkCatalog(queryClient, "c2", undefined, [], sampleNames);
    const sourceAfterC1 = getSharedSchemaCompletion(queryClient, "c1", undefined, PostgreSQL, 1, [], sampleNames, false, (q) => completionNamespace([], 1, sampleNames, q));

    expect(afterC1).not.toBe(beforeC1);
    expect(sourceAfterC1).not.toBe(sourceBeforeC1);
    expect(afterC2).toBe(beforeC2);
  });

  it("evictSharedCatalogForConnection descarta apenas a conexão pedida", () => {
    const queryClient = new QueryClient();
    const beforeC1 = getSharedLinkCatalog(queryClient, "c1", undefined, [], sampleNames);
    const beforeC2 = getSharedLinkCatalog(queryClient, "c2", undefined, [], sampleNames);

    evictSharedCatalogForConnection(queryClient, "c1");

    expect(getSharedLinkCatalog(queryClient, "c1", undefined, [], sampleNames)).not.toBe(beforeC1);
    expect(getSharedLinkCatalog(queryClient, "c2", undefined, [], sampleNames)).toBe(beforeC2);
  });
});
