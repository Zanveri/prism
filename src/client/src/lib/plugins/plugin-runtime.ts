import type { Column, TableCheck, TableIndex } from "@/app/workbench/_lib/database-sessions.schema";
import { getColumns, getIndexes, getTableChecks } from "@/app/workbench/_lib/database-sessions.service";
import { executeQuery, type QueryParam } from "@/app/workbench/_lib/query.service";
import type { Engine } from "@/components/ui";
import { locale as appLocale, type Locale } from "@/lib/i18n";

import type { PluginBundle } from "./plugins.schema";
import { pluginsCopy } from "./plugins.copy";

export type PluginQueryResult = {
  columns: string[];
  rows: Array<Record<string, string | null>>;
  rawRows: Array<Array<string | null>>;
};

export type AttributeDetailField = {
  label: string;
  value: string | null;
};

export type TableStructureExtraColumn = {
  key: string;
  label: string;
  monospace?: boolean;
};

export type TableStructureEnrichment = {
  tableDescription?: string | null;
  extraColumns?: TableStructureExtraColumn[];
  columnValues?: Record<string, Record<string, string | null>>;
  attributeDetails?: Record<string, AttributeDetailField[]>;
};

export type TableStructureEnricherContext = {
  sessionId: string;
  connectionId: string;
  engine: Engine | undefined;
  database?: string;
  schema: string;
  table: string;
  columns: Column[];
  useInternalDescriptions?: boolean;
  locale?: Locale;
};

export type TableStructureEnricher = {
  id?: string;
  engines?: ReadonlyArray<string | number>;
  enrich: (
    context: TableStructureEnricherContext,
  ) => Promise<TableStructureEnrichment | null | undefined> | TableStructureEnrichment | null | undefined;
};

export type PluginJoinLink = {
  name: string;
  table: { schema: string; name: string };
  own: readonly string[];
  other: readonly string[];
  priority?: number;
};

export type JoinLinkProviderContext = {
  sessionId: string;
  connectionId: string;
  engine: Engine | undefined;
  database?: string;
  locale: Locale;
  mode: "join" | "on";
  table: { schema: string; name: string };
  otherTables?: ReadonlyArray<{ schema: string; name: string }>;
  indexes?: readonly TableIndex[];
  columns?: readonly Column[];
};

export type JoinLinkProvider = {
  id?: string;
  engines?: ReadonlyArray<string | number>;
  provideLinks: (
    context: JoinLinkProviderContext,
  ) => Promise<readonly PluginJoinLink[] | null | undefined> | readonly PluginJoinLink[] | null | undefined;
};

export type BooleanColumnCandidate = {
  name: string;
  type: string;
  kind?: string;
};

export type BooleanColumnDetection = {
  name: string;
  isBoolean: boolean;
  reason?: string;
  trueValue?: string;
  falseValue?: string;
  constraintName?: string;
};

export type BooleanDetectorContext = {
  sessionId?: string | null;
  connectionId?: string | null;
  engine: Engine | undefined;
  database?: string;
  locale: Locale;
  schema?: string;
  table?: string;
  tables?: ReadonlyArray<{ schema: string; name: string }>;
  columns: ReadonlyArray<BooleanColumnCandidate>;
  checks?: readonly TableCheck[];
  sampleRows?: ReadonlyArray<ReadonlyArray<string | null>>;
};

export type BooleanColumnDetector = {
  id?: string;
  engines?: ReadonlyArray<string | number>;
  detect: (
    context: BooleanDetectorContext,
  ) =>
    | Promise<readonly BooleanColumnDetection[] | null | undefined>
    | readonly BooleanColumnDetection[]
    | null
    | undefined;
};

export type PrismPluginApi = {
  locale: Locale;
  db: {
    query: (sessionId: string, sql: string, params?: readonly QueryParam[]) => Promise<PluginQueryResult>;
    getChecks: (sessionId: string, schema: string, table: string) => Promise<TableCheck[]>;
    getIndexes: (sessionId: string, schema: string, table: string) => Promise<TableIndex[]>;
    getColumns: (sessionId: string, schema: string, table: string) => Promise<Column[]>;
  };
  ui: {
    registerTableStructureEnricher: (enricher: TableStructureEnricher) => () => void;
  };
  sql: {
    registerJoinProvider: (provider: JoinLinkProvider) => () => void;
  };
  data: {
    registerBooleanDetector: (detector: BooleanColumnDetector) => () => void;
  };
};

export type PluginQueryExecutor = (
  sessionId: string,
  sql: string,
  params?: readonly QueryParam[],
) => Promise<PluginQueryResult>;

export type PluginCatalogExecutors = {
  query?: PluginQueryExecutor;
  getChecks?: (sessionId: string, schema: string, table: string) => Promise<TableCheck[]>;
  getIndexes?: (sessionId: string, schema: string, table: string) => Promise<TableIndex[]>;
  getColumns?: (sessionId: string, schema: string, table: string) => Promise<Column[]>;
  locale?: Locale;
};

type PluginRegistrations = {
  structureEnrichers: TableStructureEnricher[];
  joinProviders: JoinLinkProvider[];
  booleanDetectors: BooleanColumnDetector[];
};

const ENGINE_NAMES: Record<Engine, readonly string[]> = {
  1: ["1", "postgres", "postgresql"],
  2: ["2", "db2"],
  3: ["3", "informix"],
  4: ["4", "sqlite"],
  5: ["5", "mysql"],
  6: ["6", "mariadb"],
  7: ["7", "sqlserver", "mssql", "sql server"],
  8: ["8", "oracle"],
  9: ["9", "firebird"],
  10: ["10", "duckdb"],
  11: ["11", "clickhouse"],
  12: ["12", "bigquery"],
  13: ["13", "databricks"],
};

const sessionQueues = new Map<string, Promise<unknown>>();

function enqueueSessionTask<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
  const prev = sessionQueues.get(sessionId) ?? Promise.resolve();
  const next = prev.then(task, task);
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  sessionQueues.set(sessionId, tail);
  void tail.then(() => {
    if (sessionQueues.get(sessionId) === tail) sessionQueues.delete(sessionId);
  });
  return next;
}

const waitMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const defaultPluginQueryExecutor: PluginQueryExecutor = async (sessionId, sql, params = []) =>
  enqueueSessionTask(sessionId, async () => {
    const normalizedParams: QueryParam[] = params.map((param) => ({
      value: String(param?.value ?? ""),
      type: param?.type ?? "text",
    }));

    let result = await executeQuery(sessionId, sql, undefined, [], normalizedParams);
    for (let attempt = 0; !result.ok && result.error.code === "SESSION_BUSY" && attempt < 25; attempt++) {
      await waitMs(40);
      result = await executeQuery(sessionId, sql, undefined, [], normalizedParams);
    }

    if (!result.ok) {
      throw new Error(result.error.detail || result.error.title || pluginsCopy.queryFailed);
    }

    if (result.data.kind !== "rows") {
      return { columns: [], rows: [], rawRows: [] };
    }

    const columns = result.data.columns.map((col) => col.name);
    const rawRows = result.data.rows;
    const rows = rawRows.map((row) => {
      const record: Record<string, string | null> = {};
      for (let i = 0; i < columns.length; i++) {
        const colName = columns[i]!;
        const cell = row[i] ?? null;
        record[colName] = cell;
        record[colName.toLowerCase()] = cell;
      }
      return record;
    });

    return { columns, rows, rawRows };
  });

async function defaultGetChecks(sessionId: string, schema: string, table: string): Promise<TableCheck[]> {
  return enqueueSessionTask(sessionId, async () => {
    const res = await getTableChecks(sessionId, schema, table);
    return res.ok ? res.data : [];
  });
}

async function defaultGetIndexes(sessionId: string, schema: string, table: string): Promise<TableIndex[]> {
  return enqueueSessionTask(sessionId, async () => {
    const res = await getIndexes(sessionId, schema, table);
    return res.ok ? res.data : [];
  });
}

async function defaultGetColumns(sessionId: string, schema: string, table: string): Promise<Column[]> {
  return enqueueSessionTask(sessionId, async () => {
    const res = await getColumns(sessionId, schema, table);
    return res.ok ? res.data : [];
  });
}

function escapeSqlLiteral(value: string): string {
  return value.replaceAll("'", "''");
}

/**
 * Consulta a descrição interna de uma tabela (`diaabr`) no mesmo servidor e banco da sessão ativa:
 * ```sql
 * select abrdescr
 *   from diaabr
 *  where abrtip = 'T'
 *    and abrabrev = 'pcaord';
 * ```
 */
export async function fetchInternalTableDescription(
  sessionId: string,
  table: string,
  queryExecutor: PluginQueryExecutor = defaultPluginQueryExecutor,
): Promise<string | null> {
  const tableLower = escapeSqlLiteral(String(table ?? "").trim().toLowerCase());
  if (!tableLower) return null;

  const sql = `select abrdescr
  from diaabr
 where abrtip = 'T'
   and abrabrev = '${tableLower}'`;

  try {
    const res = await queryExecutor(sessionId, sql);
    const raw = res.rows[0]?.abrdescr ?? res.rawRows[0]?.[0] ?? null;
    const trimmed = raw !== null && raw !== undefined ? String(raw).trim() : "";
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * Consulta a descrição interna de um atributo (`diadii`) no mesmo servidor e banco da sessão ativa:
 * ```sql
 * select diidescr
 *   from diadii
 *  where diccod = 'ordemb'
 *    and diiidioma = 'P';
 * ```
 */
export async function fetchInternalColumnDescription(
  sessionId: string,
  columnName: string,
  queryExecutor: PluginQueryExecutor = defaultPluginQueryExecutor,
): Promise<string | null> {
  const colLower = escapeSqlLiteral(String(columnName ?? "").trim().toLowerCase());
  if (!colLower) return null;

  const sql = `select diidescr
  from diadii
 where diccod = '${colLower}'
   and diiidioma = 'P'`;

  try {
    const res = await queryExecutor(sessionId, sql);
    const raw = res.rows[0]?.diidescr ?? res.rawRows[0]?.[0] ?? null;
    const trimmed = raw !== null && raw !== undefined ? String(raw).trim() : "";
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * Executa o enriquecimento de descrições internas (`diaabr` para a tabela e `diadii` para cada coluna)
 * na mesma sessão do servidor e banco onde a tabela está aberta.
 */
export async function enrichWithInternalDescriptions(
  context: TableStructureEnricherContext,
  queryExecutor: PluginQueryExecutor = defaultPluginQueryExecutor,
  cachedTableDescription?: string | null,
): Promise<TableStructureEnrichment> {
  const tableDescription =
    cachedTableDescription !== undefined
      ? cachedTableDescription
      : await fetchInternalTableDescription(context.sessionId, context.table, queryExecutor);

  const columnValues: Record<string, Record<string, string | null>> = {};
  for (const col of context.columns) {
    const colKey = String(col.name ?? "").trim().toLowerCase();
    if (!colKey) continue;
    const descr = await fetchInternalColumnDescription(context.sessionId, colKey, queryExecutor);
    columnValues[colKey] = { description: descr };
  }

  return {
    tableDescription,
    extraColumns: [{ key: "description", label: pluginsCopy.descriptionColumn }],
    columnValues,
  };
}

function matchesEngine(allowed: ReadonlyArray<string | number> | undefined, engine: Engine | undefined): boolean {
  if (!allowed || allowed.length === 0) return true;
  if (engine === undefined) return false;
  const known = ENGINE_NAMES[engine] ?? [];
  return allowed.some((item) => {
    const normalized = String(item).trim().toLowerCase();
    return known.includes(normalized);
  });
}

const defaultRegistrationCache = new Map<string, { code: string; registrations: PluginRegistrations }>();
const pendingBundleLoads = new Map<string, Promise<PluginRegistrations>>();

export function clearPluginBundleCache(): void {
  defaultRegistrationCache.clear();
  pendingBundleLoads.clear();
}

function createPluginApi(
  registrations: PluginRegistrations,
  executors?: PluginCatalogExecutors,
): PrismPluginApi {
  const queryFn = executors?.query ?? defaultPluginQueryExecutor;
  const getChecksFn = executors?.getChecks ?? defaultGetChecks;
  const getIndexesFn = executors?.getIndexes ?? defaultGetIndexes;
  const getColumnsFn = executors?.getColumns ?? defaultGetColumns;
  const activeLocale = executors?.locale ?? appLocale;

  return {
    locale: activeLocale,
    db: {
      query: (sessionId, sql, params) => queryFn(sessionId, sql, params),
      getChecks: (sessionId, schema, table) => getChecksFn(sessionId, schema, table),
      getIndexes: (sessionId, schema, table) => getIndexesFn(sessionId, schema, table),
      getColumns: (sessionId, schema, table) => getColumnsFn(sessionId, schema, table),
    },
    ui: {
      registerTableStructureEnricher: (enricher) => {
        if (enricher && typeof enricher.enrich === "function") {
          registrations.structureEnrichers.push(enricher);
        }
        return () => {
          const index = registrations.structureEnrichers.indexOf(enricher);
          if (index >= 0) registrations.structureEnrichers.splice(index, 1);
        };
      },
    },
    sql: {
      registerJoinProvider: (provider) => {
        if (provider && typeof provider.provideLinks === "function") {
          registrations.joinProviders.push(provider);
        }
        return () => {
          const index = registrations.joinProviders.indexOf(provider);
          if (index >= 0) registrations.joinProviders.splice(index, 1);
        };
      },
    },
    data: {
      registerBooleanDetector: (detector) => {
        if (detector && typeof detector.detect === "function") {
          registrations.booleanDetectors.push(detector);
        }
        return () => {
          const index = registrations.booleanDetectors.indexOf(detector);
          if (index >= 0) registrations.booleanDetectors.splice(index, 1);
        };
      },
    },
  };
}

function invokeBundleFactory(
  factory: (prismApi: PrismPluginApi, mod: { exports: unknown }, exp: unknown) => unknown,
  prism: PrismPluginApi,
): void {
  const moduleObj: { exports: unknown } = { exports: {} };
  const returned = factory(prism, moduleObj, moduleObj.exports);
  const exported = moduleObj.exports ?? returned;

  if (typeof exported === "function") {
    (exported as (api: PrismPluginApi) => void)(prism);
  } else if (
    exported &&
    typeof exported === "object" &&
    "activate" in exported &&
    typeof (exported as { activate: unknown }).activate === "function"
  ) {
    (exported as { activate: (api: PrismPluginApi) => void }).activate(prism);
  }
}

function canUseBlobModuleImport(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  );
}

async function loadFactoryViaBlob(
  code: string,
): Promise<(prismApi: PrismPluginApi, mod: { exports: unknown }, exp: unknown) => unknown> {
  const esmSource = `export default function __prismPluginFactory(prism, module, exports) {\n${code}\n}\n`;
  const blob = new Blob([esmSource], { type: "text/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const mod = (await import(/* @vite-ignore */ blobUrl)) as {
      default?: (prismApi: PrismPluginApi, mod: { exports: unknown }, exp: unknown) => unknown;
    };
    if (typeof mod.default !== "function") {
      throw new Error("Plugin bundle did not export factory.");
    }
    return mod.default;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function loadRegistrationsSync(
  bundle: PluginBundle,
  executors?: PluginCatalogExecutors,
): PluginRegistrations {
  const usesDefaults = executors === undefined;
  const cacheKey = `${bundle.id}@${bundle.version}`;

  if (usesDefaults) {
    const cached = defaultRegistrationCache.get(cacheKey);
    if (cached && cached.code === bundle.code) {
      return cached.registrations;
    }
  }

  const registrations: PluginRegistrations = {
    structureEnrichers: [],
    joinProviders: [],
    booleanDetectors: [],
  };

  const prism = createPluginApi(registrations, executors);

  try {
    const factory = new Function("prism", "module", "exports", bundle.code) as (
      prismApi: PrismPluginApi,
      mod: { exports: unknown },
      exp: unknown,
    ) => unknown;
    invokeBundleFactory(factory, prism);
    if (usesDefaults) {
      defaultRegistrationCache.set(cacheKey, { code: bundle.code, registrations });
    }
  } catch {
    // Em Electron sob CSP sem 'unsafe-eval', `new Function` é bloqueado e o carregamento assíncrono via Blob assume.
  }

  return registrations;
}

async function loadRegistrationsFromBundleAsync(
  bundle: PluginBundle,
  executors?: PluginCatalogExecutors,
): Promise<PluginRegistrations> {
  const usesDefaults = executors === undefined;
  const cacheKey = `${bundle.id}@${bundle.version}`;

  if (usesDefaults) {
    const cached = defaultRegistrationCache.get(cacheKey);
    if (cached && cached.code === bundle.code) {
      return cached.registrations;
    }
    const inflightKey = `${cacheKey}:${bundle.code.length}`;
    const inflight = pendingBundleLoads.get(inflightKey);
    if (inflight) return inflight;

    const promise = executeBundleAsync(bundle, undefined).then((registrations) => {
      defaultRegistrationCache.set(cacheKey, { code: bundle.code, registrations });
      pendingBundleLoads.delete(inflightKey);
      return registrations;
    });
    pendingBundleLoads.set(inflightKey, promise);
    return promise;
  }

  return executeBundleAsync(bundle, executors);
}

async function executeBundleAsync(
  bundle: PluginBundle,
  executors?: PluginCatalogExecutors,
): Promise<PluginRegistrations> {
  const registrations: PluginRegistrations = {
    structureEnrichers: [],
    joinProviders: [],
    booleanDetectors: [],
  };
  const prism = createPluginApi(registrations, executors);

  if (canUseBlobModuleImport()) {
    try {
      const factory = await loadFactoryViaBlob(bundle.code);
      invokeBundleFactory(factory, prism);
      return registrations;
    } catch (blobError) {
      // Fallback para ambientes onde `import(blob:)` não está disponível (ex.: jsdom/testes)
      try {
        const factory = new Function("prism", "module", "exports", bundle.code) as (
          prismApi: PrismPluginApi,
          mod: { exports: unknown },
          exp: unknown,
        ) => unknown;
        invokeBundleFactory(factory, prism);
        return registrations;
      } catch {
        console.warn(`[prism] falha ao carregar plugin "${bundle.id}":`, blobError);
        return registrations;
      }
    }
  }

  try {
    const factory = new Function("prism", "module", "exports", bundle.code) as (
      prismApi: PrismPluginApi,
      mod: { exports: unknown },
      exp: unknown,
    ) => unknown;
    invokeBundleFactory(factory, prism);
  } catch (error) {
    console.warn(`[prism] falha ao carregar plugin "${bundle.id}":`, error);
  }

  return registrations;
}

/**
 * Pré-carrega os pacotes de plugins ativos via módulo Blob (compatível com CSP `script-src 'self' blob:`, sem `'unsafe-eval'`)
 * para que os registros fiquem imediatamente disponíveis em memória para a Estrutura, o autocompletar de JOIN e o detector de boolean.
 */
export async function preloadPluginBundles(bundles: readonly PluginBundle[]): Promise<void> {
  await Promise.all(bundles.map((bundle) => loadRegistrationsFromBundleAsync(bundle)));
}

export function loadEnrichersFromBundle(
  bundle: PluginBundle,
  queryExecutor?: PluginQueryExecutor,
): TableStructureEnricher[] {
  return loadRegistrationsSync(
    bundle,
    queryExecutor ? { query: queryExecutor } : undefined,
  ).structureEnrichers;
}

export function hasJoinLinkProviders(
  bundles: readonly PluginBundle[],
  engine: Engine | undefined,
  executors?: PluginCatalogExecutors,
): boolean {
  for (const bundle of bundles) {
    if (!matchesEngine(bundle.engines, engine)) continue;
    const { joinProviders } = loadRegistrationsSync(bundle, executors);
    if (joinProviders.some((provider) => matchesEngine(provider.engines, engine))) {
      return true;
    }
  }
  return false;
}

export function hasBooleanDetectors(
  bundles: readonly PluginBundle[],
  engine: Engine | undefined,
  executors?: PluginCatalogExecutors,
): boolean {
  for (const bundle of bundles) {
    if (!matchesEngine(bundle.engines, engine)) continue;
    const { booleanDetectors } = loadRegistrationsSync(bundle, executors);
    if (booleanDetectors.some((detector) => matchesEngine(detector.engines, engine))) {
      return true;
    }
  }
  return false;
}

export async function runTableStructureEnrichers(
  bundles: readonly PluginBundle[],
  context: TableStructureEnricherContext,
  queryExecutor?: PluginQueryExecutor,
): Promise<TableStructureEnrichment | null> {
  if (bundles.length === 0 && !context.useInternalDescriptions) return null;

  const activeLocale = context.locale ?? appLocale;
  const fullContext: TableStructureEnricherContext = { ...context, locale: activeLocale };
  const executors = queryExecutor ? { query: queryExecutor, locale: activeLocale } : undefined;

  let tableDescription: string | null = null;
  const extraColumns: TableStructureExtraColumn[] = [];
  const columnValues: Record<string, Record<string, string | null>> = {};
  const attributeDetails: Record<string, AttributeDetailField[]> = {};

  for (const bundle of bundles) {
    if (!matchesEngine(bundle.engines, context.engine)) continue;

    const { structureEnrichers } = await loadRegistrationsFromBundleAsync(bundle, executors);
    for (const enricher of structureEnrichers) {
      if (!matchesEngine(enricher.engines, context.engine)) continue;

      try {
        const result = await enricher.enrich(fullContext);
        if (!result) continue;

        if (result.tableDescription && !tableDescription) {
          tableDescription = result.tableDescription;
        }

        if (result.extraColumns) {
          for (const col of result.extraColumns) {
            if (!extraColumns.some((existing) => existing.key === col.key)) {
              extraColumns.push(col);
            }
          }
        }

        if (result.columnValues) {
          for (const [colName, values] of Object.entries(result.columnValues)) {
            const key = colName.toLowerCase();
            columnValues[key] = { ...(columnValues[key] ?? {}), ...values };
          }
        }

        if (result.attributeDetails) {
          for (const [colName, fields] of Object.entries(result.attributeDetails)) {
            const key = colName.toLowerCase();
            attributeDetails[key] = fields;
          }
        }
      } catch {
        // Falha na consulta ou no código de um plugin de terceiro não interrompe a exibição da estrutura.
      }
    }
  }

  if (context.useInternalDescriptions && !extraColumns.some((col) => col.key === "description")) {
    const internal = await enrichWithInternalDescriptions(
      fullContext,
      queryExecutor ?? defaultPluginQueryExecutor,
      tableDescription !== null ? tableDescription : undefined,
    );
    if (internal.tableDescription && !tableDescription) {
      tableDescription = internal.tableDescription;
    }
    for (const col of internal.extraColumns ?? []) {
      if (!extraColumns.some((existing) => existing.key === col.key)) {
        extraColumns.unshift(col);
      }
    }
    if (internal.columnValues) {
      for (const [colName, values] of Object.entries(internal.columnValues)) {
        const key = colName.toLowerCase();
        columnValues[key] = { ...values, ...(columnValues[key] ?? {}) };
      }
    }
  }

  const hasData =
    Boolean(context.useInternalDescriptions) ||
    tableDescription !== null ||
    extraColumns.length > 0 ||
    Object.keys(columnValues).length > 0 ||
    Object.keys(attributeDetails).length > 0;

  return hasData ? { tableDescription, extraColumns, columnValues, attributeDetails } : null;
}

function normalizedLinkSignature(link: PluginJoinLink): string {
  const pairs = link.own.map((col, idx) => `${col.toLowerCase()}=${(link.other[idx] ?? "").toLowerCase()}`).sort();
  return `${link.table.schema.toLowerCase()}.${link.table.name.toLowerCase()}|${pairs.join("&")}`;
}

export async function runJoinLinkProviders(
  bundles: readonly PluginBundle[],
  context: Omit<JoinLinkProviderContext, "locale"> & { locale?: Locale },
  executors?: PluginCatalogExecutors,
): Promise<PluginJoinLink[]> {
  if (bundles.length === 0) return [];

  const activeLocale = context.locale ?? executors?.locale ?? appLocale;
  const fullContext: JoinLinkProviderContext = { ...context, locale: activeLocale };
  const collected: PluginJoinLink[] = [];
  const seen = new Set<string>();

  for (const bundle of bundles) {
    if (!matchesEngine(bundle.engines, context.engine)) continue;

    const { joinProviders } = await loadRegistrationsFromBundleAsync(bundle, executors);
    for (const provider of joinProviders) {
      if (!matchesEngine(provider.engines, context.engine)) continue;

      try {
        const links = await provider.provideLinks(fullContext);
        if (!Array.isArray(links)) continue;

        for (const link of links) {
          if (
            !link ||
            !link.table ||
            !link.table.name ||
            !Array.isArray(link.own) ||
            !Array.isArray(link.other) ||
            link.own.length === 0 ||
            link.own.length !== link.other.length
          ) {
            continue;
          }

          const signature = normalizedLinkSignature(link);
          if (seen.has(signature)) continue;
          seen.add(signature);
          collected.push(link);
        }
      } catch {
        // Isola falhas de provedores de JOIN de terceiros.
      }
    }
  }

  return collected;
}

export async function runBooleanColumnDetectors(
  bundles: readonly PluginBundle[],
  context: Omit<BooleanDetectorContext, "locale"> & { locale?: Locale },
  executors?: PluginCatalogExecutors,
): Promise<Map<string, BooleanColumnDetection>> {
  const detected = new Map<string, BooleanColumnDetection>();
  if (bundles.length === 0 || context.columns.length === 0) return detected;

  const activeLocale = context.locale ?? executors?.locale ?? appLocale;
  const fullContext: BooleanDetectorContext = { ...context, locale: activeLocale };

  for (const bundle of bundles) {
    if (!matchesEngine(bundle.engines, context.engine)) continue;

    const { booleanDetectors } = await loadRegistrationsFromBundleAsync(bundle, executors);
    for (const detector of booleanDetectors) {
      if (!matchesEngine(detector.engines, context.engine)) continue;

      try {
        const results = await detector.detect(fullContext);
        if (!Array.isArray(results)) continue;

        for (const item of results) {
          if (!item || typeof item.name !== "string" || !item.isBoolean) continue;
          const key = item.name.trim().toLowerCase();
          if (!key || detected.has(key)) continue;
          detected.set(key, item);
        }
      } catch {
        // Isola falhas de detectores de tipo de terceiros.
      }
    }
  }

  return detected;
}
