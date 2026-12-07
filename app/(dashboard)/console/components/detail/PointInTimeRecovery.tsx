"use client";

import { FC, useState } from "react";
import { useRouter } from "next/navigation";
import { Box, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { getConsoleCreateRoute } from "src/utils/routes";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleServiceDefinition } from "../../registry/types";
import { formatRelativeTime, getResultParams } from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { isRunActive } from "../extensions/workflowRuns";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import { PropertyList } from "./ConsoleDetailParts";

const TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** The source settings that a recovered instance starts with; every other setting keeps its default */
const COPIED_PARAMS = [
  "postgresImage",
  "deploymentMode",
  "synchronousDurability",
  "karpenterNodePool",
  "storageGiB",
  "networkAccess",
  "allowedSourceRanges",
  "postgresqlDatabase",
  "postgresqlUsername",
];

type RecoveryWindow = {
  earliest?: string | null;
  latest?: string | null;
  lastBackup?: string | null;
  archiving?: boolean;
};

const toUtcSeconds = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, "Z");

type PointInTimeRecoveryProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  region: string;
};

/**
 * Point-in-time recovery (omnistrate/nebius-poc#15). The recoveryWindow workflow reports the earliest
 * and latest times that WAL in the instance's bucket can reach. A recovery creates a new instance
 * whose restoreSourceInstanceId and restoreTargetTime parameters name this instance and the chosen
 * time, so the create page opens prefilled with them and with this instance's settings.
 */
const PointInTimeRecovery: FC<PointInTimeRecoveryProps> = ({ service, instance, region }) => {
  const router = useRouter();
  const recoveryWindow = useCustomWorkflow(instance, service.detail.workflows?.recoveryWindow);
  const permission = useInstancePermission(recoveryWindow.subscription, "Update");
  const [target, setTarget] = useState("");
  const [touched, setTouched] = useState(false);

  const latestRun = recoveryWindow.runs[0];
  const latestSuccess = recoveryWindow.runs.find((run) => run.status === "SUCCEEDED");
  const result = (latestSuccess?.result || {}) as RecoveryWindow;
  const loading = recoveryWindow.isAwaiting || (!!latestRun && isRunActive(latestRun));
  const earliest = result.earliest ? new Date(result.earliest) : undefined;
  const latest = result.latest ? new Date(result.latest) : undefined;

  const readReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `The recovery window can be read when the ${service.entity.singular} is running`
      : "";

  const targetDate = TIME_PATTERN.test(target) ? new Date(target) : undefined;
  const targetError = !target
    ? "Enter a time"
    : !targetDate || Number.isNaN(targetDate.getTime())
      ? "Use the format YYYY-MM-DDTHH:MM:SSZ, in UTC"
      : earliest && targetDate < earliest
        ? `The earliest time is ${result.earliest}`
        : latest && targetDate > latest
          ? `The latest time is ${result.latest}`
          : "";

  const recover = () => {
    setTouched(true);
    if (targetError || !instance.id) return;
    const params = getResultParams(instance);
    const query = new URLSearchParams();
    COPIED_PARAMS.forEach((key) => {
      if (typeof params[key] === "string" || typeof params[key] === "number") query.set(key, String(params[key]));
    });
    Object.entries(params).forEach(([key, value]) => {
      if (/^ext[A-Z]/.test(key) && typeof value === "string") query.set(key, value);
    });
    query.set("restoreSourceInstanceId", instance.id);
    query.set("restoreTargetTime", target);
    router.push(`${getConsoleCreateRoute(region, service.slug)}?${query.toString()}`);
  };

  return (
    <ConsoleCard sx={{ padding: "16px 20px", mb: "20px" }} data-testid="console-pitr">
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
          Point-in-time recovery
        </Text>
        <ConsoleButton
          tone="secondary"
          onClick={() => recoveryWindow.execute({})}
          disabled={!recoveryWindow.operation || !!readReason || loading || recoveryWindow.isPending}
          disabledMessage={!recoveryWindow.operation ? "This plan version has no recovery window action" : readReason}
        >
          {loading ? "Reading" : "Read recovery window"}
        </ConsoleButton>
      </Stack>
      <Text size="small" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "12px" }}>
        Write-ahead logs are archived continuously, so a new {service.entity.singular} can start from the state of this
        one at any second of the recovery window. The window starts at the oldest kept base backup and ends at the last
        archived write-ahead log, at most 5 minutes behind the present.
      </Text>
      {!!latestSuccess && (
        <PropertyList
          rows={[
            { label: "Earliest restorable time", value: result.earliest || "No base backup yet" },
            { label: "Latest restorable time", value: result.latest || "-" },
            { label: "Last base backup", value: result.lastBackup || "-" },
            {
              label: "Write-ahead log archiving",
              value: result.archiving ? "Working" : "Not working",
            },
            { label: "Read", value: formatRelativeTime(latestSuccess.finishedAt || latestSuccess.startedAt) },
          ]}
        />
      )}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "minmax(0, 320px) auto" },
          gap: "12px",
          mt: "12px",
        }}
      >
        <Box>
          <ConsoleFieldLabel id="console-pitr-time-label">Recover to (UTC)</ConsoleFieldLabel>
          <TextField
            id="console-pitr-time"
            fullWidth
            placeholder={result.latest || "2026-01-31T12:00:00Z"}
            value={target}
            onChange={(event) => setTarget(event.target.value.trim())}
            onBlur={() => setTouched(true)}
            error={!!touched && !!targetError}
            inputProps={{ "aria-labelledby": "console-pitr-time-label" }}
            sx={consoleInputSx}
          />
          <ConsoleFieldHelp error={touched ? targetError : undefined} />
        </Box>
        <Stack
          direction="row"
          alignItems="flex-start"
          gap="8px"
          sx={{ mt: { xs: 0, tablet: "22px" }, flexWrap: "wrap" }}
        >
          {!!latest && (
            <ConsoleButton tone="secondary" onClick={() => setTarget(toUtcSeconds(latest))}>
              Use latest
            </ConsoleButton>
          )}
          <ConsoleButton onClick={recover} disabled={!latestSuccess} disabledMessage="Read the recovery window first">
            Recover to a new {service.entity.singular}
          </ConsoleButton>
        </Stack>
      </Box>
    </ConsoleCard>
  );
};

export default PointInTimeRecovery;
