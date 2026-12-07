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
import TextConfirmationDialog from "components/TextConfirmationDialog/TextConfirmationDialog";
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
  formatRetention,
  getCreatedTopic,
  getDeletedName,
  getListedTopics,
  isTruncated,
  KafkaChange,
  KafkaTopic,
  mergeChanges,
  newestFirst,
} from "./kafkaResources";
import { KafkaListHeader, KafkaRecentRuns, KafkaWorkflowsUnavailable } from "./KafkaWorkflowParts";
import { isRunActive, WorkflowRun } from "./workflowRuns";

/**
 * Replication factors that the createTopic workflow accepts per deployment mode: from the
 * mode's default.replication.factor up to the number of nodes. The console offers no lower value.
 */
const REPLICATION_FACTORS: Record<string, number[]> = { single: [1], ha: [3] };

const TOPIC_NAME = /^[a-z0-9]([a-z0-9.-]{0,61}[a-z0-9])?$/;

type CreateTopicValues = {
  topicName: string;
  partitions: string;
  replicationFactor: string;
  retentionHours: string;
};

const brokerRetentionHours = (params: Record<string, unknown>) => {
  const hours = Number(params.retentionHours);
  return Number.isInteger(hours) && hours >= 1 ? hours : undefined;
};

/**
 * Topics of a Kafka instance. The list comes from the listTopics workflow; createTopic and
 * deleteTopic change it. Each run takes about 15 seconds, and the tab polls while one is active.
 */
const KafkaTopicsTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const snackbar = useSnackbar();
  const workflows = service.detail.workflows;
  const list = useCustomWorkflow(instance, workflows?.listTopics);
  const create = useCustomWorkflow(instance, workflows?.createTopic);
  const remove = useCustomWorkflow(instance, workflows?.deleteTopic);
  const permission = useInstancePermission(list.subscription, "Update");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [topicToDelete, setTopicToDelete] = useState<KafkaTopic | null>(null);
  // Topic names of the runs this page started, by execution ID, to title the runs
  const [requested, setRequested] = useState<Record<string, string>>({});

  const params = getResultParams(instance);
  const mode = getDeploymentMode(service, params) || "";
  const replicationFactors = REPLICATION_FACTORS[mode] || [];
  const defaultRetentionHours = brokerRetentionHours(params);

  const listRuns = newestFirst(list.runs);
  const latestList = listRuns[0];
  const latestListSuccess = listRuns.find((run) => run.status === "SUCCEEDED");
  const changeRuns = newestFirst([...create.runs, ...remove.runs]);
  const changes: KafkaChange<KafkaTopic>[] = changeRuns.map((run) =>
    run.verb === create.operation?.verb.toUpperCase()
      ? { run, created: getCreatedTopic(run) }
      : { run, deleted: getDeletedName(run) }
  );
  const topics = mergeChanges(latestListSuccess, getListedTopics(latestListSuccess), changes);
  const deletingNames = new Set(
    remove.runs
      .filter(isRunActive)
      .map((run) => requested[run.executionId])
      .filter((name): name is string => !!name)
  );

  const notRunning = instance.status !== "RUNNING";
  const actionReason = !permission.allowed
    ? permission.reason
    : notRunning
      ? `Topics can be managed when the ${service.entity.singular} is running`
      : "";

  const remember = (executionId: string | undefined, name: string) => {
    if (executionId) setRequested((current) => ({ ...current, [executionId]: name }));
  };

  const formik = useFormik<CreateTopicValues>({
    initialValues: {
      topicName: "",
      partitions: "1",
      replicationFactor: replicationFactors.length ? String(replicationFactors[0]) : "",
      retentionHours: String(defaultRetentionHours ?? 168),
    },
    enableReinitialize: true,
    validationSchema: yup.object({
      topicName: yup
        .string()
        .trim()
        .required("Topic name is required")
        .matches(
          TOPIC_NAME,
          "Use 1 to 63 lowercase letters, digits, dots or hyphens, starting and ending with a letter or digit"
        )
        .test("unique", "A topic with this name exists", (value) => !topics.some((topic) => topic.name === value)),
      partitions: yup
        .string()
        .required("Partitions is required")
        .matches(/^\d+$/, "Partitions must be a whole number")
        .test("range", "Partitions must be between 1 and 1000", (value) => Number(value) >= 1 && Number(value) <= 1000),
      replicationFactor: replicationFactors.length
        ? yup.string().oneOf(replicationFactors.map(String), "Choose a replication factor")
        : yup.string(),
      retentionHours: yup
        .string()
        .required("Retention is required")
        .matches(/^(-1|[1-9]\d*)$/, "Enter a whole number of hours, or -1 for no limit"),
    }),
    onSubmit: async (values) => {
      const name = values.topicName.trim();
      // Every input is sent; an empty replication factor means the mode's default
      const started = await create.execute({
        topicName: name,
        partitions: values.partitions,
        replicationFactor: values.replicationFactor,
        retentionHours: values.retentionHours,
      });
      if (started) {
        remember(started.executionId, name);
        snackbar.showSuccess(`Creating topic ${name}. It usually takes under a minute.`);
        formik.resetForm();
        setIsFormOpen(false);
      }
    },
  });

  if (!list.operation && !create.operation && !remove.operation) {
    return <KafkaWorkflowsUnavailable entity={service.entity.singular} what="topics" />;
  }

  const showError = (key: keyof CreateTopicValues) =>
    formik.touched[key] || formik.submitCount > 0 ? formik.errors[key] : undefined;

  const describeRun = (run: WorkflowRun) => {
    const isCreate = run.verb === create.operation?.verb.toUpperCase();
    const name = requested[run.executionId] || (isCreate ? getCreatedTopic(run)?.name : getDeletedName(run));
    return `${isCreate ? "Create" : "Delete"} topic${name ? ` ${name}` : ""}`;
  };

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-kafka-topics">
      <KafkaListHeader
        title="Topics"
        latestRun={latestList}
        latestSuccess={latestListSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint="Refresh to read the topics of this cluster."
        refreshDisabledReason={!list.operation ? "This workflow is not available" : actionReason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId="console-kafka-topics"
        actions={
          <ConsoleButton
            onClick={() => setIsFormOpen((open) => !open)}
            disabled={!create.operation || !!actionReason}
            disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
            data-testid="console-kafka-topic-create-open"
          >
            Create topic
          </ConsoleButton>
        }
      />

      {!!isFormOpen && (
        <ConsoleCard sx={{ padding: "16px 20px", mb: "16px" }}>
          <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Create topic">
            <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
              Create topic
            </Text>
            <Box sx={{ mb: "12px" }}>
              <ConsoleFieldLabel htmlFor="kafka-topic-name" required>
                Topic name
              </ConsoleFieldLabel>
              <TextField
                id="kafka-topic-name"
                name="topicName"
                fullWidth
                value={formik.values.topicName}
                onChange={formik.handleChange}
                onBlur={formik.handleBlur}
                error={!!showError("topicName")}
                sx={consoleInputSx}
              />
              <ConsoleFieldHelp error={showError("topicName")}>
                Lowercase letters, digits, dots and hyphens, up to 63 characters.
              </ConsoleFieldHelp>
            </Box>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "1fr 1fr 1fr" },
                columnGap: "12px",
              }}
            >
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel htmlFor="kafka-topic-partitions" required>
                  Partitions
                </ConsoleFieldLabel>
                <TextField
                  id="kafka-topic-partitions"
                  name="partitions"
                  type="number"
                  fullWidth
                  value={formik.values.partitions}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                  error={!!showError("partitions")}
                  inputProps={{ min: 1, max: 1000 }}
                  sx={consoleInputSx}
                />
                <ConsoleFieldHelp error={showError("partitions")}>From 1 to 1000.</ConsoleFieldHelp>
              </Box>
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel id="kafka-topic-replication-label">Replication factor</ConsoleFieldLabel>
                {replicationFactors.length ? (
                  <Select
                    name="replicationFactor"
                    value={formik.values.replicationFactor}
                    onChange={formik.handleChange}
                    disabled={replicationFactors.length === 1}
                    inputProps={{ "aria-labelledby": "kafka-topic-replication-label" }}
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
                    ? "Every partition has a replica on each of the 3 nodes."
                    : mode === "single"
                      ? "A single node keeps one copy of each partition."
                      : "The deployment mode sets the replication factor."}
                </ConsoleFieldHelp>
              </Box>
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel htmlFor="kafka-topic-retention" required>
                  Retention (hours)
                </ConsoleFieldLabel>
                <TextField
                  id="kafka-topic-retention"
                  name="retentionHours"
                  type="number"
                  fullWidth
                  value={formik.values.retentionHours}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                  error={!!showError("retentionHours")}
                  inputProps={{ min: -1 }}
                  sx={consoleInputSx}
                />
                <ConsoleFieldHelp error={showError("retentionHours")}>
                  Enter -1 to keep messages without a limit.
                </ConsoleFieldHelp>
              </Box>
            </Box>
            <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "12px" }}>
              New topics use tiered storage: closed log segments are copied to this cluster&apos;s object storage bucket
              and leave the broker disks after the local retention period.
            </Text>
            <Stack direction="row" gap="8px">
              <ConsoleButton
                type="submit"
                disabled={!create.operation || !!actionReason || create.isPending}
                disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
                isLoading={create.isPending}
                data-testid="console-kafka-topic-create"
              >
                Create topic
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

      <SimpleTable<KafkaTopic>
        ariaLabel="Topics"
        rows={topics}
        getRowKey={(topic) => topic.name}
        emptyText={latestListSuccess ? "No topics yet" : "No topic data yet"}
        columns={[
          { header: "Name", width: "minmax(0, 2fr)", render: (topic) => <CellValue mono>{topic.name}</CellValue> },
          {
            header: "Partitions",
            width: "90px",
            render: (topic) => <CellValue>{topic.partitions ?? "-"}</CellValue>,
          },
          {
            header: "Replication",
            width: "100px",
            render: (topic) => <CellValue>{topic.replicationFactor ?? "-"}</CellValue>,
          },
          {
            header: "Retention",
            width: "minmax(0, 1fr)",
            render: (topic) => (
              <CellValue secondary>{formatRetention(topic.retentionMs, defaultRetentionHours)}</CellValue>
            ),
          },
          {
            header: "Tiered storage",
            width: "110px",
            render: (topic) => (
              <CellValue secondary>
                {topic.remoteStorage === undefined ? "-" : topic.remoteStorage ? "On" : "Off"}
              </CellValue>
            ),
          },
          {
            header: "Status",
            width: "90px",
            render: (topic) => (
              <CellValue secondary>
                {deletingNames.has(topic.name)
                  ? "Deleting"
                  : topic.ready === undefined
                    ? "-"
                    : topic.ready
                      ? "Ready"
                      : "Not ready"}
              </CellValue>
            ),
          },
          {
            header: "",
            width: "90px",
            render: (topic) => (
              <ConsoleButton
                tone="secondary"
                onClick={() => setTopicToDelete(topic)}
                disabled={!remove.operation || !!actionReason || deletingNames.has(topic.name)}
                disabledMessage={
                  !remove.operation ? "This workflow is not available" : actionReason || "This topic is being deleted"
                }
                sx={{ height: "28px", padding: "0 10px" }}
                data-testid={`console-kafka-topic-delete-${topic.name}`}
              >
                Delete
              </ConsoleButton>
            ),
          },
        ]}
      />
      {isTruncated(latestListSuccess) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The list is incomplete, because a workflow result holds at most 4 KB. Topics after the last one shown are not
          listed.
        </Text>
      )}

      <KafkaRecentRuns
        runs={changeRuns}
        isAwaiting={create.isAwaiting || remove.isAwaiting}
        describe={describeRun}
        testId="console-kafka-topic-runs"
      />

      <TextConfirmationDialog
        open={!!topicToDelete}
        handleClose={() => setTopicToDelete(null)}
        title="Delete topic"
        subtitle={`This deletes topic ${topicToDelete?.name || ""} and its messages, including the segments in object storage. Kafka has no backups, so a deleted topic cannot be recovered.`}
        confirmationText={topicToDelete?.name || ""}
        buttonLabel="Delete topic"
        buttonColor={consoleColors.dangerSolid}
        isLoading={remove.isPending}
        onConfirm={async () => {
          if (!topicToDelete) return false;
          const started = await remove.execute({ topicName: topicToDelete.name });
          if (!started) return false;
          remember(started.executionId, topicToDelete.name);
          snackbar.showSuccess(`Deleting topic ${topicToDelete.name}`);
          setTopicToDelete(null);
          return true;
        }}
      />
    </Box>
  );
};

export default KafkaTopicsTab;
