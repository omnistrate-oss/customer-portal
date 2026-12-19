"use client";

import { FC, ReactNode, useMemo, useState } from "react";
import { Box, ButtonBase, Stack } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";

import { getConsoleMetricEvents, getConsoleMetrics } from "src/api/consoleMetrics";
import { getSectionQueryIds, isShownInMode } from "src/constants/consoleMetrics/resolve";
import { METRICS_RETENTION_SECONDS, type ServiceDashboard } from "src/constants/consoleMetrics/types";
import { consoleColors, consoleShape } from "src/themeConfig";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { TabPlaceholder } from "../detail/ConsoleDetailParts";
import { consoleInputSx, consoleSelectSx } from "../ui/consoleInputStyles";
import { ConsoleButton } from "../ui/ConsoleUI";

import {
  clampToRetention,
  createHoverStore,
  DashboardContext,
  DashboardContextValue,
  getWindow,
  nowSeconds,
  RANGE_PRESETS,
  rangeKey,
  TimeRange,
  useMetricsQuery,
} from "./dashboardState";
import { withWriterChanges } from "./events";
import { TimeZoneMode, zoneLabel } from "./format";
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

const INPUT_FORMAT = "YYYY-MM-DDTHH:mm";

// The pickers work in whole minutes, so a start or end up to a minute outside the retained
// 24 hours is clamped instead of rejected.
const PICKER_TOLERANCE_SECONDS = 60;

type MetricsDashboardProps = {
  dashboard: ServiceDashboard;
  instanceId: string;
  status: string | undefined;
  createdAt: string | undefined;
  params: Record<string, unknown>;
};

type BodyProps = Omit<MetricsDashboardProps, "createdAt"> & { mode: string | undefined; createdAt: number | undefined };

const presetButtonSx = (selected: boolean) => ({
  height: { xs: "40px", md: "32px" },
  padding: "0 12px",
  borderRadius: consoleShape.radius,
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
  const now = nowSeconds();
  const earliest = now - METRICS_RETENTION_SECONDS;
  const pickedStart = dayjs(from).unix();
  const pickedEnd = dayjs(to).unix();
  const { start, end } = clampToRetention({ start: pickedStart, end: pickedEnd }, now);
  const customError =
    !from || !to || Number.isNaN(pickedStart) || Number.isNaN(pickedEnd)
      ? "Enter a start and an end."
      : pickedStart < earliest - PICKER_TOLERANCE_SECONDS
        ? "Choose a start within the last 24 hours."
        : pickedEnd > now + PICKER_TOLERANCE_SECONDS
          ? "Choose an end no later than now."
          : pickedEnd <= pickedStart || end <= start
            ? "The end must be after the start."
            : "";
  const pickerLimits = {
    min: dayjs.unix(earliest).format(INPUT_FORMAT),
    max: dayjs.unix(now).format(INPUT_FORMAT),
  };

  return (
    <Box sx={{ mb: "16px" }}>
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap="12px">
        <Stack
          direction="row"
          role="group"
          aria-label="Time range"
          sx={{
            backgroundColor: consoleColors.neutralBg,
            borderRadius: consoleShape.radius,
            padding: "2px",
            gap: "2px",
          }}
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
        <Text
          size="xsmall"
          weight="regular"
          color={consoleColors.textSecondary}
          data-testid="console-metrics-retention"
        >
          Metrics are kept for 24 hours.
        </Text>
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
            inputProps={pickerLimits}
            sx={[consoleInputSx, { width: 230 }]}
          />
          <TextField
            type="datetime-local"
            label="To"
            size="small"
            value={to}
            onChange={(event: { target: { value: string } }) => setTo(event.target.value)}
            InputLabelProps={{ shrink: true }}
            inputProps={pickerLimits}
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
  const { dashboard, instanceId, range, refreshMs, mode } = base;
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
  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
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

  // One small query tells whether the server can read the instance's metrics datasource at all.
  // Without it, the tab says so once instead of showing every chart empty.
  const probeId = useMemo(
    () => dashboard.sections.flatMap((section) => getSectionQueryIds(section, mode))[0],
    [dashboard, mode]
  );
  const availability = useQuery({
    queryKey: ["console-metrics-availability", instanceId, dashboard.slug, probeId],
    queryFn: ({ signal }) => {
      const end = dayjs().unix();
      return getConsoleMetrics(
        { instanceId, dashboard: dashboard.slug, queries: [probeId as string], start: end - 900, end, points: 2 },
        signal
      );
    },
    enabled: !!probeId,
    staleTime: 60000,
    retry: 1,
  });
  if (availability.data?.unavailable) {
    return (
      <TabPlaceholder
        title="Metrics are not available for this instance yet"
        description="The platform has not connected this instance's metrics yet. The charts appear here once it has, without any change to the instance."
      />
    );
  }

  return (
    <Box data-testid="console-metrics-dashboard">
      {!!status && ["STOPPED", "STOPPING"].includes(status) && (
        <Box
          sx={{
            mb: "16px",
            padding: "10px 14px",
            borderRadius: consoleShape.radius,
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
