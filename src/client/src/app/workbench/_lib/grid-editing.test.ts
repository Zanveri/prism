import { describe, expect, it } from "vitest";

import { copiesAdvanced, copiesCell, deletesRows, editShortcuts, filterKey, gridRowOf, gridRowsOf, refreshKey, rowMarkClasses, rowMarksOf, rowShortcut, savesEdits, selectsAll, selectsRows, undoesEdits } from "./grid-editing";
import { addRow, deleteRow, editCell, editNewCell, noEdits } from "./record-edits";

const rows = [
  ["1", "aberta"],
  ["2", "aberta"],
];

describe("o que a grade desenha das pendências (RN-EDIT-004)", () => {
  it("as linhas novas vêm depois das lidas, com o que foi preenchido; o resto fica vazio para o padrão da tabela", () => {
    const added = addRow(noEdits);
    const edits = editNewCell(added.edits, added.id, 1, "nova");

    expect(gridRowsOf(rows, edits, 2)).toEqual([...rows, [null, "nova"]]);
  });

  it("cada linha com pendência tem a marca: as células alteradas, a exclusão, a linha nova e a que falhou no Salvar", () => {
    let edits = editCell(noEdits, 0, 1, "paga", "aberta");
    edits = deleteRow(edits, 1);
    const added = addRow(edits);

    const marks = rowMarksOf(added.edits, rows.length, 2);

    expect(marks.get(0)).toEqual({ kind: "read", deleted: false, pending: new Map([[1, "paga"]]), failed: false });
    expect(marks.get(1)).toEqual({ kind: "read", deleted: true, pending: new Map(), failed: false });
    expect(marks.get(2)).toEqual({ kind: "new", deleted: false, pending: new Map(), failed: true });
    expect(marks.has(3)).toBe(false);
  });

  it("a alteração que falhou é achada na grade: a linha lida pela posição, a nova depois das lidas", () => {
    const first = addRow(noEdits);
    const second = addRow(first.edits);

    expect(gridRowOf({ kind: "row", row: 1 }, second.edits, rows.length)).toBe(1);
    expect(gridRowOf({ kind: "new", id: second.id }, second.edits, rows.length)).toBe(3);
    expect(gridRowOf({ kind: "new", id: 99 }, second.edits, rows.length)).toBeNull();
  });
});

describe("Ctrl+S com o foco na grade (RN-EDIT-004)", () => {
  const key = (over: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }> = {}) => ({ key: "s", ctrlKey: true, metaKey: false, shiftKey: false, ...over });

  it("com alterações não salvas, Ctrl+S (ou Cmd+S) salva as alterações", () => {
    expect(savesEdits(key(), 2)).toBe(true);
    expect(savesEdits(key({ key: "S" }), 1)).toBe(true);
    expect(savesEdits(key({ ctrlKey: false, metaKey: true }), 1)).toBe(true);
  });

  it("sem nada pendente, ou com Shift, a tecla segue para quem a trata (na aba de consulta, salvar o script, RN-SCRIPT-001)", () => {
    expect(savesEdits(key(), 0)).toBe(false);
    expect(savesEdits(key({ shiftKey: true }), 1)).toBe(false);
    expect(savesEdits(key({ ctrlKey: false }), 1)).toBe(false);
  });
});

describe("Ctrl+Z com o foco na grade", () => {
  const key = (over: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: "z", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...over });

  it("com alterações pendentes, Ctrl+Z (ou Cmd+Z) desfaz a última alteração", () => {
    expect(undoesEdits(key(), 2)).toBe(true);
    expect(undoesEdits(key({ key: "Z" }), 1)).toBe(true);
    expect(undoesEdits(key({ ctrlKey: false, metaKey: true }), 1)).toBe(true);
  });

  it("sem pendências, ou com Shift, Alt ou sem Ctrl/Cmd, a tecla não é tratada", () => {
    expect(undoesEdits(key(), 0)).toBe(false);
    expect(undoesEdits(key({ shiftKey: true }), 1)).toBe(false);
    expect(undoesEdits(key({ altKey: true }), 1)).toBe(false);
    expect(undoesEdits(key({ ctrlKey: false }), 1)).toBe(false);
    expect(undoesEdits(key({ key: "y" }), 1)).toBe(false);
  });
});

describe("Ctrl+C com o foco na grade (RN-GRADE-002, RN-SQL-017)", () => {
  const key = (over: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: "c", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...over });

  it("Ctrl+C (ou Cmd+C) copia a célula ativa", () => {
    expect(copiesCell(key())).toBe(true);
    expect(copiesCell(key({ key: "C" }))).toBe(true);
    expect(copiesCell(key({ ctrlKey: false, metaKey: true }))).toBe(true);
  });

  it("com Shift (o copiar avançado) ou Alt, ou sem Ctrl, não é a cópia simples", () => {
    expect(copiesCell(key({ shiftKey: true }))).toBe(false);
    expect(copiesCell(key({ altKey: true }))).toBe(false);
    expect(copiesCell(key({ ctrlKey: false }))).toBe(false);
    expect(copiesCell(key({ key: "v" }))).toBe(false);
  });
});

describe("as teclas do Filtrar e do Atualizar (RN-GRADE-013 e RN-GRADE-012)", () => {
  const key = (name: string, over: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: name, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...over });

  it("F11 abre o submenu Filtrar; Ctrl+F11 (Cmd+F11) abre o Filtrar por valor; com Shift ou Alt, nada", () => {
    expect(filterKey(key("F11"))).toBe("menu");
    expect(filterKey(key("F11", { ctrlKey: true }))).toBe("values");
    expect(filterKey(key("F11", { metaKey: true }))).toBe("values");
    expect(filterKey(key("F11", { shiftKey: true }))).toBeNull();
    expect(filterKey(key("F11", { altKey: true }))).toBeNull();
    expect(filterKey(key("F10"))).toBeNull();
  });

  it("F5 sozinha atualiza; com Ctrl, Cmd, Shift ou Alt, não", () => {
    expect(refreshKey(key("F5"))).toBe(true);
    for (const over of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) expect(refreshKey(key("F5", over)), JSON.stringify(over)).toBe(false);
    expect(refreshKey(key("r", { ctrlKey: true }))).toBe(false);
  });
});

describe("os atalhos da linha com o foco na grade (RN-EDIT-015)", () => {
  const key = (name: string, over: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: name, ctrlKey: false, metaKey: false, shiftKey: false, altKey: true, ...over });
  const windows = "Win32";
  const mac = "MacIntel";

  it("Alt+Insert adiciona, Ctrl+Alt+Insert duplica e Alt+Delete exclui a linha da célula ativa", () => {
    expect(rowShortcut(key("Insert"), windows)).toBe("newRow");
    expect(rowShortcut(key("Insert", { ctrlKey: true }), windows)).toBe("duplicateRow");
    expect(rowShortcut(key("Delete"), windows)).toBe("deleteRow");
    expect(rowShortcut(key("Insert"), "Linux x86_64")).toBe("newRow");
  });

  it("os modificadores são exatos: o Ctrl+Alt+Insert não cria linha (é o duplicar, conferido antes), e com Shift ou Cmd nada acontece", () => {
    expect(rowShortcut(key("Insert", { shiftKey: true }), windows)).toBeNull();
    expect(rowShortcut(key("Insert", { ctrlKey: true, shiftKey: true }), windows)).toBeNull();
    expect(rowShortcut(key("Insert", { metaKey: true }), windows)).toBeNull();
    expect(rowShortcut(key("Insert", { ctrlKey: true, metaKey: true }), windows)).toBeNull();
    expect(rowShortcut(key("Delete", { shiftKey: true }), windows)).toBeNull();
    expect(rowShortcut(key("Delete", { metaKey: true }), windows)).toBeNull();
  });

  it("o AltGr do ABNT2 chega como Ctrl+Alt: com ele o Insert duplica, e o Delete não faz nada", () => {
    expect(rowShortcut(key("Insert", { ctrlKey: true }), windows)).toBe("duplicateRow");
    expect(rowShortcut(key("Delete", { ctrlKey: true }), windows)).toBeNull();
  });

  it("sem Alt não é atalho da linha: o Insert e o Delete sozinhos (o Delete é `deletesRows`, RN-EDIT-015) e o Backspace fora do macOS", () => {
    expect(rowShortcut(key("Insert", { altKey: false }), windows)).toBeNull();
    expect(rowShortcut(key("Delete", { altKey: false }), windows)).toBeNull();
    expect(rowShortcut(key("Backspace"), windows)).toBeNull();
    expect(rowShortcut(key("x"), windows)).toBeNull();
  });

  it("no macOS o Option faz o papel do Alt e o Cmd o do Ctrl; o Control+Option+Insert do DBeaver também duplica, e o delete do Mac (o Backspace) exclui", () => {
    expect(rowShortcut(key("Insert"), mac)).toBe("newRow");
    expect(rowShortcut(key("Insert", { metaKey: true }), mac)).toBe("duplicateRow");
    expect(rowShortcut(key("Insert", { ctrlKey: true }), mac)).toBe("duplicateRow");
    expect(rowShortcut(key("Insert", { ctrlKey: true, metaKey: true }), mac)).toBeNull();
    expect(rowShortcut(key("Insert", { metaKey: true, shiftKey: true }), mac)).toBeNull();
    expect(rowShortcut(key("Backspace"), mac)).toBe("deleteRow");
    expect(rowShortcut(key("Delete"), mac)).toBe("deleteRow");
    expect(rowShortcut(key("Backspace", { metaKey: true }), mac)).toBeNull();
  });

  it("o menu e a barra escrevem os atalhos da plataforma, e o leitor de tela recebe os nomes das teclas da web", () => {
    expect(editShortcuts(windows)).toEqual({
      edit: { label: "F2", aria: "F2" },
      newRow: { label: "Alt+Insert", aria: "Alt+Insert" },
      duplicateRow: { label: "Ctrl+Alt+Insert", aria: "Control+Alt+Insert" },
      deleteRow: { label: "Alt+Delete", aria: "Alt+Delete" },
    });
    expect(editShortcuts(mac)).toEqual({
      edit: { label: "F2", aria: "F2" },
      newRow: { label: "Option+Insert", aria: "Alt+Insert" },
      duplicateRow: { label: "Cmd+Option+Insert", aria: "Meta+Alt+Insert Control+Alt+Insert" },
      deleteRow: { label: "Option+Delete", aria: "Alt+Backspace Alt+Delete" },
    });
  });
});

describe("as teclas da seleção (RN-GRADE-001 a 003 e RN-EDIT-015)", () => {
  const key = (key: string, over: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...over });

  it("Ctrl+A (Cmd+A) escolhe tudo; com Shift ou Alt, não", () => {
    expect(selectsAll(key("a", { ctrlKey: true }))).toBe(true);
    expect(selectsAll(key("A", { metaKey: true }))).toBe(true);
    expect(selectsAll(key("a", { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(selectsAll(key("a"))).toBe(false);
  });

  it("Shift+Espaço escolhe as linhas inteiras; o Espaço sozinho e com Ctrl, não", () => {
    expect(selectsRows(key(" ", { shiftKey: true }))).toBe(true);
    expect(selectsRows(key(" "))).toBe(false);
    expect(selectsRows(key(" ", { shiftKey: true, ctrlKey: true }))).toBe(false);
  });

  it("Ctrl+Shift+C é o \"Copiar avançado…\"; Ctrl+C é o copiar; com Alt, nenhum", () => {
    expect(copiesAdvanced(key("C", { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(copiesAdvanced(key("c", { ctrlKey: true }))).toBe(false);
    expect(copiesCell(key("c", { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(copiesAdvanced(key("c", { ctrlKey: true, shiftKey: true, altKey: true }))).toBe(false);
  });

  it("o Delete sozinho marca para exclusão as linhas das células escolhidas; com qualquer modificador, não; no macOS a \"delete\" (Backspace) também", () => {
    expect(deletesRows(key("Delete"), "Win32")).toBe(true);
    expect(deletesRows(key("Delete", { altKey: true }), "Win32")).toBe(false);
    expect(deletesRows(key("Delete", { shiftKey: true }), "Win32")).toBe(false);
    expect(deletesRows(key("Backspace"), "Win32")).toBe(false);
    expect(deletesRows(key("Backspace"), "MacIntel")).toBe(true);
  });
});

describe("como a grade pinta a marca da linha (RN-EDIT-004 e 015)", () => {
  const mark = (over: Partial<NonNullable<Parameters<typeof rowMarkClasses>[0]>> = {}) => ({ kind: "read" as const, deleted: false, pending: new Map<number, string | null>(), failed: false, ...over });
  const classes = (value: string) => value.split(" ").filter(Boolean);

  it.each([
    { name: "a linha lida, sem marca", mark: undefined, chosen: false, row: ["hover:bg-raised"], number: [], cell: [] },
    { name: "a linha lida com marca de célula alterada", mark: mark({ pending: new Map([[1, "paga"]]) }), chosen: false, row: ["hover:bg-raised"], number: [], cell: [] },
    { name: "a linha marcada para exclusão: riscada, vermelha e com o fundo vermelho a 10%", mark: mark({ deleted: true }), chosen: false, row: ["bg-danger/10"], number: ["text-danger", "line-through"], cell: ["text-danger", "line-through"] },
    { name: "a que só falhou no Salvar: o fundo a 15% e o número em negrito vermelho, sem riscar", mark: mark({ failed: true }), chosen: false, row: ["bg-danger/15", "hover:bg-raised"], number: ["font-semibold", "text-danger"], cell: [] },
    { name: "a excluída que também falhou: as duas marcas, com o fundo a 12%", mark: mark({ deleted: true, failed: true }), chosen: false, row: ["bg-danger/12"], number: ["font-semibold", "text-danger", "line-through"], cell: ["text-danger", "line-through"] },
    { name: "a linha nova", mark: mark({ kind: "new", pending: new Map([[1, "nova"]]) }), chosen: false, row: ["hover:bg-raised"], number: [], cell: [] },
    { name: "a linha nova que falhou: só o destaque da falha", mark: mark({ kind: "new", failed: true }), chosen: false, row: ["bg-danger/15", "hover:bg-raised"], number: ["font-semibold", "text-danger"], cell: [] },
    { name: "a linha lida escolhida: o número destacado, sem vermelho", mark: undefined, chosen: true, row: ["hover:bg-raised"], number: ["bg-selected", "font-semibold", "text-ink", "group-hover:bg-selected"], cell: [] },
    { name: "a excluída escolhida: o número destacado continua riscado e vermelho (o vermelho vence o text-ink)", mark: mark({ deleted: true }), chosen: true, row: ["bg-danger/10"], number: ["bg-selected", "font-semibold", "text-danger", "line-through", "group-hover:bg-selected"], cell: ["text-danger", "line-through"] },
  ])("$name", ({ mark: value, chosen, row, number, cell }) => {
    const result = rowMarkClasses(value, chosen);

    expect(classes(result.row), "linha").toEqual(expect.arrayContaining(row));
    expect(classes(result.number).sort(), "número").toEqual([...number].sort());
    expect(classes(result.cell).sort(), "célula").toEqual([...cell].sort());
  });

  it("a linha excluída não deixa o fundo do passar do mouse apagar o vermelho; as demais seguem com o fundo elevado", () => {
    expect(rowMarkClasses(mark({ deleted: true }), false).row).toContain("color-mix(in_srgb,var(--color-danger)_10%,var(--color-raised))");
    expect(rowMarkClasses(mark({ deleted: true }), false).row).not.toContain("hover:bg-raised");
    expect(rowMarkClasses(mark({ deleted: true, failed: true }), false).row).not.toContain("hover:bg-raised");
    // A que também falhou segue com o tom mais forte (12%) no passar do mouse, e não cai para o 10% da só excluída.
    expect(rowMarkClasses(mark({ deleted: true, failed: true }), false).row).toContain("hover:bg-[color-mix(in_srgb,var(--color-danger)_12%,");
    expect(rowMarkClasses(mark({ failed: true }), false).row).toContain("hover:bg-raised");
  });

  it("a excluída e a que falhou ficam distintas entre si: tons de fundo diferentes, e só a que falhou tem o número em negrito", () => {
    const deleted = rowMarkClasses(mark({ deleted: true }), false);
    const failed = rowMarkClasses(mark({ failed: true }), false);
    const both = rowMarkClasses(mark({ deleted: true, failed: true }), false);

    expect(new Set([deleted.row, failed.row, both.row]).size).toBe(3);
    expect(deleted.number).not.toContain("font-semibold");
    expect(failed.number).toContain("font-semibold");
    expect(both.number).toContain("font-semibold");
  });
});
