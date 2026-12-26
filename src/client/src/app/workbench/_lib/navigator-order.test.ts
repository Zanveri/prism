import { describe, expect, it } from "vitest";

import { menuFor } from "./navigator-menu";
import { navKey, type NavNode } from "./navigator-model";
import {
  applyCustomOrder,
  computeInsertedOrderIds,
  computeReorderedIds,
  connectionOrderScopeKey,
  createNavigatorOrderStore,
  databaseOrderScopeKey,
  folderOrderScopeKey,
  isFolderSelfOrDescendant,
  isOutOfDefaultOrder,
  resolveNavigatorDrop,
  resolveNavigatorRootDrop,
  schemaOrderScopeKey,
  type DraggedNavItem,
} from "./navigator-order";

const folderNode = (id: string, depth = 0): NavNode => ({ key: navKey({ type: "folder", id }), kind: "folder", label: id, depth, hasChildren: true });
const connectionNode = (id: string, depth = 0): NavNode => ({ key: navKey({ type: "connection", connectionId: id }), kind: "connection", label: id, depth, hasChildren: true });
const databaseNode = (connectionId: string, database: string): NavNode => ({ key: navKey({ type: "database", connectionId, database }), kind: "database", label: database, depth: 1, hasChildren: true });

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

  it("insere um item movido antes ou depois do alvo na pasta destino", () => {
    expect(computeInsertedOrderIds(["a", "b"], "novo", "a", "before")).toEqual(["novo", "a", "b"]);
    expect(computeInsertedOrderIds(["a", "b"], "novo", "a", "after")).toEqual(["a", "novo", "b"]);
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
      folderNode("f1"),
      connectionNode("c1"),
      databaseNode("c1", "erp"),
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

describe("resolução de drop no navegador (mover conexões e pastas entre pastas, raiz e reordenação)", () => {
  const folderParents = new Map<string, string | null>([
    ["hml", null],
    ["prd", null],
    ["sub-hml", "hml"],
    ["neta", "sub-hml"],
  ]);
  const connectionFolders = new Map<string, string | null>([
    ["c-hml-1", "hml"],
    ["c-hml-2", "hml"],
    ["c-prd-1", "prd"],
    ["c-root", null],
  ]);

  const draggedConnection = (id: string, folderId: string | null): DraggedNavItem => ({
    kind: "connection",
    scopeKey: connectionOrderScopeKey(folderId),
    itemId: id,
    key: navKey({ type: "connection", connectionId: id }),
    parentFolderId: folderId,
  });

  const draggedFolder = (id: string, parentId: string | null): DraggedNavItem => ({
    kind: "folder",
    scopeKey: folderOrderScopeKey(parentId),
    itemId: id,
    key: navKey({ type: "folder", id }),
    parentFolderId: parentId,
  });

  it("permite soltar uma conexão dentro de outra pasta (mesmo fechada) e bloqueia soltar na pasta onde ela já está", () => {
    const plan = resolveNavigatorDrop(draggedConnection("c-hml-1", "hml"), folderNode("prd"), 0.5, folderParents, connectionFolders);
    expect(plan).toEqual({ type: "moveConnection", connectionId: "c-hml-1", targetFolderId: "prd", indicator: "inside" });

    const sameFolder = resolveNavigatorDrop(draggedConnection("c-hml-1", "hml"), folderNode("hml"), 0.5, folderParents, connectionFolders);
    expect(sameFolder).toBeNull();
  });

  it("permite soltar uma conexão sobre outra conexão na mesma pasta (reordenar) ou em outra pasta (mover já na posição)", () => {
    const reorder = resolveNavigatorDrop(draggedConnection("c-hml-1", "hml"), connectionNode("c-hml-2", 1), 0.8, folderParents, connectionFolders);
    expect(reorder).toEqual({
      type: "reorder",
      scopeKey: connectionOrderScopeKey("hml"),
      draggedId: "c-hml-1",
      targetId: "c-hml-2",
      position: "after",
      indicator: "after",
    });

    const crossFolder = resolveNavigatorDrop(draggedConnection("c-hml-1", "hml"), connectionNode("c-prd-1", 1), 0.2, folderParents, connectionFolders);
    expect(crossFolder).toEqual({
      type: "moveConnection",
      connectionId: "c-hml-1",
      targetFolderId: "prd",
      orderTarget: { targetId: "c-prd-1", position: "before" },
      indicator: "before",
    });

    const toRootViaConnection = resolveNavigatorDrop(draggedConnection("c-hml-1", "hml"), connectionNode("c-root", 0), 0.7, folderParents, connectionFolders);
    expect(toRootViaConnection).toEqual({
      type: "moveConnection",
      connectionId: "c-hml-1",
      targetFolderId: null,
      orderTarget: { targetId: "c-root", position: "after" },
      indicator: "after",
    });
  });

  it("permite mover uma pasta para dentro de outra (meio), reordenar entre irmãs (topo/base) e bloqueia ciclos", () => {
    expect(isFolderSelfOrDescendant("hml", "neta", folderParents)).toBe(true);
    expect(isFolderSelfOrDescendant("hml", "prd", folderParents)).toBe(false);

    // Meio da linha -> move para dentro da pasta
    expect(resolveNavigatorDrop(draggedFolder("hml", null), folderNode("prd"), 0.5, folderParents, connectionFolders)).toEqual({
      type: "moveFolder",
      folderId: "hml",
      targetParentId: "prd",
      indicator: "inside",
    });

    // Topo/base de pasta irmã -> reordena
    expect(resolveNavigatorDrop(draggedFolder("hml", null), folderNode("prd"), 0.1, folderParents, connectionFolders)).toEqual({
      type: "reorder",
      scopeKey: folderOrderScopeKey(null),
      draggedId: "hml",
      targetId: "prd",
      position: "before",
      indicator: "before",
    });

    // Soltar subpasta ao lado de pasta da raiz -> move para a raiz com ordem relativa
    expect(resolveNavigatorDrop(draggedFolder("sub-hml", "hml"), folderNode("prd"), 0.9, folderParents, connectionFolders)).toEqual({
      type: "moveFolder",
      folderId: "sub-hml",
      targetParentId: null,
      orderTarget: { targetId: "prd", position: "after" },
      indicator: "after",
    });

    // Bloqueia ciclo: soltar pai dentro de filha ou neta
    expect(resolveNavigatorDrop(draggedFolder("hml", null), folderNode("sub-hml", 1), 0.5, folderParents, connectionFolders)).toBeNull();
    expect(resolveNavigatorDrop(draggedFolder("hml", null), folderNode("neta", 2), 0.5, folderParents, connectionFolders)).toBeNull();
  });

  it("permite soltar conexão ou subpasta no espaço vazio da árvore para mover para a raiz", () => {
    expect(resolveNavigatorRootDrop(draggedConnection("c-hml-1", "hml"))).toEqual({
      type: "moveConnection",
      connectionId: "c-hml-1",
      targetFolderId: null,
      indicator: "inside",
    });
    expect(resolveNavigatorRootDrop(draggedConnection("c-root", null))).toBeNull();

    expect(resolveNavigatorRootDrop(draggedFolder("sub-hml", "hml"))).toEqual({
      type: "moveFolder",
      folderId: "sub-hml",
      targetParentId: null,
      indicator: "inside",
    });
    expect(resolveNavigatorRootDrop(draggedFolder("hml", null))).toBeNull();
  });

  it("mantém a reordenação de bancos apenas dentro da mesma conexão", () => {
    const draggedDb: DraggedNavItem = {
      kind: "database",
      scopeKey: databaseOrderScopeKey("c-hml-1"),
      itemId: "db_a",
      key: navKey({ type: "database", connectionId: "c-hml-1", database: "db_a" }),
      parentFolderId: null,
    };

    expect(resolveNavigatorDrop(draggedDb, databaseNode("c-hml-1", "db_b"), 0.8, folderParents, connectionFolders)).toEqual({
      type: "reorder",
      scopeKey: databaseOrderScopeKey("c-hml-1"),
      draggedId: "db_a",
      targetId: "db_b",
      position: "after",
      indicator: "after",
    });

    expect(resolveNavigatorDrop(draggedDb, databaseNode("c-prd-1", "db_b"), 0.8, folderParents, connectionFolders)).toBeNull();
  });
});
