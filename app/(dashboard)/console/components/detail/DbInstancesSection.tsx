"use client";

import { FC } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors, consoleShape } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleServiceDefinition } from "../../registry/types";
import { formatRelativeTime, STATUS_TONE_COLORS } from "../../utils";
import { isRunActive, WorkflowRun } from "../extensions/workflowRuns";
import { ConsoleButton } from "../ui/ConsoleUI";

import { CellValue, SimpleTable } from "./ConsoleDetailParts";

/** One member from the describeMembers workflow (deployment modes contract) */
export type DbMember = {
  name: string;
  role: string;
  node?: string;
  ready?: boolean;
  /** Optional per contract clarification 3, for example healthy, starting or failed */
  status?: string;
  replicationLagBytes?: number | null;
  /** ClickHouse Keeper role of the member in ha: leader or follower, null without a Keeper */
  keeperRole?: string | null;
  /** Entries in a ClickHouse replica's replication queue */
  replicationQueue?: number | null;
  /** How far a ClickHouse replica is behind, in seconds */
  replicationDelaySeconds?: number | null;
  /** Gossip state of a Cassandra node from nodetool status, such as UN; null when the node is not in the ring */
  gossipState?: string | null;
};

type MembersConfig = NonNullable<NonNullable<ConsoleServiceDefinition["detail"]["deploymentModes"]>["members"]>;

const DB_MEMBERS: MembersConfig = {
  title: "DB instances",
  roleLabels: { writer: "Writer", standby: "Standby", reader: "Reader" },
  showReplicationLag: true,
};

export const getMembers = (run: WorkflowRun | undefined): DbMember[] => {
  const members = run?.result?.members;
  if (!Array.isArray(members)) return [];
  return members
    .filter((member): member is Record<string, unknown> => !!member && typeof member === "object")
    .map((member) => ({
      name: typeof member.name === "string" ? member.name : "",
      role: typeof member.role === "string" ? member.role : "",
      node: typeof member.node === "string" ? member.node : undefined,
      ready: typeof member.ready === "boolean" ? member.ready : undefined,
      status: typeof member.status === "string" && member.status ? member.status : undefined,
      replicationLagBytes: typeof member.replicationLagBytes === "number" ? member.replicationLagBytes : null,
      keeperRole: typeof member.keeperRole === "string" && member.keeperRole ? member.keeperRole : null,
      replicationQueue: typeof member.replicationQueue === "number" ? member.replicationQueue : null,
      replicationDelaySeconds:
        typeof member.replicationDelaySeconds === "number" ? member.replicationDelaySeconds : null,
      gossipState: typeof member.gossipState === "string" && member.gossipState ? member.gossipState : null,
    }));
};

const formatLag = (bytes: number | null | undefined, role: string) => {
  if (role === "writer") return "-";
  if (bytes === null || bytes === undefined) return "Unknown";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
};

const formatReplication = (member: DbMember) => {
  if (member.replicationQueue === null || member.replicationQueue === undefined) return "-";
  const queue = `${member.replicationQueue} queued`;
  return member.replicationDelaySeconds ? `${queue}, ${member.replicationDelaySeconds} s behind` : queue;
};

// nodetool status codes: the first letter is Up or Down, the second the node's state in the ring
const GOSSIP_STATUS: Record<string, string> = { U: "up", D: "down" };
const GOSSIP_STATE: Record<string, string> = { N: "normal", J: "joining", L: "leaving", M: "moving" };

const formatGossipState = (state: string | null | undefined) => {
  if (!state) return "-";
  const status = GOSSIP_STATUS[state.charAt(0)];
  const ringState = GOSSIP_STATE[state.charAt(1)];
  return status && ringState ? `${state} (${status}, ${ringState})` : state;
};

const STATUS_TONES: Record<string, keyof typeof STATUS_TONE_COLORS> = {
  healthy: "positive",
  starting: "warning",
  stopping: "warning",
  failed: "danger",
};

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const Badge: FC<{ label: string; tone: keyof typeof STATUS_TONE_COLORS }> = ({ label, tone }) => (
  <Box
    component="span"
    sx={{ px: "6px", py: "1px", borderRadius: consoleShape.radius, bgcolor: STATUS_TONE_COLORS[tone].bg }}
  >
    <Text component="span" size="small" weight="regular" color={STATUS_TONE_COLORS[tone].text}>
      {label}
    </Text>
  </Box>
);

type DbInstancesSectionProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
};

/**
 * DB instances of a cluster from the describeMembers custom workflow: each member's role, VM,
 * readiness and replication lag. The result is run-scoped, so the section shows the latest run
 * and runs the workflow again on Refresh. The latest switchover result is listed below.
 */
const DbInstancesSection: FC<DbInstancesSectionProps> = ({ service, instance }) => {
  const members = useCustomWorkflow(instance, service.detail.workflows?.describeMembers);
  const switchover = useCustomWorkflow(instance, service.detail.workflows?.switchover);
  const permission = useInstancePermission(members.subscription, "Update");
  const latestRun = members.runs[0];
  const latestSuccess = members.runs.find((run) => run.status === "SUCCEEDED");
  const rows = getMembers(latestSuccess);
  const loading = members.isAwaiting || (!!latestRun && isRunActive(latestRun));
  const lastSwitchover = switchover.runs[0];
  const { title, roleLabels, showReplicationLag, showKeeperRole, showReplicationQueue, showGossipState } =
    service.detail.deploymentModes?.members || DB_MEMBERS;
  // A single ClickHouse server has no Keeper, so the column appears only when a member reports a role
  const showsKeeperRole = !!showKeeperRole && rows.some((member) => !!member.keeperRole);
  const refreshReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Members can be read when the ${service.entity.singular} is running`
      : "";

  return (
    <Box data-testid="console-db-instances">
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: "4px" }}>
        <Box>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
            {title}
          </Text>
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
            {loading
              ? "Reading the members. This takes about 15 seconds."
              : latestSuccess
                ? `As of ${formatRelativeTime(latestSuccess.finishedAt || latestSuccess.startedAt)}`
                : "Refresh to read the members of this cluster."}
          </Text>
        </Box>
        <ConsoleButton
          tone="secondary"
          onClick={() => members.execute({})}
          disabled={!!refreshReason || loading || members.isPending}
          disabledMessage={refreshReason}
          data-testid="console-db-instances-refresh"
        >
          Refresh
        </ConsoleButton>
      </Stack>

      {latestRun?.status === "FAILED" && (
        <Text
          size="small"
          weight="regular"
          color={consoleColors.dangerText}
          sx={{ mb: "8px", fontFamily: "monospace" }}
        >
          {latestRun.error}
        </Text>
      )}

      <SimpleTable<DbMember>
        ariaLabel={title}
        rows={rows}
        getRowKey={(member) => member.name}
        emptyText={loading ? "Loading members" : "No member data yet"}
        columns={[
          { header: "Name", width: "minmax(0, 1.6fr)", render: (member) => <CellValue mono>{member.name}</CellValue> },
          {
            header: "Role",
            width: showReplicationLag ? "110px" : "170px",
            render: (member) => <CellValue>{roleLabels[member.role] || member.role || "-"}</CellValue>,
          },
          {
            header: "VM",
            width: "minmax(0, 1.6fr)",
            render: (member) => (
              <CellValue secondary mono>
                {member.node || "-"}
              </CellValue>
            ),
          },
          {
            header: "Status",
            width: "110px",
            render: (member) =>
              member.status ? (
                <Badge
                  label={capitalize(member.status)}
                  tone={STATUS_TONES[member.status.toLowerCase()] || "neutral"}
                />
              ) : member.ready === undefined ? (
                <CellValue secondary>-</CellValue>
              ) : member.ready ? (
                <Badge label="Ready" tone="positive" />
              ) : (
                <Badge label="Not ready" tone="warning" />
              ),
          },
          ...(showsKeeperRole
            ? [
                {
                  header: "Keeper role",
                  width: "110px",
                  render: (member: DbMember) => (
                    <CellValue secondary>{member.keeperRole ? capitalize(member.keeperRole) : "-"}</CellValue>
                  ),
                },
              ]
            : []),
          ...(showGossipState
            ? [
                {
                  header: "Gossip state",
                  width: "150px",
                  render: (member: DbMember) => (
                    <CellValue secondary>{formatGossipState(member.gossipState)}</CellValue>
                  ),
                },
              ]
            : []),
          ...(showReplicationQueue
            ? [
                {
                  header: "Replication",
                  width: "170px",
                  render: (member: DbMember) => <CellValue secondary>{formatReplication(member)}</CellValue>,
                },
              ]
            : []),
          ...(showReplicationLag
            ? [
                {
                  header: "Replication lag",
                  width: "130px",
                  render: (member: DbMember) => (
                    <CellValue secondary>{formatLag(member.replicationLagBytes, member.role)}</CellValue>
                  ),
                },
              ]
            : []),
        ]}
      />

      {!!lastSwitchover && (
        <Text
          size="small"
          weight="regular"
          color={lastSwitchover.status === "FAILED" ? consoleColors.dangerText : consoleColors.textSecondary}
          sx={{ mt: "8px" }}
        >
          {isRunActive(lastSwitchover)
            ? "A switchover is in progress."
            : lastSwitchover.status === "FAILED"
              ? `The last switchover failed: ${lastSwitchover.error}`
              : `Last switchover ${formatRelativeTime(lastSwitchover.finishedAt || lastSwitchover.startedAt)}: ${String(
                  lastSwitchover.result?.previousPrimary || "the previous primary"
                )} handed over to ${String(lastSwitchover.result?.newPrimary || "a standby")}. Refresh to see the new roles.`}
        </Text>
      )}
    </Box>
  );
};

export default DbInstancesSection;
