import { describe, expect, it } from "vitest";

import { menuFor } from "./navigator-menu";
import { navKey } from "./navigator-model";
import {
  applyCustomOrder,
  computeReorderedIds,
  createNavigatorOrderStore,
  databaseOrderScopeKey,
  isOutOfDefaultOrder,
  schemaOrderScopeKey,
} from "./navigator-order";

describe("ordenação personalizada do navegador (drag and drop + restaurar padrão)", () => {
  it("aplica a ordem personalizada e posiciona novos itens no fim na ordem padrão", () => {
    const items = ["alpha", "beta", "gamma", "delta"];
    expect(applyCustomOrder(items, (x) => x, ["gamma", "alpha"])).toEqual(["gamma", "alpha", "beta", "delta"]);
  });

  it("detecta com exatidão quando um grupo está fora da ordem padrão da API", () => {
    const defaults = ["public", "financeiro", "vendas"];
    expect(isOutOfDefaultOrder(defaults, undefined)).toBe(false);
    expect(isOutOfDefaultOrder(defaults, ["public", "financeiro", "vendas"])).toBe(false);
    expect(isOutOfDefaultOrder(defaults, ["vendas", "public", "financeiro"])).toBe(true);
  });

  it("calcula reordenação antes ou depois do alvo", () => {
    expect(computeReorderedIds(["a", "b", "c"], "c", "a", "before")).toEqual(["c", "a", "b"]);
    expect(computeReorderedIds(["a", "b", "c"], "a", "c", "after")).toEqual(["b", "c", "a"]);
    expect(computeReorderedIds(["a", "b", "c"], "a", "b", "before")).toBeNull();
  });

  it("persiste por usuário, limpa automaticamente quando volta à ordem padrão e suporta resetScope", () => {
    const map = new Map<string, string>();
    const store = createNavigatorOrderStore(() => ({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
    }));

    const dbScope = databaseOrderScopeKey("c1");
    const schemaScope = schemaOrderScopeKey("c1", "erp");

    store.setScope("pedro", dbScope, ["vendas", "erp"], ["erp", "vendas"]);
    store.setScope("pedro", schemaScope, ["s2", "s1"], ["s1", "s2"]);

    expect(store.get("pedro")[dbScope]).toEqual(["vendas", "erp"]);
    expect(store.get("ana")[dbScope]).toBeUndefined();

    // Arrastar de volta para a ordem padrão remove a entrada automaticamente
    store.setScope("pedro", dbScope, ["erp", "vendas"], ["erp", "vendas"]);
    expect(store.get("pedro")[dbScope]).toBeUndefined();

    // Restaurar via menu de contexto limpa o escopo escolhido
    store.resetScope("pedro", schemaScope);
    expect(store.get("pedro")[schemaScope]).toBeUndefined();
  });

  it("exibe 'Voltar à ordenação padrão' no menu de contexto apenas quando o item está fora da ordem padrão", () => {
    const nodes = [
      { key: navKey({ type: "folder", id: "f1" }), kind: "folder" as const, label: "Pasta", depth: 0, hasChildren: true },
      { key: navKey({ type: "connection", connectionId: "c1" }), kind: "connection" as const, label: "Conexão", depth: 0, hasChildren: true },
      { key: navKey({ type: "database", connectionId: "c1", database: "erp" }), kind: "database" as const, label: "erp", depth: 1, hasChildren: true },
      { key: navKey({ type: "schema", connectionId: "c1", database: "erp", schema: "public" }), kind: "schema" as const, label: "public", depth: 2, hasChildren: true },
    ];

    for (const node of nodes) {
      const defaultMenu = menuFor(node, { status: "connected", busy: false, customOrder: false }).flat();
      expect(defaultMenu.some((item) => item.id === "resetOrder"), node.kind).toBe(false);

      const customMenu = menuFor(node, { status: "connected", busy: false, customOrder: true }).flat();
      expect(customMenu.some((item) => item.id === "resetOrder" && item.action.type === "resetOrder"), node.kind).toBe(true);
    }
  });
});
