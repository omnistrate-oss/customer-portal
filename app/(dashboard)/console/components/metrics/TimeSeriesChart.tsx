"use client";

import { FC, KeyboardEvent, memo, PointerEvent, useMemo, useRef } from "react";
import { Box, Stack } from "@mui/material";

import type { MetricChart, MetricEvent, MetricUnit } from "src/constants/consoleMetrics/types";
import { consoleColors, consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { HoverStore, useDashboard, useElementWidth, useHoverSource, useHoverTime } from "./dashboardState";
import { EVENT_KIND_LABELS, isMinorEvent } from "./events";
import { formatTick, formatTime, formatTimeTick, formatValue, timeTicks, TimeZoneMode, unitTicks } from "./format";
import { CHART_AXIS, CHART_EVENT, CHART_GRID, ChartData, DisplaySeries, statusColor, thresholdValue } from "./model";

export const MARGIN = { top: 12, right: 16, bottom: 24, left: 60 };

export type Scales = {
  x: (time: number) => number;
  y: (value: number) => number;
  plotWidth: number;
  plotHeight: number;
};

export const makeXScale = (start: number, end: number, plotWidth: number) => (time: number) =>
  MARGIN.left + ((time - start) / Math.max(end - start, 1)) * plotWidth;

/** Index of the timestamp nearest to a pointer position */
export const nearestIndex = (timestamps: number[], time: number) => {
  let best = 0;
  let bestDistance = Infinity;
  timestamps.forEach((stamp, index) => {
    const distance = Math.abs(stamp - time);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
};

const linePath = (values: (number | null)[], timestamps: number[], scales: Scales) => {
  let path = "";
  let open = false;
  values.forEach((value, index) => {
    if (value === null) {
      open = false;
      return;
    }
    path += `${open ? "L" : "M"}${scales.x(timestamps[index]).toFixed(1)},${scales.y(value).toFixed(1)}`;
    open = true;
  });
  return path;
};

const bandPath = (lower: number[], upper: number[], present: boolean[], timestamps: number[], scales: Scales) => {
  // One polygon per run of present points, so gaps stay gaps
  let path = "";
  let run: number[] = [];
  const flush = () => {
    if (!run.length) return;
    const top = run.map((index) => `${scales.x(timestamps[index]).toFixed(1)},${scales.y(upper[index]).toFixed(1)}`);
    const bottom = [...run]
      .reverse()
      .map((index) => `${scales.x(timestamps[index]).toFixed(1)},${scales.y(lower[index]).toFixed(1)}`);
    path += `M${top.join("L")}L${bottom.join("L")}Z`;
    run = [];
  };
  present.forEach((isPresent, index) => {
    if (isPresent) run.push(index);
    else flush();
  });
  flush();
  return path;
};

/** Event markers: a hairline across the plot and a small flag at the top; backups only get a tick */
export const EventMarkers: FC<{
  events: MetricEvent[];
  x: (time: number) => number;
  height: number;
  zone: TimeZoneMode;
}> = ({ events, x, height, zone }) => (
  <g aria-hidden>
    {events.map((event) => {
      const position = x(event.time);
      const minor = isMinorEvent(event);
      return (
        <g key={`${event.kind}-${event.time}`}>
          <title>{`${EVENT_KIND_LABELS[event.kind]}: ${event.label}, ${formatTime(event.time, true, zone)}`}</title>
          {!minor && (
            <line
              x1={position}
              x2={position}
              y1={MARGIN.top}
              y2={MARGIN.top + height}
              stroke={CHART_EVENT}
              strokeWidth={1}
              opacity={0.8}
            />
          )}
          {minor ? (
            <line
              x1={position}
              x2={position}
              y1={MARGIN.top - 4}
              y2={MARGIN.top + 4}
              stroke={CHART_EVENT}
              strokeWidth={1.5}
            />
          ) : (
            <path
              d={`M${position},${MARGIN.top - 6}l4,4l-4,4l-4,-4z`}
              fill={CHART_EVENT}
              stroke={consoleColors.surface}
              strokeWidth={1}
            />
          )}
        </g>
      );
    })}
  </g>
);

/** The time axis along the bottom of a plot */
export const TimeAxis: FC<{
  start: number;
  end: number;
  plotWidth: number;
  plotHeight: number;
  zone: TimeZoneMode;
}> = ({ start, end, plotWidth, plotHeight, zone }) => {
  const x = makeXScale(start, end, plotWidth);
  const { ticks, withDate } = timeTicks(start, end, plotWidth, zone);
  const y = MARGIN.top + plotHeight;
  return (
    <g>
      <line x1={MARGIN.left} x2={MARGIN.left + plotWidth} y1={y} y2={y} stroke={CHART_AXIS} strokeWidth={1} />
      {ticks.map((tick) => (
        <text
          key={tick}
          x={x(tick)}
          y={y + 16}
          textAnchor="middle"
          fontSize={11}
          fill={consoleColors.textSecondary}
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {formatTimeTick(tick, withDate, end - start, zone)}
        </text>
      ))}
    </g>
  );
};

type PlotProps = {
  chart: MetricChart;
  data: ChartData;
  visible: DisplaySeries[];
  start: number;
  end: number;
  width: number;
  height: number;
  events: MetricEvent[];
  zone: TimeZoneMode;
};

const LABEL_GAP = 13;
// Two labels closer than this would touch, or sit on the next threshold's line
const LABEL_MIN_SPACING = 20;

/**
 * Places threshold labels below their lines, top to bottom. A label that would overlap the one
 * above joins it on one line instead, so close thresholds on a tall axis stay readable.
 */
const placeThresholdLabels = (labels: { lineY: number; text: string }[], bottom: number) => {
  const placed: { y: number; text: string }[] = [];
  [...labels]
    .sort((a, b) => a.lineY - b.lineY)
    .forEach((label) => {
      const y = Math.min(label.lineY + LABEL_GAP, bottom - 2);
      const previous = placed[placed.length - 1];
      if (previous && y - previous.y < LABEL_MIN_SPACING) previous.text = `${previous.text} · ${label.text}`;
      else placed.push({ y, text: label.text });
    });
  return placed;
};

const getDomain = (chart: MetricChart, data: ChartData, visible: DisplaySeries[]) => {
  let dataMax = 0;
  let dataMin = 0;
  if (chart.kind === "area") {
    data.timestamps.forEach((_, index) => {
      const sum = visible
        .filter((series) => series.kind === "series")
        .reduce((total, series) => total + (series.values[index] ?? 0), 0);
      dataMax = Math.max(dataMax, sum);
    });
  } else {
    visible.forEach((series) =>
      series.values.forEach((value) => {
        if (value === null) return;
        dataMax = Math.max(dataMax, value);
        dataMin = Math.min(dataMin, value);
      })
    );
  }
  let top = Math.max(dataMax, data.limit ?? 0);
  (chart.thresholds || []).forEach((threshold) => {
    const value = thresholdValue(threshold, data.limit);
    // A threshold far above the data would flatten it, so it only widens the axis when it is close
    if (value !== undefined && value <= Math.max(top, 0) * 1.25) top = Math.max(top, value);
  });
  const ticks = unitTicks(chart.yMin ?? dataMin, chart.yMax ?? top, chart.unit, 4);
  return { ticks, min: chart.yMin ?? ticks[0], max: chart.yMax ?? ticks[ticks.length - 1] };
};

/** The static layers of a time series chart. It renders again only when its data or size changes. */
const Plot: FC<PlotProps> = memo(({ chart, data, visible, start, end, width, height, events, zone }) => {
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 10);
  const plotHeight = Math.max(height - MARGIN.top - MARGIN.bottom, 10);
  const domain = getDomain(chart, data, visible);
  const scales: Scales = {
    x: makeXScale(start, end, plotWidth),
    y: (value: number) =>
      MARGIN.top + plotHeight - ((value - domain.min) / Math.max(domain.max - domain.min, 1e-12)) * plotHeight,
    plotWidth,
    plotHeight,
  };

  const stacked = chart.kind === "area";
  const bands: { series: DisplaySeries; lower: number[]; upper: number[]; present: boolean[] }[] = [];
  if (stacked) {
    const base = data.timestamps.map(() => 0);
    visible
      .filter((series) => series.kind === "series")
      .forEach((series) => {
        const lower = [...base];
        const upper = base.map((value, index) => value + (series.values[index] ?? 0));
        upper.forEach((value, index) => {
          base[index] = value;
        });
        bands.push({ series, lower, upper, present: series.values.map((value) => value !== null) });
      });
  }

  const thresholds = (chart.thresholds || [])
    .map((threshold) => ({ threshold, value: thresholdValue(threshold, data.limit) }))
    .filter(
      (item): item is { threshold: typeof item.threshold; value: number } =>
        item.value !== undefined && item.value >= domain.min && item.value <= domain.max
    );
  const thresholdLabels = placeThresholdLabels(
    thresholds.map(({ threshold, value }) => ({
      lineY: scales.y(value),
      text: `${threshold.level === "critical" ? "Critical" : "Warning"}: ${threshold.label}`,
    })),
    MARGIN.top + plotHeight
  );

  return (
    <svg width={width} height={height} role="img" aria-label={chart.title} style={{ display: "block" }}>
      {domain.ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={MARGIN.left}
            x2={MARGIN.left + plotWidth}
            y1={scales.y(tick)}
            y2={scales.y(tick)}
            stroke={CHART_GRID}
            strokeWidth={1}
          />
          <text
            x={MARGIN.left - 8}
            y={scales.y(tick) + 4}
            textAnchor="end"
            fontSize={11}
            fill={consoleColors.textSecondary}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {formatTick(tick, chart.unit)}
          </text>
        </g>
      ))}
      <TimeAxis start={start} end={end} plotWidth={plotWidth} plotHeight={plotHeight} zone={zone} />

      {bands.map(({ series, lower, upper, present }) => (
        <path
          key={`${series.key}-fill`}
          d={bandPath(lower, upper, present, data.timestamps, scales)}
          fill={series.color}
          fillOpacity={0.18}
        />
      ))}
      {/* Band edges from the top band down, so that where upper bands are empty the lowest band's edge shows */}
      {[...bands].reverse().map(({ series, upper, present }) => (
        <path
          key={`${series.key}-edge`}
          d={linePath(
            upper.map((value, index) => (present[index] ? value : null)),
            data.timestamps,
            scales
          )}
          fill="none"
          stroke={series.color}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      {visible
        .filter((series) => !stacked || series.kind !== "series")
        .map((series) => (
          <path
            key={series.key}
            d={linePath(series.values, data.timestamps, scales)}
            fill="none"
            stroke={series.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}

      {data.limit !== null && data.limit !== undefined && !!chart.limit && (
        <g>
          <line
            x1={MARGIN.left}
            x2={MARGIN.left + plotWidth}
            y1={scales.y(data.limit)}
            y2={scales.y(data.limit)}
            stroke={consoleColors.textSecondary}
            strokeWidth={1}
          />
          <text
            x={MARGIN.left + plotWidth - 4}
            y={scales.y(data.limit) - 4}
            textAnchor="end"
            fontSize={11}
            fill={consoleColors.textSecondary}
          >
            {`${chart.limit.label} ${formatValue(data.limit, chart.unit)}`}
          </text>
        </g>
      )}
      {thresholds.map(({ threshold, value }) => (
        <line
          key={`${threshold.level}-${threshold.label}`}
          x1={MARGIN.left}
          x2={MARGIN.left + plotWidth}
          y1={scales.y(value)}
          y2={scales.y(value)}
          stroke={statusColor(threshold.level)}
          strokeWidth={1.5}
          strokeDasharray="6 4"
        />
      ))}
      {thresholdLabels.map((label) => (
        <text key={label.text} x={MARGIN.left + 4} y={label.y} fontSize={11} fill={consoleColors.textSecondary}>
          {label.text}
        </text>
      ))}
      <EventMarkers events={events} x={scales.x} height={plotHeight} zone={zone} />
    </svg>
  );
});
Plot.displayName = "Plot";

/** Tooltip rows: the value leads, the series name follows, keyed by a short line in the series color */
export const TooltipBox: FC<{
  left: number;
  containerWidth: number;
  title: string;
  rows: { key: string; color?: string; value: string; label: string }[];
  notes?: string[];
}> = ({ left, containerWidth, title, rows, notes = [] }) => {
  const flip = left > containerWidth / 2;
  return (
    <Box
      role="status"
      sx={{
        position: "absolute",
        top: 4,
        ...(flip ? { right: containerWidth - left + 12 } : { left: left + 12 }),
        zIndex: 2,
        pointerEvents: "none",
        minWidth: 160,
        maxWidth: 320,
        padding: "8px 10px",
        borderRadius: consoleShape.radius,
        border: `1px solid ${consoleColors.line}`,
        backgroundColor: consoleColors.surfaceRaised,
        boxShadow: `0 4px 12px ${consoleColors.overlayShadow}`,
      }}
    >
      <Text size="xsmall" weight="medium" color={consoleColors.textSecondary}>
        {title}
      </Text>
      {rows.map((row) => (
        <Stack key={row.key} direction="row" alignItems="center" gap="8px" sx={{ mt: "4px" }}>
          {!!row.color && (
            <Box sx={{ width: 12, height: 2, borderRadius: 1, backgroundColor: row.color, flexShrink: 0 }} />
          )}
          <Text size="xsmall" weight="semibold" color={consoleColors.textPrimary} sx={{ whiteSpace: "nowrap" }}>
            {row.value}
          </Text>
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} ellipsis maxWidth="200px">
            {row.label}
          </Text>
        </Stack>
      ))}
      {notes.map((note) => (
        <Text key={note} size="xsmall" weight="medium" color={consoleColors.textPrimary} sx={{ mt: "6px" }}>
          {note}
        </Text>
      ))}
    </Box>
  );
};

/** Events within half a step of a time, for the tooltip */
export const eventsNear = (events: MetricEvent[], time: number, step: number) =>
  events.filter((event) => Math.abs(event.time - time) <= Math.max(step / 2, 1));

/** The crosshair layer. Every chart draws the line; only the hovered chart shows the tooltip. */
const Crosshair: FC<{
  chartKey: string;
  hover: HoverStore;
  data: ChartData;
  visible: DisplaySeries[];
  start: number;
  end: number;
  width: number;
  height: number;
  unit: MetricUnit;
  stacked: boolean;
  events: MetricEvent[];
  zone: TimeZoneMode;
}> = ({ chartKey, hover, data, visible, start, end, width, height, unit, events, zone }) => {
  const time = useHoverTime(hover);
  const source = useHoverSource(hover);
  if (time === null || time < start || time > end || !data.timestamps.length) return null;
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 10);
  const plotHeight = Math.max(height - MARGIN.top - MARGIN.bottom, 10);
  const x = makeXScale(start, end, plotWidth)(time);
  const index = nearestIndex(data.timestamps, time);
  const step = data.timestamps.length > 1 ? data.timestamps[1] - data.timestamps[0] : 60;
  const rows = visible
    .map((series) => ({ series, value: series.values[index] }))
    .filter((row) => row.value !== null && row.value !== undefined)
    .sort((a, b) => (b.value as number) - (a.value as number))
    .map(({ series, value }) => ({
      key: series.key,
      color: series.color,
      value: formatValue(value, unit),
      label: series.label,
    }));
  const notes = eventsNear(events, data.timestamps[index], step).map(
    (event) => `${EVENT_KIND_LABELS[event.kind]}: ${event.label}`
  );

  return (
    <>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} aria-hidden>
        <line
          x1={x}
          x2={x}
          y1={MARGIN.top}
          y2={MARGIN.top + plotHeight}
          stroke={consoleColors.textSecondary}
          strokeWidth={1}
        />
      </svg>
      {source === chartKey && (
        <TooltipBox
          left={x}
          containerWidth={width}
          title={formatTime(data.timestamps[index], end - start > 86400, zone)}
          rows={rows.length ? rows : [{ key: "none", value: "No data", label: "" }]}
          notes={notes}
        />
      )}
    </>
  );
};

type TimeSeriesChartProps = {
  chartKey: string;
  chart: MetricChart;
  data: ChartData;
  hidden: Set<string>;
  start: number;
  end: number;
  height: number;
  events: MetricEvent[];
  hover: HoverStore;
};

/** Line and stacked area charts with thresholds, limit, event markers and the synced crosshair */
const TimeSeriesChart: FC<TimeSeriesChartProps> = ({
  chartKey,
  chart,
  data,
  hidden,
  start,
  end,
  height,
  events,
  hover,
}) => {
  const { timeZone } = useDashboard();
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const visible = useMemo(() => data.series.filter((series) => !hidden.has(series.key)), [data, hidden]);
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 10);

  const timeAt = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return null;
    const ratio = (clientX - rect.left - MARGIN.left) / plotWidth;
    if (ratio < 0 || ratio > 1) return null;
    const time = start + ratio * (end - start);
    return data.timestamps.length ? data.timestamps[nearestIndex(data.timestamps, time)] : null;
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => hover.set(timeAt(event.clientX), chartKey);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!data.timestamps.length) return;
    const current = hover.get();
    const index = current === null ? data.timestamps.length - 1 : nearestIndex(data.timestamps, current);
    if (event.key === "ArrowLeft") hover.set(data.timestamps[Math.max(index - 1, 0)], chartKey);
    else if (event.key === "ArrowRight")
      hover.set(data.timestamps[Math.min(index + 1, data.timestamps.length - 1)], chartKey);
    else if (event.key === "Escape") hover.set(null, null);
  };

  return (
    <Box
      ref={ref}
      tabIndex={0}
      aria-label={`${chart.title}. Use the left and right arrow keys to read values.`}
      onPointerMove={onPointerMove}
      onPointerLeave={() => hover.set(null, null)}
      onFocus={() => hover.set(data.timestamps[data.timestamps.length - 1] ?? null, chartKey)}
      onBlur={() => hover.set(null, null)}
      onKeyDown={onKeyDown}
      sx={{ position: "relative", width: "100%", height, outline: "none", touchAction: "pan-y" }}
    >
      {width > 0 && (
        <>
          <Plot
            chart={chart}
            data={data}
            visible={visible}
            start={start}
            end={end}
            width={width}
            height={height}
            events={events}
            zone={timeZone}
          />
          <Crosshair
            chartKey={chartKey}
            hover={hover}
            data={data}
            visible={visible}
            start={start}
            end={end}
            width={width}
            height={height}
            unit={chart.unit}
            stacked={chart.kind === "area"}
            events={events}
            zone={timeZone}
          />
        </>
      )}
    </Box>
  );
};

export default TimeSeriesChart;
