import { describe, expect, it } from "vitest";

import { createPinnedResultsStore, derivePinnedTitle, extractResultTableName, freezeRowsSnapshot, visiblePinnedResults } from "./pinned-results";
import type { RowsState } from "./use-query-runner";

function makeRows(sql: string, values: string[][]): RowsState {
  return {
    status: "rows",
    id: 10,
    resultId: "res-1",
    target: { sql, offset: 0 },
    columns: [
      { name: "id", type: "int4", kind: "number" },
      { name: "name", type: "varchar", kind: "text" },
    ],
    rows: values,
    truncated: new Map([[0, new Set([1])]]),
    hasMore: true,
    totalRows: null,
    elapsedMs: 18,
    pages: 1,
    loadingMore: false,
    cancelling: false,
    cursorClosed: false,
    total: 42,
    counting: false,
  };
}

describe("fixar abas de resultados (no script e no programa)", () => {
  it("extrai o nome da tabela do SQL e numera resultados repetidos como no DBeaver", () => {
    expect(extractResultTableName("select * from public.integrations where id = 1")).toBe("integrations");
    expect(extractResultTableName('SELECT * FROM "vendas"."pedidos"')).toBe("pedidos");
    expect(extractResultTableName("-- comentario from ignorado\nselect * from product2")).toBe("product2");
    expect(extractResultTableName("select 1")).toBeNull();

    const store = createPinnedResultsStore();
    const first = store.pin({ scope: "script", sourceTabId: "tab-1", rows: makeRows("select * from integrations", [["1", "a"]]), sourceScriptTitle: "consulta-1.sql" });
    const second = store.pin({ scope: "script", sourceTabId: "tab-1", rows: makeRows("select * from integrations", [["2", "b"]]), sourceScriptTitle: "consulta-1.sql" });

    expect(first.title).toBe("integrations");
    expect(second.title).toBe("integrations 2");
    expect(derivePinnedTitle(makeRows("select * from integrations", []), store.getAll(), "Resultado")).toBe("integrations 3");
  });

  it("congela um snapshot imutável: alterar ou reexecutar o resultado original não muda o fixado", () => {
    const liveRows = makeRows("select * from integrations", [["1", "antes"]]);
    const frozen = freezeRowsSnapshot(liveRows, 999);

    liveRows.rows[0][1] = "depois";
    liveRows.rows.push(["2", "nova"]);

    expect(frozen.id).toBe(999);
    expect(frozen.resultId).toBeUndefined();
    expect(frozen.hasMore).toBe(false);
    expect(frozen.rows).toEqual([["1", "antes"]]);
  });

  it("fixar no script aparece apenas naquele script; fixar no programa aparece em qualquer script ou conexão", () => {
    const store = createPinnedResultsStore();
    const scriptPin = store.pin({
      scope: "script",
      sourceTabId: "script-A",
      rows: makeRows("select * from integrations", [["1", "a"]]),
      connectionName: "Dev",
      database: "erp",
      sourceScriptTitle: "script-a.sql",
    });
    const appPin = store.pin({
      scope: "app",
      sourceTabId: "script-A",
      rows: makeRows("select * from product2", [["10", "sku"]]),
      connectionName: "Prod",
      database: "catalogo",
      sourceScriptTitle: "script-a.sql",
    });

    // No script A aparecem os dois
    expect(visiblePinnedResults(store.getAll(), "script-A").map((p) => p.id)).toEqual([scriptPin.id, appPin.id]);
    // Ao trocar para o script B (ou outra conexão), o fixado no script some e o fixado no programa permanece!
    expect(visiblePinnedResults(store.getAll(), "script-B").map((p) => p.id)).toEqual([appPin.id]);

    // Fechar o script A remove o fixado no script, mas mantém o fixado no programa
    store.removeForTab("script-A");
    expect(store.getAll().map((p) => p.id)).toEqual([appPin.id]);

    // Alternar de programa para script prende ao script atual
    store.setScope(appPin.id, "script", "script-B");
    expect(visiblePinnedResults(store.getAll(), "script-B").map((p) => p.id)).toEqual([appPin.id]);
    expect(visiblePinnedResults(store.getAll(), "script-C")).toEqual([]);

    // Desafixar remove a aba
    store.unpin(appPin.id);
    expect(store.getAll()).toEqual([]);
  });
});
