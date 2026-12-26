import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createQueryClient } from "@/lib/api/query-client";

import { createQueryRunner, type FinishedCommand } from "./use-query-runner";
import { inlineEvaluator } from "./variables/evaluator-inline";

// RN-NOTIF-001 e 002: o executor conta que um comando da pessoa terminou, com o tempo que ela esperou e a conta de linhas. A API é simulada pelo `fetch`, e cada
// resposta anda o relógio o que ela "demora".
const base = "http://127.0.0.1:51234/";
const sessions = "api/user/database-sessions";
const queries = `POST ${sessions}/s1/queries`;
const variableQuery = `POST ${sessions}/s1/queries/variable`;
const bridge = { getApiConfig: async () => ({ baseUrl: base.slice(0, -1), token: "token-de-teste" }), onApiExit: () => () => {}, restartApi: async () => {} };

let clock = 0;

const json = (body: unknown, status = 200) => Response.json(body, { status });
const problem = (status: number, type: string, extra: Record<string, unknown> = {}) => new Response(JSON.stringify({ type, title: `Título de ${type}`, status, ...extra }), { status });
const page = (rows: string[][] = [["1"]], extra: Record<string, unknown> = {}) =>
  json({ columns: [{ name: "id", type: "int8", kind: "number" }], rows, hasMore: false, elapsedMs: 40, truncatedCells: [], rowsAffected: null, resultID: "r1", ...extra });
const value = (text: string) => json({ columns: [{ name: "id", type: "int8", kind: "number" }], rows: [[text]], elapsedMs: 7 });
const affected = (rowsAffected: number) => json({ columns: null, rows: null, hasMore: false, elapsedMs: 40, truncatedCells: [], rowsAffected });
const databaseError = () => problem(422, "SQL_EXECUTION_FAILED", { detail: "relation does not exist", sqlState: "42P01" });

function setup() {
  const answers: { route: string; answer: Response | (() => Promise<Response>); ms: number }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method ?? "GET"} ${url.replace(base, "")}`;
    const index = answers.findIndex((candidate) => candidate.route === route);
    if (index < 0) throw new Error(`Sem resposta combinada para ${route}`);
    const [{ answer, ms }] = answers.splice(index, 1);
    clock += ms;
    return typeof answer === "function" ? answer() : answer;
  });
  const on = (route: string, answer: Response | (() => Promise<Response>), ms = 0) => void answers.push({ route, answer, ms });
  const toast = { success: vi.fn(), warning: vi.fn(), error: vi.fn() };
  const ends: FinishedCommand[] = [];
  const runner = createQueryRunner({ connectionId: "c1", queryClient: createQueryClient(toast), toast, onSession: () => {}, evaluator: inlineEvaluator(), onFinished: (end) => void ends.push(end) });
  on(`POST ${sessions}`, json({ id: "s1", database: "mes" }, 201), 5_000);
  return { on, runner, ends };
}

const command = (sql: string) => ({ sql, offset: 0, engine: 1 as const });
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  clock = 1_000;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("window", { prism: bridge });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("um comando terminou", () => {
  it("com linhas: a conta das que vieram, e o tempo que a pessoa esperou, com a abertura da sessão", async () => {
    const { on, runner, ends } = setup();
    on(queries, page([["1"], ["2"]]), 40_000);

    await runner.run(command("select * from pedidos"));

    expect(ends).toEqual([{ outcome: "done", elapsedMs: 45_000, rows: { count: 2, more: false } }]);
  });

  it("com mais linhas no banco, diz que há mais; o que gravou e devolveu linhas diz o total", async () => {
    const { on, runner, ends } = setup();
    on(queries, page([["1"], ["2"]], { hasMore: true }));
    on(queries, page([["1"], ["2"]], { totalRows: 900 }));

    await runner.run(command("select * from pedidos"));
    await runner.run(command("update pedidos set a = 1 returning id"));

    expect(ends.map(({ rows }) => rows)).toEqual([
      { count: 2, more: true },
      { count: 900, more: false },
    ]);
  });

  it("sem linhas: as que ele alterou; sem conta nenhuma (o banco não diz), nada", async () => {
    const { on, runner, ends } = setup();
    on(queries, affected(7));
    on(queries, affected(-1));

    await runner.run(command("delete from pedidos"));
    await runner.run(command("create table t (a int)"));

    expect(ends.map(({ rows }) => rows)).toEqual([{ count: 7, more: false }, null]);
  });

  it("com erro: só que houve erro, sem a mensagem do banco", async () => {
    const { on, runner, ends } = setup();
    on(queries, databaseError(), 60_000);

    await runner.run(command("select * from nada"));

    expect(ends).toEqual([{ outcome: "error", elapsedMs: 65_000, rows: null }]);
  });

  it("cada comando tem o seu tempo", async () => {
    const { on, runner, ends } = setup();
    on(queries, page(), 40_000);
    on(queries, page(), 2_000);

    await runner.run(command("select 1"));
    clock += 500_000;
    await runner.run(command("select 2"));

    expect(ends.map(({ elapsedMs }) => elapsedMs)).toEqual([45_000, 2_000]);
  });

  it("contar o total também é comando da pessoa; carregar mais linhas, não", async () => {
    const { on, runner, ends } = setup();
    on(queries, page([["1"]], { hasMore: true }));
    on(`POST ${sessions}/s1/queries/next`, json({ rows: [["2"]], hasMore: true, truncatedCells: [] }), 90_000);
    on(`POST ${sessions}/s1/queries/count`, json({ total: 5_000 }), 50_000);
    await runner.run(command("select * from pedidos"));
    ends.length = 0;

    await runner.loadMore();
    expect(ends).toEqual([]);

    await runner.countTotal();
    expect(ends).toEqual([{ outcome: "done", elapsedMs: 50_000, rows: { count: 5_000, more: false } }]);
  });
});

describe("o que não é o fim de um comando", () => {
  it("cancelado pela pessoa: nada, também quando o cancelamento chega tarde e o comando termina", async () => {
    for (const answer of [problem(422, "SQL_EXECUTION_FAILED", { outcome: "canceled" }), problem(422, "SQL_EXECUTION_FAILED", { outcome: "unknown" }), page()]) {
      const { on, runner, ends } = setup();
      let respond: (response: Response) => void = () => {};
      on(queries, () => new Promise((resolve) => (respond = resolve)), 60_000);
      on(`POST ${sessions}/s1/queries/cancel`, new Response(null, { status: 204 }));

      const running = runner.run(command("select pg_sleep(60)"));
      await vi.waitFor(() => expect(runner.sessionOf()).toBe("s1"));
      await settled();
      await runner.cancel();
      respond(answer);
      await running;

      expect(ends).toEqual([]);
    }
  });

  it("a aba solta no meio (fechada, desconectada, o cofre bloqueado): nada", async () => {
    const { on, runner, ends } = setup();
    let respond: (response: Response) => void = () => {};
    on(queries, () => new Promise((resolve) => (respond = resolve)), 60_000);

    const running = runner.run(command("select pg_sleep(60)"));
    await vi.waitFor(() => expect(runner.sessionOf()).toBe("s1"));
    await settled();
    runner.retire();
    respond(page());
    await running;

    expect(ends).toEqual([]);
  });

  it("nada a enviar, ou mais de um comando na seleção: nada", async () => {
    const { runner, ends } = setup();

    await runner.run(command("  "));
    await runner.run(command("select 1; select 2"));

    expect(ends).toEqual([]);
  });
});

describe("a atualização automática", () => {
  it("ninguém espera a execução dela: nada, nem quando dá erro", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { on, runner, ends } = setup();
      on(queries, page(), 1_000);
      await runner.run(command("select 1"));
      ends.length = 0;

      runner.autoRefresh.start(5_000);
      on(queries, page(), 90_000);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(runner.getState().status).toBe("rows");
      on(queries, databaseError(), 90_000);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(runner.getState().status).toBe("error");

      expect(ends).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("o 'carregar mais' de antes não deixa o tempo dele para ela", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { on, runner, ends } = setup();
      on(queries, page([["1"]], { hasMore: true }));
      on(`POST ${sessions}/s1/queries/next`, json({ rows: [["2"]], hasMore: true, truncatedCells: [] }), 1_000);
      await runner.run(command("select 1"));
      await runner.loadMore();
      ends.length = 0;

      runner.autoRefresh.start(5_000);
      on(queries, databaseError(), 90_000);
      await vi.advanceTimersByTimeAsync(5_000);

      expect(runner.getState().status).toBe("error");
      expect(ends).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("o script", () => {
  it("é um só, no fim, com o tempo dele inteiro e sem conta de linhas", async () => {
    const { on, runner, ends } = setup();
    on(queries, page(), 20_000);
    on(queries, affected(3), 20_000);

    await runner.runScript([command("select 1"), command("delete from t")]);

    expect(ends).toEqual([{ outcome: "done", elapsedMs: 45_000, rows: null }]);
  });

  it("parado na pergunta de erro, avisa: ele espera a pessoa; o tempo recomeça na resposta dela, e o fim com um comando com erro é 'com erro'", async () => {
    const { on, runner, ends } = setup();
    on(queries, databaseError(), 60_000);
    on(queries, page(), 40_000);

    const running = runner.runScript([command("select 1 from nada"), command("select 2")]);
    await vi.waitFor(() => expect(runner.script.getState()?.phase).toBe("paused"));
    expect(ends).toEqual([{ outcome: "error", elapsedMs: 65_000, rows: null }]);

    clock += 900_000;
    runner.script.decide("skip");
    await running;

    expect(ends.slice(1)).toEqual([{ outcome: "error", elapsedMs: 40_000, rows: null }]);
  });

  it("'Parar' na pergunta não avisa de novo: a pessoa acabou de responder", async () => {
    const { on, runner, ends } = setup();
    on(queries, databaseError(), 60_000);

    const running = runner.runScript([command("select 1 from nada"), command("select 2")]);
    await vi.waitFor(() => expect(runner.script.getState()?.phase).toBe("paused"));
    runner.script.decide("stop");
    await running;

    expect(ends).toHaveLength(1);
  });

  it("a conexão que não abre no primeiro comando também é um fim com erro", async () => {
    const { runner, ends } = setup();
    vi.stubGlobal("fetch", async () => {
      clock += 31_000;
      return problem(502, "DATABASE_CONNECTION_FAILED", { detail: "timeout" });
    });

    await runner.runScript([command("select 1")]);

    expect(ends).toEqual([{ outcome: "error", elapsedMs: 31_000, rows: null }]);
  });
});

describe("com variáveis", () => {
  const range = (text: string, at: number) => ({ doc: { text, blankLines: true }, engine: 1 as const, from: at, to: at });

  it("a consulta da variável e o comando que a usa são uma espera só", async () => {
    const { on, runner, ends } = setup();
    on(variableQuery, value("7"), 20_000);
    on(queries, page([["1"], ["2"]]), 20_000);
    const text = "let id = (select max(id) from pedido)\n\nselect * from item where pedido = @id";

    await runner.runItem(range(text, text.length));

    expect(ends).toEqual([{ outcome: "done", elapsedMs: 45_000, rows: { count: 2, more: false } }]);
  });

  it("só a declaração, com uma consulta: termina sem conta de linhas; com erro nela, 'com erro'", async () => {
    const { on, runner, ends } = setup();
    const text = "let id = (select max(id) from pedido)";
    on(variableQuery, value("7"), 20_000);
    await runner.runItem(range(text, 1));
    on(variableQuery, databaseError(), 20_000);
    await runner.runItem(range(text, 1));

    expect(ends).toEqual([
      { outcome: "done", elapsedMs: 25_000, rows: null },
      { outcome: "error", elapsedMs: 20_000, rows: null },
    ]);
  });
});
