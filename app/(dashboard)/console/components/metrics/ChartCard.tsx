"use client";

import { FC, useMemo, useState } from "react";
import { Box, ButtonBase, Dialog, Stack } from "@mui/material";

import {
  type MetricChart,
  type MetricQueryResult,
  METRICS_RETENTION_SECONDS,
} from "src/constants/consoleMetrics/types";
import { consoleColors, consoleShape } from "src/themeConfig";
import CloseIcon from "components/Icons/Close/CloseIcon";
import FullscreenIcon from "components/Icons/Fullscreen/FullscreenIcon";
import { Text } from "components/Typography/Typography";

import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import BarChart from "./BarChart";
import { TimeWindow, useDashboard } from "./dashboardState";
import { formatTime, formatValue } from "./format";
import HeatmapChart from "./HeatmapChart";
import { buildChartData, buildMembers, ChartData, DisplaySeries } from "./model";
import TimeSeriesChart from "./TimeSeriesChart";

const STOPPED_STATUSES = ["STOPPED", "STOPPING"];
const PENDING_STATUSES = ["DEPLOYING", "PENDING", "PENDING_DEPENDENCY"];

/** Why a chart without data is empty, in the order the dashboard contract lists the reasons */
export const getEmptyReason = (
  status: string | undefined,
  createdAt: number | undefined,
  window: TimeWindow | undefined,
  emptyMessage?: string
): string => {
  const now = Date.now() / 1000;
  if (status && STOPPED_STATUSES.includes(status)) {
    return "The instance is stopped, so it reports no metrics. Start it to collect them again.";
  }
  if (status && PENDING_STATUSES.includes(status)) {
    return "The instance is still being created. Metrics appear once it runs.";
  }
  if (window && window.end < now - METRICS_RETENTION_SECONDS) {
    return "Metrics are kept for 24 hours, and this range ends before that. Choose a more recent range.";
  }
  if (createdAt && now - createdAt < 300) {
    return "Metrics are not scraped yet. They appear within a few minutes after the instance starts.";
  }
  return emptyMessage || "No data in this range.";
};

const Legend: FC<{
  series: DisplaySeries[];
  hidden: Set<string>;
  onToggle: (key: string) => void;
  area: boolean;
}> = ({ series, hidden, onToggle, area }) => (
  <Stack direction="row" flexWrap="wrap" gap="4px 12px" sx={{ mt: "6px" }} aria-label="Series">
    {series.map((item) => {
      const isHidden = hidden.has(item.key);
      return (
        <ButtonBase
          key={item.key}
          onClick={() => onToggle(item.key)}
          aria-pressed={!isHidden}
          title={isHidden ? `Show ${item.label}` : `Hide ${item.label}`}
          sx={{ gap: "6px", borderRadius: consoleShape.radius, padding: "2px 4px", opacity: isHidden ? 0.45 : 1 }}
        >
          <Box
            sx={{
              width: area && item.kind === "series" ? 10 : 14,
              height: area && item.kind === "series" ? 10 : 2,
              borderRadius: area && item.kind === "series" ? "2px" : "1px",
              backgroundColor: item.color,
              flexShrink: 0,
            }}
          />
          <Text
            size="xsmall"
            weight="regular"
            color={consoleColors.textSecondary}
            sx={{ textDecoration: isHidden ? "line-through" : "none" }}
          >
            {item.label}
          </Text>
        </ButtonBase>
      );
    })}
  </Stack>
);

/** The table view of a chart: every series' value at each time, newest first */
const ChartTable: FC<{ chart: MetricChart; data: ChartData }> = ({ chart, data }) => {
  const { timeZone } = useDashboard();
  const series = data.series.slice(0, 6);
  const rows = data.timestamps
    .map((time, index) => ({ time, index }))
    .filter(({ index }) => series.some((item) => item.values[index] !== null))
    .reverse()
    .slice(0, 200);
  return (
    <SimpleTable
      ariaLabel={`${chart.title} values`}
      emptyText="No data in this range."
      rows={rows}
      getRowKey={(row) => String(row.time)}
      columns={[
        {
          header: "Time",
          width: "180px",
          render: (row) => <CellValue secondary>{formatTime(row.time, true, timeZone)}</CellValue>,
        },
        ...series.map((item) => ({
          header: item.label,
          render: (row: { time: number; index: number }) => (
            <CellValue>{formatValue(item.values[row.index], chart.unit)}</CellValue>
          ),
        })),
      ]}
    />
  );
};

type ChartBodyProps = {
  chart: MetricChart;
  data: ChartData;
  hidden: Set<string>;
  window: TimeWindow;
  height: number;
  chartKey: string;
};

const ChartBody: FC<ChartBodyProps> = ({ chart, data, hidden, window, height, chartKey }) => {
  const { events, hover } = useDashboard();
  if (chart.kind === "bar") return <BarChart chart={chart} data={data} hidden={hidden} />;
  if (chart.kind === "heatmap") {
    return (
      <HeatmapChart
        chartKey={chartKey}
        chart={chart}
        data={data}
        start={window.start}
        end={window.end}
        events={events}
        hover={hover}
      />
    );
  }
  return (
    <TimeSeriesChart
      chartKey={chartKey}
      chart={chart}
      data={data}
      hidden={hidden}
      start={window.start}
      end={window.end}
      height={height}
      events={events}
      hover={hover}
    />
  );
};

type ChartCardProps = {
  chart: MetricChart;
  results: Record<string, MetricQueryResult> | undefined;
  timestamps: number[];
  window: TimeWindow | undefined;
  isLoading: boolean;
  isRefetching: boolean;
  /** The whole request failed, so no query has a result */
  failed: boolean;
  onRetry: () => void;
};

/** One chart with its title, legend, empty and error states, and a full-width view with a table */
const ChartCard: FC<ChartCardProps> = ({
  chart,
  results,
  timestamps,
  window,
  isLoading,
  isRefetching,
  failed,
  onRetry,
}) => {
  const { members, status, createdAt, dashboard, mode, instanceId } = useDashboard();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const data = useMemo(() => {
    // Without a role expression the members are the names that the series report, in name order
    const memberNames = chart.queries.flatMap((query) => {
      const result = results?.[`${chart.id}.${query.id}`];
      return query.member && result && "series" in result
        ? result.series.map((series) => series.labels[query.member as string]).filter(Boolean)
        : [];
    });
    const chartMembers =
      members.length || !dashboard.members
        ? members
        : buildMembers(dashboard.members, [], Array.from(new Set(memberNames)), mode, instanceId);
    return buildChartData(chart, results, timestamps, chartMembers);
  }, [chart, results, timestamps, members, dashboard.members, mode, instanceId]);
  const toggle = (key: string) =>
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const header = (inDialog: boolean) => (
    <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap="8px">
      <Box sx={{ minWidth: 0 }}>
        <Text size={inDialog ? "large" : "small"} weight="semibold" color={consoleColors.textPrimary}>
          {chart.title}
        </Text>
        {!!chart.description && (
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "2px" }}>
            {chart.description}
          </Text>
        )}
      </Box>
      {inDialog ? (
        <Stack direction="row" gap="8px" alignItems="center">
          <ConsoleButton tone="secondary" onClick={() => setShowTable((value) => !value)}>
            {showTable ? "Show chart" : "Show table"}
          </ConsoleButton>
          <ButtonBase
            onClick={() => setExpanded(false)}
            aria-label="Close"
            sx={{ borderRadius: consoleShape.radius, padding: { xs: "10px", md: "4px" } }}
          >
            <CloseIcon color={consoleColors.textSecondary} width="20" height="20" />
          </ButtonBase>
        </Stack>
      ) : (
        <ButtonBase
          onClick={() => setExpanded(true)}
          aria-label={`Open ${chart.title} full width`}
          title="Open full width"
          sx={{
            borderRadius: consoleShape.radius,
            // A 40 px tap target on touch screens; the negative margin keeps the header height
            padding: { xs: "12px", md: "4px" },
            margin: { xs: "-8px -8px 0 0", md: 0 },
            color: consoleColors.textSecondary,
            flexShrink: 0,
          }}
        >
          <FullscreenIcon width={16} height={16} />
        </ButtonBase>
      )}
    </Stack>
  );

  const body = (height: number, inDialog: boolean) => {
    if (isLoading && !data.hasData) {
      return (
        <Stack justifyContent="center" alignItems="center" sx={{ height }}>
          <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
            Loading metrics
          </Text>
        </Stack>
      );
    }
    if ((data.error || failed) && !data.hasData) {
      return (
        <Stack justifyContent="center" alignItems="center" gap="10px" sx={{ height, textAlign: "center" }}>
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            These metrics could not be loaded.
          </Text>
          <ConsoleButton tone="secondary" onClick={onRetry}>
            Retry
          </ConsoleButton>
        </Stack>
      );
    }
    if (!data.hasData || !window) {
      return (
        <Stack justifyContent="center" alignItems="center" sx={{ height, px: "24px", textAlign: "center" }}>
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            {getEmptyReason(status, createdAt, window, chart.emptyMessage)}
          </Text>
        </Stack>
      );
    }
    if (inDialog && showTable) return <ChartTable chart={chart} data={data} />;
    return (
      <Box sx={{ opacity: isRefetching ? 0.6 : 1, transition: "opacity 150ms" }}>
        <ChartBody
          chart={chart}
          data={data}
          hidden={hidden}
          window={window}
          height={height}
          chartKey={`${chart.id}${inDialog ? ":full" : ""}`}
        />
        {/* A legend for two or more series, and always for members, whose role it names */}
        {(data.series.length > 1 || chart.queries.some((query) => query.member)) &&
          chart.kind !== "heatmap" &&
          (chart.kind !== "bar" || chart.queries.some((query) => query.member)) && (
            <Legend series={data.series} hidden={hidden} onToggle={toggle} area={chart.kind === "area"} />
          )}
      </Box>
    );
  };

  return (
    <ConsoleCard
      data-testid={`metrics-chart-${chart.id}`}
      sx={{ padding: "14px 16px 12px", gridColumn: chart.width === "full" ? "1 / -1" : undefined, minWidth: 0 }}
    >
      {header(false)}
      <Box sx={{ mt: "8px" }}>{body(chart.kind === "bar" ? 120 : 200, false)}</Box>
      <Dialog
        open={expanded}
        onClose={() => setExpanded(false)}
        fullWidth
        maxWidth="xl"
        aria-label={chart.title}
        PaperProps={{
          sx: {
            backgroundColor: consoleColors.surface,
            padding: { xs: "16px", md: "20px 24px" },
            borderRadius: consoleShape.radius,
          },
        }}
      >
        {header(true)}
        <Box sx={{ mt: "12px", maxHeight: "70vh", overflowY: "auto" }}>{body(420, true)}</Box>
      </Dialog>
    </ConsoleCard>
  );
};

export default ChartCard;
