import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiCopy } from "@/lib/api/api.copy";

import { openFileShortcut, openFileShortcutLabel, openSqlFilesInTabs, saveTextToFile, saveToFileShortcut, saveToFileShortcutLabel } from "./sql-files";
import { sqlFilesCopy } from "./sql-files.copy";
import { sqlFilesCopyEn } from "./sql-files.copy.en";
import { sqlFilesCopyEs } from "./sql-files.copy.es";

const copy = sqlFilesCopy;
const toast = { success: vi.fn(), warning: vi.fn(), error: vi.fn() };
const openTab = vi.fn();

/** A ponte com o processo principal, com o que cada diálogo responde. */
const bridgeWith = (sqlFiles: Record<string, unknown>) => vi.stubGlobal("window", { prism: { sqlFiles: { available: true, ...sqlFiles } } });

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe("abrir arquivos .sql em abas (RN-ARQUIVO-001, 002 e 004)", () => {
  it("cada arquivo lido abre numa aba, na ordem da escolha, com o nome e o texto dele", async () => {
    bridgeWith({ open: async () => ({ status: "opened", files: [{ status: "read", name: "clientes", sql: "select 1" }, { status: "read", name: "pedidos", sql: "select 2" }] }) });

    await openSqlFilesInTabs(openTab, toast);

    expect(openTab.mock.calls).toEqual([
      ["clientes", "select 1"],
      ["pedidos", "select 2"],
    ]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("as quebras de linha vêm como o editor as guarda (`\\n`), para o texto da aba e o do editor serem o mesmo", async () => {
    bridgeWith({ open: async () => ({ status: "opened", files: [{ status: "read", name: "a", sql: "select 1;\r\nselect 2;\rselect 3;\n" }] }) });

    await openSqlFilesInTabs(openTab, toast);

    expect(openTab).toHaveBeenCalledExactlyOnceWith("a", "select 1;\nselect 2;\nselect 3;\n");
  });

  it("cada arquivo recusado tem o aviso dele, com o nome, e os outros abrem", async () => {
    bridgeWith({
      open: async () => ({
        status: "opened",
        files: [{ status: "tooLarge", name: "grande.sql" }, { status: "read", name: "a", sql: "" }, { status: "notText", name: "foto.sql" }, { status: "unreadable", name: "sumiu.sql", message: "o arquivo não existe mais" }],
      }),
    });

    await openSqlFilesInTabs(openTab, toast);

    expect(openTab).toHaveBeenCalledExactlyOnceWith("a", "");
    expect(toast.warning.mock.calls).toEqual([[copy.open.tooLarge("grande.sql")], [copy.open.notText("foto.sql")], [copy.open.unreadable("sumiu.sql", "o arquivo não existe mais")]]);
    expect(copy.open.tooLarge("grande.sql")).toContain("1 MB");
  });

  it("desistir não faz nada; a ponte que falha avisa", async () => {
    bridgeWith({ open: async () => ({ status: "canceled" }) });
    await openSqlFilesInTabs(openTab, toast);
    expect(toast.error).not.toHaveBeenCalled();

    bridgeWith({ open: async () => Promise.reject(new Error("boom")) });
    await openSqlFilesInTabs(openTab, toast);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(copy.open.failed);
    expect(openTab).not.toHaveBeenCalled();
  });
});

describe("salvar o texto da aba num arquivo (RN-ARQUIVO-005 e 006)", () => {
  it("manda o título e o texto, e o aviso diz o nome do arquivo", async () => {
    const save = vi.fn(async () => ({ status: "saved", fileName: "fechamento.sql" }));
    bridgeWith({ save });

    await saveTextToFile({ title: "Fechamento", sql: "select 1" }, toast);

    expect(save).toHaveBeenCalledExactlyOnceWith({ name: "Fechamento", sql: "select 1" });
    expect(toast.success).toHaveBeenCalledExactlyOnceWith(copy.save.saved("fechamento.sql"));
  });

  it("desistir não diz nada; a gravação que falha diz o motivo e que o texto continua na aba", async () => {
    bridgeWith({ save: async () => ({ status: "canceled" }) });
    await saveTextToFile({ title: "a", sql: "" }, toast);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    bridgeWith({ save: async () => ({ status: "failed", message: "não há espaço no disco de destino" }) });
    await saveTextToFile({ title: "a", sql: "" }, toast);
    expect(toast.error).toHaveBeenLastCalledWith(copy.save.failed("não há espaço no disco de destino"));

    bridgeWith({ save: async () => Promise.reject(new Error("boom")) });
    await saveTextToFile({ title: "a", sql: "" }, toast);
    expect(toast.error).toHaveBeenLastCalledWith(copy.save.failed(copy.save.unknownReason));
  });
});

describe("os dois diálogos (RN-ARQUIVO-001 e 005)", () => {
  it("um de cada vez: com um aberto, outro pedido não faz nada, e depois dele volta a abrir", async () => {
    let close: (reply: unknown) => void = () => {};
    const open = vi.fn(() => new Promise((resolve) => (close = resolve)));
    const save = vi.fn(async () => ({ status: "canceled" }));
    bridgeWith({ open, save });

    const first = openSqlFilesInTabs(openTab, toast);
    await openSqlFilesInTabs(openTab, toast);
    await saveTextToFile({ title: "a", sql: "" }, toast);
    expect(open).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();

    close({ status: "canceled" });
    await first;
    await saveTextToFile({ title: "a", sql: "" }, toast);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("fora do Electron, o aviso diz que só funciona no app", async () => {
    vi.stubGlobal("window", {});

    await openSqlFilesInTabs(openTab, toast);
    await saveTextToFile({ title: "a", sql: "" }, toast);

    expect(toast.warning.mock.calls).toEqual([[apiCopy.outsideElectron.sqlFile], [apiCopy.outsideElectron.sqlFile]]);
  });
});

describe("os atalhos (RN-ARQUIVO-001 e 005)", () => {
  type Key = Parameters<typeof openFileShortcut>[0] & { code: string };
  const key = (over: Partial<Key>): Key => ({ key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, defaultPrevented: false, isComposing: false, ...over });
  const ctx = { onScreen: true, modalOpen: false, locked: false };

  it("Ctrl+O (Cmd+O) abre, só com a área de trabalho na tela, sem diálogo e sem o bloqueio, e se ninguém tratou a tecla antes", () => {
    expect(openFileShortcut(key({ key: "o", ctrlKey: true }), ctx)).toBe(true);
    expect(openFileShortcut(key({ key: "O", metaKey: true }), ctx)).toBe(true);
    for (const over of [{ ctrlKey: false }, { shiftKey: true }, { altKey: true }, { key: "p" }, { defaultPrevented: true }, { isComposing: true }]) expect(openFileShortcut(key({ key: "o", ctrlKey: true, ...over }), ctx)).toBe(false);
    for (const over of [{ onScreen: false }, { modalOpen: true }, { locked: true }]) expect(openFileShortcut(key({ key: "o", ctrlKey: true }), { ...ctx, ...over })).toBe(false);
  });

  it("Ctrl+Alt+S salva em arquivo, e o caractere que o AltGr escreve com o S continua indo para o editor", () => {
    expect(saveToFileShortcut(key({ key: "s", code: "KeyS", ctrlKey: true, altKey: true }), "Win32")).toBe(true);
    expect(saveToFileShortcut(key({ key: "ś", code: "KeyS", ctrlKey: true, altKey: true }), "Win32")).toBe(false);
    for (const over of [{ altKey: false }, { ctrlKey: false }, { shiftKey: true }, { metaKey: true }]) expect(saveToFileShortcut(key({ key: "s", code: "KeyS", ctrlKey: true, altKey: true, ...over }), "Win32")).toBe(false);
  });

  it("no macOS é Cmd+Option+S, pela posição da tecla, porque o Option muda o caractere", () => {
    expect(saveToFileShortcut(key({ key: "ß", code: "KeyS", metaKey: true, altKey: true }), "MacIntel")).toBe(true);
    expect(saveToFileShortcut(key({ key: "s", code: "KeyS", ctrlKey: true, altKey: true }), "MacIntel")).toBe(false);
    expect(saveToFileShortcut(key({ key: "ß", code: "KeyS", metaKey: true, altKey: true, shiftKey: true }), "MacIntel")).toBe(false);
  });

  it("como cada plataforma os escreve", () => {
    expect([openFileShortcutLabel("Win32"), saveToFileShortcutLabel("Linux x86_64")]).toEqual([
      { label: "Ctrl+O", aria: "Control+O" },
      { label: "Ctrl+Alt+S", aria: "Control+Alt+S" },
    ]);
    expect([openFileShortcutLabel("MacIntel"), saveToFileShortcutLabel("MacIntel")]).toEqual([
      { label: "Cmd+O", aria: "Meta+O" },
      { label: "Cmd+Option+S", aria: "Meta+Alt+S" },
    ]);
  });
});

it("as três línguas dizem o nome do arquivo e o limite", () => {
  for (const text of [copy, sqlFilesCopyEn, sqlFilesCopyEs]) {
    for (const phrase of [text.open.tooLarge("x.sql"), text.open.notText("x.sql"), text.open.unreadable("x.sql", "motivo"), text.save.saved("x.sql")]) expect(phrase).toContain("x.sql");
    expect(text.open.tooLarge("x.sql")).toContain("1 MB");
    expect(text.open.unreadable("x.sql", "motivo")).toContain("motivo");
    expect(text.save.failed("motivo")).toContain("motivo");
  }
});
