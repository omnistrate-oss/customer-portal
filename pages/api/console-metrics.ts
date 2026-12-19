import type { NextApiRequest, NextApiResponse } from "next";

import { getConsoleDashboard } from "src/constants/consoleMetrics/dashboards";
import { getDashboardExpressions } from "src/constants/consoleMetrics/resolve";
import type {
  ConsoleMetricsRequest,
  ConsoleMetricsResponse,
  MetricQueryResult,
} from "src/constants/consoleMetrics/types";
import {
  DATASOURCE_CACHE_MS,
  datasourceCache,
  fillPlaceholders,
  getStep,
  GRAFANA_TIMEOUT_MS,
  type GrafanaQueryResponse,
  INSTANCE_CACHE_MS,
  membersFromRoleSeries,
  type MetricsTarget,
  readCache,
  resolveMetricsTarget,
  toSeries,
  writeCache,
} from "src/server/api/consoleMetrics";
import { isHiddenConsoleSubscription } from "src/server/api/consoleVisibility";
import { validateUserToken } from "src/server/utils/validateUserToken";

// IDs go into PromQL and Grafana URLs, so only word characters and hyphens pass
const ID_PATTERN = /^[\w-]+$/;
const QUERY_ID_PATTERN = /^[\w.-]+$/;
const MAX_QUERIES = 80;
const MAX_RANGE_SECONDS = 8 * 24 * 60 * 60;
const MIN_POINTS = 10;
const MAX_POINTS = 1000;
// Grafana runs the queries of one request in parallel; larger sets go in several requests
const QUERIES_PER_REQUEST = 40;

const DEFAULT_ERROR = { message: "Something went wrong. Please retry" };

const grafanaHeaders = (grafana: NonNullable<MetricsTarget["grafana"]>) => ({
  Accept: "application/json",
  "Content-Type": "application/json",
  Authorization: `Basic ${Buffer.from(`${grafana.username}:${grafana.password}`).toString("base64")}`,
});

/** Looks up the uid of the instance's datasource, prom-<instance ID>, in its Grafana organization */
async function getDatasourceUid(target: MetricsTarget): Promise<string | null> {
  const grafana = target.grafana;
  if (!grafana) return null;
  const cacheKey = `${grafana.endpoint}:${grafana.username}:${target.instanceId}`;
  const cached = readCache(datasourceCache, cacheKey);
  if (cached !== undefined) return cached;

  // A missing datasource, or a lookup that fails, means that metrics are not available for the
  // instance yet. The Monitoring tab shows that state instead of an error. A missing datasource
  // is cached for a short while, and a failed lookup is not cached.
  let response: Response;
  try {
    response = await fetch(
      `${grafana.endpoint}/api/datasources/name/${encodeURIComponent(`prom-${target.instanceId}`)}`,
      { headers: grafanaHeaders(grafana), signal: AbortSignal.timeout(GRAFANA_TIMEOUT_MS) }
    );
  } catch (error) {
    console.error("Datasource lookup failed", { name: error instanceof Error ? error.name : undefined });
    return null;
  }
  if (response.status === 404) {
    writeCache(datasourceCache, cacheKey, null, INSTANCE_CACHE_MS);
    return null;
  }
  if (!response.ok) {
    console.error("Datasource lookup failed", { status: response.status });
    return null;
  }
  const body = (await response.json()) as { uid?: unknown };
  const uid = typeof body.uid === "string" ? body.uid : null;
  writeCache(datasourceCache, cacheKey, uid, DATASOURCE_CACHE_MS);
  return uid;
}

/**
 * Runs range queries through the instance's Grafana datasource. A query that Grafana or
 * Prometheus rejects gets an error result, and the others still return.
 */
async function runRangeQueries(
  target: MetricsTarget,
  uid: string,
  queries: { id: string; expr: string }[],
  start: number,
  end: number,
  step: number
): Promise<Record<string, MetricQueryResult>> {
  const grafana = target.grafana;
  const results: Record<string, MetricQueryResult> = {};
  if (!grafana || !queries.length) return results;

  const refIds = queries.map((_, index) => `q${index}`);
  const response = await fetch(`${grafana.endpoint}/api/ds/query`, {
    method: "POST",
    headers: grafanaHeaders(grafana),
    signal: AbortSignal.timeout(GRAFANA_TIMEOUT_MS),
    body: JSON.stringify({
      from: String(start * 1000),
      to: String(end * 1000),
      queries: queries.map((query, index) => ({
        refId: refIds[index],
        datasource: { uid, type: "prometheus" },
        expr: fillPlaceholders(query.expr, target.instanceId, step),
        range: true,
        instant: false,
        interval: `${step}s`,
        intervalMs: step * 1000,
        maxDataPoints: Math.ceil((end - start) / step) + 1,
      })),
    }),
  });
  // Grafana answers 207 or 400 when only some queries fail; the per-query results say which
  if (!response.ok && response.status !== 207 && response.status !== 400) {
    throw Object.assign(new Error("Metrics query failed"), { status: response.status });
  }
  const body = (await response.json()) as GrafanaQueryResponse;
  queries.forEach((query, index) => {
    const result = body.results?.[refIds[index]];
    if (!result || result.error) {
      console.error("Console metrics query failed", { queryId: query.id, status: result?.status });
      results[query.id] = { error: "query_failed" };
      return;
    }
    results[query.id] = { series: toSeries(result.frames) };
  });
  return results;
}

const parseBody = (body: unknown): ConsoleMetricsRequest | null => {
  if (!body || typeof body !== "object") return null;
  const value = body as Record<string, unknown>;
  const { instanceId, dashboard, queries, start, end, points, members } = value;
  if (typeof instanceId !== "string" || !ID_PATTERN.test(instanceId)) return null;
  if (typeof dashboard !== "string" || !ID_PATTERN.test(dashboard)) return null;
  if (!Array.isArray(queries) || queries.length > MAX_QUERIES) return null;
  if (!queries.every((query) => typeof query === "string" && QUERY_ID_PATTERN.test(query))) return null;
  if (typeof start !== "number" || typeof end !== "number" || typeof points !== "number") return null;
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(points)) return null;
  if (end <= start || end - start > MAX_RANGE_SECONDS) return null;
  return {
    instanceId,
    dashboard,
    queries: queries as string[],
    start: Math.floor(start),
    end: Math.ceil(end),
    points: Math.min(MAX_POINTS, Math.max(MIN_POINTS, Math.round(points))),
    members: members === true,
  };
};

/**
 * POST /api/console-metrics
 *
 * Runs the named queries of a console metrics dashboard for one instance (omnistrate/nebius-poc#72).
 * The browser sends query IDs from the dashboard registry; the server resolves them to PromQL,
 * checks with the customer's own token that the customer can see the instance, and queries the
 * instance's Prometheus datasource in Grafana with the login from the instance's METRICS
 * feature. Neither the login, the Grafana endpoint nor PromQL travel to or from the browser.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ConsoleMetricsResponse | { message: string }>
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const authentication = await validateUserToken(req);
  if (!authentication.ok) {
    return res.status(authentication.status).json({ message: authentication.message });
  }

  const request = parseBody(req.body);
  const dashboard = getConsoleDashboard(request?.dashboard);
  if (!request || !dashboard) return res.status(400).json({ message: "The request is invalid" });

  const expressions = getDashboardExpressions(dashboard);
  if (request.queries.some((id) => !expressions.has(id))) {
    return res.status(400).json({ message: "The request names an unknown query" });
  }

  const step = getStep(request.start, request.end, request.points);
  // Aligns the range to the step, so that every chart of the dashboard shares its timestamps
  const start = Math.floor(request.start / step) * step;
  const end = Math.ceil(request.end / step) * step;

  try {
    const target = await resolveMetricsTarget(request.instanceId, authentication.authToken);
    if (!target || (await isHiddenConsoleSubscription(target.subscriptionId, authentication.authToken))) {
      return res.status(404).json({ message: "Instance not found" });
    }

    const queries = request.queries.map((id) => ({ id, expr: expressions.get(id) as string }));
    const membersExpr = request.members ? dashboard.members?.roleExpr : undefined;
    if (membersExpr) queries.push({ id: "__members", expr: membersExpr });

    const uid = await getDatasourceUid(target);
    const results: Record<string, MetricQueryResult> = {};
    if (uid) {
      const batches: { id: string; expr: string }[][] = [];
      for (let index = 0; index < queries.length; index += QUERIES_PER_REQUEST) {
        batches.push(queries.slice(index, index + QUERIES_PER_REQUEST));
      }
      const batchResults = await Promise.all(
        batches.map((batch) => runRangeQueries(target, uid, batch, start, end, step))
      );
      batchResults.forEach((batch) => Object.assign(results, batch));
    } else {
      queries.forEach((query) => {
        results[query.id] = { series: [] };
      });
    }

    const membersResult = results.__members;
    delete results.__members;
    const response: ConsoleMetricsResponse = { step, results, ...(uid ? {} : { unavailable: true }) };
    if (request.members && dashboard.members) {
      response.members =
        membersResult && "series" in membersResult
          ? membersFromRoleSeries(dashboard.members, membersResult.series)
          : [];
    }

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json(response);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    console.error("Failed to get console metrics", {
      name: error instanceof Error ? error.name : undefined,
      status,
    });
    return res.status(status === 403 ? 403 : 502).json(DEFAULT_ERROR);
  }
}
