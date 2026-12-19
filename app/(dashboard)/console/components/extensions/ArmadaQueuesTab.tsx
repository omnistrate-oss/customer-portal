"use client";

import { FC, useState } from "react";
import { Box, Stack } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import { ArmadaQueue, getListedQueues, getRunQueue, QUEUE_NAME } from "./nmc2Resources";
import { WorkflowListHeader, WorkflowRecentRuns, WorkflowUnavailable } from "./WorkflowParts";
import { isTruncated, ListChange, mergeChanges, newestFirst } from "./workflowResults";
import { WorkflowRun } from "./workflowRuns";

const UNAVAILABLE = "This workflow is not available for this plan version";

type CreateQueueValues = { queueName: string; priorityFactor: string };

/**
 * Queues of a Batch Scheduling instance. The list comes from the listQueues workflow, and
 * createQueue adds a queue. Armada shares the cluster between queues in proportion to the
 * inverse of their priority factor.
 */
const ArmadaQueuesTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const snackbar = useSnackbar();
  const workflows = service.detail.workflows;
  const list = useCustomWorkflow(instance, workflows?.listQueues);
  const create = useCustomWorkflow(instance, workflows?.createQueue);
  const permission = useInstancePermission(list.subscription, "Update");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [requested, setRequested] = useState<Record<string, string>>({});

  const listRuns = newestFirst(list.runs);
  const latestList = listRuns[0];
  const latestListSuccess = listRuns.find((run) => run.status === "SUCCEEDED");
  const createRuns = newestFirst(create.runs);
  const changes: ListChange<ArmadaQueue>[] = createRuns.map((run) => {
    const name = getRunQueue(run) || requested[run.executionId];
    return name ? { run, created: { name } } : { run };
  });
  const queues = mergeChanges(latestListSuccess, getListedQueues(latestListSuccess), changes);

  const actionReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Queues can be managed when the ${service.entity.singular} is running`
      : "";

  const formik = useFormik<CreateQueueValues>({
    initialValues: { queueName: "", priorityFactor: "1" },
    validationSchema: yup.object({
      queueName: yup
        .string()
        .trim()
        .required("Queue name is required")
        .matches(
          QUEUE_NAME,
          "Use 1 to 63 lowercase letters, digits or hyphens, starting and ending with a letter or digit"
        )
        .test("unique", "A queue with this name exists", (value) => !queues.some((queue) => queue.name === value)),
      priorityFactor: yup
        .string()
        .required("Priority factor is required")
        .matches(/^\d+(\.\d+)?$/, "Enter a positive number")
        .test("positive", "The priority factor must be greater than 0", (value) => Number(value) > 0),
    }),
    onSubmit: async (values) => {
      const name = values.queueName.trim();
      const started = await create.execute({ queueName: name, priorityFactor: values.priorityFactor });
      if (started) {
        if (started.executionId) setRequested((current) => ({ ...current, [started.executionId as string]: name }));
        snackbar.showSuccess(`Creating queue ${name}. It usually takes under a minute.`);
        formik.resetForm();
        setIsFormOpen(false);
      }
    },
  });

  if (!list.operation && !create.operation) {
    return <WorkflowUnavailable what="The Queues tab" />;
  }

  const showError = (key: keyof CreateQueueValues) =>
    formik.touched[key] || formik.submitCount > 0 ? formik.errors[key] : undefined;

  const describeRun = (run: WorkflowRun) => {
    const name = requested[run.executionId] || getRunQueue(run);
    return `Create queue${name ? ` ${name}` : ""}`;
  };

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-armada-queues">
      <WorkflowListHeader
        title="Queues"
        latestRun={latestList}
        latestSuccess={latestListSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint="Refresh to read the queues of this cluster."
        refreshDisabledReason={!list.operation ? UNAVAILABLE : actionReason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId="console-armada-queues"
        actions={
          <ConsoleButton
            onClick={() => setIsFormOpen((open) => !open)}
            disabled={!create.operation || !!actionReason}
            disabledMessage={!create.operation ? UNAVAILABLE : actionReason}
            data-testid="console-armada-queue-create-open"
          >
            Create queue
          </ConsoleButton>
        }
      />

      {!!isFormOpen && (
        <ConsoleCard sx={{ padding: "16px 20px", mb: "16px" }}>
          <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Create queue">
            <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
              Create queue
            </Text>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "2fr 1fr" },
                columnGap: "12px",
                maxWidth: 640,
              }}
            >
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel htmlFor="armada-queue-name" required>
                  Queue name
                </ConsoleFieldLabel>
                <TextField
                  id="armada-queue-name"
                  name="queueName"
                  fullWidth
                  value={formik.values.queueName}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                  error={!!showError("queueName")}
                  sx={consoleInputSx}
                />
                <ConsoleFieldHelp error={showError("queueName")}>
                  Lowercase letters, digits and hyphens, up to 63 characters.
                </ConsoleFieldHelp>
              </Box>
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel htmlFor="armada-queue-priority" required>
                  Priority factor
                </ConsoleFieldLabel>
                <TextField
                  id="armada-queue-priority"
                  name="priorityFactor"
                  type="number"
                  fullWidth
                  value={formik.values.priorityFactor}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                  error={!!showError("priorityFactor")}
                  inputProps={{ min: 0, step: "any" }}
                  sx={consoleInputSx}
                />
                <ConsoleFieldHelp error={showError("priorityFactor")}>
                  A lower factor gets a larger share. The default is 1.
                </ConsoleFieldHelp>
              </Box>
            </Box>
            <Stack direction="row" gap="8px">
              <ConsoleButton
                type="submit"
                disabled={!create.operation || !!actionReason || create.isPending}
                disabledMessage={!create.operation ? UNAVAILABLE : actionReason}
                isLoading={create.isPending}
                data-testid="console-armada-queue-create"
              >
                Create queue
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

      <SimpleTable<ArmadaQueue>
        ariaLabel="Queues"
        rows={queues}
        getRowKey={(queue) => queue.name}
        emptyText={latestListSuccess ? "No queues yet" : "No queue data yet"}
        columns={[
          { header: "Name", width: "minmax(0, 2fr)", render: (queue) => <CellValue mono>{queue.name}</CellValue> },
          {
            header: "Priority factor",
            width: "140px",
            render: (queue) => <CellValue>{queue.priorityFactor ?? "-"}</CellValue>,
          },
          {
            header: "Scheduling",
            width: "minmax(0, 1fr)",
            render: (queue) => (
              <CellValue secondary>
                {queue.cordoned === undefined ? "-" : queue.cordoned ? "Cordoned" : "Accepting jobs"}
              </CellValue>
            ),
          },
        ]}
      />
      {isTruncated(latestListSuccess) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The list is incomplete, because a workflow result holds at most 4 KB. Queues after the last one shown are not
          listed.
        </Text>
      )}

      <WorkflowRecentRuns
        runs={createRuns}
        isAwaiting={create.isAwaiting}
        describe={describeRun}
        testId="console-armada-queue-runs"
      />
    </Box>
  );
};

export default ArmadaQueuesTab;
