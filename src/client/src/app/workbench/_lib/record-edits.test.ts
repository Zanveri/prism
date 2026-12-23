import { describe, expect, it } from "vitest";

import type { ApiError } from "@/lib/api/prism-api";

import { addRow, changeKeyOf, changesOf, deleteRow, deleteRows, editCell, editNewCell, failureOf, linkedCells, noEdits, pendingCell, pendingCount, pushEditHistory, removeNewRow, removeNewRows, savedResultOf, undoCell, undoDelete, undoLastEdit, undoNewCell, undoWhere, withoutApplied, type EditHistory, type PendingEdits } from "./record-edits";
import type { EditTarget } from "./record-edits.schema";
import { recordsCopy } from "./records.copy";

const copy = recordsCopy.edit;

/** `loja.pedido` com a chave em `id` (coluna 0), `status` (1) e `total` (2). */
const target: EditTarget = {
  tables: [{ schema: "loja", name: "pedido", key: [0], editable: true, reason: null }],
  columns: [
    { table: 0, baseColumn: "id", editable: true, reason: null, nullable: false, generated: null },
    { table: 0, baseColumn: "status", editable: true, reason: null, nullable: true, generated: null },
    { table: 0, baseColumn: "total", editable: false, reason: "gerada pelo banco", nullable: true, generated: "always" },
  ],
  rowOperations: true,
  oneAtATime: false,
};

const rows = [
  ["1", "aberta", "10"],
  ["2", "aberta", "20"],
  ["3", "fechada", "30"],
];

const apiError = (code: string, extensions: Record<string, unknown> = {}, detail: string | null = null): ApiError => ({ status: 422, code, title: `Título de ${code}`, detail, errors: null, extensions });

describe("as pendências da grade (RN-EDIT-004)", () => {
  it("editar marca a célula com o valor novo; voltar ao valor lido tira a pendência", () => {
    const edited = editCell(noEdits, 0, 1, "paga", "aberta");

    expect(pendingCell(edited, 0, 1)).toEqual({ value: "paga" });
    expect(pendingCell(edited, 0, 0)).toBeNull();
    expect(editCell(edited, 0, 1, "aberta", "aberta")).toEqual(noEdits);
  });

  it("NULL é um valor pendente, diferente do texto vazio", () => {
    const edited = editCell(editCell(noEdits, 0, 1, null, "aberta"), 1, 1, "", "aberta");

    expect(pendingCell(edited, 0, 1)).toEqual({ value: null });
    expect(pendingCell(edited, 1, 1)).toEqual({ value: "" });
    expect(editCell(edited, 2, 1, null, null)).toBe(edited);
  });

  it("conta uma alteração por linha, e não por célula; a exclusão e a linha nova contam uma cada", () => {
    let edits = editCell(editCell(noEdits, 0, 1, "paga", "aberta"), 0, 0, "10", "1");
    edits = deleteRow(edits, 2);
    edits = addRow(edits).edits;

    expect(pendingCount(edits)).toBe(3);
  });

  it("excluir uma linha tira as edições dela; desfazer a exclusão não as devolve", () => {
    const deleted = deleteRow(editCell(noEdits, 1, 1, "paga", "aberta"), 1);

    expect(pendingCell(deleted, 1, 1)).toBeNull();
    expect(deleted.deleted).toEqual([1]);
    expect(undoDelete(deleted, 1)).toEqual({ ...noEdits, nextId: deleted.nextId });
  });

  it("excluir várias linhas de uma vez é o mesmo que uma por uma, na ordem, sem repetir as já excluídas; sem nenhuma nova, as mesmas pendências", () => {
    const edits = deleteRow(editCell(editCell(noEdits, 1, 1, "paga", "aberta"), 3, 0, "9", "4"), 2);
    const many = deleteRows(edits, [3, 2, 1, 3]);

    expect(many).toEqual(deleteRow(deleteRow(deleteRow(edits, 3), 2), 1));
    expect(many.deleted).toEqual([2, 3, 1]);
    expect(many.cells).toEqual([]);
    expect(deleteRows(many, [1, 2])).toBe(many);
    expect(deleteRows(many, [])).toBe(many);
  });

  it("muitas linhas excluídas de uma vez custam uma passada, e não uma cópia da lista por linha (o Ctrl+A com 50.000 linhas carregadas)", () => {
    const rows = Array.from({ length: 50_000 }, (_, row) => row);
    const started = performance.now();
    const many = deleteRows(noEdits, rows);

    expect(many.deleted).toHaveLength(50_000);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("tirar várias linhas novas de uma vez tira só as pedidas; sem nenhuma delas, as mesmas pendências", () => {
    const first = addRow(noEdits);
    const second = addRow(first.edits);
    const third = addRow(second.edits);

    expect(removeNewRows(third.edits, [first.id, third.id]).added.map((row) => row.id)).toEqual([second.id]);
    expect(removeNewRows(third.edits, [99])).toBe(third.edits);
  });

  it("desfazer uma célula tira só ela", () => {
    const edits = undoCell(editCell(editCell(noEdits, 0, 1, "paga", "aberta"), 0, 0, "9", "1"), 0, 1);

    expect(edits.cells).toEqual([{ row: 0, column: 0, value: "9" }]);
  });

  it("a linha nova recebe valores coluna a coluna, desfaz cada um, e sai inteira por Excluir linha", () => {
    const { edits, id } = addRow(noEdits);
    const filled = editNewCell(editNewCell(edits, id, 0, "7"), id, 1, null);

    expect(filled.added).toEqual([{ id, values: { 0: "7", 1: null } }]);
    expect(undoNewCell(filled, id, 1).added).toEqual([{ id, values: { 0: "7" } }]);
    expect(removeNewRow(filled, id).added).toEqual([]);
  });
});

describe("a linha duplicada (RN-EDIT-016)", () => {
  it("é uma linha nova que já vem com as colunas copiadas: conta uma alteração, e o Salvar manda um INSERT com elas e as que a pessoa preencheu depois", () => {
    const copied = { 0: "4", 1: null };
    const duplicated = addRow(noEdits, copied);
    const edits = editNewCell(duplicated.edits, duplicated.id, 1, "paga");

    expect(duplicated.edits.added[0].values).not.toBe(copied);
    expect(pendingCount(edits)).toBe(1);
    expect(changesOf(edits, rows, target).changes).toEqual([{ kind: "insert", table: 0, values: [{ column: 0, value: "4" }, { column: 1, value: "paga" }] }]);
    // "Desfazer alteração" numa célula dela tira o valor daquela célula, que volta ao padrão da tabela, como numa linha em branco.
    expect(undoNewCell(edits, duplicated.id, 0).added).toEqual([{ id: duplicated.id, values: { 1: "paga" } }]);
  });
});

describe("as alterações do Salvar (RN-EDIT-005)", () => {
  it("primeiro as exclusões, depois as alterações, depois as linhas novas, cada grupo na ordem em que foi feito, pela chave lida", () => {
    let edits: PendingEdits = editCell(noEdits, 2, 1, "x", "fechada");
    const added = addRow(edits);
    edits = editNewCell(added.edits, added.id, 0, "9");
    edits = editCell(edits, 0, 1, "paga", "aberta");
    edits = editCell(edits, 2, 0, "33", "3");
    edits = deleteRow(edits, 1);

    const plan = changesOf(edits, rows, target);

    expect(plan.changes).toEqual([
      { kind: "delete", table: 0, key: ["2"] },
      { kind: "update", table: 0, key: ["3"], set: [{ column: 1, value: "x" }, { column: 0, value: "33" }] },
      { kind: "update", table: 0, key: ["1"], set: [{ column: 1, value: "paga" }] },
      { kind: "insert", table: 0, values: [{ column: 0, value: "9" }] },
    ]);
    expect(plan.origins).toEqual([{ kind: "row", row: 1 }, { kind: "row", row: 2 }, { kind: "row", row: 0 }, { kind: "new", id: added.id }]);
  });

  it("no Informix sem log, o que já foi gravado sai das pendências; a que falhou e as seguintes ficam", () => {
    let edits = editCell(editCell(editCell(noEdits, 0, 1, "a", "aberta"), 1, 1, "b", "aberta"), 2, 1, "c", "fechada");
    const plan = changesOf(edits, rows, target);
    edits = withoutApplied(edits, plan.origins, 1);

    expect(edits.cells.map((cell) => cell.row)).toEqual([1, 2]);
  });
});

describe("a falha do Salvar na faixa (RN-EDIT-005 e 012)", () => {
  const plan = changesOf(editCell(editCell(noEdits, 0, 1, "a", "aberta"), 6, 1, "b", "x"), [...rows, ["4"], ["5"], ["6"], ["7", "x", "70"]], target);

  it("a recusa do banco vem como veio, com a linha que falhou", () => {
    const failure = failureOf(apiError("SQL_EXECUTION_FAILED", { change: 1, sqlState: "23505" }, "duplicate key value violates unique constraint"), plan, false);

    expect(failure).toEqual({ headline: copy.failedAt(copy.rowLabel(7)), detail: "duplicate key value violates unique constraint", origin: { kind: "row", row: 6 }, column: null, applied: 0, written: false });
  });

  it("o comando que não afetou nenhuma linha diz que a linha não existe mais", () => {
    const failure = failureOf(apiError("EDIT_ROW_MISMATCH", { change: 0, rowsAffected: 0 }), plan, false);

    expect(failure).toMatchObject({ detail: copy.noRow, origin: { kind: "row", row: 0 }, applied: 0 });
  });

  it("no banco sem log, diz quantas foram gravadas, qual falhou e quantas continuam; o que alterou várias linhas já está gravado", () => {
    const zero = failureOf(apiError("EDIT_ROW_MISMATCH", { change: 1, rowsAffected: 0, applied: 1 }), plan, true);
    const many = failureOf(apiError("EDIT_ROW_MISMATCH", { change: 1, rowsAffected: 3, applied: 1 }), plan, true);

    expect(zero).toMatchObject({ headline: copy.partlySaved(1, copy.rowLabel(7), 1), applied: 1, written: false });
    expect(many).toMatchObject({ detail: copy.manyRowsWritten(3), applied: 1, written: true });
  });

  it("o texto que não converte aponta a célula", () => {
    expect(failureOf(apiError("EDIT_INVALID", { change: 0, column: 1 }, "«x» não é um número inteiro."), plan, false)).toMatchObject({ detail: "«x» não é um número inteiro.", origin: { kind: "row", row: 0 }, column: 1 });
  });

  it("a recusa que não é de uma alteração (o resultado mudou, a sessão ocupada) fica com o texto da API, sem linha", () => {
    expect(failureOf(apiError("RESULT_CHANGED", {}, "O resultado mudou."), plan, false)).toEqual({ headline: "Título de RESULT_CHANGED", detail: "O resultado mudou.", origin: null, column: null, applied: 0, written: false });
  });
});

describe("a grade depois de um Salvar que gravou tudo, sem executar de novo (RN-EDIT-009)", () => {
  const result = { rows, truncated: new Map<number, ReadonlySet<number>>() };

  it("as linhas lidas ficam com os valores salvos, as excluídas saem, e a linha nova entra no fim com o que foi digitado; o resto dela, o banco preencheu", () => {
    let edits = editCell(noEdits, 2, 1, "paga", "fechada");
    edits = deleteRow(edits, 0);
    const added = addRow(edits);
    edits = editNewCell(editNewCell(added.edits, added.id, 0, "4"), added.id, 1, null);

    const saved = savedResultOf(result, edits, 3);

    expect(saved.rows).toEqual([
      ["2", "aberta", "20"],
      ["3", "paga", "30"],
      ["4", null, null],
    ]);
    // Só a coluna que ninguém preencheu é do banco: o NULL digitado é um valor, e a tela o sabe.
    expect(saved.generated).toEqual(new Map([[2, new Set([2])]]));
  });

  it("as linhas que não mudaram são os mesmos objetos (a linha memorizada da grade não redesenha); sem nada pendente, a grade fica como estava", () => {
    const saved = savedResultOf(result, editCell(noEdits, 1, 1, "paga", "aberta"), 3);

    expect(saved.rows[0]).toBe(rows[0]);
    expect(saved.rows[2]).toBe(rows[2]);
    expect(saved.rows[1]).toEqual(["2", "paga", "20"]);
    expect(savedResultOf(result, noEdits, 3)).toEqual({ rows, truncated: result.truncated, generated: new Map() });
  });

  it("cada linha que fica sabe a linha de onde veio no resultado da API, e a nova não tem; um segundo Salvar continua a conta (RN-SQL-017)", () => {
    const added = addRow(deleteRow(noEdits, 0));
    const first = savedResultOf(result, added.edits, 3);
    const second = savedResultOf({ ...first, rows: first.rows }, deleteRow(noEdits, 0), 3);

    expect(first.sourceRows).toEqual([1, 2, null]);
    expect(second.sourceRows).toEqual([2, null]);
  });

  it("as marcas de corte e as do banco acompanham a linha quando uma de antes dela sai", () => {
    const marked = { rows, truncated: new Map([[2, new Set([2])]]), generated: new Map([[1, new Set([2])]]) };

    const saved = savedResultOf(marked, deleteRow(noEdits, 0), 3);

    expect(saved.truncated).toEqual(new Map([[1, new Set([2])]]));
    expect(saved.generated).toEqual(new Map([[0, new Set([2])]]));
  });
});

/**
 * `loja.pedido p JOIN loja.cliente c`: `p.id` (0, chave de pedido), `p.status` (1), `c.id` (2, chave de cliente) e `c.nome` (3). As
 * colunas da chave não se editam numa junção; o cliente 7 aparece em duas linhas.
 */
const join: EditTarget = {
  tables: [
    { schema: "loja", name: "pedido", key: [0], editable: true, reason: null },
    { schema: "loja", name: "cliente", key: [2], editable: true, reason: null },
  ],
  columns: [
    { table: 0, baseColumn: "id", editable: false, reason: "coluna da chave numa junção", nullable: false, generated: null },
    { table: 0, baseColumn: "status", editable: true, reason: null, nullable: true, generated: null },
    { table: 1, baseColumn: "id", editable: false, reason: "coluna da chave numa junção", nullable: false, generated: null },
    { table: 1, baseColumn: "nome", editable: true, reason: null, nullable: true, generated: null },
  ],
  rowOperations: false,
  oneAtATime: false,
};

const joined = [
  ["1", "aberta", "7", "Ana"],
  ["2", "aberta", "7", "Ana"],
  ["3", "fechada", "8", "Bia"],
  ["4", "aberta", null, null],
];

/** Editar a célula como a tela faz numa junção: com a linha da tabela da coluna. */
const editJoined = (edits: PendingEdits, row: number, column: number, value: string | null) => editCell(edits, row, column, value, joined[row][column], changeKeyOf(joined, join, row, column) ?? undefined);

describe("as pendências numa junção (RN-EDIT-002 e 004)", () => {
  it("a linha de uma tabela é a chave dela: a mesma em linhas diferentes da grade, nenhuma na calculada e na junção externa sem linha", () => {
    expect(changeKeyOf(joined, join, 0, 3)).toBe(changeKeyOf(joined, join, 1, 3));
    expect(changeKeyOf(joined, join, 0, 1)).not.toBe(changeKeyOf(joined, join, 1, 1));
    expect(changeKeyOf(joined, join, 3, 3)).toBeNull();
    expect(changeKeyOf(joined, { ...join, columns: [...join.columns.slice(0, 3), { ...join.columns[3], table: null }] }, 0, 3)).toBeNull();
  });

  it("a linha repetida muda em todas as linhas da grade e conta como uma alteração; editar de novo noutra linha troca a mesma pendência", () => {
    const once = editJoined(noEdits, 0, 3, "Ana Maria");
    const again = editJoined(once, 1, 3, "Ana Paula");

    expect(pendingCount(once)).toBe(1);
    expect(linkedCells(once, joined, join).cells.map(({ row, value }) => [row, value])).toEqual([[0, "Ana Maria"], [1, "Ana Maria"]]);
    expect(pendingCount(again)).toBe(1);
    expect(again.cells).toEqual([{ row: 0, column: 3, value: "Ana Paula", change: changeKeyOf(joined, join, 0, 3) }]);
    expect(pendingCell(linkedCells(again, joined, join), 1, 3)).toEqual({ value: "Ana Paula" });
    expect(editJoined(again, 1, 3, "Ana")).toEqual(noEdits);
    expect(undoCell(again, 1, 3, changeKeyOf(joined, join, 1, 3) ?? undefined)).toEqual(noEdits);
  });

  it("uma linha da grade editada em duas tabelas são duas alterações, cada uma pela chave da sua tabela, na ordem da primeira edição", () => {
    const edits = editJoined(editJoined(editJoined(noEdits, 0, 3, "Ana Maria"), 0, 1, "paga"), 2, 1, "paga");

    const plan = changesOf(edits, joined, join);

    expect(pendingCount(edits)).toBe(3);
    expect(plan.changes).toEqual([
      { kind: "update", table: 1, key: ["7"], set: [{ column: 3, value: "Ana Maria" }] },
      { kind: "update", table: 0, key: ["1"], set: [{ column: 1, value: "paga" }] },
      { kind: "update", table: 0, key: ["3"], set: [{ column: 1, value: "paga" }] },
    ]);
    expect(plan.origins.map((origin) => origin.kind === "row" && origin.row)).toEqual([0, 0, 2]);
  });

  it("no banco sem log, a alteração gravada sai sem levar a da outra tabela da mesma linha", () => {
    const edits = editJoined(editJoined(noEdits, 0, 3, "Ana Maria"), 0, 1, "paga");
    const plan = changesOf(edits, joined, join);

    expect(withoutApplied(edits, plan.origins, 1).cells).toEqual([{ row: 0, column: 1, value: "paga", change: changeKeyOf(joined, join, 0, 1) }]);
  });

  it("depois de salvar, todas as linhas que mostram a linha da tabela ficam com o valor salvo (RN-EDIT-009)", () => {
    const edits = editJoined(noEdits, 1, 3, "Ana Maria");

    const saved = savedResultOf({ rows: joined, truncated: new Map() }, linkedCells(edits, joined, join), 4);

    expect(saved.rows.map((row) => row[3])).toEqual(["Ana Maria", "Ana Maria", "Bia", null]);
  });
});

describe("\"Desfazer alteração\" nas células escolhidas (RN-EDIT-004 e RN-GRADE-001)", () => {
  it("tira as pendências das células escolhidas, devolve as linhas escolhidas marcadas e volta ao padrão as células escolhidas das novas", () => {
    let edits = editCell(editCell(noEdits, 0, 1, "paga", "aberta"), 1, 1, "x", "y");
    edits = deleteRow(edits, 2);
    const added = addRow(edits, { 0: "n0", 1: "n1" });
    edits = added.edits;
    const chosen = (row: number, column: number) => (row === 0 && column === 1) || row === 2 || (row === 3 && column === 1);

    const next = undoWhere(edits, edits, 3, chosen, (row) => row === 0 || row === 2 || row === 3);

    expect(next?.cells.map((cell) => [cell.row, cell.column])).toEqual([[1, 1]]);
    expect(next?.deleted).toEqual([]);
    expect(next?.added).toEqual([{ id: added.id, values: { 0: "n0" } }]);
  });

  it("nada a desfazer nas células escolhidas: nulo, e o menu deixa o item desabilitado", () => {
    const edits = editCell(noEdits, 0, 1, "paga", "aberta");

    expect(undoWhere(edits, edits, 1, (_row, column) => column === 0, () => true)).toBeNull();
  });
});

describe("histórico do Ctrl+Z nas pendências da grade", () => {
  it("desfaz a última alteração passo a passo e devolve discard quando só resta uma alteração sobrando", () => {
    let history: EditHistory = [];
    const s1 = editCell(noEdits, 0, 1, "paga", "aberta");
    history = pushEditHistory(noEdits, s1, history);
    const s2 = editCell(s1, 0, 0, "10", "1");
    history = pushEditHistory(s1, s2, history);
    const s3 = editCell(s2, 1, 1, "cancelada", "aberta");
    history = pushEditHistory(s2, s3, history);

    const step1 = undoLastEdit(s3, history);
    expect(step1).toEqual({ kind: "restore", edits: s2, history: [noEdits, s1] });
    if (step1.kind !== "restore") return;

    const step2 = undoLastEdit(step1.edits, step1.history);
    expect(step2).toEqual({ kind: "restore", edits: s1, history: [noEdits] });
    if (step2.kind !== "restore") return;

    // Só resta uma alteração sobrando: desfazer descarta tudo.
    expect(undoLastEdit(step2.edits, step2.history)).toEqual({ kind: "discard" });
  });

  it("ignora transições sem efeito e limpa o histórico quando não sobram pendências", () => {
    const s1 = editCell(noEdits, 0, 1, "paga", "aberta");
    const h1 = pushEditHistory(noEdits, s1, []);
    expect(pushEditHistory(s1, editCell(s1, 0, 1, "paga", "aberta"), h1)).toBe(h1);
    expect(pushEditHistory(s1, editCell(s1, 0, 1, "aberta", "aberta"), h1)).toEqual([]);
    expect(undoLastEdit(noEdits, [])).toEqual({ kind: "none" });
  });

  it("sem histórico (ex.: após desfazer pelo menu ou gravação parcial), desfaz a última pendência e descarta tudo quando só resta uma", () => {
    const two = editCell(editCell(noEdits, 0, 1, "paga", "aberta"), 1, 1, "cancelada", "aberta");
    const first = undoLastEdit(two, []);
    expect(first).toEqual({ kind: "restore", edits: editCell(noEdits, 0, 1, "paga", "aberta"), history: [] });
    if (first.kind !== "restore") return;

    expect(undoLastEdit(first.edits, first.history)).toEqual({ kind: "discard" });
  });
});
