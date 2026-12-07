"use client";

import { FC, useState } from "react";
import { Box, Stack } from "@mui/material";
import { useFormik } from "formik";
import * as yup from "yup";

import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import { PasswordField } from "components/FormElementsv2/PasswordField/PasswordField";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import TextConfirmationDialog from "components/TextConfirmationDialog/TextConfirmationDialog";
import { Text } from "components/Typography/Typography";

import { useInstancePermission } from "../../hooks/useConsoleService";
import useCustomWorkflow from "../../hooks/useCustomWorkflow";
import { ConsoleExtraTabProps } from "../../registry/types";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { CellValue, SimpleTable } from "../detail/ConsoleDetailParts";
import { consoleInputSx, consoleSelectSx } from "../ui/consoleInputStyles";
import { ConsoleButton, ConsoleCard } from "../ui/ConsoleUI";

import {
  describeTopicAccess,
  getCreatedUser,
  getDeletedName,
  getListedUsers,
  isTruncated,
  KafkaChange,
  KafkaUser,
  mergeChanges,
  newestFirst,
} from "./kafkaResources";
import { KafkaListHeader, KafkaRecentRuns, KafkaWorkflowsUnavailable } from "./KafkaWorkflowParts";
import { isRunActive, WorkflowRun } from "./workflowRuns";

const USER_NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
// The Kafka plan leaves out quotes, backslashes, dollar signs and spaces, because the password
// goes into JAAS configuration strings
const PASSWORD = /^[A-Za-z0-9!#%+,./:=?@^_~-]{12,128}$/;
const TOPICS_PATTERN = /^(\*|[a-z0-9.-]{1,63}\*?)$/;

const ACCESS_LABELS: Record<string, string> = {
  "read-write": "Read and write",
  read: "Read",
  write: "Write",
};

type CreateUserValues = {
  username: string;
  password: string;
  passwordConfirm: string;
  topics: string;
  access: string;
};

const CREATE_USER_DEFAULTS: CreateUserValues = {
  username: "",
  password: "",
  passwordConfirm: "",
  topics: "*",
  access: "read-write",
};

/**
 * SCRAM-SHA-512 users of a Kafka instance. The list comes from the listUsers workflow;
 * createUser and deleteUser change it. The password the customer types goes only into the
 * createUser request. No workflow returns it, and this tab never shows it after submission.
 */
const KafkaUsersTab: FC<ConsoleExtraTabProps> = ({ service, instance }) => {
  const snackbar = useSnackbar();
  const workflows = service.detail.workflows;
  const list = useCustomWorkflow(instance, workflows?.listUsers);
  const create = useCustomWorkflow(instance, workflows?.createUser);
  const remove = useCustomWorkflow(instance, workflows?.deleteUser);
  const permission = useInstancePermission(list.subscription, "Update");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<KafkaUser | null>(null);
  // User names of the runs this page started, by execution ID, to title the runs
  const [requested, setRequested] = useState<Record<string, string>>({});

  const listRuns = newestFirst(list.runs);
  const latestList = listRuns[0];
  const latestListSuccess = listRuns.find((run) => run.status === "SUCCEEDED");
  const changeRuns = newestFirst([...create.runs, ...remove.runs]);
  const changes: KafkaChange<KafkaUser>[] = changeRuns.map((run) =>
    run.verb === create.operation?.verb.toUpperCase()
      ? { run, created: getCreatedUser(run) }
      : { run, deleted: getDeletedName(run) }
  );
  const users = mergeChanges(latestListSuccess, getListedUsers(latestListSuccess), changes);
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
      ? `Users can be managed when the ${service.entity.singular} is running`
      : "";

  const remember = (executionId: string | undefined, name: string) => {
    if (executionId) setRequested((current) => ({ ...current, [executionId]: name }));
  };

  const formik = useFormik<CreateUserValues>({
    initialValues: CREATE_USER_DEFAULTS,
    validationSchema: yup.object({
      username: yup
        .string()
        .trim()
        .required("User name is required")
        .matches(
          USER_NAME,
          "Use 1 to 63 lowercase letters, digits or hyphens, starting and ending with a letter or digit"
        )
        .notOneOf(["admin"], "admin is reserved")
        .test("unique", "A user with this name exists", (value) => !users.some((user) => user.name === value)),
      password: yup
        .string()
        .required("Password is required")
        .matches(PASSWORD, "Use 12 to 128 characters from letters, digits and !#%+,./:=?@^_~-"),
      passwordConfirm: yup
        .string()
        .required("Repeat the password")
        .oneOf([yup.ref("password")], "The password entries do not match"),
      topics: yup
        .string()
        .trim()
        .required("Topics is required")
        .matches(TOPICS_PATTERN, "Enter *, a topic name, or a prefix that ends with *"),
      access: yup.string().oneOf(Object.keys(ACCESS_LABELS)).required(),
    }),
    onSubmit: async (values) => {
      const name = values.username.trim();
      // Every input is sent. The password goes only into this request.
      const started = await create.execute({
        username: name,
        password: values.password,
        topics: values.topics.trim(),
        access: values.access,
      });
      if (started) {
        remember(started.executionId, name);
        snackbar.showSuccess(`Creating user ${name}. It usually takes under a minute.`);
        // Clears the password from the form
        formik.resetForm();
        setIsFormOpen(false);
      }
    },
  });

  if (!list.operation && !create.operation && !remove.operation) {
    return <KafkaWorkflowsUnavailable entity={service.entity.singular} what="users" />;
  }

  const showError = (key: keyof CreateUserValues) =>
    formik.touched[key] || formik.submitCount > 0 ? formik.errors[key] : undefined;

  const describeRun = (run: WorkflowRun) => {
    const isCreate = run.verb === create.operation?.verb.toUpperCase();
    const name = requested[run.executionId] || (isCreate ? getCreatedUser(run)?.name : getDeletedName(run));
    return `${isCreate ? "Create" : "Delete"} user${name ? ` ${name}` : ""}`;
  };

  const textField = (key: "username" | "topics", label: string, help: string) => (
    <Box sx={{ mb: "12px" }}>
      <ConsoleFieldLabel htmlFor={`kafka-user-${key}`} required>
        {label}
      </ConsoleFieldLabel>
      <TextField
        id={`kafka-user-${key}`}
        name={key}
        fullWidth
        value={formik.values[key]}
        onChange={formik.handleChange}
        onBlur={formik.handleBlur}
        error={!!showError(key)}
        sx={consoleInputSx}
      />
      <ConsoleFieldHelp error={showError(key)}>{help}</ConsoleFieldHelp>
    </Box>
  );

  const passwordField = (key: "password" | "passwordConfirm", label: string, help?: string) => (
    <Box sx={{ mb: "12px" }}>
      <ConsoleFieldLabel htmlFor={`kafka-user-${key}`} id={`kafka-user-${key}-label`} required>
        {label}
      </ConsoleFieldLabel>
      <PasswordField
        id={`kafka-user-${key}`}
        name={key}
        value={formik.values[key]}
        onChange={formik.handleChange}
        onBlur={formik.handleBlur}
        error={!!showError(key)}
        fullWidth
        autoComplete="new-password"
        inputProps={{ "aria-labelledby": `kafka-user-${key}-label` }}
        sx={consoleInputSx}
      />
      <ConsoleFieldHelp error={showError(key)}>{help}</ConsoleFieldHelp>
    </Box>
  );

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-kafka-users">
      <KafkaListHeader
        title="Users"
        latestRun={latestList}
        latestSuccess={latestListSuccess}
        isAwaiting={list.isAwaiting}
        emptyHint="Refresh to read the users of this cluster."
        refreshDisabledReason={!list.operation ? "This workflow is not available" : actionReason}
        isStarting={list.isPending}
        onRefresh={() => list.execute({})}
        testId="console-kafka-users"
        actions={
          <ConsoleButton
            onClick={() => setIsFormOpen((open) => !open)}
            disabled={!create.operation || !!actionReason}
            disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
            data-testid="console-kafka-user-create-open"
          >
            Create user
          </ConsoleButton>
        }
      />

      {!!isFormOpen && (
        <ConsoleCard sx={{ padding: "16px 20px", mb: "16px" }}>
          <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Create user">
            <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
              Create user
            </Text>
            <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "12px" }}>
              The user signs in with SCRAM-SHA-512. Keep the password somewhere safe: the console sends it once to
              create the user and cannot show it again.
            </Text>
            {textField("username", "User name", "Lowercase letters, digits and hyphens, up to 63 characters.")}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "1fr 1fr" },
                columnGap: "12px",
              }}
            >
              {passwordField("password", "Password", "12 to 128 characters from letters, digits and !#%+,./:=?@^_~-")}
              {passwordField("passwordConfirm", "Repeat password")}
            </Box>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", tablet: "1fr 1fr" },
                columnGap: "12px",
              }}
            >
              {textField("topics", "Topics", "* for all topics, a topic name, or a prefix that ends with *.")}
              <Box sx={{ mb: "12px" }}>
                <ConsoleFieldLabel id="kafka-user-access-label">Access</ConsoleFieldLabel>
                <Select
                  name="access"
                  value={formik.values.access}
                  onChange={formik.handleChange}
                  inputProps={{ "aria-labelledby": "kafka-user-access-label" }}
                  sx={consoleSelectSx}
                >
                  {Object.entries(ACCESS_LABELS).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </Select>
                <ConsoleFieldHelp>The user can also read with any consumer group.</ConsoleFieldHelp>
              </Box>
            </Box>
            <Stack direction="row" gap="8px">
              <ConsoleButton
                type="submit"
                disabled={!create.operation || !!actionReason || create.isPending}
                disabledMessage={!create.operation ? "This workflow is not available" : actionReason}
                isLoading={create.isPending}
                data-testid="console-kafka-user-create"
              >
                Create user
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

      <SimpleTable<KafkaUser>
        ariaLabel="Users"
        rows={users}
        getRowKey={(user) => user.name}
        emptyText={latestListSuccess ? "No users yet" : "No user data yet"}
        columns={[
          { header: "Name", width: "minmax(0, 1.2fr)", render: (user) => <CellValue mono>{user.name}</CellValue> },
          {
            header: "Authentication",
            width: "130px",
            render: (user) => (
              <CellValue secondary>{user.authentication ? user.authentication.toUpperCase() : "-"}</CellValue>
            ),
          },
          {
            header: "Topic access",
            width: "minmax(0, 2fr)",
            render: (user) => <CellValue secondary>{describeTopicAccess(user)}</CellValue>,
          },
          {
            header: "Status",
            width: "90px",
            render: (user) => (
              <CellValue secondary>
                {deletingNames.has(user.name)
                  ? "Deleting"
                  : user.ready === undefined
                    ? "-"
                    : user.ready
                      ? "Ready"
                      : "Not ready"}
              </CellValue>
            ),
          },
          {
            header: "",
            width: "90px",
            render: (user) => (
              <ConsoleButton
                tone="secondary"
                onClick={() => setUserToDelete(user)}
                disabled={!remove.operation || !!actionReason || user.admin || deletingNames.has(user.name)}
                disabledMessage={
                  !remove.operation
                    ? "This workflow is not available"
                    : actionReason || (user.admin ? "The admin user cannot be deleted" : "This user is being deleted")
                }
                sx={{ height: "28px", padding: "0 10px" }}
                data-testid={`console-kafka-user-delete-${user.name}`}
              >
                Delete
              </ConsoleButton>
            ),
          },
        ]}
      />
      {isTruncated(latestListSuccess) && (
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          The list is incomplete, because a workflow result holds at most 4 KB. Users after the last one shown are not
          listed.
        </Text>
      )}

      <KafkaRecentRuns
        runs={changeRuns}
        isAwaiting={create.isAwaiting || remove.isAwaiting}
        describe={describeRun}
        testId="console-kafka-user-runs"
      />

      <TextConfirmationDialog
        open={!!userToDelete}
        handleClose={() => setUserToDelete(null)}
        title="Delete user"
        subtitle={`This deletes user ${userToDelete?.name || ""} and its access rules. Clients that sign in as this user can no longer connect.`}
        confirmationText={userToDelete?.name || ""}
        buttonLabel="Delete user"
        buttonColor={consoleColors.dangerSolid}
        isLoading={remove.isPending}
        onConfirm={async () => {
          if (!userToDelete) return false;
          const started = await remove.execute({ username: userToDelete.name });
          if (!started) return false;
          remember(started.executionId, userToDelete.name);
          snackbar.showSuccess(`Deleting user ${userToDelete.name}`);
          setUserToDelete(null);
          return true;
        }}
      />
    </Box>
  );
};

export default KafkaUsersTab;
