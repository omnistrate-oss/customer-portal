"use client";

import { FC } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors, consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { formatValue } from "../metrics/format";
import { ConsoleStatusBadge } from "../ui/ConsoleUI";

import type { ClusterLoad, LoadMetric } from "./useClusterLoad";
import type { MapCluster, MapRegion } from "./useMapData";
import { loadColor } from "./WorldMap";

/** A trend line in the de-emphasis ink with the latest point in the map accent and its edge */
export const Sparkline: FC<{ values: (number | null)[]; width?: number; height?: number }> = ({
  values,
  width = 72,
  height = 22,
}) => {
  const points = values
    .map((value, index) => ({ value, index }))
    .filter((point): point is { value: number; index: number } => point.value !== null);
  if (points.length < 2) return <Box sx={{ width, height, flexShrink: 0 }} />;
  const min = Math.min(...points.map((point) => point.value));
  const max = Math.max(...points.map((point) => point.value));
  const x = (index: number) => 2 + (index / Math.max(values.length - 1, 1)) * (width - 6);
  const y = (value: number) => height - 4 - ((value - min) / Math.max(max - min, 1e-12)) * (height - 8);
  const last = points[points.length - 1];
  return (
    <svg width={width} height={height} aria-hidden style={{ display: "block", flexShrink: 0 }}>
      <path
        d={points.map((point, index) => `${index ? "L" : "M"}${x(point.index)},${y(point.value)}`).join("")}
        fill="none"
        stroke={consoleColors.textHint}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={x(last.index)}
        cy={y(last.value)}
        r={3}
        fill={consoleColors.mapActive}
        stroke={consoleColors.mapActiveEdge}
        strokeWidth={1.5}
      />
    </svg>
  );
};

/** A thin meter: the fill shows a percentage, colored by severity */
export const LoadBar: FC<{ percent: number | null; width?: number }> = ({ percent, width = 72 }) => {
  const value = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <Box
      sx={{
        width,
        height: "6px",
        borderRadius: consoleShape.radius,
        backgroundColor: consoleColors.mapTrack,
        flexShrink: 0,
      }}
      aria-hidden
    >
      {percent !== null && (
        <Box
          sx={{
            width: `${Math.max(value, 3)}%`,
            height: "100%",
            borderRadius: consoleShape.radius,
            backgroundColor: loadColor(value),
          }}
        />
      )}
    </Box>
  );
};

const percentText = (value: number | null) =>
  value === null ? "-" : `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;

type MetricRowProps = { label: string; metric: LoadMetric; kind: "percent" | "rate" };

/** One metric of a cluster: label, current value, and a meter or a sparkline */
export const MetricRow: FC<MetricRowProps> = ({ label, metric, kind }) => (
  <Stack direction="row" alignItems="center" gap="8px" sx={{ minHeight: "24px" }}>
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Text component="span" size="xsmall" weight="regular" color={consoleColors.textSecondary}>
        {label}
      </Text>
    </Box>
    <Box sx={{ width: 64, flexShrink: 0, textAlign: "right" }}>
      <Text component="span" size="xsmall" weight="semibold" color={consoleColors.textPrimary}>
        {kind === "percent" ? percentText(metric.percent) : formatValue(metric.current, metric.unit)}
      </Text>
    </Box>
    {kind === "percent" ? <LoadBar percent={metric.percent} width={48} /> : <Box sx={{ width: 48, flexShrink: 0 }} />}
    <Sparkline values={metric.values} width={56} />
  </Stack>
);

/** The quiet state for a cluster whose metrics are not available */
export const NoMetrics: FC<{ cluster: MapCluster; isLoading: boolean; isError: boolean }> = ({
  cluster,
  isLoading,
  isError,
}) => {
  const text = isLoading
    ? "Loading metrics"
    : cluster.status !== "RUNNING"
      ? `No metrics while the cluster is ${cluster.statusLabel.toLowerCase()}`
      : isError
        ? "Metrics could not be loaded"
        : "No metrics yet";
  return (
    <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
      {text}
    </Text>
  );
};

export const ClusterLoadRows: FC<{ load: ClusterLoad }> = ({ load }) => (
  <Stack gap="2px">
    <MetricRow label="CPU of preset" metric={load.cpu} kind="percent" />
    <MetricRow label="Memory of preset" metric={load.memory} kind="percent" />
    <MetricRow label="Disk used" metric={load.disk} kind="percent" />
    <MetricRow label={load.throughput.label} metric={load.throughput} kind="rate" />
  </Stack>
);

/** Clusters of a region grouped by service, with a status badge for each status present */
export const ServiceStatusList: FC<{ region: MapRegion }> = ({ region }) => {
  const services = new Map<string, { label: string; statuses: Map<string, { status: string; count: number }> }>();
  region.clusters.forEach((cluster) => {
    const entry = services.get(cluster.service.slug) || { label: cluster.service.navLabel, statuses: new Map() };
    const status = entry.statuses.get(cluster.statusLabel) || { status: cluster.status, count: 0 };
    entry.statuses.set(cluster.statusLabel, { ...status, count: status.count + 1 });
    services.set(cluster.service.slug, entry);
  });
  return (
    <Stack gap="6px">
      {[...services.entries()].map(([slug, entry]) => (
        <Stack key={slug} direction="row" alignItems="center" justifyContent="space-between" gap="12px">
          <Text size="small" weight="medium" color={consoleColors.textPrimary}>
            {entry.label}
          </Text>
          <Stack direction="row" gap="4px" flexWrap="wrap" justifyContent="flex-end">
            {[...entry.statuses.entries()].map(([label, { status, count }]) => (
              <Stack key={label} direction="row" alignItems="center" gap="4px">
                <Text component="span" size="xsmall" weight="semibold" color={consoleColors.textSecondary}>
                  {count}
                </Text>
                <ConsoleStatusBadge status={status} />
              </Stack>
            ))}
          </Stack>
        </Stack>
      ))}
    </Stack>
  );
};
