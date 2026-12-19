"use client";

import { FC, useRef, useState } from "react";
import { Box } from "@mui/material";

import type { MetricChart } from "src/constants/consoleMetrics/types";
import { consoleColors } from "src/themeConfig";

import { useElementWidth } from "./dashboardState";
import { formatValue, niceTicks } from "./format";
import { CHART_AXIS, CHART_GRID, ChartData, reduceValues, statusColor, thresholdValue } from "./model";
import { TooltipBox } from "./TimeSeriesChart";

const ROW_HEIGHT = 28;
const BAR_THICKNESS = 16;
// Square data ends, as the NMC² brand uses square corners everywhere
const RADIUS = 0;
const VALUE_SPACE = 72;

/** A bar with a 4px rounded data end and a square end at the baseline */
const barPath = (x: number, y: number, length: number) => {
  if (length <= 0) return "";
  const radius = Math.min(RADIUS, length, BAR_THICKNESS / 2);
  return `M${x},${y}h${length - radius}a${radius},${radius} 0 0 1 ${radius},${radius}v${BAR_THICKNESS - 2 * radius}a${radius},${radius} 0 0 1 -${radius},${radius}h-${length - radius}z`;
};

/** Horizontal bars that compare one reduced value per series, such as per member or per table */
const BarChart: FC<{ chart: MetricChart; data: ChartData; hidden: Set<string> }> = ({ chart, data, hidden }) => {
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const [hovered, setHovered] = useState<string | null>(null);

  const rows = data.series
    .filter((series) => !hidden.has(series.key) && series.kind === "series")
    .map((series) => ({ series, value: reduceValues(series.values, chart.reduce) }))
    .filter((row): row is { series: (typeof row)["series"]; value: number } => row.value !== null)
    .sort((a, b) => b.value - a.value);

  const labelWidth = Math.min(Math.max(width * 0.38, 80), 280);
  const plotWidth = Math.max(width - labelWidth - VALUE_SPACE - 8, 10);
  const max = Math.max(...rows.map((row) => row.value), 0);
  const ticks = niceTicks(0, max || 1, 3);
  const domainMax = ticks[ticks.length - 1] || 1;
  const x = (value: number) => labelWidth + (Math.max(value, 0) / domainMax) * plotWidth;
  const height = rows.length * ROW_HEIGHT + 8;
  const thresholds = (chart.thresholds || [])
    .map((threshold) => ({ threshold, value: thresholdValue(threshold, data.limit) }))
    .filter((item): item is { threshold: typeof item.threshold; value: number } => {
      return item.value !== undefined && item.value <= domainMax;
    });
  const hoveredRow = rows.find((row) => row.series.key === hovered);
  const hoveredIndex = hoveredRow ? rows.indexOf(hoveredRow) : -1;

  return (
    <Box ref={ref} sx={{ position: "relative", width: "100%" }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={chart.title} style={{ display: "block" }}>
          {ticks.map((tick) => (
            <line key={tick} x1={x(tick)} x2={x(tick)} y1={0} y2={height - 8} stroke={CHART_GRID} strokeWidth={1} />
          ))}
          <line x1={labelWidth} x2={labelWidth} y1={0} y2={height - 8} stroke={CHART_AXIS} strokeWidth={1} />
          {rows.map((row, index) => {
            const y = index * ROW_HEIGHT + (ROW_HEIGHT - BAR_THICKNESS) / 2;
            const length = x(row.value) - labelWidth;
            const isHovered = hovered === row.series.key;
            return (
              <g
                key={row.series.key}
                onPointerEnter={() => setHovered(row.series.key)}
                onPointerLeave={() => setHovered(null)}
              >
                <title>{`${row.series.label}: ${formatValue(row.value, chart.unit)}`}</title>
                {/* The hit target is the whole row, not only the painted bar */}
                <rect x={0} y={index * ROW_HEIGHT} width={width} height={ROW_HEIGHT} fill="transparent" />
                <text
                  x={labelWidth - 8}
                  y={y + BAR_THICKNESS / 2 + 4}
                  textAnchor="end"
                  fontSize={12}
                  fill={consoleColors.textSecondary}
                >
                  {row.series.label.length > 40 ? `${row.series.label.slice(0, 39)}…` : row.series.label}
                </text>
                <path
                  d={barPath(labelWidth, y, Math.max(length, 1))}
                  fill={row.series.color}
                  opacity={hovered && !isHovered ? 0.55 : 1}
                />
                <text
                  x={labelWidth + Math.max(length, 1) + 6}
                  y={y + BAR_THICKNESS / 2 + 4}
                  fontSize={12}
                  fill={consoleColors.textPrimary}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {formatValue(row.value, chart.unit)}
                </text>
              </g>
            );
          })}
          {thresholds.map(({ threshold, value }) => (
            <line
              key={`${threshold.level}-${threshold.label}`}
              x1={x(value)}
              x2={x(value)}
              y1={0}
              y2={height - 8}
              stroke={statusColor(threshold.level)}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            >
              <title>{`${threshold.level === "critical" ? "Critical" : "Warning"}: ${threshold.label}`}</title>
            </line>
          ))}
        </svg>
      )}
      {!!hoveredRow && (
        <Box sx={{ position: "absolute", top: hoveredIndex * ROW_HEIGHT, left: 0, right: 0, pointerEvents: "none" }}>
          <TooltipBox
            left={x(hoveredRow.value)}
            containerWidth={width}
            title={chart.reduce === "max" ? "Maximum in the range" : "Latest value"}
            rows={[
              {
                key: hoveredRow.series.key,
                color: hoveredRow.series.color,
                value: formatValue(hoveredRow.value, chart.unit),
                label: hoveredRow.series.label,
              },
            ]}
          />
        </Box>
      )}
    </Box>
  );
};

export default BarChart;
