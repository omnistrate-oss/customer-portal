"use client";

import { FC, ReactNode } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { formatRelativeTime } from "../../utils";
import { TabPlaceholder } from "../detail/ConsoleDetailParts";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import { isRunActive, WorkflowRun } from "./workflowRuns";
import WorkflowRunStatusBadge from "./WorkflowRunStatusBadge";

type WorkflowListHeaderProps = {
  title: string;
  /** The latest list run, successful or not */
  latestRun?: WorkflowRun;
  /** The latest successful list run */
  latestSuccess?: WorkflowRun;
  isAwaiting: boolean;
  emptyHint: string;
  refreshDisabledReason: string;
  isStarting: boolean;
  onRefresh: () => void;
  actions?: ReactNode;
  testId: string;
  /** Whether the list shows later create and delete runs on top of the latest list run */
  appliesChanges?: boolean;
};

/** Title, freshness and Refresh button of a list that a custom workflow reads */
export const WorkflowListHeader: FC<WorkflowListHeaderProps> = ({
  title,
  latestRun,
  latestSuccess,
  isAwaiting,
  emptyHint,
  refreshDisabledReason,
  isStarting,
  onRefresh,
  actions,
  testId,
  appliesChanges = true,
}) => {
  const loading = isAwaiting || (!!latestRun && isRunActive(latestRun));
  return (
    <>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap="12px" sx={{ mb: "8px" }}>
        <Box>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
            {title}
          </Text>
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
            {loading
              ? "Reading the list. This usually takes under a minute."
              : latestSuccess
                ? `As of ${formatRelativeTime(latestSuccess.finishedAt || latestSuccess.startedAt)}${
                    appliesChanges ? ", with later changes from this console applied" : ""
                  }`
                : emptyHint}
          </Text>
        </Box>
        <Stack direction="row" gap="8px">
          <ConsoleButton
            tone="secondary"
            onClick={onRefresh}
            disabled={!!refreshDisabledReason || loading || isStarting}
            disabledMessage={refreshDisabledReason}
            data-testid={`${testId}-refresh`}
          >
            Refresh
          </ConsoleButton>
          {actions}
        </Stack>
      </Stack>
      {latestRun?.status === "FAILED" && (
        <Text
          size="small"
          weight="regular"
          color={consoleColors.dangerText}
          sx={{ mb: "8px", fontFamily: "monospace", whiteSpace: "pre-wrap" }}
        >
          {latestRun.error}
        </Text>
      )}
    </>
  );
};

type WorkflowRecentRunsProps = {
  runs: WorkflowRun[];
  isAwaiting: boolean;
  /** Title of a run, from what the console requested or from the run's result. It never includes a password. */
  describe: (run: WorkflowRun) => string;
  testId: string;
};

const RECENT_RUN_LIMIT = 8;

/** The latest create and delete runs with their status and, for failed runs, the workflow's error */
export const WorkflowRecentRuns: FC<WorkflowRecentRunsProps> = ({ runs, isAwaiting, describe, testId }) => (
  <>
    <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mt: "24px", mb: "8px" }}>
      Recent changes
    </Text>
    <ConsoleCard data-testid={testId}>
      {!!isAwaiting && (
        <Stack direction="row" alignItems="center" gap="12px" sx={{ padding: "12px 16px" }}>
          <WorkflowRunStatusBadge status="PENDING" />
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            Starting the workflow. It appears here in a few seconds.
          </Text>
        </Stack>
      )}
      {runs.slice(0, RECENT_RUN_LIMIT).map((run, index) => (
        <Box
          key={run.executionId}
          sx={{
            padding: "12px 16px",
            borderTop: index === 0 && !isAwaiting ? "none" : `1px solid ${consoleColors.line}`,
          }}
        >
          <Stack direction="row" alignItems="center" gap="12px">
            <WorkflowRunStatusBadge status={run.status} />
            <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
              {describe(run)}
            </Text>
            <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ ml: "auto" }}>
              {run.startedAt ? formatRelativeTime(run.startedAt) : ""}
            </Text>
          </Stack>
          {isRunActive(run) && (
            <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px" }}>
              Waiting for the workflow to finish. This page refreshes on its own.
            </Text>
          )}
          {run.status === "FAILED" && (
            <Text
              size="small"
              weight="regular"
              color={consoleColors.dangerText}
              sx={{ mt: "6px", fontFamily: "monospace", whiteSpace: "pre-wrap" }}
            >
              {run.error}
            </Text>
          )}
        </Box>
      ))}
      {!runs.length && !isAwaiting && (
        <Box sx={{ padding: "14px 16px" }}>
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            No changes yet
          </Text>
        </Box>
      )}
    </ConsoleCard>
  </>
);

/** Shown when the instance's plan version does not offer the tab's workflows */
export const WorkflowUnavailable: FC<{ what: string }> = ({ what }) => (
  <TabPlaceholder
    title="Not available for this plan version"
    description={`${what} needs a workflow that this instance's plan version does not offer yet. The tab works once the instance runs a plan version that includes it.`}
  />
);
