"use client";

import { FC, useEffect, useRef, useState } from "react";
import { Box, Stack } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import TextField from "components/FormElementsv2/TextField/TextField";
import TextConfirmationDialog from "components/TextConfirmationDialog/TextConfirmationDialog";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { getDeploymentMode, getResultParams } from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import {
  ClickHouseDatabase,
  ClickHouseTable,
  formatBytes,
  formatCount,
  getCreatedDatabase,
  getDroppedDatabase,
  getListedDatabases,
  getListedTables,
  isTruncated,
  RESERVED_DATABASE_NAMES,
} from "./clickhouseResources";
import { KafkaChange, mergeChanges, newestFirst } from "./kafkaResources";
import { KafkaListHeader, KafkaRecentRuns, KafkaWorkflowsUnavailable } from "./KafkaWorkflowParts";
import { isRunActive, WorkflowRun } from "./workflowRuns";

/** The database name pattern of the createDatabase workflow, without its empty alternative */
const DATABASE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

const ENGINE_GUIDANCE: Record<string, string> = {
  ha: "In high availability mode the database is created on all three replicas with the Replicated engine, which applies the table definitions in it on every replica. The server refuses a plain CREATE DATABASE statement in this mode.",
  single: "The database is created on the single server with the Atomic engine.",
};

type CreateDatabaseValues = { databaseName: string };

const sum = (values: (number | null)[]) =>
  values.some((value) => value !== null) ? values.reduce<number>((total, value) => total + (value ?? 0), 0) : null;

/**
 * Databases and tables of a ClickHouse instance, with row counts and sizes from system.tables
 * and system.parts. The listTables workflow reads them, and createDatabase and dropDatabase
 * change the databases. Each run takes about 15 seconds, and the tab polls while one is active.
 * After a create or drop run that this page started succeeds, the tab runs listTables again.
 */
const ClickHouseTablesTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const snackbar = useSnackbar();
  const workflows = service.detail.workflows;
  const list = useCustomWorkflow(instance, workflows?.listTables);
  const create = useCustomWorkflow(instance, workflows?.createDatabase);
  const drop = useCustomWorkflow(instance, workflows?.dropDatabase);
  const permission = useInstancePermission(list.subscription, "Update");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [databaseToDrop, setDatabaseToDrop] = useState<ClickHouseDatabase | null>(null);
  // Database names of the runs this page started, by execution ID, to title the runs
  const [requested, setRequested] = useState<Record<string, string>>({});
  // Create and drop runs whose success already started a listTables run
  const refreshedChanges = useRef(new Set<string>());

  const mode = getDeploymentMode(service, getResultParams(instance)) || "";

  const runs = newestFirst(list.runs);
  const latestRun = runs[0];
  const latestSuccess = runs.find((run) => run.status === "SUCCEEDED");
  const tables = getListedTables(latestSuccess);
  const listedDatabases = getListedDatabases(latestSuccess);
  const changeRuns = newestFirst([...create.runs, ...drop.runs]);
  const isCreateRun = (run: WorkflowRun) => run.verb === create.operation?.verb.toUpperCase();
  const changes: KafkaChange<ClickHouseDatabase>[] = changeRuns.map((run) =>
    isCreateRun(run) ? { run, created: getCreatedDatabase(run) } : { run, deleted: getDroppedDatabase(run) }
  );
  // A table whose database the result left out still gets a section, and the changes from this
  // console that finished after the list run are applied on top
  const databases = mergeChanges(
    latestSuccess,
    [
      ...listedDatabases,
      ...[...new Set(tables.map((table) => table.database))]
        .filter((name) => !listedDatabases.some((database) => database.name === name))
        .map((name) => ({ name, engine: undefined })),
    ],
    changes
  );
  const droppingNames = new Set(
    drop.runs
      .filter(isRunActive)
      .map((run) => requested[run.executionId])
      .filter((name): name is string => !!name)
  );

  const refreshReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Tables can be read when the ${service.entity.singular} is running`
      : "";
  const actionReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Databases can be managed when the ${service.entity.singular} is running`
      : "";

  // Reads the list again after a create or drop run from this page succeeds. A list run that is
  // still active may have started before the change, so the refresh waits for it to finish.
  const isListBusy = list.isPending || list.isAwaiting || (!!latestRun && isRunActive(latestRun));
  const succeededChanges = changeRuns
    .filter((run) => run.status === "SUCCEEDED" && !!requested[run.executionId])
    .map((run) => run.executionId)
    .join(",");
  const { operation: listOperation, execute: executeList } = list;
  useEffect(() => {
    if (!succeededChanges || isListBusy || !listOperation || refreshReason) return;
    const unrefreshed = succeededChanges.split(",").filter((id) => !refreshedChanges.current.has(id));
    if (!unrefreshed.length) return;
    unrefreshed.forEach((id) => refreshedChanges.current.add(id));
    executeList({});
  }, [succeededChanges, isListBusy, listOperation, refreshReason, executeList]);

  const remember = (executionId: string | undefined, name: string) => {
    if (executionId) setRequested((current) => ({ ...current, [executionId]: name }));
  };

  const formik = useFormik<CreateDatabaseValues>({
    initialValues: { databaseName: "" },
    validationSchema: yup.object({
      databaseName: yup
        .string()
        .trim()
        .required("Database name is required")
        .matches(DATABASE_NAME, "Use 1 to 63 letters, digits or underscores, starting with a letter or an underscore")
        .test("reserved", "This database name is reserved", (value) => !RESERVED_DATABASE_NAMES.includes(value || ""))
        .test(
          "unique",
          "A database with this name exists",
          (value) => !databases.some((database) => database.name === value)
        ),
    }),
    onSubmit: async (values) => {
      const name = values.databaseName.trim();
      const started = await create.execute({ databaseName: name });
      if (started) {
        remember(started.executionId, name);
        snackbar.showSuccess(`Creating database ${name}. It usually takes under a minute.`);
        formik.resetForm();
        setIsFormOpen(false);
      }
    },
  });

  if (!list.operation && !create.operation && !drop.operation) {
    return <KafkaWorkflowsUnavailable entity={service.entity.singular} what="databases and tables" />;
  }

  const nameError = formik.touched.databaseName || formik.submitCount > 0 ? formik.errors.databaseName : undefined;

  const describeRun = (run: WorkflowRun) => {
    const isCreate = isCreateRun(run);
    const name = requested[run.executionId] || (isCreate ? getCreatedDatabase(run)?.name : getDroppedDatabase(run));
    return `${isCreate ? "Create" : "Drop"} database${name ? ` ${name}` : ""}`;
  };

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-clickhouse-tables">
      <KafkaListHeader
        title="Databases and tables"
        latestRun={latestRun}
        latestSuccess={latestSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint="Refresh to read the databases and tables of this cluster."
        refreshDisabledReason={!list.operation ? "This workflow is not available" : refreshReason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId="console-clickhouse-tables"
        actions={
          <ConsoleButton
            onClick={() => setIsFormOpen((open) => !open)}
            disabled={!create.operation || !!actionReason}
            disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
            data-testid="console-clickhouse-database-create-open"
          >
            Create database
          </ConsoleButton>
        }
      />

      {!!isFormOpen && (
        <ConsoleCard sx={{ padding: "16px 20px", mb: "16px" }}>
          <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Create database">
            <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
              Create database
            </Text>
            <Box sx={{ mb: "12px" }}>
              <ConsoleFieldLabel htmlFor="clickhouse-database-name" required>
                Database name
              </ConsoleFieldLabel>
              <TextField
                id="clickhouse-database-name"
                name="databaseName"
                fullWidth
                value={formik.values.databaseName}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
                error={!!nameError}
                sx={consoleInputSx}
              />
              <ConsoleFieldHelp error={nameError}>
                Letters, digits and underscores, up to 63 characters, starting with a letter or an underscore. The name
                is case sensitive.
              </ConsoleFieldHelp>
            </Box>
            <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "12px" }}>
              {ENGINE_GUIDANCE[mode] ||
                "In high availability mode the database is created on all three replicas with the Replicated engine. In single mode it is created with the Atomic engine."}
            </Text>
            <Stack direction="row" gap="8px">
              <ConsoleButton
                type="submit"
                disabled={!create.operation || !!actionReason || create.isPending}
                disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
                isLoading={create.isPending}
                data-testid="console-clickhouse-database-create"
              >
                Create database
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

      {!latestSuccess && (
        <Box sx={{ padding: "16px", border: `1px solid ${consoleColors.line}`, borderRadius: "10px" }}>
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            No table data yet
          </Text>
        </Box>
      )}

      {!!latestSuccess && !databases.length && (
        <Box sx={{ padding: "16px", border: `1px solid ${consoleColors.line}`, borderRadius: "10px" }}>
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            No databases yet
          </Text>
        </Box>
      )}

      {databases.map((database) => {
        const databaseTables = tables
          .filter((table) => table.database === database.name)
          .sort((a, b) => a.name.localeCompare(b.name));
        const totalBytes = sum(databaseTables.map((table) => table.bytesOnDisk));
        const isDropping = droppingNames.has(database.name);
        return (
          <Box key={database.name} sx={{ mt: "24px" }} data-testid={`console-clickhouse-database-${database.name}`}>
            <Stack direction="row" alignItems="center" gap="12px" sx={{ mb: "4px" }}>
              <Text size="medium" weight="semibold" color={consoleColors.textPrimary} sx={{ fontFamily: "monospace" }}>
                {database.name}
              </Text>
              <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
                {[
                  database.engine ? `${database.engine} engine` : "",
                  `${databaseTables.length} ${databaseTables.length === 1 ? "table" : "tables"}`,
                  totalBytes !== null ? `${formatBytes(totalBytes)} on disk` : "",
                  isDropping ? "dropping" : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
              {!RESERVED_DATABASE_NAMES.includes(database.name) && (
                <ConsoleButton
                  tone="secondary"
                  onClick={() => setDatabaseToDrop(database)}
                  disabled={!drop.operation || !!actionReason || isDropping}
                  disabledMessage={
                    !drop.operation
                      ? "This workflow is not available"
                      : actionReason || "This database is being dropped"
                  }
                  sx={{ height: "28px", padding: "0 10px", ml: "auto" }}
                  data-testid={`console-clickhouse-database-drop-${database.name}`}
                >
                  Drop
                </ConsoleButton>
              )}
            </Stack>
            <SimpleTable<ClickHouseTable>
              ariaLabel={`Tables in ${database.name}`}
              rows={databaseTables}
              getRowKey={(table) => `${table.database}.${table.name}`}
              emptyText="No tables"
              columns={[
                {
                  header: "Table",
                  width: "minmax(0, 2fr)",
                  render: (table) => <CellValue mono>{table.name}</CellValue>,
                },
                {
                  header: "Engine",
                  width: "minmax(0, 1.4fr)",
                  render: (table) => <CellValue secondary>{table.engine || "-"}</CellValue>,
                },
                { header: "Rows", width: "130px", render: (table) => <CellValue>{formatCount(table.rows)}</CellValue> },
                {
                  header: "Size on disk",
                  width: "120px",
                  render: (table) => <CellValue>{formatBytes(table.bytesOnDisk)}</CellValue>,
                },
                {
                  header: "Parts",
                  width: "80px",
                  render: (table) => <CellValue secondary>{formatCount(table.parts)}</CellValue>,
                },
              ]}
            />
          </Box>
        );
      })}

      {isTruncated(latestSuccess) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The list is incomplete, because a workflow result holds at most 4 KB. Use the Query tab to read system.tables
          for the full list.
        </Text>
      )}

      {(!!create.operation || !!drop.operation) && (
        <KafkaRecentRuns
          runs={changeRuns}
          isAwaiting={create.isAwaiting || drop.isAwaiting}
          describe={describeRun}
          testId="console-clickhouse-database-runs"
        />
      )}

      <TextConfirmationDialog
        open={!!databaseToDrop}
        handleClose={() => setDatabaseToDrop(null)}
        title="Drop database"
        subtitle={`This drops database ${databaseToDrop?.name || ""} and all of its tables on every replica. The data cannot be recovered except from a backup.`}
        confirmationText={databaseToDrop?.name || ""}
        buttonLabel="Drop database"
        buttonColor={consoleColors.dangerSolid}
        isLoading={drop.isPending}
        onConfirm={async () => {
          if (!databaseToDrop) return false;
          const started = await drop.execute({ databaseName: databaseToDrop.name });
          if (!started) return false;
          remember(started.executionId, databaseToDrop.name);
          snackbar.showSuccess(`Dropping database ${databaseToDrop.name}`);
          setDatabaseToDrop(null);
          return true;
        }}
      />
    </Box>
  );
};

export default ClickHouseTablesTab;
