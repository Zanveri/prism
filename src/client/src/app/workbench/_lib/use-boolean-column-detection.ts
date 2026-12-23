import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import type { Engine } from "@/components/ui";
import { locale } from "@/lib/i18n";
import { hasBooleanDetectors, runBooleanColumnDetectors } from "@/lib/plugins/plugin-runtime";
import { pluginBundlesQuery } from "@/lib/plugins/plugins.service";

import type { TableCheck } from "./database-sessions.schema";
import { databaseMark, databaseSessionKey, databaseSessionQuery, keepUntilRefreshedOrUnused } from "./database-sessions.service";
import type { QueryColumn, QueryRow } from "./query.schema";
import { analyzeAt } from "./sql-references";
import { checksQuery } from "./table-structure.service";

type BooleanDetectionParams = {
  connectionId: string | null;
  database?: string;
  engine: Engine | undefined;
  schema?: string;
  table?: string;
  sql?: string;
  columns: QueryColumn[] | undefined;
  rows?: readonly QueryRow[];
  enabled?: boolean;
};

/**
 * Extrai referências de tabela (`FROM` / `JOIN`) de um comando SQL quando a grade vem de uma consulta livre.
 */
function tablesFromSql(sql: string | undefined, engine: Engine | undefined): Array<{ schema: string; name: string }> {
  if (!sql) return [];
  const analyzed = analyzeAt(`${sql} `, sql.length + 1, engine, false);
  if (analyzed === null) return [];

  const seen = new Set<string>();
  const tables: Array<{ schema: string; name: string }> = [];
  for (const ref of analyzed.references) {
    if (ref.via === "into") continue;
    const schema = ref.schema ?? "";
    const name = ref.name;
    const key = `${schema.toLowerCase()}.${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tables.push({ schema, name });
  }
  return tables;
}

/**
 * Executa os plugins ativos de detecção de colunas booleanas (`prism.data.registerBooleanDetector`)
 * sobre o resultado atual da grade, promovendo `column.kind` para `"boolean"` quando detectado
 * (por exemplo, `SMALLINT` com constraint `CHECK (col IN (0, 1))` ou `BOOLEAN` do Informix).
 */
export function useBooleanColumnDetection({
  connectionId,
  database,
  engine,
  schema,
  table,
  sql,
  columns,
  rows,
  enabled = true,
}: BooleanDetectionParams): QueryColumn[] | undefined {
  const queryClient = useQueryClient();
  const bundles = useQuery({ ...pluginBundlesQuery, enabled, meta: { silent: true } });
  const bundleList = useMemo(() => bundles.data ?? [], [bundles.data]);
  const hasDetectors = enabled && hasBooleanDetectors(bundleList, engine);

  const referencedTables = useMemo(() => {
    if (table) return [{ schema: schema ?? "", name: table }];
    return tablesFromSql(sql, engine);
  }, [schema, table, sql, engine]);

  const columnsSignature = useMemo(
    () => (columns ? columns.map((col) => `${col.name}:${col.type}:${col.kind}`).join("|") : ""),
    [columns],
  );
  const tablesSignature = useMemo(
    () => referencedTables.map((item) => `${item.schema}.${item.name}`).join(","),
    [referencedTables],
  );
  const bundlesSignature = useMemo(
    () => bundleList.map((bundle) => `${bundle.id}@${bundle.version}`).join(","),
    [bundleList],
  );

  const detection = useQuery({
    queryKey: [
      "plugin-boolean-detection",
      connectionId ?? "",
      ...databaseMark(database),
      engine ?? 0,
      tablesSignature,
      columnsSignature,
      bundlesSignature,
    ] as const,
    queryFn: async () => {
      if (!columns || columns.length === 0 || !hasDetectors) return [];

      let sessionId: string | null = null;
      if (connectionId !== null) {
        sessionId = queryClient.getQueryData<{ id: string }>(databaseSessionKey(connectionId, database))?.id ?? null;
        if (sessionId === null) {
          try {
            sessionId = (await queryClient.ensureQueryData(databaseSessionQuery(connectionId, database))).id;
          } catch {
            sessionId = null;
          }
        }
      }

      let checks: TableCheck[] | undefined;
      const singleTable = referencedTables.length === 1 ? referencedTables[0] : undefined;
      if (connectionId !== null && singleTable && singleTable.schema && singleTable.name) {
        checks = await queryClient
          .fetchQuery({
            ...checksQuery(connectionId, singleTable.schema, singleTable.name, queryClient, true, database),
            meta: { silent: true },
          })
          .catch((): TableCheck[] | undefined => undefined);
      }

      const detected = await runBooleanColumnDetectors(bundleList, {
        sessionId,
        connectionId,
        engine,
        database,
        locale,
        schema: singleTable?.schema,
        table: singleTable?.name,
        tables: referencedTables,
        columns: columns.map((col) => ({ name: col.name, type: col.type, kind: col.kind })),
        checks,
        sampleRows: rows?.slice(0, 25),
      });

      return Array.from(detected.keys());
    },
    enabled: hasDetectors && columns !== undefined && columns.length > 0,
    ...keepUntilRefreshedOrUnused,
  });

  return useMemo(() => {
    if (!columns) return undefined;
    const detectedNames = detection.data;
    if (!detectedNames || detectedNames.length === 0) return columns;

    const detectedSet = new Set(detectedNames);
    let changed = false;
    const next = columns.map((col) => {
      if (col.kind !== "boolean" && detectedSet.has(col.name.trim().toLowerCase())) {
        changed = true;
        return { ...col, kind: "boolean" as const };
      }
      return col;
    });
    return changed ? next : columns;
  }, [columns, detection.data]);
}
