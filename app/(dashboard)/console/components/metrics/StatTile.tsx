"use client";

import { FC } from "react";
import { Box, Stack } from "@mui/material";

import type { MetricQueryResult, MetricTile } from "src/constants/consoleMetrics/types";
import { consoleColors, consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { getWindow, useDashboard } from "./dashboardState";
import { formatAge, formatValue } from "./format";
import { buildTileData, evaluateThresholds, seriesColor, statusColor } from "./model";

const SPARK_WIDTH = 96;
const SPARK_HEIGHT = 28;

/** A small trend line in the de-emphasis ink, with the latest point in the accent color */
const Sparkline: FC<{ values: (number | null)[] }> = ({ values }) => {
  const points = values
    .map((value, index) => ({ value, index }))
    .filter((point): point is { value: number; index: number } => point.value !== null);
  if (points.length < 2) return null;
  const min = Math.min(...points.map((point) => point.value));
  const max = Math.max(...points.map((point) => point.value));
  const x = (index: number) => 2 + (index / Math.max(values.length - 1, 1)) * (SPARK_WIDTH - 6);
  const y = (value: number) => SPARK_HEIGHT - 4 - ((value - min) / Math.max(max - min, 1e-12)) * (SPARK_HEIGHT - 8);
  const last = points[points.length - 1];
  return (
    <svg width={SPARK_WIDTH} height={SPARK_HEIGHT} aria-hidden style={{ display: "block", flexShrink: 0 }}>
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
        fill={seriesColor(1)}
        stroke={consoleColors.surface}
        strokeWidth={1.5}
      />
    </svg>
  );
};

type StatTileProps = {
  tile: MetricTile;
  results: Record<string, MetricQueryResult> | undefined;
  timestamps: number[];
  params: Record<string, unknown>;
  isLoading: boolean;
  /** The end of the queried range, in Unix seconds; ages are measured from it */
  now: number | undefined;
};

/** A stat tile: label, current value, status against thresholds, and the trend over the range */
const StatTile: FC<StatTileProps> = ({ tile, results, timestamps, params, isLoading, now }) => {
  const { snapshots, range } = useDashboard();
  const metricData = buildTileData(tile, results, timestamps);
  // Snapshot tiles take their value from the instance's latest completed snapshot instead of a query
  const snapshotValue = tile.snapshot ? (snapshots?.[tile.snapshot] ?? null) : undefined;
  const data =
    snapshotValue === undefined
      ? metricData
      : { ...metricData, value: snapshotValue, values: [], first: null, error: false };
  const loading = tile.snapshot ? !snapshots : isLoading;
  const paramValue = tile.param ? String(params[tile.param.key] ?? "") : "";

  let display: string;
  if (tile.param) display = tile.param.labels?.[paramValue] || paramValue || "Not set";
  else if (tile.labelText) display = data.text || (loading ? "Loading" : "No data");
  else if (data.value === null) {
    display = loading ? "Loading" : tile.snapshot ? "No backup yet" : data.error ? "Not available" : "No data";
  } else if (tile.valueText?.[String(data.value)]) display = tile.valueText[String(data.value)];
  else if (tile.unit === "timestamp") display = formatAge(data.value);
  else display = formatValue(data.value, tile.unit);

  // Timestamp tiles compare their age with the thresholds
  const compared =
    data.value !== null && tile.unit === "timestamp" ? (now ?? getWindow(range).end) - data.value : data.value;
  const crossed = tile.param ? undefined : evaluateThresholds(compared, tile.thresholds, data.limit);
  const hasStatus = !!tile.thresholds?.length && data.value !== null;

  const showTrend = tile.trend !== false && !tile.param && !tile.snapshot && !tile.labelText && data.value !== null;
  const change =
    showTrend && data.first !== null && data.value !== null && data.first !== 0
      ? ((data.value - data.first) / Math.abs(data.first)) * 100
      : null;

  return (
    <Box
      data-testid={`metrics-tile-${tile.id}`}
      sx={{
        border: `1px solid ${consoleColors.line}`,
        borderRadius: consoleShape.radius,
        padding: "12px 14px",
        backgroundColor: consoleColors.surface,
        minWidth: 0,
      }}
    >
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap="8px">
        <Text size="xsmall" weight="medium" color={consoleColors.textSecondary} sx={{ minWidth: 0 }}>
          {tile.label}
        </Text>
        {!!showTrend && <Sparkline values={data.values} />}
      </Stack>
      <Text
        size="xlarge"
        weight="semibold"
        color={consoleColors.textPrimary}
        sx={{ mt: "2px", wordBreak: "break-word" }}
      >
        {display}
      </Text>
      {data.limit !== null && data.limit !== undefined && !!tile.limit && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
          {`of ${formatValue(data.limit, tile.unit)} ${tile.limit.label}`}
        </Text>
      )}
      {!!hasStatus && (
        <Stack direction="row" alignItems="center" gap="6px" sx={{ mt: "6px" }}>
          <Box
            aria-hidden
            sx={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: statusColor(crossed ? crossed.level : "good"),
              flexShrink: 0,
            }}
          />
          <Text
            size="xsmall"
            weight="medium"
            color={
              crossed
                ? crossed.level === "critical"
                  ? consoleColors.dangerText
                  : consoleColors.warningText
                : consoleColors.positiveText
            }
          >
            {crossed ? `${crossed.level === "critical" ? "Critical" : "Warning"}: ${crossed.label}` : "Healthy"}
          </Text>
        </Stack>
      )}
      {(!!tile.caption || change !== null) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px" }}>
          {[
            tile.caption,
            change !== null
              ? `${change >= 0 ? "+" : ""}${change.toFixed(Math.abs(change) < 10 ? 1 : 0)}% over the range`
              : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      )}
    </Box>
  );
};

export default StatTile;
