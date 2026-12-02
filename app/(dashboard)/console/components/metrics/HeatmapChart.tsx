"use client";

import { FC, PointerEvent, useMemo, useRef, useState } from "react";
import { Box, Stack } from "@mui/material";

import type { MetricChart, MetricEvent } from "src/constants/consoleMetrics/types";
import { consoleColors } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { HoverStore, useDashboard, useElementWidth, useHoverSource, useHoverTime } from "./dashboardState";
import { formatTime, formatValue } from "./format";
import { ChartData, SEQUENTIAL_STEPS, sequentialColor } from "./model";
import { EventMarkers, makeXScale, MARGIN, nearestIndex, TimeAxis, TooltipBox } from "./TimeSeriesChart";

const ROW_HEIGHT = 22;
const LABEL_WIDTH = 160;

type Row = { key: string; label: string; values: (number | null)[] };

const bucketBound = (label: string) => (label === "+Inf" ? Infinity : Number(label));

/**
 * Rows for the heatmap. Cumulative Prometheus histogram buckets become per-bucket counts,
 * ordered by bucket bound; other rows keep their legend order.
 */
const buildRows = (chart: MetricChart, data: ChartData): Row[] => {
  const rows = data.series
    .filter((series) => series.kind === "series")
    .map((series) => ({ key: series.key, label: series.label, values: series.values }));
  if (!chart.heatmap?.histogram) return rows;
  const sorted = [...rows].sort((a, b) => bucketBound(a.label) - bucketBound(b.label));
  return sorted.map((row, index) => ({
    ...row,
    label: row.label === "+Inf" ? "Above" : `≤ ${row.label}`,
    values: row.values.map((value, position) => {
      const below = index > 0 ? sorted[index - 1].values[position] : 0;
      return value === null ? null : Math.max(value - (below ?? 0), 0);
    }),
  }));
};

/** Sequential step for a value, 1 to 7, or 0 for no data */
const stepFor = (value: number | null, max: number) => {
  if (value === null) return 0;
  if (max <= 0 || value <= 0) return 1;
  return Math.min(SEQUENTIAL_STEPS, Math.max(1, Math.ceil((value / max) * SEQUENTIAL_STEPS)));
};

/** Rows by time, colored with the sequential palette, with a scale legend */
const HeatmapChart: FC<{
  chartKey: string;
  chart: MetricChart;
  data: ChartData;
  start: number;
  end: number;
  events: MetricEvent[];
  hover: HoverStore;
}> = ({ chartKey, chart, data, start, end, events, hover }) => {
  const { timeZone } = useDashboard();
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const time = useHoverTime(hover);
  const source = useHoverSource(hover);
  const rows = useMemo(() => buildRows(chart, data), [chart, data]);
  const max = Math.max(0, ...rows.flatMap((row) => row.values.filter((value): value is number => value !== null)));

  const labelWidth = Math.min(LABEL_WIDTH, Math.max(width * 0.3, 60));
  const left = labelWidth;
  const plotWidth = Math.max(width - left - MARGIN.right, 10);
  const plotHeight = rows.length * ROW_HEIGHT;
  const height = plotHeight + MARGIN.top + MARGIN.bottom;
  // The shared time axis and markers assume MARGIN.left, so they are shifted by the difference
  const shift = left - MARGIN.left;
  const x = makeXScale(start, end, plotWidth);
  const step = data.timestamps.length > 1 ? data.timestamps[1] - data.timestamps[0] : 60;
  const cellWidth = Math.max((step / Math.max(end - start, 1)) * plotWidth, 1);

  const rowAt = (event: PointerEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return -1;
    return Math.floor((event.clientY - rect.top - MARGIN.top) / ROW_HEIGHT);
  };
  const [hoveredRowIndex, setHoveredRowIndex] = useState(-1);
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || !data.timestamps.length) return;
    setHoveredRowIndex(rowAt(event));
    const ratio = (event.clientX - rect.left - left) / plotWidth;
    if (ratio < 0 || ratio > 1) {
      hover.set(null, null);
      return;
    }
    hover.set(data.timestamps[nearestIndex(data.timestamps, start + ratio * (end - start))], chartKey);
  };

  const hoveredIndex = time === null ? -1 : nearestIndex(data.timestamps, time);
  const hoveredRow = rows[hoveredRowIndex];
  const crosshairX = time === null ? null : x(time) + shift;

  return (
    <Box>
      <Box
        ref={ref}
        onPointerMove={onPointerMove}
        onPointerLeave={() => hover.set(null, null)}
        sx={{ position: "relative", width: "100%" }}
      >
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={chart.title} style={{ display: "block" }}>
            {rows.map((row, rowIndex) => (
              <g key={row.key}>
                <text
                  x={labelWidth - 8}
                  y={MARGIN.top + rowIndex * ROW_HEIGHT + ROW_HEIGHT / 2 + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill={consoleColors.textSecondary}
                >
                  {row.label.length > 26 ? `${row.label.slice(0, 25)}…` : row.label}
                </text>
                {row.values.map((value, index) => {
                  const level = stepFor(value, max);
                  if (!level) return null;
                  return (
                    <rect
                      key={data.timestamps[index]}
                      x={x(data.timestamps[index]) + shift - cellWidth / 2}
                      y={MARGIN.top + rowIndex * ROW_HEIGHT + 1}
                      width={cellWidth}
                      height={ROW_HEIGHT - 2}
                      fill={sequentialColor(level)}
                    />
                  );
                })}
              </g>
            ))}
            <g transform={`translate(${shift},0)`}>
              <TimeAxis start={start} end={end} plotWidth={plotWidth} plotHeight={plotHeight} zone={timeZone} />
              <EventMarkers events={events} x={x} height={plotHeight} zone={timeZone} />
            </g>
            {crosshairX !== null && time !== null && time >= start && time <= end && (
              <line
                x1={crosshairX}
                x2={crosshairX}
                y1={MARGIN.top}
                y2={MARGIN.top + plotHeight}
                stroke={consoleColors.textPrimary}
                strokeWidth={1}
              />
            )}
          </svg>
        )}
        {source === chartKey && !!hoveredRow && hoveredIndex >= 0 && crosshairX !== null && (
          <TooltipBox
            left={crosshairX}
            containerWidth={width}
            title={formatTime(data.timestamps[hoveredIndex], end - start > 86400, timeZone)}
            rows={[
              {
                key: hoveredRow.key,
                value: formatValue(hoveredRow.values[hoveredIndex], chart.unit),
                label: hoveredRow.label,
              },
            ]}
          />
        )}
      </Box>
      <Stack direction="row" alignItems="center" gap="8px" sx={{ mt: "6px", pl: `${labelWidth}px` }}>
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
          {formatValue(0, chart.unit)}
        </Text>
        <Stack direction="row" aria-hidden>
          {Array.from({ length: SEQUENTIAL_STEPS }, (_, index) => (
            <Box key={index} sx={{ width: 20, height: 10, backgroundColor: sequentialColor(index + 1) }} />
          ))}
        </Stack>
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
          {formatValue(max, chart.unit)}
        </Text>
      </Stack>
    </Box>
  );
};

export default HeatmapChart;
