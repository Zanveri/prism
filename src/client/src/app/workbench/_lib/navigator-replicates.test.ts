import { describe, expect, it } from "vitest";

import { menuFor } from "./navigator-menu";
import { childrenKey, flattenVisible, isFocusable, navKey, parseNavKey, schemaNodes, typeAheadLabels, type NavNode } from "./navigator-model";
import { noticeOf, replicateNodes, replicatesGroupNode, replicatesPathOf, replicateTargetOf } from "./navigator-replicates";
import { loadedLevels, searchTree } from "./navigator-search";
import { isRefreshable, selectionConnectionId } from "./navigator-toolbar";
import { replicatesInfoSchema, type ReplicatesInfo } from "./replicates.schema";

const participant = (database: string) => ({ server: "g_matriz", state: "Active", mode: "P", asTableOwner: false, database, owner: "loja", table: "cliente" });

const infoOf = (over: Partial<Record<keyof ReplicatesInfo, unknown>> = {}): ReplicatesInfo =>
  replicatesInfoSchema.parse({
    configured: true,
    databaseLogged: true, running: true,
    server: "g_matriz",
    replicates: [
      { id: 2, name: "r_pedido", state: "Suspend", databases: ["loja", "filial"] },
      { id: 1, name: "r_cliente", state: "Active", databases: ["loja"] },
      { id: 3, name: "r_estoque", state: null, databases: ["filial"] },
    ].map(({ databases, ...replicate }) => ({ ...replicate, master: false, frequency: { type: "C" }, ats: false, ris: false, fireTriggers: false, fullRow: true, participants: databases.map(participant) })),
    ...over,
  });

const own = { type: "replicates", connectionId: "c1" } as const;
const other = { type: "replicates", connectionId: "c1", database: "filial" } as const;
const rowsOf = (nodes: NavNode[]) => nodes.map(({ kind, label, detail, attention }) => ({ kind, label, ...(detail === undefined ? {} : { detail }), ...(attention === undefined ? {} : { attention }) }));

describe("o grupo Replicates na árvore (RN-REPL-005)", () => {
  it("o caminho do banco da conexão não leva o nome dele, e o dos outros leva (RN-ARVORE-006)", () => {
    expect(parseNavKey(replicatesGroupNode({ connectionId: "c1" }).key)).toEqual(own);
    expect(parseNavKey(replicatesGroupNode({ connectionId: "c1", database: "filial" }).key)).toEqual(other);
    expect(replicatesGroupNode({ connectionId: "c1" })).toMatchObject({ kind: "group", label: "Replicates", hasChildren: true });
  });

  it("mostra só os replicates com um participante no banco, em ordem de nome, com o estado; o que não está ativo chama a atenção", () => {
    expect(rowsOf(replicateNodes(infoOf(), own, "loja"))).toEqual([
      { kind: "replicate", label: "r_cliente", detail: "Ativo" },
      { kind: "replicate", label: "r_pedido", detail: "Suspenso", attention: true },
    ]);
    expect(rowsOf(replicateNodes(infoOf(), other, "filial"))).toEqual([
      { kind: "replicate", label: "r_estoque", detail: "O banco não informou", attention: true },
      { kind: "replicate", label: "r_pedido", detail: "Suspenso", attention: true },
    ]);
  });

  it("com a replicação parada, a primeira linha diz isso; sem replicate no banco, basta a frase de sempre", () => {
    const rows = replicateNodes(infoOf({ running: false }), own, "loja");
    expect(rowsOf(rows).map(({ kind, label }) => [kind, label])).toEqual([["notice", "A replicação está parada neste servidor."], ["replicate", "r_cliente"], ["replicate", "r_pedido"]]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(3);
    expect(rowsOf(replicateNodes(infoOf({ running: null }), own, "loja"))[0]).toMatchObject({ kind: "replicate" });
    expect(rowsOf(replicateNodes(infoOf({ running: false }), own, "vazio"))).toEqual([{ kind: "notice", label: "Nenhum replicate neste banco." }]);
  });

  it("sem nenhum, uma linha diz por quê", () => {
    expect(rowsOf(replicateNodes(infoOf(), own, "vazio"))).toEqual([{ kind: "notice", label: "Nenhum replicate neste banco." }]);
    expect(rowsOf(replicateNodes(infoOf({ configured: false, server: null, replicates: [] }), own, "loja"))).toEqual([{ kind: "notice", label: "Este servidor não usa replicação (Enterprise Replication)." }]);
    // Sem log, o banco não responde se o servidor replica: a frase é a do log.
    expect(noticeOf(infoOf({ configured: false, databaseLogged: false, server: null, replicates: [] }))).toBe("Este banco não tem log, e o Informix só mostra os replicates a partir de um banco com log.");
  });

  it("aberto, o grupo conta os replicates, e a linha de aviso não conta", () => {
    const group = replicatesGroupNode(own);
    const flat = (children: NavNode[]) => flattenVisible([group], new Set([group.key]), new Map([[childrenKey(group), { status: "loaded", children }]]));

    expect(flat(replicateNodes(infoOf(), own, "loja"))[0]).toMatchObject({ detail: "2" });
    const empty = flat(replicateNodes(infoOf(), own, "vazio"));
    expect(empty[0]).toMatchObject({ detail: "0" });
    // O teclado chega à linha de aviso, para o leitor de tela dizê-la, mas ela não é um item que se procure digitando.
    expect([isFocusable(empty[1]), typeAheadLabels(empty)[1]]).toEqual([true, ""]);
  });
});

describe("as ações da linha do replicate (RN-REPL-005)", () => {
  const [replicate] = replicateNodes(infoOf(), other, "filial") as [NavNode];
  const [notice] = replicateNodes(infoOf(), other, "vazio") as [NavNode];

  it("a linha sabe a conexão, o banco e o nome", () => {
    expect(replicateTargetOf(replicate)).toEqual({ connectionId: "c1", database: "filial", name: "r_estoque" });
    expect(replicatesPathOf(replicate)).toEqual(other);
    expect(replicatesPathOf(replicatesGroupNode(own))).toEqual(own);
    expect([selectionConnectionId(replicate), selectionConnectionId(notice)]).toEqual(["c1", "c1"]);
    expect([replicateTargetOf(notice), replicatesPathOf(notice)]).toEqual([null, null]);
    expect(replicatesPathOf({ key: navKey({ type: "objects", connectionId: "c1", schema: "s", objects: "tables" }), kind: "group", label: "Tabelas", depth: 0, hasChildren: true })).toBeNull();
  });

  it("o menu só vê: detalhes, atualizar e copiar o nome", () => {
    const groups = menuFor(replicate, { status: "disconnected", busy: false });

    expect(groups.flat().map((entry) => [entry.label, entry.action])).toEqual([
      ["Ver detalhes", { type: "openReplicate" }],
      ["Atualizar", { type: "refresh" }],
      ["Copiar nome", { type: "copy", text: "r_estoque" }],
    ]);
    expect(menuFor(notice, { status: "disconnected", busy: false })).toEqual([]);
    expect([isRefreshable(replicate, false), isRefreshable(replicatesGroupNode(own), false), isRefreshable(notice, false)]).toEqual([true, true, false]);
  });
});

describe("a busca do navegador (RN-BUSCA-001)", () => {
  it("acha o replicate já carregado, dentro do grupo e do banco dele, e não acha a linha de aviso", () => {
    const database: NavNode = { key: navKey({ type: "database", connectionId: "c1" }), kind: "database", label: "loja", depth: 0, hasChildren: true };
    const cached = [{ key: ["tree", "c1", "schemas"], nodes: schemaNodes("c1", [{ name: "loja_dona", isSystem: false }]) }];
    const search = (info: ReplicatesInfo, text: string) => searchTree([database], loadedLevels(new Map(), cached, [{ connectionId: "c1", databaseName: "loja", info }]), text).rows.map(({ label, detail }) => [label, detail]);

    expect(search(infoOf(), "r_ped")).toEqual([
      ["loja", undefined],
      ["Replicates", "1 de 2"],
      ["r_pedido", "Suspenso"],
    ]);
    expect(search(infoOf({ replicates: [] }), "nenhum")).toEqual([]);
  });
});
