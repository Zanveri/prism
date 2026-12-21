import { apiRequest, type ApiResult } from "@/lib/api/prism-api";
import { prismEndpoints } from "@/lib/api/prism-endpoints";

import { executionPlanSchema, type ExecutionPlan, type ExplainOptions } from "./execution-plan.schema";
import type { QueryParam } from "./query.service";

export type ExplainQueryRequest = {
  sql: string;
  options: ExplainOptions;
  params?: readonly QueryParam[];
  rawPlan?: string;
};

export function explainQuery(sessionId: string, request: ExplainQueryRequest, signal?: AbortSignal): Promise<ApiResult<ExecutionPlan>> {
  const body = {
    sql: request.sql,
    analyze: request.options.analyze,
    verbose: request.options.verbose,
    costs: request.options.costs,
    settings: request.options.settings,
    buffers: request.options.buffers,
    wal: request.options.wal,
    timing: request.options.timing,
    ...(request.params !== undefined && request.params.length > 0 ? { params: request.params } : {}),
    ...(request.rawPlan !== undefined && request.rawPlan.trim().length > 0 ? { rawPlan: request.rawPlan } : {}),
  };
  return apiRequest(prismEndpoints.userDatabaseSessionExplain(sessionId), { method: "POST", body, schema: executionPlanSchema, signal });
}
