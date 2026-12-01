"use client";

import { FC } from "react";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { formatDateTime, getDeploymentMode, getResultParams } from "../../utils";
import { CellValue, PropertyList, SimpleTable } from "../detail/ConsoleDetailParts";

import {
  CassandraRepairRun,
  CassandraRepairSchedule,
  formatSegments,
  formatState,
  getRepairs,
} from "./cassandraResources";
import { newestFirst } from "./kafkaResources";
import { KafkaListHeader, KafkaWorkflowsUnavailable } from "./KafkaWorkflowParts";

const SINGLE_MODE_REASON = "Single mode keeps one replica of each row, so there is nothing to repair.";

const sentence = (value: string) => {
  const trimmed = value.trim();
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
};

const formatInterval = (days?: number) =>
  days === undefined ? "-" : days === 7 ? "Weekly" : `Every ${days} ${days === 1 ? "day" : "days"}`;

// Reaper stores the intensity as a float, so 0.9 arrives as 0.8999999761581421.
const formatIntensity = (intensity?: number) => (intensity === undefined ? "-" : String(Math.round(intensity * 100) / 100));

const InfoBox: FC<{ text: string; testId: string }> = ({ text, testId }) => (
  <Box
    sx={{ mb: "16px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg }}
    data-testid={testId}
  >
    <Text size="small" weight="regular" color={consoleColors.infoText}>
      {text}
    </Text>
  </Box>
);

/**
 * Anti-entropy repairs of a Cassandra instance. In ha mode, Reaper runs a full repair of every
 * keyspace once a week; the describeRepairs workflow reads its schedules, the running repairs and
 * the last finished repair. A single node has no replicas to repair.
 */
const CassandraRepairsTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const repairs = useCustomWorkflow(instance, service.detail.workflows?.describeRepairs);
  const permission = useInstancePermission(repairs.subscription, "Update");
  const mode = getDeploymentMode(service, getResultParams(instance)) || "";

  const runs = newestFirst(repairs.runs);
  const latestRun = runs[0];
  const latestSuccess = runs.find((run) => run.status === "SUCCEEDED");
  const state = getRepairs(latestSuccess);

  if (!repairs.operation) {
    return <KafkaWorkflowsUnavailable entity={service.entity.singular} what="repairs" />;
  }

  const refreshReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Repairs can be read when the ${service.entity.singular} is running`
      : "";
  // The workflow states the reason in single mode, and the mode alone tells it before any run
  const disabledReason =
    state && !state.enabled
      ? sentence(state.reason || SINGLE_MODE_REASON)
      : mode === "single"
        ? SINGLE_MODE_REASON
        : "";

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-cassandra-repairs">
      <KafkaListHeader
        title="Repairs"
        latestRun={latestRun}
        latestSuccess={latestSuccess}
        isAwaiting={repairs.isAwaiting}
        emptyHint="Refresh to read the repair schedules of this cluster."
        refreshDisabledReason={refreshReason}
        isStarting={repairs.isPending}
        onRefresh={() => repairs.execute({})}
        testId="console-cassandra-repairs"
        appliesChanges={false}
      />

      {disabledReason ? (
        <InfoBox text={disabledReason} testId="console-cassandra-repairs-disabled" />
      ) : (
        <InfoBox
          text="Repairs make the three replicas of each row consistent. Reaper runs a full repair of every keyspace once a week, one segment of the token ring at a time. Repairs run in the background and need no action."
          testId="console-cassandra-repairs-about"
        />
      )}

      {!disabledReason && (
        <>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mt: "8px", mb: "8px" }}>
            Schedules
          </Text>
          <SimpleTable<CassandraRepairSchedule>
            ariaLabel="Repair schedules"
            rows={state?.enabled ? state.schedules : []}
            getRowKey={(schedule) => `${schedule.keyspace || ""}-${schedule.nextRun || ""}-${schedule.state || ""}`}
            emptyText={state ? "No repair schedules yet" : "No repair data yet"}
            columns={[
              {
                header: "Keyspace",
                width: "minmax(0, 1.6fr)",
                render: (schedule) => <CellValue mono>{schedule.keyspace || "-"}</CellValue>,
              },
              {
                header: "State",
                width: "100px",
                render: (schedule) => <CellValue>{formatState(schedule.state)}</CellValue>,
              },
              {
                header: "Interval",
                width: "120px",
                render: (schedule) => <CellValue secondary>{formatInterval(schedule.intervalDays)}</CellValue>,
              },
              {
                header: "Type",
                width: "100px",
                render: (schedule) => <CellValue secondary>{formatState(schedule.repairType)}</CellValue>,
              },
              {
                header: "Intensity",
                width: "90px",
                render: (schedule) => <CellValue secondary>{formatIntensity(schedule.intensity)}</CellValue>,
              },
              {
                header: "Next run",
                width: "minmax(0, 1.2fr)",
                render: (schedule) => <CellValue secondary>{formatDateTime(schedule.nextRun)}</CellValue>,
              },
            ]}
          />

          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mt: "32px", mb: "8px" }}>
            Running repairs
          </Text>
          <SimpleTable<CassandraRepairRun>
            ariaLabel="Running repairs"
            rows={state?.enabled ? state.running : []}
            getRowKey={(run) => `${run.keyspace || ""}-${run.startTime || ""}`}
            emptyText={state ? "No repair is running" : "No repair data yet"}
            columns={[
              {
                header: "Keyspace",
                width: "minmax(0, 1.6fr)",
                render: (run) => <CellValue mono>{run.keyspace || "-"}</CellValue>,
              },
              {
                header: "Started",
                width: "minmax(0, 1.2fr)",
                render: (run) => <CellValue secondary>{formatDateTime(run.startTime)}</CellValue>,
              },
              {
                header: "Progress",
                width: "minmax(0, 1fr)",
                render: (run) => <CellValue>{formatSegments(run)}</CellValue>,
              },
            ]}
          />

          {!!state?.enabled && (
            <Box sx={{ mt: "32px" }} data-testid="console-cassandra-repairs-last">
              {state.lastRun ? (
                <PropertyList
                  title="Last repair"
                  rows={[
                    { label: "Keyspace", value: state.lastRun.keyspace || "-" },
                    { label: "Result", value: formatState(state.lastRun.state) },
                    { label: "Started", value: formatDateTime(state.lastRun.startTime) },
                    { label: "Finished", value: formatDateTime(state.lastRun.endTime) },
                    { label: "Segments repaired", value: formatSegments(state.lastRun) },
                    ...(state.lastRun.cause ? [{ label: "Cause", value: state.lastRun.cause }] : []),
                  ]}
                />
              ) : (
                <>
                  <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
                    Last repair
                  </Text>
                  <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                    No repair has finished yet. The first repair starts at the next run time of its schedule.
                  </Text>
                </>
              )}
            </Box>
          )}

          {!!state?.enabled && !!state.truncated && (
            <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
              The list of schedules is incomplete, because a workflow result holds at most 4 KB.
            </Text>
          )}
        </>
      )}
    </Box>
  );
};

export default CassandraRepairsTab;
