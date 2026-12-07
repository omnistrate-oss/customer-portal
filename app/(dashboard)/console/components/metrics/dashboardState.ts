"use client";

import { createContext, RefObject, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { getConsoleMetrics } from "src/api/consoleMetrics";
import {
  type ConsoleMetricsResponse,
  type MetricEvent,
  METRICS_RETENTION_SECONDS,
  type MetricSnapshotSummary,
  type ServiceDashboard,
} from "src/constants/consoleMetrics/types";

import type { TimeZoneMode } from "./format";
import type { MemberInfo } from "./model";

export type RangePreset = "15m" | "1h" | "6h" | "24h";

/**
 * The cells' Prometheus keeps 24 hours of samples (kube-prometheus-stack with retention=24h),
 * so no preset reaches further back than that.
 */
export const RANGE_PRESETS: { id: RangePreset; label: string; seconds: number }[] = [
  { id: "15m", label: "15 min", seconds: 15 * 60 },
  { id: "1h", label: "1 hour", seconds: 3600 },
  { id: "6h", label: "6 hours", seconds: 6 * 3600 },
  { id: "24h", label: "24 hours", seconds: 24 * 3600 },
];

/** The preset that replaces an unknown one, such as the "7d" preset that the console used to offer. */
export const FALLBACK_PRESET: RangePreset = "24h";

export type TimeRange = { kind: "preset"; preset: RangePreset } | { kind: "custom"; start: number; end: number };

export type TimeWindow = { start: number; end: number };

/** The current time in Unix seconds */
export const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Returns the preset with this ID, or the 24 hour preset for an unknown or removed ID such as "7d". */
export const toRangePreset = (value: unknown): RangePreset =>
  RANGE_PRESETS.find((preset) => preset.id === value)?.id || FALLBACK_PRESET;

/**
 * Clamps a custom window to the retained 24 hours that end now. A window that lies entirely
 * before them, for example one that aged past the limit while the page stayed open, becomes
 * the last 24 hours.
 */
export const clampToRetention = (window: TimeWindow, now = nowSeconds()): TimeWindow => {
  const start = Math.max(window.start, now - METRICS_RETENTION_SECONDS);
  const end = Math.min(window.end, now);
  return end > start ? { start, end } : { start: now - METRICS_RETENTION_SECONDS, end: now };
};

/** The window of a range now: presets end at the current time, and custom ranges stay within retention */
export const getWindow = (range: TimeRange): TimeWindow => {
  const now = nowSeconds();
  if (range.kind === "custom") return clampToRetention({ start: range.start, end: range.end }, now);
  const seconds = RANGE_PRESETS.find((preset) => preset.id === toRangePreset(range.preset))?.seconds || 24 * 3600;
  return { start: now - seconds, end: now };
};

export const rangeKey = (range: TimeRange) => (range.kind === "preset" ? range.preset : `${range.start}-${range.end}`);

/** The time under the pointer, shared by every chart of a dashboard for the synced crosshair */
export type HoverStore = {
  get: () => number | null;
  source: () => string | null;
  set: (time: number | null, source: string | null) => void;
  subscribe: (listener: () => void) => () => void;
};

export const createHoverStore = (): HoverStore => {
  let time: number | null = null;
  let source: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => time,
    source: () => source,
    set: (nextTime, nextSource) => {
      if (nextTime === time && nextSource === source) return;
      time = nextTime;
      source = nextSource;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export const useHoverTime = (store: HoverStore) => useSyncExternalStore(store.subscribe, store.get, () => null);
export const useHoverSource = (store: HoverStore) => useSyncExternalStore(store.subscribe, store.source, () => null);

export type DashboardContextValue = {
  instanceId: string;
  dashboard: ServiceDashboard;
  mode: string | undefined;
  status: string | undefined;
  /** Unix seconds */
  createdAt: number | undefined;
  range: TimeRange;
  refreshMs: number;
  members: MemberInfo[];
  events: MetricEvent[];
  hover: HoverStore;
  timeZone: TimeZoneMode;
  /** The latest completed snapshot, for tiles with `snapshot`; undefined until it loads */
  snapshots: MetricSnapshotSummary | undefined;
};

export const DashboardContext = createContext<DashboardContextValue | null>(null);

export const useDashboard = (): DashboardContextValue => {
  const value = useContext(DashboardContext);
  if (!value) throw new Error("useDashboard needs a DashboardContext");
  return value;
};

export type MetricsData = { window: TimeWindow; response: ConsoleMetricsResponse };

/** Runs a set of dashboard queries for the current range, keeping the previous data while it refetches */
export const useMetricsQuery = ({
  key,
  queries,
  points,
  enabled,
  members = false,
}: {
  key: string;
  queries: string[];
  points: number;
  enabled: boolean;
  members?: boolean;
}) => {
  const { instanceId, dashboard, mode, range, refreshMs } = useDashboard();
  return useQuery({
    queryKey: ["console-metrics", instanceId, dashboard.slug, key, mode, rangeKey(range), points, queries.join(",")],
    queryFn: async ({ signal }): Promise<MetricsData> => {
      const window = getWindow(range);
      const response = await getConsoleMetrics(
        { instanceId, dashboard: dashboard.slug, queries, start: window.start, end: window.end, points, members },
        signal
      );
      return { window, response };
    },
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: refreshMs || false,
    staleTime: 10000,
    retry: 1,
  });
};

/** Width of an element, updated when it resizes */
export const useElementWidth = (ref: RefObject<HTMLElement | null>): number => {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver((entries) => {
      const next = Math.floor(entries[0]?.contentRect.width || 0);
      setWidth((previous) => (previous === next ? previous : next));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
};
