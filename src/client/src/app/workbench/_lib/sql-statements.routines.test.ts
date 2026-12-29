import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { fixtureEngine } from "@/lib/testing/fixture-engines";

import { scriptStatements, statementCount } from "./sql-statements";

/*
 * RN-SQL-001: em que comandos um texto se separa em cada banco, pela fixture escrita à mão (`src/test-fixtures/statements/routines.json`), que a API lê também e em que tem
 * de contar igual: a rotina é um comando só até o fim do corpo, e o `DROP` que vem depois dela é outro.
 */

type Case = { engine: string; sql: string; statements: string[]; note?: string };

const { cases } = JSON.parse(readFileSync(new URL("../../../../../../src/test-fixtures/statements/routines.json", import.meta.url), "utf8")) as { cases: Case[] };
const oracle = fixtureEngine("oracle");

describe("os comandos de um texto com rotinas (RN-SQL-001)", () => {
  it.each(cases.map(({ engine, sql, statements }) => [engine, sql, statements] as const))("%s: %j", (name, sql, statements) => {
    const engine = fixtureEngine(name);

    expect(scriptStatements(sql, engine).map((statement) => statement.text)).toEqual(statements);
    expect(statementCount(sql, engine)).toBe(statements.length);
  });

  it("a fixture tem um DROP depois da rotina em todos os bancos que conectam", () => {
    expect(new Set(cases.filter(({ sql }) => sql.includes("DROP TABLE")).map(({ engine }) => engine)).size).toBe(11);
  });

  it("no Oracle o comando do script é o trecho do texto, sem a barra e com o `;` do bloco", () => {
    const sql = "BEGIN NULL; END;\n/\n\nSELECT 4\n/\n2 FROM dual;";

    for (const { text, start, end } of scriptStatements(sql, oracle)) expect(sql.slice(start, end)).toBe(text);
    expect(scriptStatements(sql, oracle).map(({ text }) => text)).toEqual(["BEGIN NULL; END;", "SELECT 4\n/\n2 FROM dual"]);
  });

  // O texto é 16 vezes maior: o custo linear fica perto de 16, e o quadrático, de 256. A folga é para a máquina ocupada.
  it.each([
    ["blocos separados pela barra", "CREATE OR REPLACE PROCEDURE p AS BEGIN NULL; END;\n/\n", ""],
    ["divisões numa linha só de um bloco", " x := 1 / 2 / 3 + aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa;", "BEGIN"],
  ])("o custo cresce com o tamanho do texto, e não com o quadrado dele: %s", (_, piece, opening) => {
    const best = (count: number) => {
      const sql = `${opening}${piece.repeat(count)}${opening === "" ? "" : " END;"}`;
      return Math.min(
        ...Array.from({ length: 5 }, () => {
          const start = performance.now();
          scriptStatements(sql, oracle);
          return performance.now() - start;
        }),
      );
    };
    best(1_500);

    expect(best(24_000) / best(1_500)).toBeLessThan(80);
  });
});
