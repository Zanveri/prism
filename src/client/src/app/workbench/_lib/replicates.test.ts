import { describe, expect, it } from "vitest";

import { replicatesInfoSchema, type Replicate } from "./replicates.schema";
import {
  conflictText,
  dateText,
  filterReplicates,
  frequencyText,
  isReplicateActive,
  isSameDatabase,
  kindText,
  modeText,
  replicatesOfDatabase,
  replicatesOfTable,
  scopeText,
  serversText,
  stateText,
  supportsReplicates,
  tablesText,
} from "./replicates";

const participant = { server: "g_matriz", state: "Active", mode: "P", asTableOwner: false, database: "matriz", owner: "loja", table: "cliente", select: null };

const replicate = (over: Partial<Replicate> = {}): Replicate => ({
  id: 1,
  name: "r_cliente",
  state: "Active",
  master: true,
  shadowOf: null,
  conflictRule: "A",
  secondaryConflictRule: null,
  storedProcedure: null,
  frequency: { type: "C", days: null, hours: null, minutes: null },
  scope: "T",
  ats: false,
  ris: false,
  fireTriggers: false,
  fullRow: true,
  createdAt: null,
  modifiedAt: null,
  sets: null,
  participants: [participant, { ...participant, server: "g_filial", database: "filial", mode: "R" }],
  ...over,
});

const at = (type: string | null, days: number | null = 0, hours: number | null = 0, minutes: number | null = 0) => frequencyText({ type, days, hours, minutes });

/** Sem o nome deste servidor, os participantes de todos contam. */
const all = (replicates: Replicate[]) => ({ server: null, replicates });

describe("os replicates de onde (RN-REPL-005 e 008)", () => {
  it("só o Informix os tem", () => {
    expect([1, 2, 3, 4, 5, undefined].map((engine) => supportsReplicates(engine as never))).toEqual([false, false, true, false, false, false]);
  });

  it("do banco: os que têm um participante nele, sem diferenciar a caixa nem o servidor escrito depois do nome", () => {
    const list = [replicate(), replicate({ name: "r_outro", participants: [{ ...participant, database: "estoque" }] })];

    expect(replicatesOfDatabase(all(list), "filial").map((item) => item.name)).toEqual(["r_cliente"]);
    expect(replicatesOfDatabase(all(list), "ESTOQUE@servidor").map((item) => item.name)).toEqual(["r_outro"]);
    expect(replicatesOfDatabase(all(list), "nenhum")).toEqual([]);
    expect(isSameDatabase(null, "matriz")).toBe(false);
  });

  it("da tabela: o banco, o dono e o nome dela no mesmo participante", () => {
    const list = [
      replicate(),
      replicate({ name: "r_outro_dono", participants: [{ ...participant, owner: "outro" }] }),
      // O banco é de um participante e a tabela é de outro: não é esta tabela.
      replicate({ name: "r_cruzado", participants: [{ ...participant, table: "pedido" }, { ...participant, database: "filial" }] }),
    ];

    expect(replicatesOfTable(all(list), { database: "matriz", schema: "loja", name: "cliente" }).map((item) => item.name)).toEqual(["r_cliente"]);
    expect(replicatesOfTable(all(list), { database: "matriz", schema: "loja", name: "Cliente" })).toEqual([]);
  });

  it("o replicate entre outros servidores não é deste, mesmo com o banco, o dono e a tabela de mesmo nome", () => {
    const list = [replicate(), replicate({ name: "r_das_filiais", participants: ["g_filial", "g_deposito"].map((server) => ({ ...participant, server })) })];
    const table = { database: "matriz", schema: "loja", name: "cliente" };

    expect(replicatesOfDatabase({ server: "g_matriz", replicates: list }, "matriz").map((item) => item.name)).toEqual(["r_cliente"]);
    expect(replicatesOfTable({ server: "g_matriz", replicates: list }, table).map((item) => item.name)).toEqual(["r_cliente"]);
    // Sem o banco dizer qual é este servidor, nenhum se esconde.
    expect(replicatesOfDatabase(all(list), "matriz")).toHaveLength(2);
    expect(replicatesOfTable(all(list), table)).toHaveLength(2);
  });

  it("o filtro procura no nome, na tabela, no servidor e no estado, sem caixa nem acento", () => {
    const list = [replicate(), replicate({ name: "r_estoque", state: "Suspend", participants: [{ ...participant, server: "g_deposito", table: "situação" }] })];
    const names = (text: string) => filterReplicates(list, text).map((item) => item.name);

    expect(names("  ")).toEqual(["r_cliente", "r_estoque"]);
    expect(names("R_CLI")).toEqual(["r_cliente"]);
    expect(names("SITUACAO")).toEqual(["r_estoque"]);
    expect(names("deposito")).toEqual(["r_estoque"]);
    expect(names("suspenso")).toEqual(["r_estoque"]);
    expect(names("nada")).toEqual([]);
  });
});

describe("os códigos por extenso (RN-REPL-002)", () => {
  it("o estado, e o que chama a atenção é o que não é ativo", () => {
    expect(["Active", "Inactive", "Suspend", "Definition failed", "Pending Delete", "Quiescent", "Catalog"].map(stateText)).toEqual(["Ativo", "Inativo", "Suspenso", "Definição falhou", "Exclusão pendente", "Em repouso", "Só no catálogo"]);
    expect([stateText("Estado Novo"), stateText(null)]).toEqual(["Estado Novo", "O banco não informou"]);
    expect([isReplicateActive("Active"), isReplicateActive("Suspend"), isReplicateActive(null)]).toEqual([true, false, false]);
  });

  it("a frequência nas suas cinco formas", () => {
    expect(at("C", null, null, null)).toBe("Imediata");
    expect(at("I", 0, 0, 30)).toBe("A cada 30 minutos");
    expect(at("I", 0, 1, 0)).toBe("A cada 1 hora");
    expect(at("I", 0, 48, 5)).toBe("A cada 48 horas e 5 minutos");
    expect(at("I", 1, 2, 20)).toBe("A cada 1 dia, 2 horas e 20 minutos");
    expect(at("T", 0, 20, 15)).toBe("Todo dia às 20:15");
    expect(at("T", 0, 7, 5)).toBe("Todo dia às 07:05");
    expect(at("W", 1, 8, 0)).toBe("Toda segunda-feira às 08:00");
    expect(at("W", 7, 18, 40)).toBe("Todo domingo às 18:40");
    expect(at("M", 31, 23, 59)).toBe("Todo dia 31 do mês às 23:59");
  });

  it("a frequência que não se entende aparece como veio, sem inventar", () => {
    expect(at("X", 1, 2, 3)).toBe("X");
    expect(at("W", 9, 18, 40)).toBe("W");
    expect(at("M", null, 18, 40)).toBe("M");
    expect(at("I", 0, 0, 0)).toBe("I");
    expect(at(null)).toBe("O banco não informou");
  });

  it("o conflito, com a segunda regra e a rotina", () => {
    expect(conflictText(replicate())).toBe("Sempre aplica");
    expect(conflictText(replicate({ conflictRule: "T" }))).toBe("Pela data e hora");
    expect(conflictText(replicate({ conflictRule: "I" }))).toBe("Ignora a alteração em conflito");
    expect(conflictText(replicate({ conflictRule: "D" }))).toBe("A exclusão vence");
    expect(conflictText(replicate({ conflictRule: "S", storedProcedure: "regra" }))).toBe("Pela rotina regra");
    expect(conflictText(replicate({ conflictRule: "T", secondaryConflictRule: "S", storedProcedure: "Regra" }))).toBe("Pela data e hora; no empate: pela rotina Regra");
    expect(conflictText(replicate({ conflictRule: "Z" }))).toBe("Z");
    expect(conflictText(replicate({ conflictRule: null }))).toBe("O banco não informou");
  });

  it("o tipo, o escopo e o modo", () => {
    expect([kindText(replicate()), kindText(replicate({ master: false })), kindText(replicate({ shadowOf: "r_cliente" }))]).toEqual(["Mestre", "Comum", "Sombra de r_cliente"]);
    expect([scopeText("T"), scopeText("R"), scopeText("X"), scopeText(null)]).toEqual(["A transação inteira", "Linha a linha", "X", "O banco não informou"]);
    expect([modeText("P"), modeText("R"), modeText("S"), modeText("X")]).toEqual(["Envia e recebe", "Só recebe", "Só envia", "X"]);
  });

  it("as tabelas e os servidores numa linha, sem repetir", () => {
    expect(serversText(replicate())).toBe("g_matriz, g_filial");
    expect(tablesText(replicate())).toBe("loja.cliente");
    expect(tablesText(replicate({ participants: [participant, { ...participant, table: "cliente_filial" }] }))).toBe("loja.cliente, loja.cliente_filial");
  });
});

describe("a resposta da API (RN-REPL-003)", () => {
  it("aceita o que veio nulo e o que nem veio", () => {
    const parsed = replicatesInfoSchema.parse({
      configured: true,
      databaseLogged: true, running: true,
      server: null,
      replicates: [{ id: 1, name: "r", state: null, master: false, frequency: {}, ats: false, ris: false, fireTriggers: false, fullRow: true, participants: [{ server: "g", asTableOwner: false }] }],
    });

    expect(parsed.replicates[0]).toMatchObject({ sets: null, createdAt: null, frequency: { type: null, days: null }, participants: [{ select: null, database: null }] });
  });
});

describe("a data do servidor", () => {
  it("sai no jeito do idioma, sem converter o fuso; a que não se entende, como veio", () => {
    expect(dateText("2026-12-28 09:05:07")).toBe("28/12/2026, 09:05:07");
    expect([dateText(null), dateText("ontem")]).toEqual(["O banco não informou", "ontem"]);
  });
});
