import { describe, expect, it } from "vitest";

import { checkTree } from "@/app/connections/_lib/check-tree";
import { readCanvasModel } from "./fixtures";
import type { Driver } from "@/app/drivers/_lib/drivers.schema";

import { catalogTreeItems, installedBuildEngines, selectionOf, supportedConnections } from "./catalog-tree";

const sampleSchemas = [
  {
    schema: "producao",
    tables: [
      "apontamento",
      "linha",
      "maquina",
      "operador",
      "ordem_producao",
      "produto",
    ],
  },
  {
    schema: "public",
    tables: ["configuracao", "usuario"],
  },
];

describe("catalog-tree", () => {
  it("selectionOf com 3 de 8 marcadas dá counts: { checked: 3, total: 8 }", () => {
    const items = catalogTreeItems(sampleSchemas);
    const tree = checkTree(items);
    const checked = new Set([
      "producao.maquina",
      "producao.operador",
      "producao.produto",
    ]);

    const res = selectionOf(tree, checked, null);
    expect(res.counts).toEqual({ checked: 3, total: 8 });
    expect(res.alreadyInModel).toEqual([]);
    expect(res.selection).toEqual([
      {
        schema: "producao",
        tables: ["maquina", "operador", "produto"],
      },
    ]);
  });

  it("tabela que já está no modelo vem em alreadyInModel e não em selection", () => {
    const items = catalogTreeItems(sampleSchemas);
    const tree = checkTree(items);
    const model = readCanvasModel();
    const checked = new Set([
      "producao.apontamento",
      "producao.maquina",
      "producao.operador",
    ]);

    const res = selectionOf(tree, checked, model);
    expect(res.counts).toEqual({ checked: 3, total: 8 });
    expect(res.alreadyInModel).toContain("producao.maquina");
    expect(res.alreadyInModel).toContain("producao.operador");
    expect(res.alreadyInModel).toContain("producao.produto");
    expect(res.selection).toEqual([
      {
        schema: "producao",
        tables: ["apontamento"],
      },
    ]);
  });
});

describe("os bancos que o Construir oferece (RN-CONSTRUIR-055): só os que têm DDL próprio", () => {
  const driver = (engines: number[], state = "installed") => ({ engines, state }) as unknown as Driver;

  it("o driver instalado de outro banco não o põe na escolha: o DDL dele sairia na sintaxe do PostgreSQL", () => {
    expect(installedBuildEngines([driver([1]), driver([2, 3]), driver([4], "bundled"), driver([5]), driver([6]), driver([7]), driver([8])])).toEqual(["postgresql", "db2", "informix"]);
    expect(installedBuildEngines([driver([2, 3]), driver([5])])).toEqual(["db2", "informix"]);
  });

  it("sem driver de nenhum dos três, a escolha continua sendo os três", () => {
    expect(installedBuildEngines(undefined)).toEqual(["postgresql", "db2", "informix"]);
    expect(installedBuildEngines([driver([4], "bundled"), driver([5]), driver([1], "available")])).toEqual(["postgresql", "db2", "informix"]);
  });

  it("a conexão dos outros bancos não aparece para importar", () => {
    const connections = [1, 4, 5, 2].map((engine) => ({ id: `c${engine}`, engine })) as unknown as Parameters<typeof supportedConnections>[0];

    expect(supportedConnections(connections, undefined, installedBuildEngines([driver([1]), driver([2, 3]), driver([5])])).map((item) => item.id)).toEqual(["c1", "c2"]);
  });
});
