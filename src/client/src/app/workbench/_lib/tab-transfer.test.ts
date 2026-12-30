import { describe, expect, it } from "vitest";

import { readTransfer, serializeTab, type TabSnapshot } from "./tab-transfer";
import { Random } from "./variables/random";
import { ScriptRun } from "./variables/run";
import { readScript } from "./variables/script";
import type { RowsState, RunnerState } from "./use-query-runner";
import type { QueryTab } from "./workbench-model";

const tab: QueryTab = { id: "6f1c1f62-5d2b-4d36-9a37-2f6f0c7a1b10", title: "consulta-3.sql", connectionId: "c-1", sessionId: "velha", sql: "select 1", table: undefined };

const rows: RowsState = {
  status: "rows",
  id: 4,
  target: { sql: "select * from pedido", offset: 10, engine: 1 },
  columns: [
    { name: "id", type: "integer", kind: "number" },
    { name: "nota", type: "text", kind: "text" },
  ],
  rows: [
    ["1", null],
    ["2", "<b>texto</b>"],
  ],
  truncated: new Map([[1, new Set([1])]]),
  hasMore: true,
  totalRows: null,
  elapsedMs: 12.5,
  pages: 1,
  loadingMore: false,
  cancelling: false,
  cursorClosed: false,
  total: null,
  counting: false,
  resultId: "r-9",
  readOnly: null,
};

function snapshot(overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    tab,
    sessionId: "s-42",
    editor: { sql: "select * from pedido\nwhere id > 1", anchor: 7, head: 13 },
    state: rows,
    memory: { layout: { mode: "maximized", resultPercent: 70 }, grid: { key: "[]", widths: { 0: 120 } } },
    ...overrides,
  };
}

/** Ida e volta, como pelo processo principal: o que passa por IPC é dado puro (sem Map, sem Set, sem função). */
const roundTrip = (value: unknown) => readTransfer(JSON.parse(JSON.stringify(value)));

describe("serializeTab e readTransfer: a aba passa para outra janela como estava (RN-ABAS-002)", () => {
  it("leva o texto que está no EDITOR (e não a cópia atrasada da aba), a seleção, a sessão, o resultado com o cursor aberto e o que a tela lembrava", () => {
    const transfer = serializeTab(snapshot());
    expect(transfer).not.toBeNull();

    const adopted = roundTrip(transfer);
    expect(adopted?.tab).toEqual({ ...tab, sql: "select * from pedido\nwhere id > 1", sessionId: "s-42" });
    expect(adopted?.selection).toEqual({ anchor: 7, head: 13 });
    expect(adopted?.state).toEqual(rows);
    expect(adopted?.memory).toEqual({ layout: { mode: "maximized", resultPercent: 70 }, grid: { key: "[]", widths: { 0: 120 } } });
  });

  it("RN-GRADE-025, 026 e 031: a ordem e as colunas ocultas da grade e a visão de registro vão com a aba", () => {
    const memory = { gridColumns: [{ key: "[id]", order: [1, 0], hidden: [0], emptied: [1] }], recordView: true };
    expect(roundTrip(serializeTab(snapshot({ memory })))?.memory).toEqual(memory);
  });

  it("RN-ABAS-016: a aba leva o lugar do resultado (a aba do resultado vai junto); a que não o tem chega sem ele, no painel", () => {
    for (const resultPlace of ["panel", "tab", "window"] as const) expect(roundTrip(serializeTab(snapshot({ tab: { ...tab, resultPlace } })))?.tab.resultPlace).toBe(resultPlace);
    expect(roundTrip(serializeTab(snapshot()))?.tab).not.toHaveProperty("resultPlace");
    // Um lugar que a tela não conhece não é uma aba: a janela não a abre.
    const transfer = serializeTab(snapshot()) as unknown as { tab: Record<string, unknown> };
    expect(roundTrip({ ...transfer, tab: { ...transfer.tab, resultPlace: "flutuante" } })).toBeNull();
  });

  it("RN-ABAS-016: a janela do resultado que não fechou a tempo vai dita na passagem, e a janela que recebe a lê; sem ela, a passagem não diz nada", () => {
    const transfer = serializeTab(snapshot({ tab: { ...tab, resultPlace: "panel" } }));
    expect(roundTrip(transfer)?.resultWindowLost).toBe(false);
    expect(roundTrip({ ...transfer, resultWindowLost: true })?.resultWindowLost).toBe(true);
    expect(roundTrip({ ...transfer, resultWindowLost: "sim" })).toBeNull();
  });

  it("o resultado filtrado leva o filtro com o comando e diz como ele entrou (RN-GRADE-011): Executar de novo na outra janela repete os dois", () => {
    const filtered: RowsState = { ...rows, target: { ...rows.target, filter: `"nota" IS NULL ORDER BY "id" DESC` }, filterApplied: "wrapped", readOnly: "o filtro foi aplicado por fora do comando" };

    expect(roundTrip(serializeTab(snapshot({ state: filtered })))?.state).toEqual(filtered);
  });

  it("o resultado de leitura leva o `read` da página (RN-EXPORT-002): o \"Exportar…\" continua valendo na outra janela", () => {
    const read: RowsState = { ...rows, read: true };

    expect(roundTrip(serializeTab(snapshot({ state: read })))?.state).toEqual(read);
  });

  it("as células cortadas voltam como mapa de conjuntos, e o resultado volta parado (sem carregar, contar nem cancelar)", () => {
    const state = roundTrip(serializeTab(snapshot()))?.state as RowsState;
    expect(state.truncated.get(1)?.has(1)).toBe(true);
    expect([state.loadingMore, state.counting, state.cancelling]).toEqual([false, false, false]);
  });

  it("a aba de uma tabela, sem editor, leva a vista, o banco e o filtro dos Registros; o texto continua o da aba", () => {
    const tableTab: QueryTab = { ...tab, sql: "", database: "vendas", table: { schema: "public", name: "pedido", view: "data" } };
    const adopted = roundTrip(serializeTab(snapshot({ tab: tableTab, editor: null, memory: { records: { draft: "id > 3", query: { where: "id > 3", sort: null } } } })));

    expect(adopted?.tab).toEqual({ ...tableTab, sessionId: "s-42" });
    expect(adopted?.selection).toBeNull();
    expect(adopted?.memory.records).toEqual({ draft: "id > 3", query: { where: "id > 3", sort: null } });
  });

  it("a aba de uma rotina leva qual é a rotina, com e sem o que separa as sobrecargas (RN-ROTINA-005)", () => {
    for (const same of [{ identifier: "16402", signature: "(integer)" }, { identifier: null, signature: null }]) {
      const routineTab: QueryTab = { ...tab, sql: "", database: "vendas", routineTarget: { schema: "loja", name: "calcula", kind: "function", ...same } };

      expect(roundTrip(serializeTab(snapshot({ tab: routineTab, editor: null, state: { status: "idle" }, memory: {} })))?.tab).toEqual({ ...routineTab, sessionId: "s-42" });
    }
  });

  it("a aba de um banco leva a vista Replicates e o replicate escolhido (RN-REPL-007)", () => {
    const databaseTab: QueryTab = { ...tab, sql: "", databaseTarget: { name: "loja", view: "replicates", replicate: "r_cliente" } };

    expect(roundTrip(serializeTab(snapshot({ tab: databaseTab, editor: null })))?.tab).toEqual({ ...databaseTab, sessionId: "s-42" });
  });

  it.each<[string, RunnerState]>([
    ["sem resultado", { status: "idle" }],
    ["linhas afetadas", { status: "affected", rowsAffected: 3, elapsedMs: 4 }],
    ["cancelado", { status: "cancelled" }],
    ["aviso", { status: "notice", message: "A seleção tem 2 comandos." }],
    ["erro do banco", { status: "error", source: "database", title: "Erro do banco", message: "relation \"x\" does not exist", sqlState: "42P01", errorAt: 14 }],
    ["erro de driver", { status: "error", source: "driver", title: "Driver", message: null, sqlState: null, errorAt: null, driverID: "db2" }],
  ])("leva o estado %s como estava", (_, state) => {
    expect(roundTrip(serializeTab(snapshot({ state })))?.state).toEqual(state);
  });

  it.each<[string, RunnerState]>([
    ["executando", { status: "running", cancelling: false, previous: null }],
    ["carregando mais", { ...rows, loadingMore: true }],
    ["contando", { ...rows, counting: true }],
  ])("a aba com comando em andamento (%s) não passa: a resposta chegaria à janela que ela deixou", (_, state) => {
    expect(serializeTab(snapshot({ state }))).toBeNull();
  });

  it("recusa o que não é uma aba: outra versão, id que não é UUID, campo a mais no lugar errado, posição negativa", () => {
    const good = serializeTab(snapshot());
    expect(readTransfer({ ...good, version: 2 })).toBeNull();
    expect(readTransfer({ ...good, tab: { ...good?.tab, id: "../../etc" } })).toBeNull();
    expect(readTransfer({ ...good, editor: { anchor: -1, head: 0 } })).toBeNull();
    expect(readTransfer({ ...good, result: { status: "rows" } })).toBeNull();
    expect(readTransfer({ ...good, memory: { layout: { mode: "tela-cheia", resultPercent: 50 } } })).toBeNull();
    expect(readTransfer("aba")).toBeNull();
    expect(readTransfer(null)).toBeNull();
  });

  it("a aba de um script leva o id, o nome e o texto salvo; o ponto da mudança não salva é refeito pelo texto do editor (RN-SCRIPT-001)", () => {
    const script = { id: "0199c3a0-0000-7000-8000-000000000001", name: "Fechamento", savedSql: "select 1", savedConnectionId: tab.connectionId!, dirty: false };
    const edited = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", script }, editor: { sql: "select 2", anchor: 0, head: 0 } })));
    const same = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", script: { ...script, dirty: true } }, editor: { sql: "select 1", anchor: 0, head: 0 } })));

    expect(edited?.tab.script).toEqual({ ...script, dirty: true });
    expect(edited?.tab.title).toBe("Fechamento");
    expect(same?.tab.script).toEqual(script);
  });

  it("a aba que trocou de banco leva o banco novo, e o script leva o banco em que foi salvo: o ponto continua aceso do outro lado (RN-ARVORE-007)", () => {
    const script = { id: "0199c3a0-0000-7000-8000-000000000001", name: "Fechamento", savedSql: "select 1", savedConnectionId: tab.connectionId!, savedDatabase: "mes2", dirty: true };
    const moved = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", database: "vendas", sessionId: null, script }, sessionId: null, editor: { sql: "select 1", anchor: 0, head: 0 } })));
    const back = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", database: "mes2", script }, editor: { sql: "select 1", anchor: 0, head: 0 } })));

    expect(moved?.tab.database).toBe("vendas");
    expect(moved?.tab.script).toEqual(script);
    expect(back?.tab.script).toEqual({ ...script, dirty: false });
  });

  it("o script leva a conexão em que foi salvo, e o genérico vai genérico: o ponto do outro lado conta a conexão da aba, menos no genérico (RN-SCRIPT-003 e 005)", () => {
    const other = "0199c3a0-0000-7000-8000-0000000000c2";
    const script = { id: "0199c3a0-0000-7000-8000-000000000001", name: "Fechamento", savedSql: "select 1", savedConnectionId: other, dirty: true };
    const moved = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", script }, editor: { sql: "select 1", anchor: 0, head: 0 } })));
    const generic = { id: script.id, name: "Fechamento", savedSql: "select 1", generic: true as const, dirty: false };
    const movedGeneric = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", script: generic }, editor: { sql: "select 1", anchor: 0, head: 0 } })));

    expect(moved?.tab.script).toEqual(script);
    expect(movedGeneric?.tab.script).toEqual(generic);
    // Só `true` diz genérico: outro valor no lugar dele é aba fora do formato.
    const good = serializeTab(snapshot({ tab: { ...tab, script } }))!;
    expect(readTransfer({ ...good, tab: { ...good.tab, script: { ...good.tab.script, generic: false } } })).toBeNull();
  });

  it("o script leva a pasta que a aba lembra, e sem ela vai sem; o que não é um id é aba fora do formato (RN-SCRIPT-010)", () => {
    const folderId = "0199ec00-0000-7000-8000-000000000001";
    const script = { id: "0199c3a0-0000-7000-8000-000000000001", name: "Fechamento", savedSql: "select 1", savedConnectionId: tab.connectionId!, folderId, dirty: false };
    const moved = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", script }, editor: { sql: "select 1", anchor: 0, head: 0 } })));
    const withoutFolder = { id: script.id, name: script.name, savedSql: script.savedSql, savedConnectionId: script.savedConnectionId, dirty: false };
    const unknown = roundTrip(serializeTab(snapshot({ tab: { ...tab, title: "Fechamento", script: withoutFolder }, editor: { sql: "select 1", anchor: 0, head: 0 } })));

    expect(moved?.tab.script).toEqual(script);
    expect(unknown?.tab.script).not.toHaveProperty("folderId");
    const good = serializeTab(snapshot({ tab: { ...tab, script } }))!;
    expect(readTransfer({ ...good, tab: { ...good.tab, script: { ...good.tab.script, folderId: "../pasta" } } })).toBeNull();
  });

  it("a aba sem conexão (o script cuja conexão sumiu, RN-SCRIPT-003) passa sem conexão", () => {
    const adopted = roundTrip(serializeTab(snapshot({ tab: { ...tab, connectionId: null, sessionId: null } })));

    expect(adopted?.tab.connectionId).toBeNull();
  });

  it("a seleção que passa do fim do texto (o texto mudou) fica no fim dele", () => {
    const adopted = roundTrip(serializeTab(snapshot({ editor: { sql: "select 1", anchor: 2, head: 400 } })));
    expect(adopted?.selection).toEqual({ anchor: 2, head: 8 });
  });
});

describe("a aba de consulta que salvou a edição vai com a grade salva (RN-EDIT-009)", () => {
  it("as células que o banco preencheu numa linha nova salva vão marcadas, e voltam como mapa de conjuntos", () => {
    const saved: RowsState = { ...rows, cursorClosed: true, generated: new Map([[1, new Set([0])]]) };

    const state = roundTrip(serializeTab(snapshot({ state: saved })))?.state as RowsState;

    expect(state.generated?.get(1)?.has(0)).toBe(true);
    expect(state.cursorClosed).toBe(true);
  });

  it("o resultado sem marca nenhuma volta sem o campo, como ia antes", () => {
    expect(roundTrip(serializeTab(snapshot()))?.state).not.toHaveProperty("generated");
    expect(roundTrip(serializeTab(snapshot()))?.state).not.toHaveProperty("sourceRows");
  });

  it("a linha de cada linha no resultado da API vai junto: copiar a célula cortada pede a linha certa na outra janela (RN-SQL-017)", () => {
    const saved: RowsState = { ...rows, cursorClosed: true, sourceRows: [1, null] };

    const state = roundTrip(serializeTab(snapshot({ state: saved })))?.state as RowsState;

    expect(state.sourceRows).toEqual([1, null]);
  });
});

describe("o comando com variáveis e os valores da aba passam com ela (RN-VAR-023 e 033)", () => {
  const sent = {
    sql: "select * from pedido where id = $1 and ids in ($2, $3)",
    params: [
      { type: "number" as const, value: "7", variable: "id", item: null },
      { type: "number" as const, value: "1", variable: "ids", item: 0 },
      { type: "number" as const, value: "2", variable: "ids", item: 1 },
    ],
    replacements: [
      { name: "id", kind: "parameter" as const, start: 28, end: 31, sentStart: 28, sentEnd: 30, firstParameter: 0, parameterCount: 1 },
      { name: "ids", kind: "list" as const, start: 41, end: 45, sentStart: 40, sentEnd: 46, firstParameter: 1, parameterCount: 2 },
    ],
  };
  const bound: RowsState = { ...rows, target: { sql: "select * from pedido where id = @id and ids in (@ids)", offset: 10, engine: 1, sent } };

  it("o texto do editor, o enviado, os parâmetros e o mapa das posições chegam inteiros", () => {
    const state = roundTrip(serializeTab(snapshot({ state: bound })))?.state as RowsState;
    expect(state.target).toEqual(bound.target);
  });

  it("um parâmetro com uma terceira chave estranha não atravessa: o schema não o aceita calado", () => {
    const transfer = JSON.parse(JSON.stringify(serializeTab(snapshot({ state: bound })))) as { result: { target: { sent: { params: object[] } } } };
    transfer.result.target.sent.params[0] = { type: "bitcoin", value: "7", variable: "id", item: null };
    expect(readTransfer(transfer)).toBeNull();
  });

  it("os valores da aba vão e voltam, com o contador de avaliações", () => {
    const model = readScript("let x = 5\nconst nome = 'Ana'\nlet ids = [1, 2]", undefined, { blankLines: true });
    const run = new ScriptRun(model, { random: new Random([1, 2, 3, 4]), clock: () => 0, now: () => 1 });
    for (const item of model.items) run.evaluate(item.index);
    const values = { values: run.tab, counter: run.counter };

    const adopted = roundTrip(serializeTab(snapshot({ values })));
    expect(adopted?.values.counter).toBe(3);
    expect([...(adopted?.values.values.keys() ?? [])].sort()).toEqual(["ids", "nome", "x"]);
    expect(adopted?.values.values.get("nome")?.value).toEqual(run.tab.get("nome")?.value);
  });

  it("a aba sem valores chega sem valores", () => {
    expect(roundTrip(serializeTab(snapshot()))?.values.values.size).toBe(0);
  });
});
