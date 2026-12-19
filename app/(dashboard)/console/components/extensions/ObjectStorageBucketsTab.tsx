"use client";

import { FC, useState } from "react";
import { Box, Stack } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors, consoleShape } from "src/themeConfig";
import TextField from "components/FormElementsv2/TextField/TextField";
import TextConfirmationDialog from "components/TextConfirmationDialog/TextConfirmationDialog";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { formatDateTime, getResultParams } from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import {
  Bucket,
  BUCKET_NAME,
  formatBytes,
  formatQuantity,
  getListedBuckets,
  getRunBucket,
  parseQuantity,
} from "./nmc2Resources";
import { WorkflowListHeader, WorkflowRecentRuns, WorkflowUnavailable } from "./WorkflowParts";
import { isTruncated, ListChange, mergeChanges, newestFirst } from "./workflowResults";
import { isRunActive, WorkflowRun } from "./workflowRuns";

const UNAVAILABLE = "This workflow is not available for this plan version";

/** Used bytes against the instance's storage size, as a bar and a sentence */
const UsageBar: FC<{ usedBytes?: number; storageSize: unknown }> = ({ usedBytes, storageSize }) => {
  const capacity = parseQuantity(storageSize);
  const share = capacity && usedBytes !== undefined ? Math.min(1, usedBytes / capacity) : undefined;
  return (
    <ConsoleCard sx={{ padding: "16px 20px", mb: "20px" }} data-testid="console-buckets-usage">
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap="12px" sx={{ mb: "10px" }}>
        <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
          Storage used
        </Text>
        <Text size="small" weight="regular" color={consoleColors.textSecondary}>
          {usedBytes === undefined
            ? `Refresh to read the usage of ${formatQuantity(storageSize)}`
            : `${formatBytes(usedBytes)} of ${formatQuantity(storageSize)}${
                share !== undefined ? ` (${(share * 100).toFixed(share < 0.01 ? 2 : 1)}%)` : ""
              }`}
        </Text>
      </Stack>
      <Box
        role="meter"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share === undefined ? undefined : Math.round(share * 100)}
        sx={{ height: "6px", backgroundColor: consoleColors.neutralBg, borderRadius: consoleShape.radius }}
      >
        <Box
          sx={{
            height: "100%",
            width: `${(share || 0) * 100}%`,
            minWidth: share ? "2px" : 0,
            backgroundColor: share !== undefined && share >= 0.9 ? consoleColors.dangerSolid : consoleColors.accent,
          }}
        />
      </Box>
    </ConsoleCard>
  );
};

/**
 * Buckets of an Object Storage instance. The list comes from the listBuckets workflow;
 * createBucket and deleteBucket change it, and only an empty bucket can be deleted.
 */
const ObjectStorageBucketsTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const snackbar = useSnackbar();
  const workflows = service.detail.workflows;
  const list = useCustomWorkflow(instance, workflows?.listBuckets);
  const create = useCustomWorkflow(instance, workflows?.createBucket);
  const remove = useCustomWorkflow(instance, workflows?.deleteBucket);
  const permission = useInstancePermission(list.subscription, "Update");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [bucketToDelete, setBucketToDelete] = useState<Bucket | null>(null);
  // Bucket names of the runs this page started, by execution ID, to title the runs
  const [requested, setRequested] = useState<Record<string, string>>({});

  const params = getResultParams(instance);
  const listRuns = newestFirst(list.runs);
  const latestList = listRuns[0];
  const latestListSuccess = listRuns.find((run) => run.status === "SUCCEEDED");
  const changeRuns = newestFirst([...create.runs, ...remove.runs]);
  const isCreateRun = (run: WorkflowRun) => run.verb === create.operation?.verb.toUpperCase();
  const changes: ListChange<Bucket>[] = changeRuns.map((run) => {
    const name = getRunBucket(run) || requested[run.executionId];
    if (!name) return { run };
    return isCreateRun(run) ? { run, created: { name, objects: 0, sizeBytes: 0 } } : { run, deleted: name };
  });
  const buckets = mergeChanges(latestListSuccess, getListedBuckets(latestListSuccess), changes);
  const totalSizeBytes =
    typeof latestListSuccess?.result?.totalSizeBytes === "number" ? latestListSuccess.result.totalSizeBytes : undefined;
  const deletingNames = new Set(
    remove.runs
      .filter(isRunActive)
      .map((run) => requested[run.executionId])
      .filter((name): name is string => !!name)
  );

  const actionReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Buckets can be managed when the ${service.entity.singular} is running`
      : "";

  const remember = (executionId: string | undefined, name: string) => {
    if (executionId) setRequested((current) => ({ ...current, [executionId]: name }));
  };

  const formik = useFormik<{ bucketName: string }>({
    initialValues: { bucketName: "" },
    validationSchema: yup.object({
      bucketName: yup
        .string()
        .trim()
        .required("Bucket name is required")
        .matches(
          BUCKET_NAME,
          "Use 3 to 63 lowercase letters, digits, dots or hyphens, starting and ending with a letter or digit"
        )
        .test("unique", "A bucket with this name exists", (value) => !buckets.some((bucket) => bucket.name === value)),
    }),
    onSubmit: async (values) => {
      const name = values.bucketName.trim();
      const started = await create.execute({ bucketName: name });
      if (started) {
        remember(started.executionId, name);
        snackbar.showSuccess(`Creating bucket ${name}. It usually takes under a minute.`);
        formik.resetForm();
        setIsFormOpen(false);
      }
    },
  });

  if (!list.operation && !create.operation && !remove.operation) {
    return <WorkflowUnavailable what="The Buckets tab" />;
  }

  const nameError = formik.touched.bucketName || formik.submitCount > 0 ? formik.errors.bucketName : undefined;

  const describeRun = (run: WorkflowRun) => {
    const name = requested[run.executionId] || getRunBucket(run);
    return `${isCreateRun(run) ? "Create" : "Delete"} bucket${name ? ` ${name}` : ""}`;
  };

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-buckets">
      <UsageBar usedBytes={totalSizeBytes} storageSize={params.storageSize} />

      <WorkflowListHeader
        title="Buckets"
        latestRun={latestList}
        latestSuccess={latestListSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint="Refresh to read the buckets of this object store."
        refreshDisabledReason={!list.operation ? UNAVAILABLE : actionReason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId="console-buckets"
        actions={
          <ConsoleButton
            onClick={() => setIsFormOpen((open) => !open)}
            disabled={!create.operation || !!actionReason}
            disabledMessage={!create.operation ? UNAVAILABLE : actionReason}
            data-testid="console-bucket-create-open"
          >
            Create bucket
          </ConsoleButton>
        }
      />

      {!!isFormOpen && (
        <ConsoleCard sx={{ padding: "16px 20px", mb: "16px" }}>
          <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Create bucket">
            <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
              Create bucket
            </Text>
            <Box sx={{ mb: "12px", maxWidth: 480 }}>
              <ConsoleFieldLabel htmlFor="bucket-name" required>
                Bucket name
              </ConsoleFieldLabel>
              <TextField
                id="bucket-name"
                name="bucketName"
                fullWidth
                value={formik.values.bucketName}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
                error={!!nameError}
                sx={consoleInputSx}
              />
              <ConsoleFieldHelp error={nameError}>
                3 to 63 lowercase letters, digits, dots and hyphens. Clients address the bucket by this name.
              </ConsoleFieldHelp>
            </Box>
            <Stack direction="row" gap="8px">
              <ConsoleButton
                type="submit"
                disabled={!create.operation || !!actionReason || create.isPending}
                disabledMessage={!create.operation ? UNAVAILABLE : actionReason}
                isLoading={create.isPending}
                data-testid="console-bucket-create"
              >
                Create bucket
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

      <SimpleTable<Bucket>
        ariaLabel="Buckets"
        rows={buckets}
        getRowKey={(bucket) => bucket.name}
        emptyText={latestListSuccess ? "No buckets yet" : "No bucket data yet"}
        columns={[
          { header: "Name", width: "minmax(0, 2fr)", render: (bucket) => <CellValue mono>{bucket.name}</CellValue> },
          {
            header: "Objects",
            width: "100px",
            render: (bucket) => <CellValue>{bucket.objects ?? "-"}</CellValue>,
          },
          {
            header: "Size",
            width: "110px",
            render: (bucket) => <CellValue>{formatBytes(bucket.sizeBytes)}</CellValue>,
          },
          {
            header: "Created",
            width: "minmax(0, 1fr)",
            render: (bucket) => <CellValue secondary>{formatDateTime(bucket.created)}</CellValue>,
          },
          {
            header: "",
            width: "90px",
            render: (bucket) => {
              const notEmpty = bucket.objects === undefined || bucket.objects > 0;
              const reason = !remove.operation
                ? UNAVAILABLE
                : actionReason ||
                  (deletingNames.has(bucket.name)
                    ? "This bucket is being deleted"
                    : notEmpty
                      ? "Only an empty bucket can be deleted. Remove its objects with an S3 client first."
                      : "");
              return (
                <ConsoleButton
                  tone="secondary"
                  onClick={() => setBucketToDelete(bucket)}
                  disabled={!!reason}
                  disabledMessage={reason}
                  sx={{ height: "28px", padding: "0 10px" }}
                  data-testid={`console-bucket-delete-${bucket.name}`}
                >
                  Delete
                </ConsoleButton>
              );
            },
          },
        ]}
      />
      {isTruncated(latestListSuccess) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The list is incomplete, because a workflow result holds at most 4 KB. Buckets after the last one shown are not
          listed.
        </Text>
      )}

      <WorkflowRecentRuns
        runs={changeRuns}
        isAwaiting={create.isAwaiting || remove.isAwaiting}
        describe={describeRun}
        testId="console-bucket-runs"
      />

      <TextConfirmationDialog
        open={!!bucketToDelete}
        handleClose={() => setBucketToDelete(null)}
        title="Delete bucket"
        subtitle={`This deletes the empty bucket ${bucketToDelete?.name || ""}. A deleted bucket cannot be recovered, and clients that use its name stop working.`}
        confirmationText={bucketToDelete?.name || ""}
        buttonLabel="Delete bucket"
        buttonColor={consoleColors.dangerSolid}
        isLoading={remove.isPending}
        onConfirm={async () => {
          if (!bucketToDelete) return false;
          const started = await remove.execute({ bucketName: bucketToDelete.name });
          if (!started) return false;
          remember(started.executionId, bucketToDelete.name);
          snackbar.showSuccess(`Deleting bucket ${bucketToDelete.name}`);
          setBucketToDelete(null);
          return true;
        }}
      />
    </Box>
  );
};

export default ObjectStorageBucketsTab;
