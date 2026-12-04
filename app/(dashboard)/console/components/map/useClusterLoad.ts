import { useQueries } from "@tanstack/react-query";

import { getConsoleMetrics } from "src/api/consoleMetrics";
import type { ConsoleMetricsResponse, MetricQueryResult, MetricUnit } from "src/constants/consoleMetrics/types";

import type { MapCluster } from "./useMapData";

/**
 * Query IDs of each service's Monitoring tab dashboard that the map reads. They name tiles or
 * "<chart>.<query>" entries of src/constants/consoleMetrics/dashboards, so the portal server
 * resolves them exactly as it does for the Monitoring tab. Series of one entry are summed.
 */
type LoadSpec = {
  cpu: string[];
  memory: string[];
  /** A percentage of the data volume, the fullest member's */
  disk: string;
  throughput: { ids: string[]; label: string };
};

const LOAD_QUERIES: Record<string, LoadSpec> = {
  postgresql: {
    cpu: ["cpu"],
    memory: ["memory"],
    disk: "volume-used",
    throughput: { ids: ["tps"], label: "Transactions/s" },
  },
  mysql: {
    cpu: ["cpu"],
    memory: ["memory"],
    disk: "volume-used",
    throughput: { ids: ["qps"], label: "Queries/s" },
  },
  clickhouse: {
    cpu: ["cpu"],
    memory: ["memory"],
    disk: "volume-used",
    throughput: { ids: ["qps"], label: "Queries/s" },
  },
  kafka: {
    cpu: ["cpu.cpu"],
    memory: ["memory.memory"],
    disk: "disk-used",
    throughput: { ids: ["messages-in"], label: "Messages in/s" },
  },
  cassandra: {
    cpu: ["cpu.cpu"],
    memory: ["memory.memory"],
    disk: "disk-used",
    throughput: { ids: ["reads", "writes"], label: "Requests/s" },
  },
};

// The last 30 minutes in 15 points: enough for a trend, cheap for the metrics backend
const RANGE_SECONDS = 30 * 60;
const POINTS = 15;
// At most this many metrics requests run at once, whatever the number of clusters on screen
const MAX_CONCURRENT = 3;
const STALE_MS = 60 * 1000;

let running = 0;
const waiting: (() => void)[] = [];

/** Runs fn when a slot is free, so that the map never sends more than MAX_CONCURRENT requests at once */
const limited = async <T>(fn: () => Promise<T>): Promise<T> => {
  if (running >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  running += 1;
  try {
    return await fn();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
};

export type LoadMetric = {
  /** Latest value in the metric's unit, or null when the range has no value */
  current: number | null;
  /** Latest value as a percentage of the preset, when a capacity is known */
  percent: number | null;
  values: (number | null)[];
  unit: MetricUnit;
};

export type ClusterLoad = {
  cpu: LoadMetric;
  memory: LoadMetric;
  disk: LoadMetric;
  throughput: LoadMetric & { label: string };
  /** True when at least one metric returned a value */
  hasData: boolean;
};

/** Members of a cluster, one VM each, by deployment mode */
const memberCount = (cluster: MapCluster): number => {
  const { mode, params, service } = cluster;
  if (mode === "single") return 1;
  if (mode === "ha-standby" && service.slug === "postgresql") return 2;
  if (mode) return 3;
  const count = Number(params.memberCount);
  return Number.isFinite(count) && count > 0 ? count : 1;
};

/** vCPUs and GiB of memory of the whole cluster, from its preset, such as nebius-cpu-d3-2vcpu-8gb */
export const clusterCapacity = (cluster: MapCluster): { vcpu: number; memoryBytes: number } | null => {
  const match = String(cluster.params.karpenterNodePool ?? "").match(/(\d+)vcpu-(\d+)gb/);
  if (!match) return null;
  const members = memberCount(cluster);
  return { vcpu: Number(match[1]) * members, memoryBytes: Number(match[2]) * members * 1024 ** 3 };
};

/** Sums every series of the given query IDs at each step of the range */
const sumSeries = (results: Record<string, MetricQueryResult>, ids: string[], timestamps: number[]) =>
  timestamps.map((time) => {
    let total: number | null = null;
    ids.forEach((id) => {
      const result = results[id];
      if (!result || !("series" in result)) return;
      result.series.forEach((series) => {
        const point = series.values.find(([pointTime]) => pointTime === time);
        if (point && point[1] !== null && Number.isFinite(point[1])) total = (total ?? 0) + point[1];
      });
    });
    return total;
  });

const lastValue = (values: (number | null)[]) => {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    if (values[index] !== null) return values[index];
  }
  return null;
};

const toLoad = (cluster: MapCluster, spec: LoadSpec, response: ConsoleMetricsResponse): ClusterLoad => {
  const timestamps = [
    ...new Set(
      Object.values(response.results).flatMap((result) =>
        "series" in result ? result.series.flatMap((series) => series.values.map(([time]) => time)) : []
      )
    ),
  ].sort((a, b) => a - b);
  const capacity = clusterCapacity(cluster);
  const metric = (ids: string[], unit: MetricUnit, limit?: number): LoadMetric => {
    const values = sumSeries(response.results, ids, timestamps);
    const current = lastValue(values);
    return {
      current,
      percent: current !== null && limit ? (100 * current) / limit : unit === "percent" ? current : null,
      values,
      unit,
    };
  };
  const cpu = metric(spec.cpu, "count", capacity?.vcpu);
  const memory = metric(spec.memory, "bytes", capacity?.memoryBytes);
  const disk = metric([spec.disk], "percent");
  const throughput = { ...metric(spec.throughput.ids, "opsPerSecond"), label: spec.throughput.label };
  return {
    cpu,
    memory,
    disk,
    throughput,
    hasData: [cpu, memory, disk, throughput].some((item) => item.current !== null),
  };
};

export const hasLoadMetrics = (cluster: MapCluster) =>
  cluster.status === "RUNNING" && !!LOAD_QUERIES[cluster.service.slug];

/**
 * Loads the recent CPU, memory, disk and throughput of the given clusters through the
 * Monitoring tab's /api/console-metrics route. Only running clusters of services with a
 * dashboard are queried, at most three requests run at once, and results stay fresh for a
 * minute, so hovering the same region again does not query again. Only clusters in
 * enabledIds are queried; the others keep any cached result.
 */
const useClusterLoads = (clusters: MapCluster[], enabledIds: Set<string>) => {
  const queries = useQueries({
    queries: clusters.map((cluster) => {
      const spec = LOAD_QUERIES[cluster.service.slug];
      return {
        queryKey: ["console-map-load", cluster.id],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const end = Math.floor(Date.now() / 1000);
          const response = await limited(() =>
            getConsoleMetrics(
              {
                instanceId: cluster.id,
                dashboard: cluster.service.slug,
                queries: [...spec.cpu, ...spec.memory, spec.disk, ...spec.throughput.ids],
                start: end - RANGE_SECONDS,
                end,
                points: POINTS,
              },
              signal
            )
          );
          return toLoad(cluster, spec, response);
        },
        enabled: enabledIds.has(cluster.id) && hasLoadMetrics(cluster),
        staleTime: STALE_MS,
        gcTime: 10 * 60 * 1000,
        retry: 0,
        refetchOnWindowFocus: false,
      };
    }),
  });
  const loads = new Map<string, { load?: ClusterLoad; isLoading: boolean; isError: boolean }>();
  clusters.forEach((cluster, index) => {
    const query = queries[index];
    loads.set(cluster.id, {
      load: query?.data,
      isLoading: !!query?.isFetching && !query?.data,
      isError: !!query?.isError,
    });
  });
  return loads;
};

export default useClusterLoads;
