import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { CornerDownLeft, ExternalLink } from "lucide-react";

import { Button, ChevronIcon, CloseIcon, Dialog, DownloadIcon, DuplicateIcon, RefreshIcon, StopIcon, useHost, useToast } from "@/components/ui";
import { openExternalEditor } from "@/lib/api/bridge";
import { hostClipboard } from "@/lib/host/host";
import { locale } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

import {
  formatJsonValue,
  highlightCellValue,
  type CellHighlightKind,
} from "../_lib/cell-value-viewer";
import { executionPlanCopy } from "../_lib/execution-plan.copy";
import {
  findPlanNode,
  flattenPlanNodes,
  hasExplainOptionsDialog,
  planExtremes,
  type ExecutionPlan,
  type ExecutionPlanNode,
  type ExplainOptions,
} from "../_lib/execution-plan.schema";
import { recordsCopy } from "../_lib/records.copy";
import { saveCellFile } from "../_lib/save-file";

const copy = executionPlanCopy.panel;
const viewerCopy = recordsCopy.valueViewer;

const HIGHLIGHT_CLASS_BY_KIND: Record<CellHighlightKind, string> = {
  plain: "text-ink",
  keyword: "text-syntax-keyword",
  string: "text-syntax-string",
  number: "text-syntax-number",
  comment: "text-syntax-comment",
  variable: "text-syntax-variable",
};

/** Mesmas dimensões e comportamento de redimensionamento do drawer F7 (`CellValueViewerPanel`). */
const DEFAULT_INSPECTOR_WIDTH = 352;
const MIN_INSPECTOR_WIDTH = 220;
const MAX_INSPECTOR_WIDTH = 1200;
const RESIZE_KEY_STEP = 16;

const clampInspectorWidth = (width: number) => Math.min(MAX_INSPECTOR_WIDTH, Math.max(MIN_INSPECTOR_WIDTH, Math.round(width)));

export type ExecutionPlanState =
  | {
      status: "running";
      startedAt?: number;
      cancelling?: boolean;
      sql?: string;
      options?: ExplainOptions;
      stage?: "planning" | "preview" | "analyzing";
      previewPlan?: ExecutionPlan | null;
    }
  | { status: "ready"; plan: ExecutionPlan; notice?: string | null }
  | { status: "cancelled"; elapsedMs: number; options?: ExplainOptions }
  | { status: "error"; title: string; message: string | null; sqlState: string | null; elapsedMs?: number };

type ExecutionPlanPanelProps = {
  state: ExecutionPlanState;
  onRerun: () => void;
  onCancel?: () => void;
  onRunEstimated?: () => void;
  onOpenOptions?: () => void;
  onPasteRawPlan?: (rawPlan: string) => void;
};

/** Formata durações de EXPLAIN (ms, segundos ou minutos + segundos) de forma legível tanto no cronômetro ao vivo quanto no resumo final. */
export function formatPlanDuration(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 1000) return `${Math.round(safe)} ms`;
  if (safe < 60_000) {
    const seconds = safe / 1000;
    return `${seconds.toLocaleString(locale, { minimumFractionDigits: safe < 10_000 ? 2 : 1, maximumFractionDigits: safe < 10_000 ? 2 : 1 })} s`;
  }
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function formatCost(node: ExecutionPlanNode): string {
  if (node.startupCost !== null && node.totalCost !== null) {
    return `${node.startupCost.toFixed(2)} - ${node.totalCost.toFixed(2)}`;
  }
  if (node.totalCost !== null) return node.totalCost.toFixed(2);
  return "—";
}

function formatNumber(value: number | null): string {
  if (value === null) return "—";
  return value.toLocaleString(locale);
}

function formatMs(value: number | null): string {
  if (value === null) return "—";
  return value < 1 ? value.toFixed(3) : value.toFixed(2);
}

function collectExpandableIds(nodes: readonly ExecutionPlanNode[]): string[] {
  const ids: string[] = [];
  function walk(list: readonly ExecutionPlanNode[]) {
    for (const node of list) {
      if (node.children.length > 0) {
        ids.push(node.id);
        walk(node.children);
      }
    }
  }
  walk(nodes);
  return ids;
}

function ancestorsOf(nodes: readonly ExecutionPlanNode[], targetId: string): string[] {
  const path: string[] = [];
  function walk(list: readonly ExecutionPlanNode[]): boolean {
    for (const node of list) {
      if (node.id === targetId) return true;
      if (walk(node.children)) {
        path.push(node.id);
        return true;
      }
    }
    return false;
  }
  walk(nodes);
  return path;
}

/** Converte um nó (sem a subárvore `children`, para ficar legível) em objeto JSON limpo para o drawer F7. */
function nodeAsInspectableObject(node: ExecutionPlanNode): Record<string, unknown> {
  const details: Record<string, string> = {};
  for (const item of node.details) {
    details[item.name] = item.value;
  }
  return {
    id: node.id,
    nodeType: node.nodeType,
    ...(node.entity !== null ? { entity: node.entity } : {}),
    ...(node.startupCost !== null ? { startupCost: node.startupCost } : {}),
    ...(node.totalCost !== null ? { totalCost: node.totalCost } : {}),
    ...(node.planRows !== null ? { planRows: node.planRows } : {}),
    ...(node.actualRows !== null ? { actualRows: node.actualRows } : {}),
    ...(node.actualLoops !== null ? { actualLoops: node.actualLoops } : {}),
    ...(node.actualStartupTimeMs !== null ? { actualStartupTimeMs: node.actualStartupTimeMs } : {}),
    ...(node.actualTotalTimeMs !== null ? { actualTotalTimeMs: node.actualTotalTimeMs } : {}),
    ...(node.selfTimeMs !== null ? { selfTimeMs: node.selfTimeMs } : {}),
    ...(node.condition !== null ? { condition: node.condition } : {}),
    ...(node.details.length > 0 ? { details } : {}),
    ...(node.children.length > 0 ? { childCount: node.children.length } : {}),
  };
}

/**
 * Painel de Plano de Execução (`EXPLAIN`), inspirado no DBeaver com a mesma usabilidade do drawer `F7`
 * (`CellValueViewerPanel`) para inspecionar os detalhes do plano:
 * - Barra de métricas de resumo + dicas de otimização clicáveis.
 * - Árvore hierárquica de operadores à esquerda (Operação, Objeto, Custo, Linhas, Tempo, Condição).
 * - Drawer lateral redimensionável à direita (`F7` abre/fecha; arrastar a borda esquerda ou usar setas ajusta a largura):
 *   alternância entre `Propriedades` (com filtro rápido e cópia por linha) e `JSON` (`Formatado`/`Cru`, syntax highlighting
 *   do tema, `Quebrar linhas`, escopo `Nó` ou `Plano`), mais ações de Copiar, Salvar arquivo e Abrir em editor externo.
 * - No Informix, oferece também o botão "Colar sqexplain.out" para analisar arquivos salvos no servidor.
 */
export function ExecutionPlanPanel({ state, onRerun, onCancel, onRunEstimated, onOpenOptions, onPasteRawPlan }: ExecutionPlanPanelProps) {
  const host = useHost();
  const toast = useToast();
  const inspectorRef = useRef<HTMLElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);

  const [viewMode, setViewMode] = useState<"tree" | "raw">("tree");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Cronômetro ao vivo enquanto o EXPLAIN roda
  const runningStartedAt = state.status === "running" ? (state.startedAt ?? null) : null;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (runningStartedAt === null) return;
    const target = host.view ?? (typeof window !== "undefined" ? window : null);
    if (!target) return;
    const timer = target.setInterval(() => setNowMs(Date.now()), 100);
    return () => target.clearInterval(timer);
  }, [runningStartedAt, host]);
  const liveElapsedMs = runningStartedAt === null ? 0 : Math.max(0, nowMs - runningStartedAt);

  // Estado do drawer lateral estilo F7 (espelha CellValueViewerPanel)
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorWidth, setInspectorWidth] = useState(DEFAULT_INSPECTOR_WIDTH);
  const [drag, setDrag] = useState<{ startX: number; startWidth: number } | null>(null);
  const [inspectorMode, setInspectorMode] = useState<"properties" | "json">("properties");
  const [jsonScope, setJsonScope] = useState<"node" | "plan">("node");
  const [formatted, setFormatted] = useState(true);
  const [wordWrap, setWordWrap] = useState(true);
  const [propertyFilter, setPropertyFilter] = useState("");

  // Diálogo de colar `sqexplain.out` (Informix)
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteDraft, setPasteDraft] = useState("");

  const plan = state.status === "ready" ? state.plan : state.status === "running" ? (state.previewPlan ?? null) : null;
  const rows = useMemo(() => (plan === null ? [] : flattenPlanNodes(plan.nodes, collapsed)), [plan, collapsed]);
  const extremes = useMemo(() => (plan === null ? { maxCost: 0, maxTime: 0 } : planExtremes(plan.nodes)), [plan]);
  const activeId = selectedId ?? rows[0]?.node.id ?? null;
  const selectedNode = useMemo(() => (plan === null ? null : findPlanNode(plan.nodes, activeId)), [plan, activeId]);

  // Atalho F7 alterna o drawer de detalhes do plano, com a mesma ergonomia do visualizador de célula JSON
  useEffect(() => {
    if (plan === null) return;
    const target = host.view ?? (typeof window !== "undefined" ? window : null);
    if (!target) return;

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "F7" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      setInspectorOpen((prev) => !prev);
    }

    target.addEventListener("keydown", handleKeyDown);
    return () => target.removeEventListener("keydown", handleKeyDown);
  }, [plan, host]);

  const jsonPayload = useMemo(() => {
    if (plan === null) return "";
    if (jsonScope === "plan") {
      if (plan.format === "json" || plan.format === "mysql-json") {
        return formatJsonValue(plan.rawPlan, formatted).text;
      }
      return formatted ? JSON.stringify(plan, null, 2) : JSON.stringify(plan);
    }
    if (selectedNode === null) return "";
    const obj = nodeAsInspectableObject(selectedNode);
    return formatted ? JSON.stringify(obj, null, 2) : JSON.stringify(obj);
  }, [plan, selectedNode, jsonScope, formatted]);

  const jsonTokens = useMemo(
    () => (inspectorMode === "json" && jsonPayload.length > 0 ? highlightCellValue(jsonPayload, "json") : []),
    [inspectorMode, jsonPayload],
  );

  const generalProps = useMemo(() => {
    if (selectedNode === null) return [];
    const items: { name: string; value: string; mono?: boolean }[] = [
      { name: copy.columns.nodeType, value: selectedNode.nodeType },
    ];
    if (selectedNode.entity) items.push({ name: copy.columns.entity, value: selectedNode.entity, mono: true });
    items.push({ name: copy.columns.cost, value: formatCost(selectedNode), mono: true });
    items.push({
      name: copy.columns.rows,
      value:
        selectedNode.actualRows !== null && selectedNode.planRows !== null
          ? copy.inspector.planVsActual(selectedNode.planRows, selectedNode.actualRows)
          : formatNumber(selectedNode.actualRows ?? selectedNode.planRows),
      mono: true,
    });
    if (selectedNode.actualTotalTimeMs !== null) {
      items.push({ name: copy.columns.time, value: formatMs(selectedNode.actualTotalTimeMs), mono: true });
    }
    if (selectedNode.selfTimeMs !== null) {
      items.push({ name: copy.inspector.selfTime, value: formatMs(selectedNode.selfTimeMs), mono: true });
    }
    if (selectedNode.condition) {
      items.push({ name: copy.columns.condition, value: selectedNode.condition, mono: true });
    }
    return items;
  }, [selectedNode]);

  const normalizedFilter = propertyFilter.trim().toLowerCase();
  const filteredGeneral = useMemo(
    () =>
      normalizedFilter.length === 0
        ? generalProps
        : generalProps.filter(
            (item) => item.name.toLowerCase().includes(normalizedFilter) || item.value.toLowerCase().includes(normalizedFilter),
          ),
    [generalProps, normalizedFilter],
  );
  const filteredDetails = useMemo(() => {
    const details = selectedNode?.details ?? [];
    if (normalizedFilter.length === 0) return details;
    return details.filter(
      (item) => item.name.toLowerCase().includes(normalizedFilter) || item.value.toLowerCase().includes(normalizedFilter),
    );
  }, [selectedNode, normalizedFilter]);

  if (state.status === "running" && plan === null) {
    const progressCopy = executionPlanCopy.progress;
    const isAnalyze = state.options?.analyze === true;
    const stageTitle =
      state.stage === "preview"
        ? progressCopy.previewTitle
        : state.stage === "analyzing" || isAnalyze
          ? progressCopy.analyzingTitle
          : progressCopy.planningTitle;
    const stageDetail = isAnalyze ? progressCopy.analyzingDetail : progressCopy.planningDetail;
    const sqlPreview = state.sql?.trim() ?? "";

    return (
      <div role="status" className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto bg-panel p-4 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="size-2.5 flex-none animate-pulse rounded-full bg-accent" aria-hidden="true" />
          <span className="font-medium text-ink">{stageTitle}</span>
          <span className="rounded border border-border bg-raised px-2 py-0.5 text-[11px] text-muted">
            {isAnalyze ? progressCopy.modeAnalyze : progressCopy.modeEstimated}
          </span>
          <span
            data-testid="plan-elapsed-timer"
            aria-label={progressCopy.elapsedLabel}
            className="rounded border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-accent"
          >
            {formatPlanDuration(liveElapsedMs)}
          </span>
          {onCancel !== undefined ? (
            <Button
              type="button"
              variant="secondary"
              size="compact"
              data-testid="plan-cancel-button"
              disabled={state.cancelling === true}
              onClick={onCancel}
              className="ml-auto h-7 gap-1.5 border-danger/40 px-2.5 text-xs text-danger hover:bg-danger/10"
            >
              <StopIcon className="size-3.5" />
              <span>{state.cancelling === true ? progressCopy.cancelling : progressCopy.cancel}</span>
            </Button>
          ) : null}
        </div>
        <p className="text-muted">{stageDetail}</p>
        {sqlPreview.length > 0 ? (
          <pre className="max-h-36 overflow-auto rounded border border-border bg-raised/50 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-muted">
            {sqlPreview}
          </pre>
        ) : null}
      </div>
    );
  }

  if (state.status === "cancelled") {
    const progressCopy = executionPlanCopy.progress;
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto bg-panel p-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-warning">{progressCopy.cancelledTitle}</h3>
          <span data-testid="plan-total-elapsed" className="rounded border border-border bg-raised px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted">
            {formatPlanDuration(state.elapsedMs)}
          </span>
        </div>
        <p className="text-muted">{progressCopy.cancelledDetail(formatPlanDuration(state.elapsedMs))}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="compact" onClick={onRerun} className="h-7 gap-1 px-2.5 text-xs">
            <RefreshIcon className="size-3.5" />
            <span>{progressCopy.retry}</span>
          </Button>
          {state.options?.analyze === true && onRunEstimated !== undefined ? (
            <Button type="button" variant="secondary" size="compact" data-testid="plan-run-estimated" onClick={onRunEstimated} className="h-7 px-2.5 text-xs">
              {progressCopy.runEstimatedOnly}
            </Button>
          ) : null}
          {onOpenOptions !== undefined ? (
            <Button type="button" variant="secondary" size="compact" onClick={onOpenOptions} className="h-7 px-2.5 text-xs">
              {copy.options}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-danger">{state.title}</h3>
          {state.elapsedMs !== undefined ? (
            <span data-testid="plan-total-elapsed" className="rounded border border-border bg-raised px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted">
              {formatPlanDuration(state.elapsedMs)}
            </span>
          ) : null}
        </div>
        {state.message === null ? null : <pre className="break-words whitespace-pre-wrap font-mono text-ink">{state.message}</pre>}
        {state.sqlState === null ? null : <span className="font-mono text-xs text-muted">SQLSTATE {state.sqlState}</span>}
        <div className="mt-1 flex items-center gap-2">
          <Button type="button" variant="secondary" size="compact" onClick={onRerun} className="h-7 gap-1 px-2.5 text-xs">
            <RefreshIcon className="size-3.5" />
            <span>{executionPlanCopy.progress.retry}</span>
          </Button>
          {onOpenOptions !== undefined ? (
            <Button type="button" variant="secondary" size="compact" onClick={onOpenOptions} className="h-7 px-2.5 text-xs">
              {copy.options}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const activePlan = plan!;
  const isAnalyzingWithPreview = state.status === "running";
  const readyNotice = state.status === "ready" ? state.notice ?? null : null;
  const { summary, insights } = activePlan;
  const totalBuffers = (summary.sharedHitBlocks ?? 0) + (summary.sharedReadBlocks ?? 0);
  const cacheHitPct = totalBuffers > 0 && summary.sharedHitBlocks !== null ? Math.round((summary.sharedHitBlocks / totalBuffers) * 100) : null;
  const tempTotal = (summary.tempReadBlocks ?? 0) + (summary.tempWrittenBlocks ?? 0);
  const isInformix = activePlan.engine === 3;

  function toggleNode(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function focusInsightNode(nodeId: string | null | undefined) {
    if (!nodeId || plan === null) return;
    setViewMode("tree");
    setInspectorOpen(true);
    const parents = ancestorsOf(plan.nodes, nodeId);
    if (parents.length > 0) {
      setCollapsed((prev) => {
        const next = new Set(prev);
        for (const parent of parents) next.delete(parent);
        return next;
      });
    }
    setSelectedId(nodeId);
  }

  function currentInspectorExportText(): { text: string; ext: string; mime: string; name: string } {
    if (inspectorMode === "json") {
      const base = jsonScope === "plan" ? "explain-plan" : (selectedNode?.nodeType ?? "explain-node").toLowerCase().replace(/[^a-z0-9]+/g, "_");
      return { text: jsonPayload, ext: "json", mime: "application/json;charset=utf-8", name: base };
    }
    const lines = [
      ...filteredGeneral.map((item) => `${item.name}: ${item.value}`),
      ...filteredDetails.map((item) => `${item.name}: ${item.value}`),
    ];
    const base = (selectedNode?.nodeType ?? "explain-node").toLowerCase().replace(/[^a-z0-9]+/g, "_");
    return { text: lines.join("\n"), ext: "txt", mime: "text/plain;charset=utf-8", name: base };
  }

  async function copyRaw() {
    if (plan === null) return;
    try {
      await hostClipboard(host).writeText(plan.rawPlan);
      toast.success(copy.copied);
    } catch {
      toast.warning(copy.notCopied);
    }
  }

  function handleInspectorCopy() {
    const { text } = currentInspectorExportText();
    if (!text) return;
    void hostClipboard(host)
      .writeText(text)
      .then(
        () => toast.success(copy.copied),
        () => toast.warning(copy.notCopied),
      );
  }

  function handleCopySingleProperty(value: string) {
    void hostClipboard(host)
      .writeText(value)
      .then(
        () => toast.success(copy.inspector.propertyCopied),
        () => toast.warning(copy.notCopied),
      );
  }

  function handleInspectorSaveFile() {
    const { text, ext, mime, name } = currentInspectorExportText();
    if (!text) return;
    const filename = `${name}.${ext}`;
    saveCellFile(filename, text, mime, host.document);
    toast.success(viewerCopy.savedFile(filename));
  }

  function handleInspectorOpenExternal() {
    const { text, ext, name } = currentInspectorExportText();
    if (!text) return;
    void openExternalEditor({ content: text, extension: ext, name }).then(
      (ok) => {
        if (ok) toast.success(viewerCopy.openedExternal);
        else toast.warning(viewerCopy.openExternalFailed);
      },
      () => toast.warning(viewerCopy.openExternalFailed),
    );
  }

  function handleResizePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const measuredWidth = inspectorRef.current?.getBoundingClientRect().width ?? inspectorWidth;
    setDrag({ startX: event.clientX, startWidth: measuredWidth > 0 ? measuredWidth : inspectorWidth });
  }

  function handleResizePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag === null) return;
    setInspectorWidth(clampInspectorWidth(drag.startWidth + (drag.startX - event.clientX)));
  }

  function handleResizeKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    setInspectorWidth((current) => clampInspectorWidth(current + (event.key === "ArrowLeft" ? RESIZE_KEY_STEP : -RESIZE_KEY_STEP)));
  }

  const totalDisplayedProps = filteredGeneral.length + filteredDetails.length;
  const jsonBytesCount = inspectorMode === "json" ? new TextEncoder().encode(jsonPayload).length : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-panel text-xs">
      {/* Faixa ao vivo enquanto ANALYZE roda em paralelo sobre a prévia estimada */}
      {isAnalyzingWithPreview ? (
        <div
          role="status"
          data-testid="plan-analyzing-banner"
          className="flex flex-none flex-wrap items-center gap-2 border-b border-accent/30 bg-accent/10 px-3 py-1.5 text-xs"
        >
          <span className="size-2 flex-none animate-pulse rounded-full bg-accent" aria-hidden="true" />
          <span className="font-medium text-ink">{executionPlanCopy.progress.previewBannerTitle}</span>
          <span
            data-testid="plan-elapsed-timer"
            aria-label={executionPlanCopy.progress.elapsedLabel}
            className="rounded border border-accent/30 bg-panel px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-accent"
          >
            {formatPlanDuration(liveElapsedMs)}
          </span>
          {onCancel !== undefined ? (
            <Button
              type="button"
              variant="secondary"
              size="compact"
              data-testid="plan-cancel-button"
              disabled={state.cancelling === true}
              onClick={onCancel}
              className="ml-auto h-6 gap-1 border-danger/40 px-2 text-[11px] text-danger hover:bg-danger/10"
            >
              <StopIcon className="size-3" />
              <span>{state.cancelling === true ? executionPlanCopy.progress.cancelling : executionPlanCopy.progress.cancelAnalyzeKeepPreview}</span>
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Aviso quando ANALYZE foi cancelado mantendo a prévia estimada */}
      {readyNotice !== null ? (
        <div className="flex flex-none items-center gap-2 border-b border-warning/30 bg-warning/10 px-3 py-1 text-[11px] text-warning">
          <span>{readyNotice}</span>
        </div>
      ) : null}

      {/* Barra superior com métricas de resumo e ações */}
      <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-border bg-raised/40 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span data-testid="plan-total-elapsed">
            <MetricPill label={copy.metrics.totalElapsed} value={formatPlanDuration(activePlan.elapsedMs)} accent={!isAnalyzingWithPreview && summary.executionTimeMs === null} />
          </span>
          {summary.planningTimeMs !== null ? (
            <MetricPill label={copy.metrics.planning} value={`${formatMs(summary.planningTimeMs)} ms`} />
          ) : null}
          {summary.executionTimeMs !== null ? (
            <MetricPill label={copy.metrics.execution} value={`${formatMs(summary.executionTimeMs)} ms`} accent />
          ) : null}
          {summary.totalCost !== null ? (
            <MetricPill label={copy.metrics.cost} value={summary.totalCost.toFixed(2)} />
          ) : null}
          {summary.actualRows !== null || summary.planRows !== null ? (
            <MetricPill
              label={copy.metrics.rows}
              value={
                summary.actualRows !== null && summary.planRows !== null
                  ? copy.inspector.planVsActual(summary.planRows, summary.actualRows)
                  : formatNumber(summary.actualRows ?? summary.planRows)
              }
            />
          ) : null}
          {cacheHitPct !== null ? (
            <MetricPill label={copy.metrics.buffers} value={`${cacheHitPct}% (${formatNumber(summary.sharedHitBlocks)} / ${formatNumber(totalBuffers)})`} />
          ) : null}
          {tempTotal > 0 ? (
            <MetricPill label={copy.metrics.temp} value={formatNumber(tempTotal)} warning />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <div role="group" className="inline-flex rounded border border-border bg-panel p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("tree")}
              className={cn(
                "cursor-pointer rounded-sm px-2 py-0.5 text-xs transition-colors",
                viewMode === "tree" ? "bg-selected font-medium text-ink" : "text-muted hover:text-ink",
              )}
            >
              {copy.treeView}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("raw")}
              className={cn(
                "cursor-pointer rounded-sm px-2 py-0.5 text-xs transition-colors",
                viewMode === "raw" ? "bg-selected font-medium text-ink" : "text-muted hover:text-ink",
              )}
            >
              {copy.rawView}
            </button>
          </div>
          {viewMode === "tree" && rows.some((row) => row.hasChildren) ? (
            <>
              <Button type="button" variant="ghost" size="compact" className="h-6 px-2 text-xs text-muted" onClick={() => setCollapsed(new Set())}>
                {copy.expandAll}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="compact"
                className="h-6 px-2 text-xs text-muted"
                onClick={() => setCollapsed(new Set(collectExpandableIds(activePlan.nodes)))}
              >
                {copy.collapseAll}
              </Button>
            </>
          ) : null}
          {viewMode === "tree" ? (
            <Button
              type="button"
              variant="secondary"
              size="compact"
              data-testid="plan-inspector-toggle"
              aria-pressed={inspectorOpen}
              className={cn("h-6 px-2 text-xs", inspectorOpen && "border-accent/40 bg-selected text-ink")}
              onClick={() => setInspectorOpen((prev) => !prev)}
            >
              {copy.toggleInspector}
            </Button>
          ) : null}
          {isInformix && onPasteRawPlan !== undefined ? (
            <Button
              type="button"
              variant="secondary"
              size="compact"
              data-testid="plan-paste-sqexplain"
              className="h-6 px-2 text-xs"
              onClick={() => setPasteOpen(true)}
            >
              {copy.pasteSqexplain}
            </Button>
          ) : null}
          {onOpenOptions !== undefined && hasExplainOptionsDialog(activePlan.engine) ? (
            <Button type="button" variant="secondary" size="compact" className="h-6 px-2 text-xs" onClick={onOpenOptions}>
              {copy.options}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" size="compact" className="h-6 gap-1 px-2 text-xs" onClick={onRerun}>
            <RefreshIcon className="size-3" />
            {copy.rerun}
          </Button>
          <Button type="button" variant="secondary" size="compact" className="h-6 gap-1 px-2 text-xs" onClick={() => void copyRaw()}>
            <DuplicateIcon className="size-3" />
            {copy.copy}
          </Button>
        </div>
      </div>

      {/* Faixa de dicas de otimização clicáveis */}
      {insights.length > 0 ? (
        <div aria-label={copy.insightsTitle} className="flex flex-none flex-wrap items-center gap-1.5 border-b border-border bg-panel px-3 py-1.5">
          <span className="font-medium text-muted">{copy.insightsTitle}:</span>
          {insights.map((insight, index) => (
            <button
              key={`${insight.code}-${insight.nodeID ?? index}`}
              type="button"
              title={insight.detail}
              onClick={() => focusInsightNode(insight.nodeID)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 text-xs transition-colors hover:opacity-90",
                insight.severity === "danger"
                  ? "border-danger/50 bg-danger/10 text-danger"
                  : insight.severity === "warning"
                    ? "border-accent/50 bg-accent/10 text-ink"
                    : "border-border bg-raised text-body",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "size-1.5 rounded-full",
                  insight.severity === "danger" ? "bg-danger" : insight.severity === "warning" ? "bg-accent" : "bg-postgres",
                )}
              />
              <span>{insight.title}</span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Corpo: Árvore + Drawer estilo F7 OU Texto bruto */}
      {viewMode === "raw" ? (
        <div className="min-h-0 flex-1 overflow-auto bg-background p-3">
          <pre className="font-editor text-xs leading-5 whitespace-pre-wrap break-words text-body">{activePlan.rawPlan}</pre>
        </div>
      ) : rows.length === 0 ? (
        <p className="p-4 text-muted">{copy.empty}</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
          {/* Árvore de operações à esquerda */}
          <div className="min-h-0 min-w-0 flex-1 overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-left text-xs">
              <thead>
                <tr>
                  <th scope="col" className="sticky top-0 z-10 h-7 border-b border-r border-border bg-raised px-2.5 font-medium whitespace-nowrap text-muted">
                    {copy.columns.nodeType}
                  </th>
                  <th scope="col" className="sticky top-0 z-10 h-7 border-b border-r border-border bg-raised px-2.5 font-medium whitespace-nowrap text-muted">
                    {copy.columns.entity}
                  </th>
                  <th scope="col" className="sticky top-0 z-10 h-7 border-b border-r border-border bg-raised px-2.5 text-right font-medium whitespace-nowrap text-muted">
                    {copy.columns.cost}
                  </th>
                  <th scope="col" className="sticky top-0 z-10 h-7 border-b border-r border-border bg-raised px-2.5 text-right font-medium whitespace-nowrap text-muted">
                    {copy.columns.rows}
                  </th>
                  <th scope="col" className="sticky top-0 z-10 h-7 border-b border-r border-border bg-raised px-2.5 text-right font-medium whitespace-nowrap text-muted">
                    {copy.columns.time}
                  </th>
                  <th scope="col" className="sticky top-0 z-10 h-7 border-b border-border bg-raised px-2.5 font-medium whitespace-nowrap text-muted">
                    {copy.columns.condition}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ node, depth, hasChildren, collapsed: isCollapsed }) => {
                  const selected = node.id === activeId;
                  const costRatio = extremes.maxCost > 0 && node.totalCost !== null ? Math.min(100, Math.round((node.totalCost / extremes.maxCost) * 100)) : 0;
                  const timeValue = node.actualTotalTimeMs ?? node.selfTimeMs;
                  const rowInsight = insights.find((insight) => insight.nodeID === node.id);

                  return (
                    <tr
                      key={node.id}
                      data-plan-node={node.id}
                      aria-selected={selected}
                      onClick={() => setSelectedId(node.id)}
                      onDoubleClick={() => {
                        setSelectedId(node.id);
                        setInspectorOpen(true);
                      }}
                      className={cn(
                        "cursor-pointer transition-colors",
                        selected ? "bg-selected text-ink" : "hover:bg-selected/40 text-body",
                      )}
                    >
                      <td className="h-7 border-b border-r border-border/60 px-2.5 whitespace-nowrap font-medium">
                        <div className="flex items-center gap-1" style={{ paddingLeft: `${depth * 16}px` }}>
                          {hasChildren ? (
                            <button
                              type="button"
                              aria-label={isCollapsed ? copy.expandAll : copy.collapseAll}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleNode(node.id);
                              }}
                              className="inline-flex size-4 flex-none cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-selected hover:text-ink"
                            >
                              {isCollapsed ? <ChevronIcon direction="right" className="size-3" /> : <ChevronIcon direction="down" className="size-3" />}
                            </button>
                          ) : (
                            <span aria-hidden className="inline-block size-4 flex-none" />
                          )}
                          {rowInsight ? (
                            <span
                              aria-hidden
                              title={rowInsight.title}
                              className={cn(
                                "size-1.5 flex-none rounded-full",
                                rowInsight.severity === "danger" ? "bg-danger" : rowInsight.severity === "warning" ? "bg-accent" : "bg-postgres",
                              )}
                            />
                          ) : null}
                          <span className="text-ink">{node.nodeType}</span>
                        </div>
                      </td>
                      <td className="h-7 border-b border-r border-border/60 px-2.5 font-mono whitespace-nowrap text-body">
                        {node.entity ?? "—"}
                      </td>
                      <td className="h-7 border-b border-r border-border/60 px-2.5 text-right font-mono whitespace-nowrap tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span>{formatCost(node)}</span>
                          {costRatio > 0 ? (
                            <span aria-hidden className="block h-1 w-16 overflow-hidden rounded-full bg-border">
                              <span
                                className={cn("block h-full rounded-full", costRatio >= 80 ? "bg-danger" : costRatio >= 40 ? "bg-accent" : "bg-postgres")}
                                style={{ width: `${costRatio}%` }}
                              />
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="h-7 border-b border-r border-border/60 px-2.5 text-right font-mono whitespace-nowrap tabular-nums">
                        {node.actualRows !== null ? formatNumber(node.actualRows) : formatNumber(node.planRows)}
                      </td>
                      <td className="h-7 border-b border-r border-border/60 px-2.5 text-right font-mono whitespace-nowrap tabular-nums">
                        {formatMs(timeValue)}
                      </td>
                      <td title={node.condition ?? undefined} className="h-7 max-w-xs truncate border-b border-border/60 px-2.5 font-mono text-muted">
                        {node.condition ?? ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Drawer lateral estilo F7 (`CellValueViewerPanel`): redimensionável, modos Propriedades / JSON (Formatado/Cru), Quebrar linhas, Copiar, Salvar e Editor externo */}
          {inspectorOpen ? (
            <aside
              ref={inspectorRef}
              aria-label={copy.inspector.title}
              data-testid="plan-inspector-drawer"
              style={{ width: inspectorWidth }}
              className="relative flex h-full max-w-[85%] shrink-0 flex-col border-l border-border bg-panel select-text"
            >
              {/* Divisória vertical na borda esquerda: arrastar ou usar setas redimensiona o drawer */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={copy.inspector.resize}
                aria-valuemin={MIN_INSPECTOR_WIDTH}
                aria-valuemax={MAX_INSPECTOR_WIDTH}
                aria-valuenow={inspectorWidth}
                data-testid="plan-inspector-resize-handle"
                data-dragging={drag === null ? undefined : ""}
                tabIndex={0}
                onPointerDown={handleResizePointerDown}
                onPointerMove={handleResizePointerMove}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={handleResizeKeyDown}
                className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none bg-transparent select-none transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 data-[dragging]:bg-accent"
              />

              {/* Cabeçalho estilo drawer F7: título + nó ativo + ações rápidas */}
              <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border bg-panel px-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-xs font-semibold text-ink">{copy.inspector.title}</span>
                  {selectedNode !== null ? (
                    <span
                      className="truncate text-xs text-muted"
                      title={selectedNode.entity ? `${selectedNode.nodeType} · ${selectedNode.entity}` : selectedNode.nodeType}
                    >
                      {selectedNode.nodeType}
                      {selectedNode.entity ? <span className="text-subtle"> ({selectedNode.entity})</span> : null}
                    </span>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    data-testid="plan-inspector-copy"
                    disabled={selectedNode === null && jsonScope === "node"}
                    onClick={handleInspectorCopy}
                    title={viewerCopy.copy}
                    aria-label={viewerCopy.copy}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-40"
                  >
                    <DuplicateIcon className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="plan-inspector-save-file"
                    disabled={selectedNode === null && jsonScope === "node"}
                    onClick={handleInspectorSaveFile}
                    title={viewerCopy.saveFile}
                    aria-label={viewerCopy.saveFile}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-40"
                  >
                    <DownloadIcon className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="plan-inspector-open-external"
                    disabled={selectedNode === null && jsonScope === "node"}
                    onClick={handleInspectorOpenExternal}
                    title={viewerCopy.openExternal}
                    aria-label={viewerCopy.openExternal}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-40"
                  >
                    <ExternalLink width={16} height={16} strokeWidth={2} aria-hidden="true" data-icon="external-link" className="h-3.5 w-3.5 flex-none" />
                  </button>
                  <button
                    type="button"
                    data-testid="plan-inspector-close"
                    onClick={() => setInspectorOpen(false)}
                    title={viewerCopy.close}
                    aria-label={viewerCopy.close}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-raised hover:text-ink"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Barra de modos estilo drawer F7: Propriedades / JSON + (Nó/Plano + Formatado/Cru) + Quebrar linhas */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-border bg-panel px-2.5 py-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex h-6 items-center rounded border border-border bg-background p-0.5">
                    <button
                      type="button"
                      data-testid="plan-inspector-mode-properties"
                      aria-pressed={inspectorMode === "properties"}
                      onClick={() => setInspectorMode("properties")}
                      className={cn(
                        "h-5 cursor-pointer rounded-xs px-1.5 text-xs font-medium transition-colors",
                        inspectorMode === "properties" ? "bg-selected text-ink" : "text-muted hover:text-ink",
                      )}
                    >
                      {copy.inspector.modeProperties}
                    </button>
                    <button
                      type="button"
                      data-testid="plan-inspector-mode-json"
                      aria-pressed={inspectorMode === "json"}
                      onClick={() => setInspectorMode("json")}
                      className={cn(
                        "h-5 cursor-pointer rounded-xs px-1.5 text-xs font-medium transition-colors",
                        inspectorMode === "json" ? "bg-selected text-ink" : "text-muted hover:text-ink",
                      )}
                    >
                      {copy.inspector.modeJson}
                    </button>
                  </div>

                  {inspectorMode === "json" ? (
                    <>
                      <div className="inline-flex h-6 items-center rounded border border-border bg-background p-0.5">
                        <button
                          type="button"
                          data-testid="plan-inspector-scope-node"
                          aria-pressed={jsonScope === "node"}
                          onClick={() => setJsonScope("node")}
                          className={cn(
                            "h-5 cursor-pointer rounded-xs px-1.5 text-xs font-medium transition-colors",
                            jsonScope === "node" ? "bg-selected text-ink" : "text-muted hover:text-ink",
                          )}
                        >
                          {copy.inspector.scopeNode}
                        </button>
                        <button
                          type="button"
                          data-testid="plan-inspector-scope-plan"
                          aria-pressed={jsonScope === "plan"}
                          onClick={() => setJsonScope("plan")}
                          className={cn(
                            "h-5 cursor-pointer rounded-xs px-1.5 text-xs font-medium transition-colors",
                            jsonScope === "plan" ? "bg-selected text-ink" : "text-muted hover:text-ink",
                          )}
                        >
                          {copy.inspector.scopePlan}
                        </button>
                      </div>

                      <div className="inline-flex h-6 items-center rounded border border-border bg-background p-0.5">
                        <button
                          type="button"
                          data-testid="plan-inspector-formatted"
                          aria-pressed={formatted}
                          onClick={() => setFormatted(true)}
                          className={cn(
                            "h-5 cursor-pointer rounded-xs px-1.5 text-xs font-medium transition-colors",
                            formatted ? "bg-selected text-ink" : "text-muted hover:text-ink",
                          )}
                        >
                          {copy.inspector.formatted}
                        </button>
                        <button
                          type="button"
                          data-testid="plan-inspector-raw"
                          aria-pressed={!formatted}
                          onClick={() => setFormatted(false)}
                          className={cn(
                            "h-5 cursor-pointer rounded-xs px-1.5 text-xs font-medium transition-colors",
                            !formatted ? "bg-selected text-ink" : "text-muted hover:text-ink",
                          )}
                        >
                          {copy.inspector.raw}
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>

                <button
                  type="button"
                  data-testid="plan-inspector-word-wrap"
                  aria-pressed={wordWrap}
                  onClick={() => setWordWrap((prev) => !prev)}
                  title={copy.inspector.wordWrap}
                  aria-label={copy.inspector.wordWrap}
                  className={cn(
                    "inline-flex h-6 cursor-pointer items-center gap-1 rounded border px-1.5 text-xs transition-colors",
                    wordWrap ? "border-accent/40 bg-selected text-ink" : "border-border bg-background text-muted hover:text-ink",
                  )}
                >
                  <CornerDownLeft width={16} height={16} strokeWidth={2} aria-hidden="true" data-icon="corner-down-left" className="h-3.5 w-3.5 flex-none" />
                </button>
              </div>

              {/* Filtro rápido no modo Propriedades */}
              {inspectorMode === "properties" && selectedNode !== null ? (
                <div className="flex shrink-0 items-center border-b border-border bg-panel px-2.5 py-1">
                  <input
                    type="search"
                    data-testid="plan-inspector-filter"
                    value={propertyFilter}
                    onChange={(event) => setPropertyFilter(event.target.value)}
                    placeholder={copy.inspector.filterPlaceholder}
                    className="h-6 w-full rounded border border-border bg-background px-2 text-xs text-ink outline-none placeholder:text-subtle focus:border-accent"
                  />
                </div>
              ) : null}

              {/* Corpo do drawer: Propriedades filtráveis OU JSON com syntax highlighting */}
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {selectedNode === null && !(inspectorMode === "json" && jsonScope === "plan") ? (
                  <p className="p-3 text-muted">{copy.inspector.empty}</p>
                ) : inspectorMode === "json" ? (
                  <div className="relative min-h-0 flex-1 overflow-hidden bg-background">
                    <pre
                      ref={highlightRef}
                      data-testid="plan-inspector-json-highlight"
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute inset-0 m-0 overflow-hidden p-2.5 font-editor text-xs leading-relaxed text-ink",
                        wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
                      )}
                    >
                      {jsonTokens.map((token, index) => (
                        <span key={index} className={HIGHLIGHT_CLASS_BY_KIND[token.kind]}>
                          {token.text}
                        </span>
                      ))}
                      {jsonPayload.endsWith("\n") ? " " : null}
                    </pre>
                    <textarea
                      data-testid="plan-inspector-json-textarea"
                      aria-label={copy.inspector.title}
                      readOnly
                      spellCheck={false}
                      value={jsonPayload}
                      onScroll={(event) => {
                        if (!highlightRef.current) return;
                        highlightRef.current.scrollTop = event.currentTarget.scrollTop;
                        highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
                      }}
                      className={cn(
                        "relative z-10 h-full w-full resize-none border-0 bg-transparent p-2.5 font-editor text-xs leading-relaxed text-transparent caret-accent outline-none selection:bg-selection selection:text-transparent",
                        wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre overflow-x-auto",
                      )}
                    />
                  </div>
                ) : totalDisplayedProps === 0 ? (
                  <p className="p-3 text-muted">{copy.inspector.noMatch}</p>
                ) : (
                  <div className="min-h-0 flex-1 overflow-auto">
                    <table className="w-full border-separate border-spacing-0 text-left text-xs">
                      <thead>
                        <tr>
                          <th scope="col" className="sticky top-0 z-10 h-7 border-b border-r border-border bg-raised px-2.5 font-medium text-muted">
                            {copy.inspector.name}
                          </th>
                          <th scope="col" className="sticky top-0 z-10 h-7 border-b border-border bg-raised px-2.5 font-medium text-muted">
                            {copy.inspector.value}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredGeneral.length > 0 ? (
                          <>
                            <tr>
                              <td colSpan={2} className="border-b border-border bg-raised/60 px-2.5 py-1 font-semibold text-ink">
                                {copy.inspector.general}
                              </td>
                            </tr>
                            {filteredGeneral.map((item) => (
                              <InspectorRow
                                key={`g-${item.name}`}
                                name={item.name}
                                value={item.value}
                                mono={item.mono}
                                wordWrap={wordWrap}
                                onCopy={() => handleCopySingleProperty(item.value)}
                              />
                            ))}
                          </>
                        ) : null}

                        {filteredDetails.length > 0 ? (
                          <>
                            <tr>
                              <td colSpan={2} className="border-b border-border bg-raised/60 px-2.5 py-1 font-semibold text-ink">
                                {copy.inspector.details}
                              </td>
                            </tr>
                            {filteredDetails.map((detail, index) => (
                              <InspectorRow
                                key={`d-${detail.name}-${index}`}
                                name={detail.name}
                                value={detail.value}
                                mono
                                wordWrap={wordWrap}
                                onCopy={() => handleCopySingleProperty(detail.value)}
                              />
                            ))}
                          </>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Rodapé do drawer estilo F7 */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-panel px-2.5 py-1.5 text-xs text-muted">
                <span>
                  {inspectorMode === "json"
                    ? `${viewerCopy.charsCount(jsonPayload.length)} · ${viewerCopy.bytesCount(jsonBytesCount)}`
                    : copy.inspector.propertiesCount(totalDisplayedProps)}
                </span>
                <span className="text-subtle">{copy.inspector.shortcutHint}</span>
              </div>
            </aside>
          ) : null}
        </div>
      )}

      {/* Diálogo para colar `sqexplain.out` do Informix manualmente */}
      {pasteOpen && onPasteRawPlan !== undefined ? (
        <Dialog
          open
          onClose={() => setPasteOpen(false)}
          title={copy.pasteDialog.title}
          description={copy.pasteDialog.description}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setPasteOpen(false)}>
                {copy.pasteDialog.cancel}
              </Button>
              <Button
                type="button"
                disabled={pasteDraft.trim().length === 0}
                onClick={() => {
                  const raw = pasteDraft;
                  setPasteOpen(false);
                  setPasteDraft("");
                  onPasteRawPlan(raw);
                }}
              >
                {copy.pasteDialog.confirm}
              </Button>
            </>
          }
        >
          <textarea
            value={pasteDraft}
            onChange={(event) => setPasteDraft(event.target.value)}
            placeholder={copy.pasteDialog.placeholder}
            rows={12}
            spellCheck={false}
            className="w-full rounded-md border border-border bg-background p-2.5 font-editor text-xs text-ink outline-none placeholder:text-subtle focus:border-accent"
          />
        </Dialog>
      ) : null}
    </div>
  );
}

function MetricPill({ label, value, accent = false, warning = false }: { label: string; value: string; accent?: boolean; warning?: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-1 text-xs">
      <span className="text-muted">{label}:</span>
      <span className={cn("font-mono font-semibold tabular-nums", warning ? "text-danger" : accent ? "text-accent" : "text-ink")}>{value}</span>
    </span>
  );
}

function InspectorRow({
  name,
  value,
  mono = false,
  wordWrap = true,
  onCopy,
}: {
  name: string;
  value: string;
  mono?: boolean;
  wordWrap?: boolean;
  onCopy: () => void;
}) {
  return (
    <tr className="group/prop hover:bg-raised/40">
      <td className="border-b border-r border-border/50 px-2.5 py-1 align-top text-muted whitespace-nowrap">{name}</td>
      <td
        className={cn(
          "border-b border-border/50 px-2.5 py-1 align-top text-ink",
          mono && "font-mono",
          wordWrap ? "break-words [overflow-wrap:anywhere]" : "whitespace-pre",
        )}
      >
        <div className="flex items-start justify-between gap-1.5">
          <span className="min-w-0 flex-1">{value}</span>
          <button
            type="button"
            onClick={onCopy}
            title={copy.inspector.copyProperty}
            aria-label={`${copy.inspector.copyProperty}: ${name}`}
            className="invisible inline-flex size-5 flex-none cursor-pointer items-center justify-center rounded text-muted transition-colors group-hover/prop:visible hover:bg-selected hover:text-ink"
          >
            <DuplicateIcon className="size-3" />
          </button>
        </div>
      </td>
    </tr>
  );
}
