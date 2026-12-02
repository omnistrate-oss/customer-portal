"use client";

import { FC, ReactNode, useMemo, useState } from "react";
import { Box, ButtonBase, Stack } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";

import { getConsoleMetricEvents } from "src/api/consoleMetrics";
import { isShownInMode } from "src/constants/consoleMetrics/resolve";
import { METRICS_RETENTION_SECONDS, type ServiceDashboard } from "src/constants/consoleMetrics/types";
import { consoleColors } from "src/themeConfig";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { consoleInputSx, consoleSelectSx } from "../ui/consoleInputStyles";
import { ConsoleButton } from "../ui/ConsoleUI";

import {
  createHoverStore,
  DashboardContext,
  DashboardContextValue,
  getWindow,
  RANGE_PRESETS,
  rangeKey,
  TimeRange,
  useMetricsQuery,
} from "./dashboardState";
import { withWriterChanges } from "./events";
import { formatTime, TimeZoneMode, zoneLabel } from "./format";
import MetricsSection from "./MetricsSection";
import { buildMembers } from "./model";

const REFRESH_OPTIONS = [
  { value: 0, label: "Off" },
  { value: 15000, label: "Every 15 s" },
  { value: 30000, label: "Every 30 s" },
  { value: 60000, label: "Every minute" },
  { value: 300000, label: "Every 5 minutes" },
];

const TIME_ZONE_STORAGE_KEY = "console-metrics-time-zone";

// The time zone choice is a per-viewer convenience, so it lives in local storage
const readTimeZone = (): TimeZoneMode => {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(TIME_ZONE_STORAGE_KEY) === "utc"
      ? "utc"
      : "local";
  } catch {
    return "local";
  }
};

const saveTimeZone = (zone: TimeZoneMode) => {
  try {
    window.localStorage.setItem(TIME_ZONE_STORAGE_KEY, zone);
  } catch {
    // Without storage the choice lasts until the page reloads.
  }
};

const MAX_CUSTOM_RANGE_SECONDS = 8 * 24 * 3600;
const INPUT_FORMAT = "YYYY-MM-DDTHH:mm";

type MetricsDashboardProps = {
  dashboard: ServiceDashboard;
  instanceId: string;
  status: string | undefined;
  createdAt: string | undefined;
  params: Record<string, unknown>;
};

type BodyProps = Omit<MetricsDashboardProps, "createdAt"> & { mode: string | undefined; createdAt: number | undefined };

const presetButtonSx = (selected: boolean) => ({
  height: "32px",
  padding: "0 12px",
  borderRadius: "6px",
  backgroundColor: selected ? consoleColors.surface : "transparent",
  boxShadow: selected ? `0 1px 2px ${consoleColors.overlayShadow}` : "none",
});

const Toolbar: FC<{
  range: TimeRange;
  setRange: (range: TimeRange) => void;
  refreshMs: number;
  setRefreshMs: (value: number) => void;
  onRefresh: () => void;
  allOpen: boolean;
  onToggleAll: () => void;
  timeZone: TimeZoneMode;
  setTimeZone: (zone: TimeZoneMode) => void;
}> = ({ range, setRange, refreshMs, setRefreshMs, onRefresh, allOpen, onToggleAll, timeZone, setTimeZone }) => {
  const [customOpen, setCustomOpen] = useState(range.kind === "custom");
  const initial = getWindow(range);
  const [from, setFrom] = useState(dayjs.unix(initial.start).format(INPUT_FORMAT));
  const [to, setTo] = useState(dayjs.unix(initial.end).format(INPUT_FORMAT));
  const start = dayjs(from).unix();
  const end = dayjs(to).unix();
  const customError =
    !from || !to || Number.isNaN(start) || Number.isNaN(end)
      ? "Enter a start and an end."
      : end <= start
        ? "The end must be after the start."
        : end - start > MAX_CUSTOM_RANGE_SECONDS
          ? "Choose a range of 8 days or less."
          : "";

  return (
    <Box sx={{ mb: "16px" }}>
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap="12px">
        <Stack
          direction="row"
          role="group"
          aria-label="Time range"
          sx={{ backgroundColor: consoleColors.neutralBg, borderRadius: "8px", padding: "2px", gap: "2px" }}
        >
          {RANGE_PRESETS.map((preset) => {
            const selected = range.kind === "preset" && range.preset === preset.id && !customOpen;
            return (
              <ButtonBase
                key={preset.id}
                aria-pressed={selected}
                onClick={() => {
                  setCustomOpen(false);
                  setRange({ kind: "preset", preset: preset.id });
                }}
                sx={presetButtonSx(selected)}
              >
                <Text size="xsmall" weight={selected ? "semibold" : "medium"} color={consoleColors.textPrimary}>
                  {preset.label}
                </Text>
              </ButtonBase>
            );
          })}
          <ButtonBase
            aria-pressed={customOpen || range.kind === "custom"}
            onClick={() => setCustomOpen(true)}
            sx={presetButtonSx(customOpen || range.kind === "custom")}
          >
            <Text size="xsmall" weight="medium" color={consoleColors.textPrimary}>
              Custom
            </Text>
          </ButtonBase>
        </Stack>
        <Stack direction="row" alignItems="center" gap="8px">
          <Text size="xsmall" weight="medium" color={consoleColors.textSecondary}>
            Auto-refresh
          </Text>
          <Select
            size="small"
            fullWidth={false}
            value={refreshMs}
            onChange={(event) => setRefreshMs(Number(event.target.value))}
            inputProps={{ "aria-label": "Auto-refresh" }}
            sx={[consoleSelectSx, { minWidth: 150, marginTop: 0 }]}
          >
            {REFRESH_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </Stack>
        <Stack direction="row" alignItems="center" gap="8px">
          <Text size="xsmall" weight="medium" color={consoleColors.textSecondary}>
            Time zone
          </Text>
          <Select
            size="small"
            fullWidth={false}
            value={timeZone}
            onChange={(event) => setTimeZone(event.target.value === "utc" ? "utc" : "local")}
            inputProps={{ "aria-label": "Time zone" }}
            sx={[consoleSelectSx, { minWidth: 170, marginTop: 0 }]}
          >
            <MenuItem value="local">{`Browser (${zoneLabel("local")})`}</MenuItem>
            <MenuItem value="utc">UTC</MenuItem>
          </Select>
        </Stack>
        <ConsoleButton tone="secondary" onClick={onRefresh}>
          Refresh
        </ConsoleButton>
        <ConsoleButton tone="secondary" onClick={onToggleAll}>
          {allOpen ? "Collapse all" : "Expand all"}
        </ConsoleButton>
      </Stack>
      {!!customOpen && (
        <Stack direction="row" alignItems="flex-start" flexWrap="wrap" gap="12px" sx={{ mt: "12px" }}>
          <TextField
            type="datetime-local"
            label="From"
            size="small"
            value={from}
            onChange={(event: { target: { value: string } }) => setFrom(event.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={[consoleInputSx, { width: 230 }]}
          />
          <TextField
            type="datetime-local"
            label="To"
            size="small"
            value={to}
            onChange={(event: { target: { value: string } }) => setTo(event.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={[consoleInputSx, { width: 230 }]}
          />
          <ConsoleButton
            onClick={() => setRange({ kind: "custom", start, end })}
            disabled={!!customError}
            disabledMessage={customError}
          >
            Apply
          </ConsoleButton>
          {!!customError && (
            <Text size="xsmall" weight="regular" color={consoleColors.dangerText} sx={{ alignSelf: "center" }}>
              {customError}
            </Text>
          )}
        </Stack>
      )}
    </Box>
  );
};

/** Loads the members, their roles and the lifecycle events once per range, for every section */
const DashboardData: FC<{ base: DashboardContextValue; children: ReactNode }> = ({ base, children }) => {
  const { dashboard, instanceId, range, refreshMs, mode, createdAt } = base;
  const membersQuery = useMetricsQuery({
    key: "members",
    queries: [],
    points: 300,
    enabled: !!dashboard.members?.roleExpr,
    members: true,
  });
  const eventsQuery = useQuery({
    queryKey: ["console-metric-events", instanceId, rangeKey(range)],
    queryFn: ({ signal }) => {
      const window = getWindow(range);
      return getConsoleMetricEvents(instanceId, window.start, window.end, signal);
    },
    refetchInterval: refreshMs ? Math.max(refreshMs, 60000) : false,
    staleTime: 30000,
  });
  const serverMembers = membersQuery.data?.response.members;
  const events = eventsQuery.data?.events;
  const snapshots = eventsQuery.data?.snapshots;

  const value = useMemo(
    () => ({
      ...base,
      members: buildMembers(dashboard.members, serverMembers || [], [], mode, instanceId),
      events: withWriterChanges(events || [], serverMembers || []),
      snapshots,
    }),
    [base, dashboard.members, serverMembers, events, snapshots, mode, instanceId]
  );
  // The current window ends at the time of the latest render of the range
  const window = getWindow(range);
  const retentionStart = window.end - METRICS_RETENTION_SECONDS;

  return (
    <DashboardContext.Provider value={value}>
      {children}
      {window.start < retentionStart && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "12px" }}>
          {`Metrics are kept for 24 hours, so the charts are empty before ${formatTime(Math.max(retentionStart, createdAt || 0), true, base.timeZone)}.`}
        </Text>
      )}
    </DashboardContext.Provider>
  );
};

const DashboardBody: FC<BodyProps> = ({ dashboard, instanceId, status, createdAt, params, mode }) => {
  const queryClient = useQueryClient();
  const [range, setRange] = useState<TimeRange>({ kind: "preset", preset: "1h" });
  const [refreshMs, setRefreshMs] = useState(30000);
  const [hover] = useState(createHoverStore);
  const [timeZone, setTimeZone] = useState<TimeZoneMode>(readTimeZone);
  const sections = dashboard.sections.filter((section) => isShownInMode(section, mode));
  const [openSections, setOpenSections] = useState<Set<string>>(
    () => new Set(sections.filter((section) => !section.collapsed).map((section) => section.id))
  );
  const allOpen = sections.every((section) => openSections.has(section.id));

  const baseContext = {
    instanceId,
    dashboard,
    mode,
    status,
    createdAt,
    range,
    refreshMs,
    hover,
    timeZone,
    members: [],
    events: [],
    snapshots: undefined,
  };

  return (
    <DashboardContext.Provider value={baseContext}>
      <DashboardData base={baseContext}>
        <Toolbar
          range={range}
          setRange={setRange}
          refreshMs={refreshMs}
          setRefreshMs={setRefreshMs}
          onRefresh={() => {
            queryClient.invalidateQueries({ queryKey: ["console-metrics", instanceId] });
            queryClient.invalidateQueries({ queryKey: ["console-metric-events", instanceId] });
          }}
          timeZone={timeZone}
          setTimeZone={(zone) => {
            saveTimeZone(zone);
            setTimeZone(zone);
          }}
          allOpen={allOpen}
          onToggleAll={() => setOpenSections(allOpen ? new Set() : new Set(sections.map((section) => section.id)))}
        />
        <Stack gap="4px">
          {sections.map((section) => (
            <MetricsSection
              key={section.id}
              section={section}
              params={params}
              open={openSections.has(section.id)}
              onToggle={() =>
                setOpenSections((previous) => {
                  const next = new Set(previous);
                  if (next.has(section.id)) next.delete(section.id);
                  else next.add(section.id);
                  return next;
                })
              }
            />
          ))}
        </Stack>
      </DashboardData>
    </DashboardContext.Provider>
  );
};

/**
 * The Monitoring tab of a console service (omnistrate/nebius-poc#72): the service's registry
 * dashboard with a shared time range, auto-refresh, synced crosshair and lifecycle markers.
 */
const MetricsDashboard: FC<MetricsDashboardProps> = ({ dashboard, instanceId, status, createdAt, params }) => {
  const mode = dashboard.modeParam ? String(params[dashboard.modeParam] ?? "") || undefined : undefined;
  const created = createdAt ? dayjs(createdAt).unix() : undefined;
  return (
    <Box data-testid="console-metrics-dashboard">
      {!!status && ["STOPPED", "STOPPING"].includes(status) && (
        <Box
          sx={{
            mb: "16px",
            padding: "10px 14px",
            borderRadius: "8px",
            backgroundColor: consoleColors.infoBg,
          }}
        >
          <Text size="small" weight="medium" color={consoleColors.infoText}>
            This instance is stopped, so it reports no metrics. The charts show the time before it stopped.
          </Text>
        </Box>
      )}
      <DashboardBody
        dashboard={dashboard}
        instanceId={instanceId}
        status={status}
        createdAt={created}
        params={params}
        mode={mode}
      />
    </Box>
  );
};

export default MetricsDashboard;
