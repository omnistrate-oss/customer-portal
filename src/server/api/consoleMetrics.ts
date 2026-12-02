import { createHash } from "crypto";
import createFetchClient from "openapi-fetch";

import { baseDomain } from "src/api/client";
import {
  type MetricEvent,
  type MetricEventKind,
  type MetricMember,
  type MetricMembers,
  METRICS_SCRAPE_SECONDS,
  type MetricSeries,
  type MetricSnapshotSummary,
} from "src/constants/consoleMetrics/types";
import { getEnvironmentType } from "src/server/utils/getEnvironmentType";
import type { paths } from "src/types/schema";

/**
 * Server side of the console's metrics dashboards (omnistrate/nebius-poc#72).
 *
 * Omnistrate gives every instance a Prometheus datasource named prom-<instance ID> in the
 * customer organization of the cell's Grafana; the datasource goes through prom-label-proxy,
 * which limits every query to the instance's namespace. The instance's METRICS feature carries
 * the Grafana endpoint and the customer organization's login. This module reads them with the
 * customer's own token and queries Grafana on the server, so neither the endpoint nor the
 * login reaches the browser.
 */

const customerClient = createFetchClient<paths>({ baseUrl: baseDomain });

export const GRAFANA_TIMEOUT_MS = 20000;
export const INSTANCE_CACHE_MS = 30 * 1000;
export const DATASOURCE_CACHE_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

export type MetricsTarget = {
  instanceId: string;
  status: string;
  subscriptionId?: string;
  grafana?: { endpoint: string; username: string; password: string };
};

export type CacheEntry<T> = { value: T; expires: number };

const instanceCache = new Map<string, CacheEntry<MetricsTarget | null>>();
export const datasourceCache = new Map<string, CacheEntry<string | null>>();

export const readCache = <T>(cache: Map<string, CacheEntry<T>>, key: string): T | undefined => {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
};

export const writeCache = <T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttl: number) => {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { value, expires: Date.now() + ttl });
};

const isSafeGrafanaEndpoint = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
};

/**
 * Finds the instance with the customer's own token and returns its metrics login. Returns null
 * when the customer cannot see the instance. The result is cached briefly per token, so the
 * dashboard's parallel section requests do not each list the instances.
 */
export async function resolveMetricsTarget(instanceId: string, authToken: string): Promise<MetricsTarget | null> {
  const cacheKey = `${createHash("sha256").update(authToken).digest("hex")}:${instanceId}`;
  const cached = readCache(instanceCache, cacheKey);
  if (cached !== undefined) return cached;

  const instances = await customerClient.GET("/2022-09-01-00/resource-instance", {
    params: { query: { environmentType: getEnvironmentType() } },
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!instances.response.ok) {
    throw Object.assign(new Error("Instance lookup failed"), { status: instances.response.status });
  }
  const instance = instances.data?.resourceInstances?.find((item) => item.id === instanceId);
  if (!instance) {
    writeCache(instanceCache, cacheKey, null, INSTANCE_CACHE_MS);
    return null;
  }

  const metrics = (instance.productTierFeatures as Record<string, unknown> | undefined)?.METRICS as
    | { enabled?: boolean; grafanaEndpoint?: unknown; instanceOrgId?: unknown; instanceOrgPassword?: unknown }
    | undefined;
  const target: MetricsTarget = {
    instanceId,
    status: instance.status || "UNKNOWN",
    subscriptionId: instance.subscriptionId,
    grafana:
      metrics?.enabled !== false &&
      isSafeGrafanaEndpoint(metrics?.grafanaEndpoint) &&
      typeof metrics?.instanceOrgId === "string" &&
      typeof metrics?.instanceOrgPassword === "string"
        ? {
            endpoint: metrics.grafanaEndpoint.replace(/\/+$/, ""),
            username: metrics.instanceOrgId,
            password: metrics.instanceOrgPassword,
          }
        : undefined,
  };
  writeCache(instanceCache, cacheKey, target, INSTANCE_CACHE_MS);
  return target;
}

/** Picks the query step: one point per requested point, at least one scrape, a multiple of the scrape interval */
export const getStep = (start: number, end: number, points: number): number => {
  const raw = Math.max(METRICS_SCRAPE_SECONDS, Math.ceil((end - start) / Math.max(points, 1)));
  return Math.ceil(raw / METRICS_SCRAPE_SECONDS) * METRICS_SCRAPE_SECONDS;
};

/** Fills in the placeholders that registry expressions may use */
export const fillPlaceholders = (expr: string, instanceId: string, step: number): string => {
  const rateWindow = Math.max(step + METRICS_SCRAPE_SECONDS, 4 * METRICS_SCRAPE_SECONDS);
  return expr.replace(/\$(namespace|instance|rate|step)\b/g, (_, name: string) => {
    if (name === "rate") return `${rateWindow}s`;
    if (name === "step") return `${step}s`;
    return instanceId;
  });
};

export type GrafanaFrame = {
  schema?: { fields?: { type?: string; labels?: Record<string, string> | null }[] };
  data?: { values?: (number | null)[][] };
};

export type GrafanaQueryResponse = {
  results?: Record<string, { status?: number; error?: string; frames?: GrafanaFrame[] }>;
};

export const toSeries = (frames: GrafanaFrame[] = []): MetricSeries[] =>
  frames.flatMap((frame) => {
    const fields = frame.schema?.fields || [];
    const values = frame.data?.values || [];
    const timeIndex = fields.findIndex((field) => field.type === "time");
    const valueIndex = fields.findIndex((field) => field.type === "number");
    if (timeIndex < 0 || valueIndex < 0) return [];
    const times = values[timeIndex] || [];
    const numbers = values[valueIndex] || [];
    const labels = { ...(fields[valueIndex].labels || {}) };
    delete labels.__name__;
    return [
      {
        labels,
        values: times.map((time, index): [number, number | null] => {
          const value = numbers[index];
          return [Math.round(Number(time) / 1000), typeof value === "number" && Number.isFinite(value) ? value : null];
        }),
      },
    ];
  });

/** Reads each member's role over the range and the times at which a member became the writer */
export function membersFromRoleSeries(members: MetricMembers, series: MetricSeries[]): MetricMember[] {
  const roleOf = (value: number | null) =>
    value === null ? undefined : members.roleByValue?.[String(value)] || members.defaultRole || "member";

  return series
    .map((item) => {
      const name = item.labels[members.label];
      let lastRole: string | undefined;
      const becameWriterAt: number[] = [];
      item.values.forEach(([time, value]) => {
        const role = roleOf(value);
        if (!role) return;
        if (role === "writer" && lastRole !== undefined && lastRole !== "writer") becameWriterAt.push(time);
        lastRole = role;
      });
      return name && lastRole ? { name, role: lastRole, becameWriterAt } : null;
    })
    .filter((member): member is MetricMember => !!member)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Audit event messages and the marker kinds they map to. Messages that mark the end of an
// operation, or health checks, are left out so that each operation has one marker.
const AUDIT_EVENT_KINDS: { pattern: RegExp; kind: MetricEventKind; label: string }[] = [
  { pattern: /^instance deployed$/i, kind: "create", label: "Instance created" },
  { pattern: /^stopping instance$/i, kind: "stop", label: "Instance stopping" },
  { pattern: /^starting instance$/i, kind: "start", label: "Instance starting" },
  { pattern: /^restarting instance$/i, kind: "restart", label: "Instance restarting" },
  { pattern: /fail ?over/i, kind: "failover", label: "Failover" },
  { pattern: /restor/i, kind: "restore", label: "Restore" },
];

export const toUnixSeconds = (value: string | undefined): number | undefined => {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : Math.floor(time / 1000);
};

async function listAuditEvents(target: MetricsTarget, authToken: string): Promise<MetricEvent[]> {
  const { data, response } = await customerClient.GET("/2022-09-01-00/resource-instance/{instanceId}/audit-events", {
    params: { path: { instanceId: target.instanceId }, query: { subscriptionId: target.subscriptionId } },
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!response.ok) return [];
  const events = ((data as { events?: { time?: string; message?: string }[] } | undefined)?.events || [])
    .map((event) => ({ time: toUnixSeconds(event.time), message: (event.message || "").trim() }))
    .filter((event): event is { time: number; message: string } => event.time !== undefined)
    .sort((a, b) => a.time - b.time);

  return events.flatMap((event, index) => {
    // A modify and a version update both log "Instance update started". The event that ends the
    // operation tells them apart: "Instance modified" for a modify, "Instance updated" for an update.
    if (/^instance update started$/i.test(event.message)) {
      const end = events
        .slice(index + 1)
        .find((next) => /^instance (modified|updated)$/i.test(next.message) || /update started/i.test(next.message));
      if (end && /^instance updated$/i.test(end.message)) {
        return [{ time: event.time, kind: "upgrade" as const, label: "Version update" }];
      }
      return [
        { time: event.time, kind: "modify" as const, label: end ? "Instance modified" : "Instance update started" },
      ];
    }
    const match = AUDIT_EVENT_KINDS.find((item) => item.pattern.test(event.message));
    return match ? [{ time: event.time, kind: match.kind, label: match.label }] : [];
  });
}

/** Completed snapshots of the instance as backup events, and the latest one's completion and duration */
async function listSnapshots(
  target: MetricsTarget,
  authToken: string
): Promise<{ events: MetricEvent[]; summary: MetricSnapshotSummary }> {
  const { data, response } = await customerClient.GET("/2022-09-01-00/resource-instance/snapshot", {
    params: { query: { environmentType: getEnvironmentType() } },
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!response.ok) return { events: [], summary: {} };
  const summary: MetricSnapshotSummary = {};
  const events = (data?.snapshots || []).flatMap((snapshot) => {
    if (snapshot.sourceInstanceId !== target.instanceId || snapshot.status !== "COMPLETE") return [];
    const time = toUnixSeconds(snapshot.createdTime);
    const completed = toUnixSeconds(snapshot.completeTime);
    if (completed !== undefined && (summary.lastCompleted === undefined || completed > summary.lastCompleted)) {
      summary.lastCompleted = completed;
      summary.lastDuration = time !== undefined ? Math.max(completed - time, 0) : undefined;
    }
    const automated = /automated/i.test(snapshot.snapshotType || "");
    return time === undefined
      ? []
      : [{ time, kind: "backup" as const, label: automated ? "Automated backup" : "Backup" }];
  });
  return { events, summary };
}

/**
 * Lists the lifecycle events of an instance between start and end: audit events, completed
 * backups and the switchover runs that `listSwitchovers` reads from the fleet API. It also
 * returns the latest completed snapshot, whatever the range. Each source that fails is left out,
 * so one failing source does not hide the others.
 */
export async function listLifecycleEvents(
  target: MetricsTarget,
  authToken: string,
  start: number,
  end: number,
  listSwitchovers: (target: MetricsTarget, authToken: string) => Promise<MetricEvent[]>
): Promise<{ events: MetricEvent[]; snapshots: MetricSnapshotSummary }> {
  const [audit, snapshots, switchovers] = await Promise.allSettled([
    listAuditEvents(target, authToken),
    listSnapshots(target, authToken),
    listSwitchovers(target, authToken),
  ]);
  const events = [
    ...(audit.status === "fulfilled" ? audit.value : []),
    ...(snapshots.status === "fulfilled" ? snapshots.value.events : []),
    ...(switchovers.status === "fulfilled" ? switchovers.value : []),
  ]
    .filter((event) => event.time >= start && event.time <= end)
    .sort((a, b) => a.time - b.time);
  return { events, snapshots: snapshots.status === "fulfilled" ? snapshots.value.summary : {} };
}
