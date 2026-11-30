"use client";

import { FC, useEffect, useState } from "react";
import Link from "next/link";
import { Box, Stack } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import { $api } from "src/api/query";
import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import { getEventsRoute } from "src/utils/routes";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { useInstanceContext, useInstancePermission } from "../../hooks/useConsoleService";
import { ConsoleExtraTabProps } from "../../registry/types";
import { formatRelativeTime, STATUS_TONE_COLORS } from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx, consoleSelectSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import {
  getWorkflowOperation,
  getWorkflowRuns,
  isRunActive,
  supportsRunTracking,
  VectorIndexRow,
  WorkflowRun,
  WorkflowRunStatus,
} from "./workflowRuns";

const POLL_INTERVAL_MS = 5000;

const DISTANCE_LABELS: Record<string, string> = {
  l2: "L2 distance (<->)",
  cosine: "Cosine distance (<=>)",
  inner_product: "Inner product (<#>)",
};

const METHOD_LABELS: Record<string, string> = { hnsw: "HNSW", ivfflat: "IVFFlat" };

const RUN_STATUS: Record<WorkflowRunStatus, { label: string; tone: keyof typeof STATUS_TONE_COLORS }> = {
  PENDING: { label: "Pending", tone: "neutral" },
  RUNNING: { label: "Running", tone: "info" },
  SUCCEEDED: { label: "Succeeded", tone: "positive" },
  FAILED: { label: "Failed", tone: "danger" },
};

const RunStatusBadge: FC<{ status: WorkflowRunStatus }> = ({ status }) => {
  const { label, tone } = RUN_STATUS[status] || RUN_STATUS.PENDING;
  return (
    <Box
      component="span"
      sx={{
        px: "6px",
        height: "20px",
        display: "inline-flex",
        alignItems: "center",
        borderRadius: "4px",
        bgcolor: STATUS_TONE_COLORS[tone].bg,
      }}
    >
      <Text component="span" size="small" weight="regular" color={STATUS_TONE_COLORS[tone].text}>
        {label}
      </Text>
    </Box>
  );
};

const VectorIndexTable: FC<{ rows: VectorIndexRow[]; onIndex?: (row: VectorIndexRow) => void }> = ({
  rows,
  onIndex,
}) => (
  <SimpleTable<VectorIndexRow>
    ariaLabel="Vector columns and indexes"
    rows={rows}
    getRowKey={(row) => `${row.schema}.${row.table}.${row.column}.${row.indexName || "none"}`}
    emptyText="No vector columns found"
    columns={[
      {
        header: "Column",
        width: "minmax(0, 1.6fr)",
        render: (row) => <CellValue mono>{`${row.schema}.${row.table}.${row.column}`}</CellValue>,
      },
      { header: "Dimensions", width: "100px", render: (row) => <CellValue>{row.dimensions}</CellValue> },
      {
        header: "Index",
        width: "minmax(0, 1.6fr)",
        render: (row) => (
          <CellValue mono secondary={!row.indexName}>
            {row.indexName || "No index"}
          </CellValue>
        ),
      },
      {
        header: "Method",
        width: "90px",
        render: (row) => (
          <CellValue>{row.indexMethod ? METHOD_LABELS[row.indexMethod] || row.indexMethod : "-"}</CellValue>
        ),
      },
      { header: "Size", width: "80px", render: (row) => <CellValue secondary>{row.indexSize || "-"}</CellValue> },
      {
        header: "",
        width: "110px",
        render: (row) =>
          !row.indexName && onIndex ? (
            <ConsoleButton tone="secondary" onClick={() => onIndex(row)} sx={{ height: "28px", padding: "0 10px" }}>
              Index it
            </ConsoleButton>
          ) : null,
      },
    ]}
  />
);

type CreateIndexValues = {
  table: string;
  column: string;
  method: string;
  distance: string;
  m: string;
  efConstruction: string;
  lists: string;
};

const positiveInteger = (label: string) =>
  yup
    .number()
    .typeError(`${label} must be a number`)
    .integer(`${label} must be a whole number`)
    .min(1, `${label} must be at least 1`);

const createIndexSchema = yup.object({
  table: yup.string().trim().required("Table is required"),
  column: yup.string().trim().required("Column is required"),
  method: yup.string().oneOf(["hnsw", "ivfflat"]).required(),
  distance: yup.string().required(),
  m: yup.string().when("method", {
    is: "hnsw",
    then: () => positiveInteger("m").max(100, "m must be at most 100").required("m is required"),
  }),
  efConstruction: yup.string().when("method", {
    is: "hnsw",
    then: () =>
      positiveInteger("ef_construction")
        .max(1000, "ef_construction must be at most 1000")
        .required("ef_construction is required"),
  }),
  lists: yup.string().when("method", {
    is: "ivfflat",
    then: () => positiveInteger("lists").max(32768, "lists must be at most 32768").required("lists is required"),
  }),
});

const formatDuration = (run: WorkflowRun) => {
  if (!run.finishedAt) return "";
  const seconds = Math.round((new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()) / 1000);
  return `${seconds} s`;
};

/**
 * Live actions of the Vector search tab. Each action runs a custom workflow on the instance;
 * runs take tens of seconds, so the tab shows them as pending until they finish.
 */
const VectorIndexActions: FC<ConsoleExtraTabProps> = ({ service, instance, refetchInstance }) => {
  const snackbar = useSnackbar();
  const { offering, subscription, resourceKey } = useInstanceContext(instance);
  const permission = useInstancePermission(subscription, "Update");
  const listOperation = getWorkflowOperation(instance, service.detail.workflows?.listVectorIndexes);
  const createOperation = getWorkflowOperation(instance, service.detail.workflows?.createVectorIndex);
  const workflowIds = [listOperation?.id, createOperation?.id].filter((id): id is string => !!id);
  const runs = getWorkflowRuns(instance, workflowIds);
  const hasActiveRun = runs.some(isRunActive);
  const [startedExecution, setStartedExecution] = useState<{ id: string; label: string } | null>(null);
  const tracksRuns = supportsRunTracking(instance);
  const latestListRun = runs.find((run) => run.verb === listOperation?.verb && run.status === "SUCCEEDED");
  const latestRows = latestListRun?.output?.rows;

  useEffect(() => {
    if (!hasActiveRun) return undefined;
    const timer = setInterval(refetchInstance, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [hasActiveRun, refetchInstance]);

  const executeMutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}/custom-workflow/{workflowId}/execute",
    {
      onSuccess: (response, variables) => {
        setStartedExecution({
          id: response?.workflowExecutionId || "",
          label:
            variables.params.path.workflowId === listOperation?.id
              ? "List vector columns and indexes"
              : "Create vector index",
        });
        snackbar.showSuccess("Workflow started. It usually takes under a minute.");
        refetchInstance();
      },
    }
  );

  const execute = (workflowId: string | undefined, requestParams: Record<string, unknown>) => {
    if (!workflowId || !offering || !subscription || !resourceKey || !instance.id) {
      snackbar.showError("This action is not available right now. Please try again later.");
      return;
    }
    executeMutation.mutate({
      params: {
        path: {
          serviceProviderId: offering.serviceProviderId,
          serviceKey: offering.serviceURLKey,
          serviceAPIVersion: offering.serviceAPIVersion,
          serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
          serviceModelKey: offering.serviceModelURLKey,
          productTierKey: offering.productTierURLKey,
          resourceKey,
          id: instance.id,
          workflowId,
        },
        query: { subscriptionId: subscription.id },
      },
      body: { requestParams },
    });
  };

  const distanceOptions =
    createOperation?.apiParameters?.find((param) => param.key === "distance")?.options || Object.keys(DISTANCE_LABELS);

  const formik = useFormik<CreateIndexValues>({
    initialValues: {
      table: "",
      column: "",
      method: "hnsw",
      distance: "cosine",
      m: "16",
      efConstruction: "64",
      lists: "100",
    },
    validationSchema: createIndexSchema,
    onSubmit: (values) => {
      const requestParams: Record<string, unknown> = {
        table: values.table.trim(),
        column: values.column.trim(),
        method: values.method,
        distance: values.distance,
      };
      if (values.method === "hnsw") {
        requestParams.m = Number(values.m);
        requestParams.ef_construction = Number(values.efConstruction);
      } else {
        requestParams.lists = Number(values.lists);
      }
      execute(createOperation?.id, requestParams);
    },
  });

  const notRunning = instance.status !== "RUNNING";
  const disabledReason = !permission.allowed
    ? permission.reason
    : notRunning
      ? `Actions run when the ${service.entity.singular} is running`
      : "";
  const showError = (key: keyof CreateIndexValues) =>
    formik.touched[key] || formik.submitCount > 0 ? formik.errors[key] : undefined;

  if (!listOperation && !createOperation) {
    return (
      <Box sx={{ mt: "24px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.neutralBg }}>
        <Text size="small" weight="regular" color={consoleColors.neutralText}>
          Live vector actions are not available for this {service.entity.singular} yet. The SQL snippets below work from
          any client in your network.
        </Text>
      </Box>
    );
  }

  return (
    <Box sx={{ mt: "28px" }} data-testid="console-vector-actions">
      <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
        Live actions
      </Text>
      <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px" }}>
        These actions run inside the {service.entity.singular} through a managed workflow, so they work without network
        access to the database. Each run takes 20 to 60 seconds.
      </Text>

      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "16px", mt: "12px" }}>
        <ConsoleCard sx={{ padding: "16px 20px" }}>
          <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
            List vector columns and indexes
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "16px" }}>
            Finds every vector column in the application database with its dimensions and indexes.
          </Text>
          <ConsoleButton
            tone="secondary"
            onClick={() => execute(listOperation?.id, {})}
            disabled={!listOperation || !!disabledReason || executeMutation.isPending}
            disabledMessage={!listOperation ? "This workflow is not available" : disabledReason}
            data-testid="console-vector-list"
          >
            Run
          </ConsoleButton>
        </ConsoleCard>

        <ConsoleCard sx={{ padding: "16px 20px" }}>
          <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Create vector index">
            <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
              Create vector index
            </Text>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: "12px", mt: "12px" }}>
              {(
                [
                  ["table", "Table"],
                  ["column", "Column"],
                ] as const
              ).map(([key, label]) => (
                <Box key={key} sx={{ mb: "12px" }}>
                  <ConsoleFieldLabel htmlFor={`vector-index-${key}`} required>
                    {label}
                  </ConsoleFieldLabel>
                  <TextField
                    id={`vector-index-${key}`}
                    name={key}
                    fullWidth
                    value={formik.values[key]}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    error={!!showError(key)}
                    sx={consoleInputSx}
                  />
                  <ConsoleFieldHelp error={showError(key)} />
                </Box>
              ))}
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel id="vector-index-method-label">Method</ConsoleFieldLabel>
                <Select
                  name="method"
                  value={formik.values.method}
                  onChange={formik.handleChange}
                  inputProps={{ "aria-labelledby": "vector-index-method-label" }}
                  sx={consoleSelectSx}
                >
                  {Object.entries(METHOD_LABELS).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </Select>
              </Box>
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel id="vector-index-distance-label">Distance</ConsoleFieldLabel>
                <Select
                  name="distance"
                  value={formik.values.distance}
                  onChange={formik.handleChange}
                  inputProps={{ "aria-labelledby": "vector-index-distance-label" }}
                  sx={consoleSelectSx}
                >
                  {distanceOptions.map((value) => (
                    <MenuItem key={value} value={value}>
                      {DISTANCE_LABELS[value] || value}
                    </MenuItem>
                  ))}
                </Select>
              </Box>
              {(formik.values.method === "hnsw"
                ? ([
                    ["m", "m"],
                    ["efConstruction", "ef_construction"],
                  ] as const)
                : ([["lists", "lists"]] as const)
              ).map(([key, label]) => (
                <Box key={key} sx={{ mb: "12px" }}>
                  <ConsoleFieldLabel htmlFor={`vector-index-${key}`} required>
                    {label}
                  </ConsoleFieldLabel>
                  <TextField
                    id={`vector-index-${key}`}
                    name={key}
                    type="number"
                    fullWidth
                    value={formik.values[key]}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    error={!!showError(key)}
                    sx={consoleInputSx}
                  />
                  <ConsoleFieldHelp error={showError(key)} />
                </Box>
              ))}
            </Box>
            <ConsoleButton
              type="submit"
              disabled={!createOperation || !!disabledReason || executeMutation.isPending}
              disabledMessage={!createOperation ? "This workflow is not available" : disabledReason}
              data-testid="console-vector-create"
            >
              Create index
            </ConsoleButton>
          </Box>
        </ConsoleCard>
      </Box>

      {!!latestRows && (
        <Box sx={{ mt: "20px" }}>
          <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "2px" }}>
            Vector columns and indexes
          </Text>
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "4px" }}>
            From the list run {formatRelativeTime(latestListRun?.finishedAt)}. Run it again to see indexes created
            since.
          </Text>
          <VectorIndexTable
            rows={latestRows}
            onIndex={(row) => formik.setValues({ ...formik.values, table: row.table, column: row.column })}
          />
        </Box>
      )}

      {!tracksRuns && !!startedExecution && (
        <Box sx={{ mt: "20px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg }}>
          <Text size="small" weight="regular" color={consoleColors.infoText}>
            {startedExecution.label} started{startedExecution.id ? ` (execution ${startedExecution.id})` : ""}. This
            page cannot show workflow progress for this {service.entity.singular} yet. The result appears in the{" "}
            <Link href={getEventsRoute()} style={{ textDecoration: "underline" }}>
              audit logs
            </Link>
            .
          </Text>
        </Box>
      )}

      <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mt: "20px", mb: "8px" }}>
        Runs
      </Text>
      <ConsoleCard data-testid="console-vector-runs">
        {runs.length ? (
          runs.map((run, index) => {
            const isList = run.verb === listOperation?.verb;
            return (
              <Box
                key={run.workflowExecutionId}
                sx={{ padding: "12px 16px", borderTop: index === 0 ? "none" : `1px solid ${consoleColors.line}` }}
              >
                <Stack direction="row" alignItems="center" gap="12px">
                  <RunStatusBadge status={run.status} />
                  <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
                    {isList
                      ? "List vector columns and indexes"
                      : `Create ${METHOD_LABELS[String(run.requestParams.method)] || ""} index on ${run.requestParams.table}.${run.requestParams.column}`}
                  </Text>
                  <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ ml: "auto" }}>
                    {formatRelativeTime(run.startedAt)}
                    {run.finishedAt ? ` · took ${formatDuration(run)}` : ""}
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
                    sx={{ mt: "6px", fontFamily: "monospace" }}
                  >
                    {run.output?.error || "The workflow failed without an error message."}
                  </Text>
                )}
                {run.status === "SUCCEEDED" && !isList && (
                  <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px" }}>
                    Created index{" "}
                    <Box component="span" sx={{ fontFamily: "monospace", color: consoleColors.textPrimary }}>
                      {run.output?.indexName}
                    </Box>{" "}
                    in {run.output?.buildTime}.
                  </Text>
                )}
                {run.status === "SUCCEEDED" && !!isList && (
                  <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px" }}>
                    Found {run.output?.rows?.length ?? 0} vector{" "}
                    {(run.output?.rows?.length ?? 0) === 1 ? "column" : "column entries"}.
                  </Text>
                )}
              </Box>
            );
          })
        ) : (
          <Box sx={{ padding: "14px 16px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {tracksRuns ? "No runs yet" : "Run history is not available here yet. Results appear in the audit logs."}
            </Text>
          </Box>
        )}
      </ConsoleCard>
    </Box>
  );
};

export default VectorIndexActions;
