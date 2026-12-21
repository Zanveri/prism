import { describe, expect, it } from "vitest";

import { newVerification, unprotected, type Connection, type Folder } from "@/app/connections/_lib/connections.schema";

import { buildQuickOpenGroups, createRecentTablesStore, newGenericScriptShortcut, quickOpenShortcut } from "./quick-open";
import type { ScriptSummary } from "./scripts.schema";
import type { QueryTab } from "./workbench-model";

const now = "2026-12-01T10:00:00Z";

function connection(id: string, name: string, over: Partial<Connection> = {}): Connection {
  return {
    id,
    folderID: null,
    name,
    engine: 3,
    host: "ifx.local",
    port: 9089,
    database: "cut_scada",
    userName: "informix",
    hasPassword: true,
    environmentName: "DEV",
    environmentColor: "#7db2ff",
    confirmCommands: null,
    readOnly: false,
    ...newVerification,
    protections: unprotected,
    createdAt: now,
    updatedAt: now,
    ...over,
  };
}

function key(over: Partial<Parameters<typeof quickOpenShortcut>[0]> = {}) {
  return { key: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, defaultPrevented: false, isComposing: false, ...over };
}

describe("quick-open: atalhos Ctrl+R e Ctrl+N", () => {
  const active = { onScreen: true, modalOpen: false, locked: false };

  it("Ctrl+R / Cmd+R abre o acesso rápido; com Shift, Alt ou modal aberto, não", () => {
    expect(quickOpenShortcut(key({ key: "r", ctrlKey: true }), active)).toBe(true);
    expect(quickOpenShortcut(key({ key: "R", metaKey: true }), active)).toBe(true);
    expect(quickOpenShortcut(key({ key: "r", ctrlKey: true, shiftKey: true }), active)).toBe(false);
    expect(quickOpenShortcut(key({ key: "r", ctrlKey: true }), { ...active, modalOpen: true })).toBe(false);
    expect(quickOpenShortcut(key({ key: "r", ctrlKey: true }), { ...active, locked: true })).toBe(false);
  });

  it("Ctrl+N / Cmd+N abre novo script genérico; fora da área de trabalho ou com diálogo aberto, não", () => {
    expect(newGenericScriptShortcut(key({ key: "n", ctrlKey: true }), active)).toBe(true);
    expect(newGenericScriptShortcut(key({ key: "N", metaKey: true }), active)).toBe(true);
    expect(newGenericScriptShortcut(key({ key: "n", ctrlKey: true, shiftKey: true }), active)).toBe(false);
    expect(newGenericScriptShortcut(key({ key: "n", ctrlKey: true }), { ...active, onScreen: false })).toBe(false);
  });
});

describe("recentTablesStore: persistência e deduplicação de tabelas recentes", () => {
  it("mantém a última abertura no topo sem duplicar e persiste no storage", () => {
    const bag = new Map<string, string>();
    const storage = { getItem: (k: string) => bag.get(k) ?? null, setItem: (k: string, v: string) => void bag.set(k, v) };
    const store = createRecentTablesStore(() => storage);

    store.record("pedro", { connectionId: "c1", database: "cut_scada", schema: "informix", name: "production_plans" }, 100);
    store.record("pedro", { connectionId: "c1", database: "cut_scada", schema: "informix", name: "orders_flows" }, 200);
    store.record("pedro", { connectionId: "c1", database: "cut_scada", schema: "informix", name: "production_plans" }, 300);

    expect(store.get("pedro").map((item) => item.name)).toEqual(["production_plans", "orders_flows"]);
    // Nova instância relê o que foi gravado.
    expect(createRecentTablesStore(() => storage).get("pedro").map((item) => item.name)).toEqual(["production_plans", "orders_flows"]);
  });
});

describe("buildQuickOpenGroups: busca e agrupamento de scripts, tabelas, abas e conexões", () => {
  const c1 = connection("c1", "Nominal", { folderID: "f1" });
  const c2 = connection("c2", "Docker", { engine: 1, database: "testes" });
  const folders: Folder[] = [{ id: "f1", parentID: null, name: "Verona", environmentName: null, environmentColor: null, color: null, confirmCommands: null, readOnly: false, protections: unprotected, createdAt: now, updatedAt: now }];
  const scripts: ScriptSummary[] = [
    { id: "s1", name: "relatorio_antigo.sql", connectionID: "c1", database: "cut_scada", folderID: null, icon: null, color: null, updatedAt: "2026-11-01T10:00:00Z" },
    { id: "s2", name: "consulta_recente.sql", connectionID: null, database: null, folderID: null, icon: null, color: null, updatedAt: "2026-12-01T10:00:00Z" },
  ];
  const tabs: QueryTab[] = [
    { id: "t1", title: "consulta-1.sql", connectionId: "c1", sessionId: null, sql: "" },
    { id: "t2", title: "pallets", connectionId: "c1", sessionId: null, sql: "", table: { schema: "informix", name: "pallets", view: "data" } },
  ];

  it("ordena scripts pelo mais recente, inclui tabelas recentes e filtra por múltiplos termos sem acento", () => {
    const all = buildQuickOpenGroups({
      query: "",
      tabs,
      activeTabId: "t1",
      scripts,
      recentTables: [{ connectionId: "c1", database: "cut_scada", schema: "informix", name: "production_plans", openedAt: 500 }],
      connections: [c2, c1],
      folders,
      connectedIds: new Set(["c1"]),
      actionTerms: "Novo script genérico Ctrl+N",
    });

    expect(all.map((group) => group.key)).toEqual(["recentScripts", "recentTables", "openTabs", "connections", "actions"]);
    expect(all[0].items.map((item) => (item.kind === "script" ? item.script.name : ""))).toEqual(["consulta_recente.sql", "relatorio_antigo.sql"]);
    // Aba ativa fica de fora sem filtro; conectadas vêm primeiro em conexões.
    expect(all[2].items.map((item) => item.id)).toEqual(["tab:t2"]);
    expect(all[3].items.map((item) => (item.kind === "connection" ? item.connection.name : ""))).toEqual(["Nominal", "Docker"]);

    const filtered = buildQuickOpenGroups({
      query: "nominal production",
      tabs,
      activeTabId: "t1",
      scripts,
      recentTables: [{ connectionId: "c1", database: "cut_scada", schema: "informix", name: "production_plans", openedAt: 500 }],
      connections: [c2, c1],
      folders,
      connectedIds: new Set(["c1"]),
      actionTerms: "Novo script genérico Ctrl+N",
    });

    expect(filtered.map((group) => group.key)).toEqual(["recentTables"]);
    expect(filtered[0].items[0].kind).toBe("table");
  });
});
