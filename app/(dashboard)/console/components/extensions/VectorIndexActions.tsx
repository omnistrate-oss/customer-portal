"use client";

import { FC, useState } from "react";
import { Box, Stack } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import { $api } from "src/api/query";
import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { useInstanceContext, useInstancePermission } from "../../hooks/useConsoleService";
import { ConsoleExtraTabProps } from "../../registry/types";
import { formatRelativeTime, getResultParams } from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx, consoleSelectSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import { getWorkflowOperation, isRunActive, useWorkflowRuns, VectorIndexRow, WorkflowRun } from "./workflowRuns";
import WorkflowRunStatusBadge from "./WorkflowRunStatusBadge";

const DISTANCE_LABELS: Record<string, string> = {
  l2: "L2 distance (<->)",
  cosine: "Cosine distance (<=>)",
  inner_product: "Inner product (<#>)",
};

const METHOD_LABELS: Record<string, string> = { hnsw: "HNSW", ivfflat: "IVFFlat", diskann: "DiskANN" };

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
      { header: "Type", width: "120px", render: (row) => <CellValue mono>{row.type || "-"}</CellValue> },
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
  schemaName: string;
  tableName: string;
  columnName: string;
  method: string;
  distance: string;
  hnswM: string;
  hnswEfConstruction: string;
  ivfflatLists: string;
  diskannNumNeighbors: string;
  diskannSearchListSize: string;
};

// The platform does not apply workflow defaults for omitted inputs, so every input is always sent
const CREATE_INDEX_DEFAULTS: CreateIndexValues = {
  schemaName: "public",
  tableName: "",
  columnName: "",
  method: "hnsw",
  distance: "cosine",
  hnswM: "16",
  hnswEfConstruction: "64",
  ivfflatLists: "100",
  diskannNumNeighbors: "50",
  diskannSearchListSize: "100",
};

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_$]*$/;

const positiveInteger = (label: string, max: number) =>
  yup
    .string()
    .required(`${label} is required`)
    .matches(/^\d+$/, `${label} must be a whole number`)
    .test("range", `${label} must be between 1 and ${max}`, (value) => Number(value) >= 1 && Number(value) <= max);

const createIndexSchema = yup.object({
  schemaName: yup.string().trim().required("Schema is required").matches(IDENTIFIER, "Use a plain identifier"),
  tableName: yup.string().trim().required("Table is required").matches(IDENTIFIER, "Use a plain identifier"),
  columnName: yup.string().trim().required("Column is required").matches(IDENTIFIER, "Use a plain identifier"),
  method: yup.string().oneOf(["hnsw", "ivfflat", "diskann"]).required(),
  distance: yup.string().oneOf(["l2", "cosine", "inner_product"]).required(),
  hnswM: positiveInteger("m", 100),
  hnswEfConstruction: positiveInteger("ef_construction", 1000),
  ivfflatLists: positiveInteger("lists", 32768),
  diskannNumNeighbors: positiveInteger("num_neighbors", 1000),
  diskannSearchListSize: positiveInteger("search_list_size", 10000),
});

const formatDuration = (run: WorkflowRun) => {
  if (!run.startedAt || !run.finishedAt) return "";
  const seconds = Math.round((new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()) / 1000);
  return Number.isFinite(seconds) ? `${seconds} s` : "";
};

/**
 * Live actions of the Vector search tab. Each action runs a custom workflow on the instance;
 * the portal server reads run status and outputs, and the tab polls while a run is active.
 */
const VectorIndexActions: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const snackbar = useSnackbar();
  const { offering, subscription, resourceKey } = useInstanceContext(instance);
  const permission = useInstancePermission(subscription, "Update");
  const listOperation = getWorkflowOperation(instance, service.detail.workflows?.listVectorIndexes);
  const createOperation = getWorkflowOperation(instance, service.detail.workflows?.createVectorIndex);
  // DiskANN needs the vectorscale extension (omnistrate/nebius-poc#16). Plan versions without the
  // extVectorscale parameter also lack the DiskANN inputs of the workflow, so they are not sent there.
  const resultParams = getResultParams(instance);
  const planHasDiskann = "extVectorscale" in resultParams;
  const diskannAvailable = resultParams.extVectorscale === "present";
  const methodLabels = Object.fromEntries(
    Object.entries(METHOD_LABELS).filter(([value]) => value !== "diskann" || diskannAvailable)
  );
  const [awaitingExecutionId, setAwaitingExecutionId] = useState<string>();
  const runsQuery = useWorkflowRuns(instance.id, !!(listOperation || createOperation), awaitingExecutionId);
  const runs = runsQuery.data || [];
  const latestListRun = runs.find((run) => run.verb === listOperation?.verb && run.status === "SUCCEEDED");
  const latestRows = latestListRun?.rows;
  const isAwaiting = !!awaitingExecutionId && !runs.some((run) => run.executionId === awaitingExecutionId);

  const executeMutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}/custom-workflow/{workflowId}/execute",
    {
      onSuccess: (response) => {
        setAwaitingExecutionId(response?.workflowExecutionId);
        snackbar.showSuccess("Workflow started. It usually takes under a minute.");
        runsQuery.refetch();
      },
    }
  );

  const execute = (workflowId: string | undefined, requestParams: Record<string, string>) => {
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

  const formik = useFormik<CreateIndexValues>({
    initialValues: CREATE_INDEX_DEFAULTS,
    validationSchema: createIndexSchema,
    onSubmit: (values) => {
      // Every input is a string, and all of them are sent
      execute(createOperation?.id, {
        schemaName: values.schemaName.trim(),
        tableName: values.tableName.trim(),
        columnName: values.columnName.trim(),
        method: values.method,
        distance: values.distance,
        hnswM: values.hnswM,
        hnswEfConstruction: values.hnswEfConstruction,
        ivfflatLists: values.ivfflatLists,
        ...(planHasDiskann
          ? { diskannNumNeighbors: values.diskannNumNeighbors, diskannSearchListSize: values.diskannSearchListSize }
          : {}),
      });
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

  const textField = (key: keyof CreateIndexValues, label: string, type: "text" | "number" = "text") => (
    <Box key={key} sx={{ mb: "12px" }}>
      <ConsoleFieldLabel htmlFor={`vector-index-${key}`} required>
        {label}
      </ConsoleFieldLabel>
      <TextField
        id={`vector-index-${key}`}
        name={key}
        type={type}
        fullWidth
        value={formik.values[key]}
        onChange={formik.handleChange}
        onBlur={formik.handleBlur}
        error={!!showError(key)}
        sx={consoleInputSx}
      />
      <ConsoleFieldHelp error={showError(key)} />
    </Box>
  );

  return (
    <Box sx={{ mt: "28px" }} data-testid="console-vector-actions">
      <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
        Live actions
      </Text>
      <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px" }}>
        These actions run inside the {service.entity.singular} through a managed workflow, so they work without network
        access to the database. A run takes about 15 seconds.
      </Text>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "minmax(0, 1fr) minmax(0, 1fr)" },
          gap: "16px",
          mt: "12px",
        }}
      >
        <ConsoleCard sx={{ padding: "16px 20px" }}>
          <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
            List vector columns and indexes
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "16px" }}>
            Finds vector columns in the application database with their types and indexes, up to 25 rows.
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
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "1fr 1fr 1fr" },
                columnGap: "12px",
                mt: "12px",
              }}
            >
              {textField("schemaName", "Schema")}
              {textField("tableName", "Table")}
              {textField("columnName", "Column")}
            </Box>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "1fr 1fr" },
                columnGap: "12px",
              }}
            >
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel id="vector-index-method-label">Method</ConsoleFieldLabel>
                <Select
                  name="method"
                  value={formik.values.method}
                  onChange={formik.handleChange}
                  inputProps={{ "aria-labelledby": "vector-index-method-label" }}
                  sx={consoleSelectSx}
                >
                  {Object.entries(methodLabels).map(([value, label]) => (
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
                  {Object.entries(DISTANCE_LABELS).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </Select>
              </Box>
              {formik.values.method === "hnsw" ? (
                <>
                  {textField("hnswM", "m", "number")}
                  {textField("hnswEfConstruction", "ef_construction", "number")}
                </>
              ) : formik.values.method === "diskann" ? (
                <>
                  {textField("diskannNumNeighbors", "num_neighbors", "number")}
                  {textField("diskannSearchListSize", "search_list_size", "number")}
                </>
              ) : (
                textField("ivfflatLists", "lists", "number")
              )}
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
            From the list run {formatRelativeTime(latestListRun?.finishedAt || latestListRun?.startedAt)}. Run it again
            to see indexes created since.
          </Text>
          <VectorIndexTable
            rows={latestRows}
            onIndex={(row) =>
              formik.setValues({
                ...formik.values,
                schemaName: row.schema || "public",
                tableName: row.table,
                columnName: row.column,
              })
            }
          />
        </Box>
      )}

      <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mt: "20px", mb: "8px" }}>
        Runs
      </Text>
      <ConsoleCard data-testid="console-vector-runs">
        {!!isAwaiting && (
          <Stack direction="row" alignItems="center" gap="12px" sx={{ padding: "12px 16px" }}>
            <WorkflowRunStatusBadge status="PENDING" />
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              Starting the workflow. It appears here in a few seconds.
            </Text>
          </Stack>
        )}
        {!!runsQuery.isError && (
          <Box sx={{ padding: "12px 16px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              Workflow runs could not be loaded. They will appear when the page refreshes.
            </Text>
          </Box>
        )}
        {runs.map((run, index) => {
          const isList = run.verb === listOperation?.verb;
          const created = run.createdIndex;
          return (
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
                  {isList
                    ? "List vector columns and indexes"
                    : created?.table
                      ? `Create ${METHOD_LABELS[created.method || ""] || ""} index on ${created.table}.${created.column}`
                      : "Create vector index"}
                </Text>
                <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ ml: "auto" }}>
                  {run.startedAt ? formatRelativeTime(run.startedAt) : ""}
                  {formatDuration(run) ? ` · took ${formatDuration(run)}` : ""}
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
              {run.status === "SUCCEEDED" && !!created && (
                <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px" }}>
                  Created index{" "}
                  <Box component="span" sx={{ fontFamily: "monospace", color: consoleColors.textPrimary }}>
                    {created.indexName}
                  </Box>
                  {created.distance ? ` with ${DISTANCE_LABELS[created.distance] || created.distance}` : ""}
                  {created.indexSize ? `, ${created.indexSize}` : ""}
                  {created.durationMs !== undefined ? `, built in ${(created.durationMs / 1000).toFixed(1)} s` : ""}.
                </Text>
              )}
              {run.status === "SUCCEEDED" && !!run.rows && (
                <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px" }}>
                  Found {run.rows.length} {run.rows.length === 1 ? "row" : "rows"}.
                </Text>
              )}
            </Box>
          );
        })}
        {!runs.length && !isAwaiting && !runsQuery.isError && (
          <Box sx={{ padding: "14px 16px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {runsQuery.isPending ? "Loading runs" : "No runs yet"}
            </Text>
          </Box>
        )}
      </ConsoleCard>
    </Box>
  );
};

export default VectorIndexActions;
