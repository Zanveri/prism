import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { elementsOf } from "@/lib/testing/react-tree";

import type { DatabaseObject, SchemaDiagram } from "../../_lib/database-sessions.schema";
import { SchemaDiagramBody, SchemaObjectsBody, SchemaViewTabs, schemaViewOf } from "./schema-tab";

const noop = () => {};

describe("a aba de esquema (RN-ESQUEMA-001 a 003)", () => {
  it("schemaViewOf mantém a vista válida ou cai em tables", () => {
    expect(schemaViewOf("tables")).toBe("tables");
    expect(schemaViewOf("diagram")).toBe("diagram");
    expect(schemaViewOf("unknown" as never)).toBe("tables");
  });

  it("desenha o seletor de vistas do esquema (Tabelas, Visões, Rotinas e Diagrama)", () => {
    const markup = renderToStaticMarkup(
      createElement(SchemaViewTabs, {
        tabId: "tab-1",
        view: "diagram",
        onChange: noop,
      }),
    );

    expect(markup).toContain('aria-label="Vistas do esquema"');
    expect(markup).toContain(">Tabelas<");
    expect(markup).toContain(">Visões<");
    expect(markup).toContain(">Rotinas<");
    expect(markup).toContain(">Diagrama<");
    expect(markup).toMatch(/id="schema-view-tab-1-diagram"[^>]*aria-selected="true"/);
  });

  it("lista as tabelas do esquema com estimativa de linhas, descrição e botões para abrir tabela ou diagrama", () => {
    const objects: DatabaseObject[] = [
      { name: "pedido", kind: "table", estimatedRows: 1250, comment: "Pedidos de venda" },
      { name: "cliente", kind: "table", estimatedRows: 80, comment: null },
    ];
    const markup = renderToStaticMarkup(
      createElement(SchemaObjectsBody, {
        kind: "tables",
        objects,
        filter: "",
        onFilterChange: noop,
        fetching: false,
        onRefresh: noop,
        onOpenTable: noop,
        onOpenRoutine: noop,
      }),
    );

    expect(markup).toContain(">pedido<");
    expect(markup).toContain(">Pedidos de venda<");
    expect(markup).toContain(">cliente<");
    expect(markup).toContain(">Abrir tabela<");
    expect(markup).toContain(">Ver diagrama<");
  });

  it("nas rotinas, o nome abre a aba dela, a assinatura separa as sobrecargas e o tipo vem por extenso (RN-ROTINA-005)", () => {
    const onOpenRoutine = vi.fn();
    const objects: DatabaseObject[] = [
      { name: "soma", kind: "function", signature: "(integer)", identifier: "16402" },
      { name: "soma", kind: "function", signature: "(text)", identifier: "16403" },
      { name: "grava", kind: "procedure" },
    ];
    let tree: ReactNode = null;
    const body = () => (tree = SchemaObjectsBody({ kind: "routines", objects, filter: "", onFilterChange: noop, fetching: false, onRefresh: noop, onOpenTable: noop, onOpenRoutine }));
    const markup = renderToStaticMarkup(createElement(body));

    const rows = elementsOf(tree).filter((element) => element.type === "tr" && element.key !== null);
    expect(new Set(rows.map((row) => row.key)).size).toBe(3);

    expect(markup).toContain('title="Abrir a aba da rotina"');
    expect(markup).toMatch(/soma<span class="[^"]*text-muted[^"]*"> \(integer\)<\/span>/);
    expect(markup).toContain(">função<");
    expect(markup).toContain(">procedimento<");
    expect(markup).not.toContain(">Abrir tabela<");

    const names = elementsOf(tree).filter((element) => element.props.onOpen !== undefined) as { type: (props: unknown) => ReactElement<{ onClick: () => void }>; props: unknown }[];
    names[1].type(names[1].props).props.onClick();
    names[2].type(names[2].props).props.onClick();
    expect(onOpenRoutine.mock.calls).toEqual([[{ name: "soma", kind: "function", identifier: "16403", signature: "(text)" }], [{ name: "grava", kind: "procedure", identifier: null, signature: null }]]);
  });

  it("desenha o diagrama completo do esquema com filtro de tabelas, seletor de colunas e botões de exportação", () => {
    const diagram: SchemaDiagram = {
      tables: [
        {
          name: "pedido",
          columns: [
            { name: "id", type: "bigint", isNullable: false, isPrimaryKey: true },
            { name: "cliente_id", type: "bigint", isNullable: false, isPrimaryKey: false },
          ],
        },
        {
          name: "cliente",
          columns: [{ name: "id", type: "bigint", isNullable: false, isPrimaryKey: true }],
        },
      ],
      foreignKeys: [
        {
          name: "fk_pedido_cliente",
          referencingTable: "pedido",
          columns: ["cliente_id"],
          referencedSchema: "public",
          referencedTable: "cliente",
          referencedColumns: ["id"],
        },
      ],
    };

    const markup = renderToStaticMarkup(
      createElement(SchemaDiagramBody, {
        schema: "public",
        diagram,
        columnsMode: "all",
        onColumnsModeChange: noop,
        fetching: false,
        onRefresh: noop,
        onOpenTable: noop,
      }),
    );

    expect(markup).toContain('aria-label="Diagrama do esquema"');
    expect(markup).toContain('placeholder="Filtrar tabelas…"');
    expect(markup).toContain(">Mostrar só chaves<");
    expect(markup).toContain(">Exportar PNG<");
    expect(markup).toContain(">Exportar Mermaid (.md)<");
    expect(markup).toContain("<title>fk_pedido_cliente: cliente_id → cliente (id)</title>");
  });
});
