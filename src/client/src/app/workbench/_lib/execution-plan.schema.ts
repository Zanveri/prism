import { z } from "zod";

import { engineSchema } from "@/app/connections/_lib/connections.schema";
import type { Engine } from "@/components/ui/engine-tag";

export type ExplainOptions = {
  analyze: boolean;
  verbose: boolean;
  costs: boolean;
  settings: boolean;
  buffers: boolean;
  wal: boolean;
  timing: boolean;
};

export const executionPlanPropertySchema = z.object({
  name: z.string(),
  value: z.string(),
});

export type ExecutionPlanProperty = z.infer<typeof executionPlanPropertySchema>;

export const executionPlanInsightSchema = z.object({
  code: z.string(),
  severity: z.enum(["info", "warning", "danger"]).catch("info"),
  title: z.string(),
  detail: z.string(),
  nodeID: z.string().nullish().catch(null),
});

export type ExecutionPlanInsight = z.infer<typeof executionPlanInsightSchema>;

export type ExecutionPlanNode = {
  id: string;
  nodeType: string;
  entity: string | null;
  startupCost: number | null;
  totalCost: number | null;
  planRows: number | null;
  actualRows: number | null;
  actualLoops: number | null;
  actualStartupTimeMs: number | null;
  actualTotalTimeMs: number | null;
  selfTimeMs: number | null;
  condition: string | null;
  details: ExecutionPlanProperty[];
  children: ExecutionPlanNode[];
};

export const executionPlanNodeSchema: z.ZodType<ExecutionPlanNode> = z.lazy(() =>
  z.object({
    id: z.string(),
    nodeType: z.string(),
    entity: z.string().nullable().default(null),
    startupCost: z.number().nullable().default(null),
    totalCost: z.number().nullable().default(null),
    planRows: z.number().nullable().default(null),
    actualRows: z.number().nullable().default(null),
    actualLoops: z.number().nullable().default(null),
    actualStartupTimeMs: z.number().nullable().default(null),
    actualTotalTimeMs: z.number().nullable().default(null),
    selfTimeMs: z.number().nullable().default(null),
    condition: z.string().nullable().default(null),
    details: z.array(executionPlanPropertySchema).default([]),
    children: z.array(executionPlanNodeSchema).default([]),
  }),
);

export const executionPlanSummarySchema = z.object({
  planningTimeMs: z.number().nullable().default(null),
  executionTimeMs: z.number().nullable().default(null),
  totalCost: z.number().nullable().default(null),
  planRows: z.number().nullable().default(null),
  actualRows: z.number().nullable().default(null),
  sharedHitBlocks: z.number().nullable().default(null),
  sharedReadBlocks: z.number().nullable().default(null),
  tempReadBlocks: z.number().nullable().default(null),
  tempWrittenBlocks: z.number().nullable().default(null),
});

export type ExecutionPlanSummary = z.infer<typeof executionPlanSummarySchema>;

export const executionPlanSchema = z.object({
  engine: engineSchema.catch(1),
  format: z.string(),
  executedSql: z.string(),
  elapsedMs: z.number(),
  summary: executionPlanSummarySchema,
  nodes: z.array(executionPlanNodeSchema),
  insights: z.array(executionPlanInsightSchema).default([]),
  rawPlan: z.string(),
});

export type ExecutionPlan = z.infer<typeof executionPlanSchema>;

/** Bancos com suporte nativo a plano de execução (`EXPLAIN`). */
export function supportsExplain(engine: Engine | undefined): boolean {
  return engine === 1 || engine === 3 || engine === 4 || engine === 5 || engine === 6 || engine === 10 || engine === 11;
}

/** Bancos que oferecem opções configuráveis no diálogo de EXPLAIN (PostgreSQL, Informix e MySQL/MariaDB). */
export function hasExplainOptionsDialog(engine: Engine | undefined): boolean {
  return engine === 1 || engine === 3 || engine === 5 || engine === 6;
}

export function defaultExplainOptions(engine: Engine | undefined): ExplainOptions {
  if (engine === 1) {
    return {
      analyze: false,
      verbose: false,
      costs: true,
      settings: false,
      buffers: false,
      wal: false,
      timing: true,
    };
  }
  return {
    analyze: false,
    verbose: false,
    costs: true,
    settings: false,
    buffers: false,
    wal: false,
    timing: false,
  };
}

const storagePrefix = "prism.explain.options.";

export function loadExplainOptions(engine: Engine | undefined): ExplainOptions {
  const defaults = defaultExplainOptions(engine);
  if (engine === undefined || typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(`${storagePrefix}${engine}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ExplainOptions>;
    return {
      analyze: typeof parsed.analyze === "boolean" ? parsed.analyze : defaults.analyze,
      verbose: typeof parsed.verbose === "boolean" ? parsed.verbose : defaults.verbose,
      costs: typeof parsed.costs === "boolean" ? parsed.costs : defaults.costs,
      settings: typeof parsed.settings === "boolean" ? parsed.settings : defaults.settings,
      buffers: typeof parsed.buffers === "boolean" ? parsed.buffers : defaults.buffers,
      wal: typeof parsed.wal === "boolean" ? parsed.wal : defaults.wal,
      timing: typeof parsed.timing === "boolean" ? parsed.timing : defaults.timing,
    };
  } catch {
    return defaults;
  }
}

export function saveExplainOptions(engine: Engine | undefined, options: ExplainOptions): void {
  if (engine === undefined || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${storagePrefix}${engine}`, JSON.stringify(options));
  } catch {
    // Armazenamento indisponível não impede o EXPLAIN.
  }
}

export type FlatPlanRow = {
  node: ExecutionPlanNode;
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
};

export function flattenPlanNodes(nodes: readonly ExecutionPlanNode[], collapsedIds: ReadonlySet<string>): FlatPlanRow[] {
  const rows: FlatPlanRow[] = [];

  function walk(list: readonly ExecutionPlanNode[], depth: number) {
    for (const node of list) {
      const hasChildren = node.children.length > 0;
      const collapsed = hasChildren && collapsedIds.has(node.id);
      rows.push({ node, depth, hasChildren, collapsed });
      if (hasChildren && !collapsed) walk(node.children, depth + 1);
    }
  }

  walk(nodes, 0);
  return rows;
}

export function findPlanNode(nodes: readonly ExecutionPlanNode[], id: string | null): ExecutionPlanNode | null {
  if (id === null) return null;
  for (const node of nodes) {
    if (node.id === id) return node;
    const nested = findPlanNode(node.children, id);
    if (nested !== null) return nested;
  }
  return null;
}

export function planExtremes(nodes: readonly ExecutionPlanNode[]): { maxCost: number; maxTime: number } {
  let maxCost = 0;
  let maxTime = 0;

  function walk(list: readonly ExecutionPlanNode[]) {
    for (const node of list) {
      if (node.totalCost !== null && node.totalCost > maxCost) maxCost = node.totalCost;
      const t = node.actualTotalTimeMs ?? node.selfTimeMs ?? 0;
      if (t > maxTime) maxTime = t;
      walk(node.children);
    }
  }

  walk(nodes);
  return { maxCost, maxTime };
}
