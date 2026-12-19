"use client";

import { ReactNode } from "react";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleServiceDefinition } from "../../registry/types";
import { SimpleTable } from "../detail/ConsoleDetailParts";

import { WorkflowListHeader, WorkflowUnavailable } from "./WorkflowParts";
import { isTruncated, newestFirst } from "./workflowResults";
import { WorkflowRun } from "./workflowRuns";

type Column<T> = { header: string; width?: string; render: (row: T) => ReactNode };

type WorkflowListTabProps<T> = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  /** The custom workflow verb that reads the list */
  verb?: string;
  title: string;
  /** What the tab shows, for the unavailable state, for example "The Jobs tab" */
  what: string;
  /** Hint shown before the first run, for example "Refresh to read the nodes of this cluster." */
  emptyHint: string;
  /** Text of an empty list, for example "No jobs yet" */
  emptyText: string;
  parse: (run: WorkflowRun | undefined) => T[];
  getRowKey: (row: T) => string;
  columns: Column<T>[];
  testId: string;
  /** Plural noun of the rows, for the note on a truncated list */
  rowsNoun: string;
};

/**
 * A read-only list that one custom workflow returns, such as the Slurm nodes. Refresh runs the
 * workflow; the tab polls while the run is active and shows the latest successful result.
 */
const WorkflowListTab = <T,>({
  service,
  instance,
  verb,
  title,
  what,
  emptyHint,
  emptyText,
  parse,
  getRowKey,
  columns,
  testId,
  rowsNoun,
}: WorkflowListTabProps<T>) => {
  const list = useCustomWorkflow(instance, verb);
  const permission = useInstancePermission(list.subscription, "Update");

  if (!list.operation) return <WorkflowUnavailable what={what} />;

  const runs = newestFirst(list.runs);
  const latestRun = runs[0];
  const latestSuccess = runs.find((run) => run.status === "SUCCEEDED");
  const reason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `The list can be read when the ${service.entity.singular} is running`
      : "";

  return (
    <Box sx={{ maxWidth: 960 }} data-testid={testId}>
      <WorkflowListHeader
        title={title}
        latestRun={latestRun}
        latestSuccess={latestSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint={emptyHint}
        refreshDisabledReason={reason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId={testId}
        appliesChanges={false}
      />
      <SimpleTable<T>
        ariaLabel={title}
        rows={parse(latestSuccess)}
        getRowKey={getRowKey}
        emptyText={latestSuccess ? emptyText : "No data yet"}
        columns={columns}
      />
      {isTruncated(latestSuccess) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The list is incomplete, because a workflow result holds at most 4 KB. Other {rowsNoun} are not listed.
        </Text>
      )}
    </Box>
  );
};

export default WorkflowListTab;
