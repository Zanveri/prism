import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { executionPlanSchema, findPlanNode, flattenPlanNodes, hasExplainOptionsDialog, planExtremes, supportsExplain, type ExecutionPlan } from "../_lib/execution-plan.schema";
import { ExecutionPlanPanel } from "./execution-plan-panel";
import { ExplainOptionsDialog } from "./explain-options-dialog";

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, title, description, footer, children }: { open: boolean; title: string; description?: unknown; footer?: unknown; children?: unknown }) =>
    open ? createElement("section", { role: "dialog" }, createElement("h2", null, title), createElement("p", null, description as never), createElement("div", null, children as never), createElement("footer", null, footer as never)) : null,
}));
vi.mock("@/components/ui", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui")>()), useToast: () => ({ success() {}, warning() {}, error() {} }) }));

const samplePlan: ExecutionPlan = executionPlanSchema.parse({
  engine: 1,
  format: "json",
  executedSql: "EXPLAIN (FORMAT JSON, ANALYZE true) SELECT * FROM cdaida",
  elapsedMs: 240,
  summary: {
    planningTimeMs: 1.25,
    executionTimeMs: 235.5,
    totalCost: 14985.83,
    planRows: 3706,
    actualRows: 5,
    sharedHitBlocks: 104,
    sharedReadBlocks: 156,
    tempReadBlocks: 0,
    tempWrittenBlocks: 12,
  },
  nodes: [
    {
      id: "n1",
      nodeType: "Bitmap Heap Scan",
      entity: "public.cdaida",
      startupCost: 296.82,
      totalCost: 14985.83,
      planRows: 3706,
      actualRows: 5,
      actualLoops: 1,
      actualStartupTimeMs: 140.1,
      actualTotalTimeMs: 233.264,
      selfTimeMs: 97.817,
      condition: "(empcod = 74)",
      details: [{ name: "Shared-Hit-Blocks", value: "100" }],
      children: [
        {
          id: "n2",
          nodeType: "Bitmap Index Scan",
          entity: "gx_cdaida",
          startupCost: 0,
          totalCost: 296.81,
          planRows: 3706,
          actualRows: 1183,
          actualLoops: 1,
          actualStartupTimeMs: 135.4,
          actualTotalTimeMs: 135.447,
          selfTimeMs: 135.447,
          condition: "(ida_codproini = '42500002')",
          details: [{ name: "Index-Name", value: "gx_cdaida" }],
          children: [],
        },
      ],
    },
  ],
  insights: [
    {
      code: "ROW_ESTIMATE_MISMATCH",
      severity: "warning",
      title: "Estimativa divergente (741.2x)",
      detail: "Atualize as estatísticas com ANALYZE.",
      nodeID: "n1",
    },
  ],
  rawPlan: '[{"Plan":{"Node Type":"Bitmap Heap Scan"}}]',
});

describe("plano de execução (EXPLAIN): helpers, diálogo de opções e painel", () => {
  it("identifica os bancos suportados e achata/busca nós da árvore respeitando recolhidos", () => {
    expect(supportsExplain(1)).toBe(true);
    expect(supportsExplain(3)).toBe(true);
    expect(supportsExplain(4)).toBe(true);
    expect(supportsExplain(5)).toBe(true);
    expect(hasExplainOptionsDialog(1)).toBe(true);
    expect(hasExplainOptionsDialog(3)).toBe(true);
    expect(hasExplainOptionsDialog(5)).toBe(true);
    expect(hasExplainOptionsDialog(4)).toBe(false);

    expect(flattenPlanNodes(samplePlan.nodes, new Set()).map((r) => [r.node.id, r.depth])).toEqual([
      ["n1", 0],
      ["n2", 1],
    ]);
    expect(flattenPlanNodes(samplePlan.nodes, new Set(["n1"])).map((r) => r.node.id)).toEqual(["n1"]);
    expect(findPlanNode(samplePlan.nodes, "n2")?.entity).toBe("gx_cdaida");
    expect(planExtremes(samplePlan.nodes)).toEqual({ maxCost: 14985.83, maxTime: 233.264 });
  });

  it("ExplainOptionsDialog do PostgreSQL mostra as 7 opções do DBeaver e desabilita WAL e TIMING sem ANALYZE", () => {
    const markup = renderToStaticMarkup(
      createElement(ExplainOptionsDialog, {
        open: true,
        engine: 1,
        initial: { analyze: false, verbose: false, costs: true, settings: false, buffers: false, wal: false, timing: true },
        onConfirm: () => {},
        onClose: () => {},
      }),
    );

    for (const flag of ["ANALYZE", "VERBOSE", "COSTS", "SETTINGS", "BUFFERS", "WAL", "TIMING"]) {
      expect(markup).toContain(flag);
    }
    const walInput = markup.match(/<input[^>]*name="wal"[^>]*\/>/)?.[0] ?? "";
    const timingInput = markup.match(/<input[^>]*name="timing"[^>]*\/>/)?.[0] ?? "";
    expect(walInput).toContain('disabled=""');
    expect(timingInput).toContain('disabled=""');
  });

  it("ExplainOptionsDialog do Informix descreve SET EXPLAIN ON AVOID_EXECUTE vs SET EXPLAIN ON", () => {
    const markup = renderToStaticMarkup(
      createElement(ExplainOptionsDialog, {
        open: true,
        engine: 3,
        initial: { analyze: false, verbose: false, costs: true, settings: false, buffers: false, wal: false, timing: true },
        onConfirm: () => {},
        onClose: () => {},
      }),
    );

    expect(markup).toContain("ANALYZE");
    expect(markup).toContain("SET EXPLAIN ON AVOID_EXECUTE");
    expect(markup).toContain("SET EXPLAIN ON");
  });

  it("ExecutionPlanPanel renderiza métricas, dicas, árvore de operadores e gaveta F7 de detalhes", () => {
    const markup = renderToStaticMarkup(
      createElement(ExecutionPlanPanel, {
        state: { status: "ready", plan: samplePlan },
        onRerun: () => {},
        onOpenOptions: () => {},
      }),
    );

    expect(markup).toContain("Bitmap Heap Scan");
    expect(markup).toContain("Bitmap Index Scan");
    expect(markup).toContain("public.cdaida");
    expect(markup).toContain("gx_cdaida");
    expect(markup).toContain("Estimativa divergente");
    expect(markup).toContain("Shared-Hit-Blocks");
    expect(markup).toContain("Geral");
    expect(markup).toContain("Detalhes (F7)");
    expect(markup).toContain('data-testid="plan-inspector-drawer"');
    expect(markup).toContain('data-testid="plan-inspector-resize-handle"');
    expect(markup).toContain('data-testid="plan-inspector-mode-properties"');
    expect(markup).toContain('data-testid="plan-inspector-mode-json"');
    expect(markup).toContain('data-testid="plan-inspector-copy"');
    expect(markup).toContain('data-testid="plan-inspector-save-file"');
    expect(markup).toContain('data-testid="plan-inspector-open-external"');
    expect(markup).toContain('data-testid="plan-inspector-filter"');
  });

  it("ExecutionPlanPanel no Informix exibe ação para colar sqexplain.out", () => {
    const informixPlan: ExecutionPlan = executionPlanSchema.parse({
      ...samplePlan,
      engine: 3,
      format: "informix",
    });
    const markup = renderToStaticMarkup(
      createElement(ExecutionPlanPanel, {
        state: { status: "ready", plan: informixPlan },
        onRerun: () => {},
        onOpenOptions: () => {},
        onPasteRawPlan: () => {},
      }),
    );

    expect(markup).toContain('data-testid="plan-paste-sqexplain"');
    expect(markup).toContain("sqexplain.out");
    expect(markup).toContain('data-testid="plan-total-elapsed"');
    expect(markup).toContain("240 ms");
  });

  it("ExecutionPlanPanel mostra cronômetro ao vivo, prévia estimada durante ANALYZE e botão de cancelar", () => {
    const runningMarkup = renderToStaticMarkup(
      createElement(ExecutionPlanPanel, {
        state: {
          status: "running",
          startedAt: Date.now() - 2500,
          cancelling: false,
          sql: "SELECT * FROM cdaida INNER JOIN diacli ON diacli.id = cdaida.id",
          options: { analyze: true, verbose: false, costs: true, settings: false, buffers: false, wal: false, timing: true },
          stage: "preview",
        },
        onRerun: () => {},
        onCancel: () => {},
      }),
    );

    expect(runningMarkup).toContain('data-testid="plan-elapsed-timer"');
    expect(runningMarkup).toContain('data-testid="plan-cancel-button"');
    expect(runningMarkup).toContain("Cancelar");
    expect(runningMarkup).toContain("SELECT * FROM cdaida");

    const previewRunningMarkup = renderToStaticMarkup(
      createElement(ExecutionPlanPanel, {
        state: {
          status: "running",
          startedAt: Date.now() - 4200,
          cancelling: false,
          sql: "SELECT * FROM cdaida",
          options: { analyze: true, verbose: false, costs: true, settings: false, buffers: false, wal: false, timing: true },
          stage: "analyzing",
          previewPlan: samplePlan,
        },
        onRerun: () => {},
        onCancel: () => {},
      }),
    );

    expect(previewRunningMarkup).toContain('data-testid="plan-analyzing-banner"');
    expect(previewRunningMarkup).toContain('data-testid="plan-elapsed-timer"');
    expect(previewRunningMarkup).toContain('data-testid="plan-cancel-button"');
    expect(previewRunningMarkup).toContain("Bitmap Heap Scan");

    const cancelledMarkup = renderToStaticMarkup(
      createElement(ExecutionPlanPanel, {
        state: {
          status: "cancelled",
          elapsedMs: 12500,
          options: { analyze: true, verbose: false, costs: true, settings: false, buffers: false, wal: false, timing: true },
        },
        onRerun: () => {},
        onRunEstimated: () => {},
      }),
    );

    expect(cancelledMarkup).toContain("Plano de execução cancelado.");
    expect(cancelledMarkup).toContain('data-testid="plan-total-elapsed"');
    expect(cancelledMarkup).toContain('data-testid="plan-run-estimated"');
  });
});
