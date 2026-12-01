"use client";

import { FC } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";

import {
  ClickHouseTable,
  formatBytes,
  formatCount,
  getListedDatabases,
  getListedTables,
  isTruncated,
} from "./clickhouseResources";
import { newestFirst } from "./kafkaResources";
import { KafkaListHeader, KafkaWorkflowsUnavailable } from "./KafkaWorkflowParts";

const sum = (values: (number | null)[]) =>
  values.some((value) => value !== null) ? values.reduce<number>((total, value) => total + (value ?? 0), 0) : null;

/**
 * Databases and tables of a ClickHouse instance, with row counts and sizes from system.tables
 * and system.parts. The listTables workflow reads them; each run takes about 15 seconds.
 */
const ClickHouseTablesTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const list = useCustomWorkflow(instance, service.detail.workflows?.listTables);
  const permission = useInstancePermission(list.subscription, "Update");

  const runs = newestFirst(list.runs);
  const latestRun = runs[0];
  const latestSuccess = runs.find((run) => run.status === "SUCCEEDED");
  const tables = getListedTables(latestSuccess);
  const listedDatabases = getListedDatabases(latestSuccess);
  // A table whose database the result left out still gets a section
  const databases = [
    ...listedDatabases,
    ...[...new Set(tables.map((table) => table.database))]
      .filter((name) => !listedDatabases.some((database) => database.name === name))
      .map((name) => ({ name, engine: undefined })),
  ].sort((a, b) => a.name.localeCompare(b.name));

  if (!list.operation) {
    return <KafkaWorkflowsUnavailable entity={service.entity.singular} what="databases and tables" />;
  }

  const refreshReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Tables can be read when the ${service.entity.singular} is running`
      : "";

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-clickhouse-tables">
      <KafkaListHeader
        title="Databases and tables"
        latestRun={latestRun}
        latestSuccess={latestSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint="Refresh to read the databases and tables of this cluster."
        refreshDisabledReason={refreshReason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId="console-clickhouse-tables"
        appliesChanges={false}
      />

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
        return (
          <Box key={database.name} sx={{ mt: "24px" }} data-testid={`console-clickhouse-database-${database.name}`}>
            <Stack direction="row" alignItems="baseline" gap="12px" sx={{ mb: "4px" }}>
              <Text size="medium" weight="semibold" color={consoleColors.textPrimary} sx={{ fontFamily: "monospace" }}>
                {database.name}
              </Text>
              <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
                {[
                  database.engine ? `${database.engine} engine` : "",
                  `${databaseTables.length} ${databaseTables.length === 1 ? "table" : "tables"}`,
                  totalBytes !== null ? `${formatBytes(totalBytes)} on disk` : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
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
    </Box>
  );
};

export default ClickHouseTablesTab;
