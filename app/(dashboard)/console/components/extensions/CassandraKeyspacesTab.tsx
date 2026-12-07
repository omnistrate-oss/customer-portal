"use client";

import { FC, useState } from "react";
import { Box, Stack } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { getDeploymentMode, getResultParams } from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx, consoleSelectSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import {
  CassandraKeyspace,
  getCreatedConsistency,
  getCreatedKeyspace,
  getListedKeyspaces,
  isSystemKeyspaceName,
} from "./cassandraResources";
import { isTruncated, KafkaChange, mergeChanges, newestFirst } from "./kafkaResources";
import { KafkaListHeader, KafkaRecentRuns, KafkaWorkflowsUnavailable } from "./KafkaWorkflowParts";
import { WorkflowRun } from "./workflowRuns";

/**
 * The replication factor of each deployment mode, which the plan enforces as a minimum, and the
 * number of nodes, which is the maximum. The createKeyspace workflow rejects other values.
 */
const MODE_REPLICATION: Record<string, { defaultFactor: number; nodes: number }> = {
  single: { defaultFactor: 1, nodes: 1 },
  ha: { defaultFactor: 3, nodes: 3 },
};

const KEYSPACE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,47}$/;

const CONSISTENCY_GUIDANCE: Record<string, string> = {
  ha: "Read and write with LOCAL_QUORUM in datacenter dc1. With replication factor 3, every acknowledged write is on at least 2 nodes, and reads and writes continue while one node is down. Weaker levels such as ONE or LOCAL_ONE can return stale data.",
  single:
    "A single node keeps one replica of each row, so LOCAL_ONE and LOCAL_QUORUM both wait for that replica. Create an HA cluster to keep three replicas.",
};

type CreateKeyspaceValues = { keyspaceName: string; replicationFactor: string };

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

const formatStrategy = (keyspace: CassandraKeyspace) =>
  (keyspace.strategy || "-").replace(/^org\.apache\.cassandra\.locator\./, "");

const keyspaceColumns = [
  {
    header: "Name",
    width: "minmax(0, 2fr)",
    render: (keyspace: CassandraKeyspace) => <CellValue mono>{keyspace.name}</CellValue>,
  },
  {
    header: "Strategy",
    width: "minmax(0, 1.4fr)",
    render: (keyspace: CassandraKeyspace) => <CellValue secondary>{formatStrategy(keyspace)}</CellValue>,
  },
  {
    header: "Replication",
    width: "110px",
    render: (keyspace: CassandraKeyspace) => (
      // LocalStrategy keyspaces keep their data on each node and have no replication factor
      <CellValue>{keyspace.replicationFactor ?? (keyspace.strategy?.includes("Local") ? "Local" : "-")}</CellValue>
    ),
  },
  {
    header: "Durable writes",
    width: "120px",
    render: (keyspace: CassandraKeyspace) => (
      <CellValue secondary>
        {keyspace.durableWrites === undefined ? "-" : keyspace.durableWrites ? "On" : "Off"}
      </CellValue>
    ),
  },
];

/**
 * Keyspaces of a Cassandra instance. The list comes from the listKeyspaces workflow, and
 * createKeyspace adds one. Each run takes about 15 seconds, and the tab polls while one is active.
 * System keyspaces are listed apart from the customer's keyspaces.
 */
const CassandraKeyspacesTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const snackbar = useSnackbar();
  const workflows = service.detail.workflows;
  const list = useCustomWorkflow(instance, workflows?.listKeyspaces);
  const create = useCustomWorkflow(instance, workflows?.createKeyspace);
  const permission = useInstancePermission(list.subscription, "Update");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [showSystem, setShowSystem] = useState(false);
  // Keyspace names of the runs this page started, by execution ID, to title the runs
  const [requested, setRequested] = useState<Record<string, string>>({});

  const params = getResultParams(instance);
  const mode = getDeploymentMode(service, params) || "";
  const replication = MODE_REPLICATION[mode];
  const replicationFactors = replication ? range(replication.defaultFactor, replication.nodes) : [];

  const listRuns = newestFirst(list.runs);
  const latestList = listRuns[0];
  const latestListSuccess = listRuns.find((run) => run.status === "SUCCEEDED");
  const createRuns = newestFirst(create.runs);
  const changes: KafkaChange<CassandraKeyspace>[] = createRuns.map((run) => ({
    run,
    created: getCreatedKeyspace(run),
  }));
  const keyspaces = mergeChanges(latestListSuccess, getListedKeyspaces(latestListSuccess), changes);
  const userKeyspaces = keyspaces.filter((keyspace) => !keyspace.system);
  const systemKeyspaces = keyspaces.filter((keyspace) => keyspace.system);
  const latestConsistency = createRuns
    .filter((run) => run.status === "SUCCEEDED")
    .map(getCreatedConsistency)
    .find((consistency) => !!consistency);

  const actionReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Keyspaces can be managed when the ${service.entity.singular} is running`
      : "";

  const formik = useFormik<CreateKeyspaceValues>({
    initialValues: {
      keyspaceName: "",
      replicationFactor: replication ? String(replication.defaultFactor) : "",
    },
    enableReinitialize: true,
    validationSchema: yup.object({
      keyspaceName: yup
        .string()
        .trim()
        .required("Keyspace name is required")
        .matches(KEYSPACE_NAME, "Use 1 to 48 letters, digits or underscores, starting with a letter")
        .test("reserved", "System keyspace names are reserved", (value) => !isSystemKeyspaceName(value || ""))
        .test(
          "unique",
          "A keyspace with this name exists",
          (value) => !keyspaces.some((keyspace) => keyspace.name === value)
        ),
      replicationFactor: replicationFactors.length
        ? yup.string().oneOf(replicationFactors.map(String), "Choose a replication factor")
        : yup.string(),
    }),
    onSubmit: async (values) => {
      const name = values.keyspaceName.trim();
      // Both inputs are always sent; an empty replication factor means the mode's default
      const started = await create.execute({ keyspaceName: name, replicationFactor: values.replicationFactor });
      if (started) {
        if (started.executionId) {
          const executionId = started.executionId;
          setRequested((current) => ({ ...current, [executionId]: name }));
        }
        snackbar.showSuccess(`Creating keyspace ${name}. It usually takes under a minute.`);
        formik.resetForm();
        setIsFormOpen(false);
      }
    },
  });

  if (!list.operation && !create.operation) {
    return <KafkaWorkflowsUnavailable entity={service.entity.singular} what="keyspaces" />;
  }

  const showError = (key: keyof CreateKeyspaceValues) =>
    formik.touched[key] || formik.submitCount > 0 ? formik.errors[key] : undefined;

  const describeRun = (run: WorkflowRun) => {
    const name = requested[run.executionId] || getCreatedKeyspace(run)?.name;
    return `Create keyspace${name ? ` ${name}` : ""}`;
  };

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-cassandra-keyspaces">
      <KafkaListHeader
        title="Keyspaces"
        latestRun={latestList}
        latestSuccess={latestListSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint="Refresh to read the keyspaces of this cluster."
        refreshDisabledReason={!list.operation ? "This workflow is not available" : actionReason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId="console-cassandra-keyspaces"
        actions={
          <ConsoleButton
            onClick={() => setIsFormOpen((open) => !open)}
            disabled={!create.operation || !!actionReason}
            disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
            data-testid="console-cassandra-keyspace-create-open"
          >
            Create keyspace
          </ConsoleButton>
        }
      />

      {!!CONSISTENCY_GUIDANCE[mode] && (
        <Box
          sx={{ mb: "16px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg }}
          data-testid="console-cassandra-consistency"
        >
          <Text size="small" weight="regular" color={consoleColors.infoText}>
            {CONSISTENCY_GUIDANCE[mode]}
          </Text>
        </Box>
      )}

      {!!isFormOpen && (
        <ConsoleCard sx={{ padding: "16px 20px", mb: "16px" }}>
          <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Create keyspace">
            <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
              Create keyspace
            </Text>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "2fr 1fr" },
                columnGap: "12px",
              }}
            >
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel htmlFor="cassandra-keyspace-name" required>
                  Keyspace name
                </ConsoleFieldLabel>
                <TextField
                  id="cassandra-keyspace-name"
                  name="keyspaceName"
                  fullWidth
                  value={formik.values.keyspaceName}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                  error={!!showError("keyspaceName")}
                  sx={consoleInputSx}
                />
                <ConsoleFieldHelp error={showError("keyspaceName")}>
                  Letters, digits and underscores, up to 48 characters, starting with a letter. The name is case
                  sensitive, and a name with capital letters must be quoted in CQL.
                </ConsoleFieldHelp>
              </Box>
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel id="cassandra-keyspace-replication-label">Replication factor</ConsoleFieldLabel>
                {replicationFactors.length ? (
                  <Select
                    name="replicationFactor"
                    value={formik.values.replicationFactor}
                    onChange={formik.handleChange}
                    disabled={replicationFactors.length === 1}
                    inputProps={{ "aria-labelledby": "cassandra-keyspace-replication-label" }}
                    sx={consoleSelectSx}
                  >
                    {replicationFactors.map((factor) => (
                      <MenuItem key={factor} value={String(factor)}>
                        {factor}
                      </MenuItem>
                    ))}
                  </Select>
                ) : (
                  <Text size="small" weight="regular" color={consoleColors.textPrimary} sx={{ mt: "8px" }}>
                    Deployment mode default
                  </Text>
                )}
                <ConsoleFieldHelp error={showError("replicationFactor")}>
                  {mode === "ha"
                    ? "Each row has a replica on each of the 3 nodes."
                    : mode === "single"
                      ? "A single node keeps one replica of each row."
                      : "The deployment mode sets the replication factor."}
                </ConsoleFieldHelp>
              </Box>
            </Box>
            <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "12px" }}>
              The keyspace uses NetworkTopologyStrategy in datacenter dc1 with durable writes. The replication factor
              cannot be lower than the deployment mode&apos;s default or higher than the number of nodes.
            </Text>
            <Stack direction="row" gap="8px">
              <ConsoleButton
                type="submit"
                disabled={!create.operation || !!actionReason || create.isPending}
                disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
                isLoading={create.isPending}
                data-testid="console-cassandra-keyspace-create"
              >
                Create keyspace
              </ConsoleButton>
              <ConsoleButton
                tone="secondary"
                onClick={() => {
                  formik.resetForm();
                  setIsFormOpen(false);
                }}
              >
                Cancel
              </ConsoleButton>
            </Stack>
          </Box>
        </ConsoleCard>
      )}

      <SimpleTable<CassandraKeyspace>
        ariaLabel="Keyspaces"
        rows={userKeyspaces}
        getRowKey={(keyspace) => keyspace.name}
        emptyText={latestListSuccess ? "No keyspaces yet" : "No keyspace data yet"}
        columns={keyspaceColumns}
      />

      {systemKeyspaces.length > 0 && (
        <Box sx={{ mt: "24px" }} data-testid="console-cassandra-system-keyspaces">
          <Stack direction="row" alignItems="center" justifyContent="space-between" gap="12px" sx={{ mb: "8px" }}>
            <Box>
              <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
                System keyspaces ({systemKeyspaces.length})
              </Text>
              <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
                Cassandra and the repair service manage these keyspaces.
              </Text>
            </Box>
            <ConsoleButton
              tone="secondary"
              onClick={() => setShowSystem((shown) => !shown)}
              data-testid="console-cassandra-system-keyspaces-toggle"
            >
              {showSystem ? "Hide" : "Show"}
            </ConsoleButton>
          </Stack>
          {!!showSystem && (
            <SimpleTable<CassandraKeyspace>
              ariaLabel="System keyspaces"
              rows={systemKeyspaces}
              getRowKey={(keyspace) => keyspace.name}
              emptyText="No system keyspaces"
              columns={keyspaceColumns}
            />
          )}
        </Box>
      )}

      {isTruncated(latestListSuccess) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The list is incomplete, because a workflow result holds at most 4 KB. Keyspaces after the last one shown are
          not listed.
        </Text>
      )}

      {!!latestConsistency && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The latest keyspace creation returned this advice: {latestConsistency}
        </Text>
      )}

      <KafkaRecentRuns
        runs={createRuns}
        isAwaiting={create.isAwaiting}
        describe={describeRun}
        testId="console-cassandra-keyspace-runs"
      />
    </Box>
  );
};

export default CassandraKeyspacesTab;
