"use client";

import { FC } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import Logs from "components/ResourceInstance/Logs/Logs";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleServiceDefinition } from "../../registry/types";
import { isRunActive, WorkflowRun } from "../extensions/workflowRuns";
import { ConsoleButton } from "../ui/ConsoleUI";

import { getMembers } from "./DbInstancesSection";

type LogsNode = { id: string; displayName: string };

const POOLER_LABELS: Record<string, string> = { pooledWriter: "PgBouncer, writer", pooledReader: "PgBouncer, reader" };

/**
 * The pods whose logs the Logs tab can stream, from a describeMembers result: the database
 * members and, for Postgres, the PgBouncer pods (omnistrate/nebius-poc#17).
 */
export const getLogsNodes = (run: WorkflowRun | undefined, roleLabels: Record<string, string>): LogsNode[] => {
  const members = getMembers(run)
    .filter((member) => !!member.name)
    .map((member) => ({
      id: member.name,
      displayName: `${member.name} (${roleLabels[member.role] || member.role || "member"})`,
    }));
  const poolers = Array.isArray(run?.result?.poolers) ? (run?.result?.poolers as unknown[]) : [];
  const poolerNodes = poolers
    .filter((pooler): pooler is Record<string, unknown> => !!pooler && typeof pooler === "object")
    .filter((pooler) => typeof pooler.name === "string" && !!pooler.name)
    .map((pooler) => ({
      id: pooler.name as string,
      displayName: `${pooler.name} (${POOLER_LABELS[String(pooler.endpoint)] || "PgBouncer"})`,
    }));
  return [...members, ...poolerNodes];
};

type ConsoleLogsTabProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  instanceId: string;
  socketBaseURL: string;
  status?: string;
  /** Nodes from the instance's network topology; operator-managed resources report none */
  nodes: unknown[];
  resourceKey?: string;
  mainResourceHasCompute?: boolean;
};

/**
 * The Logs tab. Omnistrate lists no nodes for resources that an operator creates, so the pod
 * list then comes from the latest describeMembers run, which the tab can start itself.
 */
const ConsoleLogsTab: FC<ConsoleLogsTabProps> = ({
  service,
  instance,
  instanceId,
  socketBaseURL,
  status,
  nodes,
  resourceKey,
  mainResourceHasCompute,
}) => {
  const verb = nodes.length === 0 ? service.detail.workflows?.describeMembers : undefined;
  const members = useCustomWorkflow(instance, verb);
  const permission = useInstancePermission(members.subscription, "Update");
  const roleLabels = service.detail.deploymentModes?.members?.roleLabels || {
    writer: "Writer",
    standby: "Standby",
    reader: "Reader",
  };
  const latestRun = members.runs[0];
  const latestSuccess = members.runs.find((run) => run.status === "SUCCEEDED");
  const loading = members.isAwaiting || (!!latestRun && isRunActive(latestRun));
  const podNodes = nodes.length > 0 ? nodes : getLogsNodes(latestSuccess, roleLabels);

  if (podNodes.length === 0) {
    const reason = !verb
      ? `This ${service.entity.singular} reports no servers to show logs for.`
      : !permission.allowed
        ? permission.reason
        : instance.status !== "RUNNING"
          ? `Logs can be read when the ${service.entity.singular} is running.`
          : "";
    return (
      <Box sx={{ maxWidth: 720 }} data-testid="console-logs-pods">
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
          Logs
        </Text>
        <Text size="small" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "12px" }}>
          {loading
            ? "Finding the servers of this cluster. This takes about 15 seconds."
            : "List the servers of this cluster to choose one and stream its logs."}
        </Text>
        <Stack direction="row">
          <ConsoleButton
            onClick={() => members.execute({})}
            disabled={!verb || !!reason || loading || members.isPending}
            disabledMessage={reason}
          >
            List servers
          </ConsoleButton>
        </Stack>
      </Box>
    );
  }

  return (
    <Logs
      // The pod list can arrive after the first render, and Logs picks its first pod on mount
      key={podNodes.map((node) => (node as LogsNode).id).join(",")}
      resourceInstanceId={instanceId}
      nodes={podNodes}
      socketBaseURL={socketBaseURL}
      instanceStatus={status}
      resourceKey={resourceKey}
      mainResourceHasCompute={mainResourceHasCompute}
    />
  );
};

export default ConsoleLogsTab;
