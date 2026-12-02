import { chartLimitId, chartQueryId, tileLimitId, tileQueryId } from "src/constants/consoleMetrics/resolve";
import type {
  MetricChart,
  MetricMember,
  MetricMembers,
  MetricQueryResult,
  MetricSeries,
  MetricThreshold,
  MetricThresholdLevel,
  MetricTile,
} from "src/constants/consoleMetrics/types";

/** Series colors are CSS variables from app/globals.css, so light and dark mode switch in one place */
export const seriesColor = (slot: number | "total" | "other") =>
  slot === "total" || slot === "other" ? "var(--console-chart-neutral)" : `var(--console-chart-${slot})`;
export const statusColor = (level: MetricThresholdLevel | "good") => `var(--console-chart-${level})`;
export const SEQUENTIAL_STEPS = 7;
export const sequentialColor = (step: number) => `var(--console-chart-seq-${step})`;
export const CHART_GRID = "var(--console-chart-grid)";
export const CHART_AXIS = "var(--console-chart-axis)";
export const CHART_EVENT = "var(--console-chart-event)";

const MAX_SERIES = 8;

export type MemberInfo = { name: string; shortName: string; role: string; roleLabel: string; slot: number };

/** Members with their display role and color slot. The writer or leader takes slot 1. */
export const buildMembers = (
  definition: MetricMembers | undefined,
  members: MetricMember[],
  extraNames: string[],
  mode: string | undefined,
  instanceId: string
): MemberInfo[] => {
  if (!definition) return [];
  const roleOrder = definition.roleOrder || Object.keys(definition.roleLabels);
  const all = [
    ...members.map((member) => ({ name: member.name, role: member.role })),
    ...extraNames
      .filter((name) => !members.some((member) => member.name === name))
      .map((name) => ({ name, role: definition.defaultRole || "member" })),
  ];
  const displayRole = (role: string) =>
    role === "standby" && mode && definition.standbyRoleInModes?.[mode] ? definition.standbyRoleInModes[mode] : role;
  const rank = (role: string) => {
    const index = roleOrder.indexOf(role);
    return index < 0 ? roleOrder.length : index;
  };
  return all
    .sort((a, b) => rank(a.role) - rank(b.role) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((member, index) => {
      const role = displayRole(member.role);
      return {
        name: member.name,
        shortName: member.name.startsWith(`${instanceId}-`) ? member.name.slice(instanceId.length + 1) : member.name,
        role,
        roleLabel: definition.roleLabels[role] || role,
        slot: Math.min(index + 1, MAX_SERIES),
      };
    });
};

/** Finds the member that a label value names, also when the value only starts with the member's name */
export const findMember = (members: MemberInfo[], value: string | undefined): MemberInfo | undefined => {
  if (!value) return undefined;
  return (
    members.find((member) => member.name === value) ||
    members.filter((member) => value.startsWith(`${member.name}-`)).sort((a, b) => b.name.length - a.name.length)[0]
  );
};

export type DisplaySeries = {
  key: string;
  label: string;
  color: string;
  /** "line" for regular series; "total" and "other" are drawn in the neutral ink */
  kind: "series" | "total" | "other";
  values: (number | null)[];
};

export type ChartData = {
  timestamps: number[];
  series: DisplaySeries[];
  limit?: number | null;
  error: boolean;
  hasData: boolean;
};

export const isErrorResult = (result: MetricQueryResult | undefined): result is { error: "query_failed" } =>
  !!result && "error" in result;

const seriesOf = (result: MetricQueryResult | undefined): MetricSeries[] =>
  result && "series" in result ? result.series : [];

/** The timestamps of a range at the response's step */
export const buildTimestamps = (start: number, end: number, step: number): number[] => {
  const first = Math.floor(start / step) * step;
  const timestamps: number[] = [];
  for (let time = first; time <= end; time += step) timestamps.push(time);
  return timestamps;
};

const alignValues = (series: MetricSeries, timestamps: number[]): (number | null)[] => {
  const byTime = new Map(series.values.map(([time, value]) => [time, value]));
  return timestamps.map((time) => byTime.get(time) ?? null);
};

const fillLegend = (template: string, labels: Record<string, string>, member: MemberInfo | undefined) =>
  template
    .replace(/\{\{member\}\}/g, member ? `${member.shortName} · ${member.roleLabel}` : labels.pod || "")
    .replace(/\{\{(\w+)\}\}/g, (_, name: string) => labels[name] ?? "")
    .trim() || "Value";

export const lastValue = (values: (number | null)[]): number | null => {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    if (values[index] !== null) return values[index];
  }
  return null;
};

export const reduceValues = (values: (number | null)[], reduce: "last" | "max" | "min" | "avg" = "last") => {
  const present = values.filter((value): value is number => value !== null);
  if (!present.length) return null;
  if (reduce === "max") return Math.max(...present);
  if (reduce === "min") return Math.min(...present);
  if (reduce === "avg") return present.reduce((sum, value) => sum + value, 0) / present.length;
  return present[present.length - 1];
};

const sumSeries = (series: (number | null)[][], length: number) =>
  Array.from({ length }, (_, index) => {
    let sum: number | null = null;
    series.forEach((values) => {
      const value = values[index];
      if (value !== null) sum = (sum ?? 0) + value;
    });
    return sum;
  });

/** Turns a chart's query results into display series with legends, member roles and stable colors */
export const buildChartData = (
  chart: MetricChart,
  results: Record<string, MetricQueryResult> | undefined,
  timestamps: number[],
  members: MemberInfo[]
): ChartData => {
  const error = chart.queries.some((query) => isErrorResult(results?.[chartQueryId(chart, query.id)]));
  const raw: { key: string; label: string; slot?: number; values: (number | null)[]; sortKey: string }[] = [];

  // Bars compare values of one measure, so they share one color unless they are members
  const singleHue = chart.kind === "bar" && !chart.queries.some((query) => query.member);
  chart.queries.forEach((query, queryIndex) => {
    const series = seriesOf(results?.[chartQueryId(chart, query.id)]);
    series.forEach((item, index) => {
      const member = query.member ? findMember(members, item.labels[query.member]) : undefined;
      const label = fillLegend(query.legend, item.labels, member);
      raw.push({
        key: `${query.id}:${JSON.stringify(item.labels)}:${index}`,
        label,
        slot: member
          ? member.slot
          : singleHue
            ? query.color || 1
            : query.color && series.length === 1
              ? query.color
              : undefined,
        values: alignValues(item, timestamps),
        // Members in role order; other series in the order of their queries, then by legend
        sortKey: member
          ? `0${String(member.slot).padStart(2, "0")}`
          : `1${String(queryIndex).padStart(2, "0")}${label}`,
      });
    });
  });

  raw.sort((a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }));
  const used = new Set(
    singleHue ? [] : raw.map((item) => item.slot).filter((slot): slot is number => slot !== undefined)
  );
  let next = 1;
  const takeSlot = () => {
    while (used.has(next) && next <= MAX_SERIES) next += 1;
    const slot = next;
    used.add(slot);
    return slot;
  };

  const shown = singleHue ? raw : raw.slice(0, MAX_SERIES);
  const folded = singleHue ? [] : raw.slice(MAX_SERIES);
  const series: DisplaySeries[] = shown.map((item) => ({
    key: item.key,
    label: item.label,
    color: seriesColor(item.slot ?? takeSlot()),
    kind: "series",
    values: item.values,
  }));
  if (folded.length) {
    series.push({
      key: "other",
      label: `Other (${folded.length})`,
      color: seriesColor("other"),
      kind: "other",
      values: sumSeries(
        folded.map((item) => item.values),
        timestamps.length
      ),
    });
  }
  if (chart.total && series.length > 1) {
    series.push({
      key: "total",
      label: "Cluster total",
      color: seriesColor("total"),
      kind: "total",
      values: sumSeries(
        series.map((item) => item.values),
        timestamps.length
      ),
    });
  }

  const limitSeries = chart.limit ? seriesOf(results?.[chartLimitId(chart)]) : [];
  const limit = limitSeries.length ? lastValue(alignValues(limitSeries[0], timestamps)) : undefined;
  return {
    timestamps,
    series,
    limit,
    error,
    hasData: series.some((item) => item.values.some((value) => value !== null)),
  };
};

/** Absolute value of a threshold, or undefined when it is relative to a missing limit */
export const thresholdValue = (threshold: MetricThreshold, limit: number | null | undefined) => {
  if (threshold.value !== undefined) return threshold.value;
  if (threshold.ofLimit !== undefined && limit !== null && limit !== undefined) return threshold.ofLimit * limit;
  return undefined;
};

/** The most severe threshold that a value crosses */
export const evaluateThresholds = (
  value: number | null,
  thresholds: MetricThreshold[] | undefined,
  limit: number | null | undefined
): MetricThreshold | undefined => {
  if (value === null || !thresholds?.length) return undefined;
  const crossed = thresholds.filter((threshold) => {
    const bound = thresholdValue(threshold, limit);
    if (bound === undefined) return false;
    return threshold.direction === "below" ? value <= bound : value >= bound;
  });
  return crossed.find((threshold) => threshold.level === "critical") || crossed[0];
};

export type TileData = {
  value: number | null;
  text?: string;
  values: (number | null)[];
  limit?: number | null;
  first: number | null;
  error: boolean;
};

/** Sums a tile's series and reduces them to the tile's value */
export const buildTileData = (
  tile: MetricTile,
  results: Record<string, MetricQueryResult> | undefined,
  timestamps: number[]
): TileData => {
  const result = results?.[tileQueryId(tile)];
  const series = seriesOf(result);
  const values = sumSeries(
    series.map((item) => alignValues(item, timestamps)),
    timestamps.length
  );
  const limitSeries = tile.limit ? seriesOf(results?.[tileLimitId(tile)]) : [];
  const text = tile.labelText ? series.map((item) => item.labels[tile.labelText as string]).find(Boolean) : undefined;
  const value = reduceValues(values, tile.reduce);
  return {
    value,
    text,
    values,
    limit: limitSeries.length ? lastValue(alignValues(limitSeries[0], timestamps)) : undefined,
    first: values.find((item) => item !== null) ?? null,
    error: isErrorResult(result),
  };
};
