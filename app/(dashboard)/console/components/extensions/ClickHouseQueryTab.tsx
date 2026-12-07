"use client";

import { FC, useState } from "react";
import { Box, Stack, SxProps, Theme } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import { consoleColors } from "src/themeConfig";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { formatRelativeTime } from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, CodeBlock, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import { encodeBase64Utf8, formatCell, formatCount, getQueryResult } from "./clickhouseResources";
import { newestFirst } from "./kafkaResources";
import { KafkaWorkflowsUnavailable } from "./KafkaWorkflowParts";
import { isRunActive, WorkflowRun } from "./workflowRuns";
import WorkflowRunStatusBadge from "./WorkflowRunStatusBadge";

type QueryValues = { sql: string; maxRows: string; timeoutSeconds: string };

const RECENT_RUN_LIMIT = 8;
const COLUMN_MIN_WIDTH = 140;

const queryInputSx = {
  ...(consoleInputSx as Record<string, unknown>),
  "& .MuiOutlinedInput-root .MuiOutlinedInput-input": { height: "auto", fontFamily: "monospace" },
} as SxProps<Theme>;

const wholeNumberInRange = (label: string, min: number, max: number) =>
  yup
    .string()
    .required(`${label} is required`)
    .matches(/^\d+$/, `${label} must be a whole number`)
    .test("range", `${label} must be from ${min} to ${max}`, (value) => Number(value) >= min && Number(value) <= max);

const QueryResult: FC<{ run: WorkflowRun }> = ({ run }) => {
  if (isRunActive(run)) {
    return (
      <Text size="small" weight="regular" color={consoleColors.textSecondary}>
        Running the query. This page refreshes on its own.
      </Text>
    );
  }
  if (run.status === "FAILED") {
    return (
      <Text
        size="small"
        weight="regular"
        color={consoleColors.dangerText}
        sx={{ fontFamily: "monospace", whiteSpace: "pre-wrap" }}
      >
        {run.error}
      </Text>
    );
  }
  const result = getQueryResult(run);
  if (!result) {
    return (
      <Text size="small" weight="regular" color={consoleColors.textSecondary}>
        The query finished without a result that the console can show.
      </Text>
    );
  }
  const truncatedNote = result.truncated
    ? "The result is incomplete. The query returned more rows than the row limit, or the rows did not fit in a workflow result, which holds about 4 KB. Raise the row limit, or select fewer columns, to see more rows."
    : "";
  if (result.kind === "text") {
    return (
      <Box>
        <CodeBlock code={result.text} label="Query result" />
        {!!truncatedNote && (
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
            {truncatedNote}
          </Text>
        )}
      </Box>
    );
  }

  const rows = result.rows.map((values, index) => ({ index, values }));
  const summary = [
    `${formatCount(result.rowCount ?? result.rows.length)} ${(result.rowCount ?? result.rows.length) === 1 ? "row" : "rows"}`,
    result.rowsRead !== undefined ? `${formatCount(result.rowsRead)} rows read` : "",
    result.elapsedSeconds !== undefined ? `${result.elapsedSeconds.toFixed(3)} s` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Box>
      <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
        {summary}
      </Text>
      <Box sx={{ overflowX: "auto" }}>
        <Box sx={{ minWidth: `${Math.max(result.columns.length, 1) * COLUMN_MIN_WIDTH}px` }}>
          <SimpleTable<{ index: number; values: unknown[] }>
            ariaLabel="Query result"
            rows={rows}
            getRowKey={(row) => String(row.index)}
            emptyText="The query returned no rows."
            columns={result.columns.map((column, columnIndex) => ({
              header: column.type ? `${column.name} (${column.type})` : column.name || `Column ${columnIndex + 1}`,
              width: "minmax(0, 1fr)",
              render: (row: { index: number; values: unknown[] }) => (
                <CellValue mono secondary={row.values[columnIndex] === null}>
                  {formatCell(row.values[columnIndex])}
                </CellValue>
              ),
            }))}
          />
        </Box>
      </Box>
      {!!truncatedNote && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          {truncatedNote}
        </Text>
      )}
    </Box>
  );
};

/**
 * Runs a read-only SQL query through the runQuery workflow. The SQL goes to the workflow as
 * base64 of its UTF-8 bytes, so that quotes and line breaks reach ClickHouse unchanged. The
 * workflow signs in with the instance's credentials on the server side; the browser never
 * sees them.
 */
const ClickHouseQueryTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const query = useCustomWorkflow(instance, service.detail.workflows?.runQuery);
  const permission = useInstancePermission(query.subscription, "Update");
  // SQL of the runs this page started, by execution ID, to title the runs
  const [requested, setRequested] = useState<Record<string, string>>({});
  const [selectedExecutionId, setSelectedExecutionId] = useState<string>();

  const runs = newestFirst(query.runs);
  const selectedRun = runs.find((run) => run.executionId === selectedExecutionId) || runs[0];

  const actionReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Queries can run when the ${service.entity.singular} is running`
      : "";

  const formik = useFormik<QueryValues>({
    initialValues: { sql: "SELECT version()", maxRows: "100", timeoutSeconds: "30" },
    validationSchema: yup.object({
      sql: yup.string().trim().required("Enter a query"),
      maxRows: wholeNumberInRange("Row limit", 1, 1000),
      timeoutSeconds: wholeNumberInRange("Time limit", 1, 300),
    }),
    onSubmit: async (values) => {
      const sql = values.sql.trim();
      // Every input is sent, because Omnistrate fails a run with an omitted input
      const started = await query.execute({
        queryBase64: encodeBase64Utf8(sql),
        maxRows: String(Number(values.maxRows)),
        timeoutSeconds: String(Number(values.timeoutSeconds)),
      });
      if (started?.executionId) {
        const executionId = started.executionId;
        setRequested((current) => ({ ...current, [executionId]: sql }));
        setSelectedExecutionId(executionId);
      }
    },
  });

  if (!query.operation) {
    return <KafkaWorkflowsUnavailable entity={service.entity.singular} what="queries" />;
  }

  const showError = (key: keyof QueryValues) =>
    formik.touched[key] || formik.submitCount > 0 ? formik.errors[key] : undefined;
  const describeRun = (run: WorkflowRun) => {
    const sql = requested[run.executionId];
    if (!sql) return "Query";
    const firstLine = sql.split("\n")[0];
    return firstLine.length > 80 || sql.includes("\n") ? `${firstLine.slice(0, 80)}...` : firstLine;
  };
  const isSelectedAwaiting =
    query.isAwaiting && (!selectedExecutionId || selectedRun?.executionId !== selectedExecutionId);

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-clickhouse-query">
      <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
        Query
      </Text>
      <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "12px" }}>
        Queries run as a read-only console user inside the server. They can read every table, and they cannot insert,
        change or drop anything. The result stops at the row limit, and it holds about 4 KB, so the console shows the first rows of a
        larger result. Each query takes about 15 seconds to start.
      </Text>

      <ConsoleCard sx={{ padding: "16px 20px", mb: "24px" }}>
        <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Run query">
          <Box sx={{ mb: "12px" }}>
            <ConsoleFieldLabel htmlFor="clickhouse-query-sql" required>
              SQL
            </ConsoleFieldLabel>
            <TextField
              id="clickhouse-query-sql"
              name="sql"
              fullWidth
              multiline
              minRows={6}
              maxRows={20}
              value={formik.values.sql}
              onChange={formik.handleChange}
              onBlur={formik.handleBlur}
              error={!!showError("sql")}
              inputProps={{ spellCheck: false }}
              sx={queryInputSx}
              data-testid="console-clickhouse-query-sql"
            />
            <ConsoleFieldHelp error={showError("sql")}>
              One statement, such as SELECT, SHOW, DESCRIBE or EXPLAIN. A FORMAT clause returns the result as text.
            </ConsoleFieldHelp>
          </Box>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "minmax(0, 1fr) minmax(0, 1fr)", tablet: "200px 200px" },
              columnGap: "12px",
            }}
          >
            <Box sx={{ mb: "12px" }}>
              <ConsoleFieldLabel htmlFor="clickhouse-query-max-rows" required>
                Row limit
              </ConsoleFieldLabel>
              <TextField
                id="clickhouse-query-max-rows"
                name="maxRows"
                type="number"
                fullWidth
                value={formik.values.maxRows}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
                error={!!showError("maxRows")}
                inputProps={{ min: 1, max: 1000 }}
                sx={consoleInputSx}
              />
              <ConsoleFieldHelp error={showError("maxRows")}>From 1 to 1000 rows.</ConsoleFieldHelp>
            </Box>
            <Box sx={{ mb: "12px" }}>
              <ConsoleFieldLabel htmlFor="clickhouse-query-timeout" required>
                Time limit (seconds)
              </ConsoleFieldLabel>
              <TextField
                id="clickhouse-query-timeout"
                name="timeoutSeconds"
                type="number"
                fullWidth
                value={formik.values.timeoutSeconds}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
                error={!!showError("timeoutSeconds")}
                inputProps={{ min: 1, max: 300 }}
                sx={consoleInputSx}
              />
              <ConsoleFieldHelp error={showError("timeoutSeconds")}>From 1 to 300 seconds.</ConsoleFieldHelp>
            </Box>
          </Box>
          <ConsoleButton
            type="submit"
            disabled={!!actionReason || query.isPending}
            disabledMessage={actionReason}
            isLoading={query.isPending}
            data-testid="console-clickhouse-query-run"
          >
            Run
          </ConsoleButton>
        </Box>
      </ConsoleCard>

      <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "8px" }}>
        Result
      </Text>
      <Box sx={{ mb: "24px" }} data-testid="console-clickhouse-query-result">
        {isSelectedAwaiting ? (
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            Starting the query. The result appears here when it finishes.
          </Text>
        ) : selectedRun ? (
          <QueryResult run={selectedRun} />
        ) : (
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            Run a query to see its result here.
          </Text>
        )}
      </Box>

      {runs.length > 0 && (
        <>
          <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "8px" }}>
            Recent queries
          </Text>
          <ConsoleCard data-testid="console-clickhouse-query-runs">
            {runs.slice(0, RECENT_RUN_LIMIT).map((run, index) => (
              <Stack
                key={run.executionId}
                direction="row"
                alignItems="center"
                gap="12px"
                sx={{
                  padding: "10px 16px",
                  borderTop: index === 0 ? "none" : `1px solid ${consoleColors.line}`,
                  backgroundColor:
                    run.executionId === selectedRun?.executionId ? consoleColors.surfaceMuted : "transparent",
                }}
              >
                <WorkflowRunStatusBadge status={run.status} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <CellValue mono>{describeRun(run)}</CellValue>
                </Box>
                <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                  {run.startedAt ? formatRelativeTime(run.startedAt) : ""}
                </Text>
                <ConsoleButton
                  tone="secondary"
                  onClick={() => setSelectedExecutionId(run.executionId)}
                  disabled={run.executionId === selectedRun?.executionId}
                  sx={{ height: "28px", padding: "0 10px" }}
                >
                  Show
                </ConsoleButton>
              </Stack>
            ))}
          </ConsoleCard>
        </>
      )}
    </Box>
  );
};

export default ClickHouseQueryTab;
