import { describe, expect, it } from "vitest";

import { unprotected, type Connection } from "@/app/connections/_lib/connections.schema";

import type { HistoryItem } from "./history.service";
import type { ScriptSummary } from "./scripts.schema";
import { homeShortcuts, loadRecentHistory, pickRecentConnections, pickRecentScripts, summarizeRecentQueries } from "./workbench-home";

const now = Date.parse("2026-12-02T12:00:00Z");

const historyEntry = (over: Partial<HistoryItem>): HistoryItem => ({
  id: 1,
  startedAt: "2026-12-01T10:00:00Z",
  lastAt: "2026-12-01T10:00:00Z",
  durationMs: 12,
  outcome: "ok",
  rows: 5,
  connectionId: null,
  connectionName: null,
  database: null,
  environmentName: null,
  environmentColor: null,
  text: "SELECT 1",
  errorMessage: null,
  repeat: 1,
  ...over,
});

const conn = (id: string, name: string): Connection => ({
  id,
  name,
  engine: 1,
  host: "localhost",
  port: 5432,
  database: "app",
  userName: "ana",
  folderID: null,
  environmentName: null,
  environmentColor: null,
  confirmCommands: null,
  readOnly: false,
  verificationEnabled: true,
  verificationInterval: 30,
  verificationQuery: null,
  protections: unprotected,
  hasPassword: true,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

const script = (id: string, name: string, updatedAt: string): ScriptSummary => ({
  id,
  name,
  connectionID: null,
  database: null,
  folderID: null,
  icon: null,
  color: null,
  updatedAt,
});

describe("workbench-home", () => {
  it("soma as execuções e linhas retornadas nos últimos X dias respeitando repeat e ignorando entradas antigas", () => {
    const items = [
      historyEntry({ id: 1, lastAt: "2026-12-02T09:00:00Z", repeat: 4, rows: 50 }),
      historyEntry({ id: 2, lastAt: "2026-11-28T15:00:00Z", repeat: 2, rows: 120 }),
      historyEntry({ id: 3, lastAt: "2026-11-28T18:00:00Z", repeat: 1, rows: null }),
      historyEntry({ id: 4, lastAt: "2026-10-15T10:00:00Z", repeat: 20, rows: 200 }),
    ];

    expect(summarizeRecentQueries(items, 30, now)).toEqual({ total: 7, totalRows: 440, activeDays: 2, days: 30 });
  });

  it("ordena conexões recentes primeiro pelo último uso no histórico e depois pelas conectadas", () => {
    const list = [conn("c1", "Beta"), conn("c2", "Alpha"), conn("c3", "Gamma")];
    const history = [historyEntry({ id: 1, connectionId: "c3", lastAt: "2026-12-01T12:00:00Z" })];

    const picked = pickRecentConnections(list, history, new Set(["c1"]), 6);
    expect(picked.map((p) => p.connection.id)).toEqual(["c3", "c1", "c2"]);
    expect(picked[0].lastUsedAt).not.toBeNull();
    expect(picked[1].connected).toBe(true);
  });

  it("ordena scripts recentes do mais novo ao mais antigo", () => {
    const list = [
      script("s1", "Antigo", "2026-11-01T10:00:00Z"),
      script("s2", "Novo", "2026-12-02T10:00:00Z"),
      script("s3", "Meio", "2026-11-20T10:00:00Z"),
    ];

    expect(pickRecentScripts(list, 2).map((s) => s.id)).toEqual(["s2", "s3"]);
  });

  it("adapta os atalhos para Windows/Linux e macOS", () => {
    const win = homeShortcuts(false);
    const mac = homeShortcuts(true);

    expect(win.some((s) => s.keys === "Ctrl+N")).toBe(true);
    expect(win.some((s) => s.keys === "Ctrl+R")).toBe(true);
    expect(mac.some((s) => s.keys === "⌘+N")).toBe(true);
    // RN-ARQUIVO-001.
    expect(win).toContainEqual({ label: "Abrir arquivo .sql", keys: "Ctrl+O" });
    expect(mac).toContainEqual({ label: "Abrir arquivo .sql", keys: "⌘+O" });
  });

  it("mostra as teclas de andar entre as abas, com o Ctrl também no macOS (RN-ABAS-020 e 021)", () => {
    for (const shortcuts of [homeShortcuts(false), homeShortcuts(true)]) {
      expect(shortcuts).toContainEqual({ label: "Aba anterior ou seguinte", keys: "Ctrl+PageUp/PageDown" });
      expect(shortcuts).toContainEqual({ label: "Última aba usada", keys: "Ctrl+Tab" });
    }
  });

  it("pagina o histórico recente seguindo o cursor next e para assim que sai da janela de dias", async () => {
    const pages = new Map<number | undefined, { items: HistoryItem[]; next: number | null }>([
      [undefined, { items: [historyEntry({ id: 20, lastAt: "2026-12-02T10:00:00Z", rows: 200 })], next: 20 }],
      [20, { items: [historyEntry({ id: 10, lastAt: "2026-10-01T10:00:00Z", rows: 50 })], next: 10 }],
      [10, { items: [historyEntry({ id: 1, lastAt: "2026-09-01T10:00:00Z", rows: 50 })], next: null }],
    ]);
    const requested: (number | undefined)[] = [];

    const items = await loadRecentHistory(async (before) => {
      requested.push(before);
      return pages.get(before) ?? { items: [], next: null };
    }, 30, now);

    expect(requested).toEqual([undefined, 20]);
    expect(items.map((item) => item.id)).toEqual([20, 10]);
  });
});
