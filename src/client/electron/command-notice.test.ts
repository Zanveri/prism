import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { commandNoticeText, createCommandNotices } from "./command-notice";
import type { CommandNoticeRequest } from "./command-notice-messages";
import { locales } from "./locale";

const tabId = "0b9f2c1e-8a4d-4f6b-9c3e-1d2a3b4c5d6e";
const request: CommandNoticeRequest = { tabId, outcome: "done", connectionName: "Produção", elapsedMs: 42_300, rows: { count: 1234, more: false } };

describe("o texto do aviso (RN-NOTIF-002)", () => {
  it("diz se o comando terminou bem ou com erro, a conexão, a duração e as linhas", () => {
    expect(commandNoticeText(request)).toEqual({ title: "Comando concluído", body: "Produção · 42 s · 1.234 linhas" });
    expect(commandNoticeText({ ...request, outcome: "error", rows: null })).toEqual({ title: "Comando com erro", body: "Produção · 42 s" });
    expect(commandNoticeText({ ...request, rows: { count: 1, more: false } }).body).toBe("Produção · 42 s · 1 linha");
  });

  it("com mais linhas no banco do que as lidas, diz que são as primeiras", () => {
    expect(commandNoticeText({ ...request, rows: { count: 200, more: true } }).body).toBe("Produção · 42 s · primeiras 200 linhas");
  });

  it("sem o nome da conexão (o cofre bloqueado), só a duração e as linhas", () => {
    expect(commandNoticeText({ ...request, connectionName: null }).body).toBe("42 s · 1.234 linhas");
  });

  it.each([
    [59_600, "1 min 0 s"],
    [70_000, "1 min 10 s"],
    [3_599_900, "1 h 0 min"],
    [7_500_000, "2 h 5 min"],
  ])("%i ms é %s", (elapsedMs, text) => {
    expect(commandNoticeText({ ...request, connectionName: null, elapsedMs, rows: null }).body).toBe(text);
  });

  it("o nome da conexão fica numa linha só, e o muito longo é cortado", () => {
    expect(commandNoticeText({ ...request, connectionName: "Vendas\n  do   ano", rows: null }).body).toBe("Vendas do ano · 42 s");
    expect(commandNoticeText({ ...request, connectionName: "x".repeat(300), rows: null }).body).toBe(`${"x".repeat(79)}… · 42 s`);
  });

  it("nos outros idiomas", () => {
    expect(commandNoticeText(request, "en")).toEqual({ title: "Command finished", body: "Produção · 42 s · 1,234 rows" });
    expect(commandNoticeText({ ...request, outcome: "error" }, "es").title).toBe("Comando con error");
    for (const locale of locales) expect(commandNoticeText(request, locale).title).not.toBe("");
  });
});

describe("quando o aviso aparece (RN-NOTIF-001 e 003)", () => {
  function harness(over: { supported?: boolean; focused?: boolean } = {}) {
    const shown: { title: string; body: string; click: () => void }[] = [];
    const open = vi.fn();
    const notices = createCommandNotices({
      locale: "pt-BR",
      supported: () => over.supported ?? true,
      appFocused: () => over.focused ?? false,
      show: (text, click) => void shown.push({ ...text, click }),
      open,
    });
    return { notices, shown, open };
  }

  it("sem nenhuma janela do app com foco, mostra; clicar abre a aba do comando na janela que pediu", () => {
    const { notices, shown, open } = harness();

    notices.tell(2, request);
    expect(shown.map(({ title }) => title)).toEqual(["Comando concluído"]);
    expect(open).not.toHaveBeenCalled();

    shown[0].click();
    expect(open).toHaveBeenCalledWith(2, tabId);
  });

  it("com o app em foco, ou num sistema sem avisos, nada acontece", () => {
    const focused = harness({ focused: true });
    focused.notices.tell(1, request);
    expect(focused.shown).toEqual([]);

    const unsupported = harness({ supported: false });
    unsupported.notices.tell(1, request);
    expect(unsupported.shown).toEqual([]);
  });

  it.each([
    ["o SQL junto", { ...request, sql: "select 1" }],
    ["a mensagem do banco junto", { ...request, message: "relation does not exist" }],
    ["um resultado desconhecido", { ...request, outcome: "canceled" }],
    ["um id que não é de aba", { ...request, tabId: "1" }],
    ["um tempo negativo", { ...request, elapsedMs: -1 }],
    ["nada", undefined],
  ])("o pedido com %s é recusado inteiro", (_name, raw) => {
    const { notices, shown } = harness();

    expect(() => notices.tell(1, raw)).toThrow();
    expect(shown).toEqual([]);
  });
});

/** A ligação com o Electron, lida como texto: o `main.ts` não roda fora dele. */
describe("a ligação no processo principal", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
  const preload = readFileSync(new URL("./preload.ts", import.meta.url), "utf8");

  it("o pedido confere a origem primeiro e usa o número da janela que o processo principal sabe; o preload só repassa", () => {
    expect(main).toMatch(/ipcMain\.handle\("prism:command-notice", \(event, request: unknown\) => \{\s*assertFromApp\(event\);\s*commandNotices\.tell\(windowIdOf\(event\.sender\), request\);\s*\}\);/);
    expect(preload).toContain('ipcRenderer.invoke("prism:command-notice", request)');
  });

  it("o foco é o de qualquer janela do app, também a do resultado, e o aviso só existe onde o sistema tem avisos", () => {
    expect(main).toContain("appFocused: () => BrowserWindow.getFocusedWindow() !== null");
    expect(main).toContain("supported: () => Notification.isSupported()");
  });

  it("no Windows o app diz quem é, com o mesmo nome do instalador: sem isso o aviso não aparece", () => {
    const appId = /^appId: (.+)$/m.exec(readFileSync(new URL("../electron-builder.yml", import.meta.url), "utf8"))?.[1];

    expect(appId).toBeDefined();
    expect(main).toContain(`app.setAppUserModelId("${appId}")`);
  });

  it("a tela continua sem a permissão de avisos do Chromium: quem mostra é só o processo principal", () => {
    expect(readFileSync(new URL("./permissions.ts", import.meta.url), "utf8")).not.toMatch(/"notifications"/);
  });
});
