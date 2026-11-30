"use client";

import { FC, useState } from "react";
import { useRouter } from "next/navigation";
import { Box, IconButton, Stack } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormik } from "formik";
import * as yup from "yup";

import { getConsoleSnapshots } from "src/api/consoleSnapshots";
import { $api } from "src/api/query";
import DotsVerticalIcon from "src/components/Icons/DotsVertical/DotsVerticalIcon";
import type { ConsoleSnapshot } from "src/constants/consoleSnapshots";
import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { getConsoleInstanceRoute } from "src/utils/routes";
import InformationDialogTopCenter from "components/Dialog/InformationDialogTopCenter";
import TextField from "components/FormElementsv2/TextField/TextField";
import Menu from "components/Menu/Menu";
import MenuItem from "components/MenuItem/MenuItem";
import TextConfirmationDialog from "components/TextConfirmationDialog/TextConfirmationDialog";
import Tooltip from "components/Tooltip/Tooltip";
import { Text } from "components/Typography/Typography";

import { InstanceContext, useInstancePermission } from "../../hooks/useConsoleService";
import { ConsoleServiceDefinition } from "../../registry/types";
import {
  type ConsoleStatusTone,
  formatDateTime,
  formatRelativeTime,
  getInstanceName,
  getResultParams,
  STATUS_TONE_COLORS,
} from "../../utils";
import { ConsoleFieldHelp, ConsoleFieldLabel } from "../create/ConsoleParamField";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { ConsoleButton } from "../ui/ConsoleUI";

import { CellValue, PropertyList, SimpleTable } from "./ConsoleDetailParts";

const PAGE_SIZE = 20;
const POLL_INTERVAL_MS = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;
const NAME_PATTERN = /^[a-z]([a-z0-9-]*[a-z0-9])?$/;

const isManual = (snapshot: ConsoleSnapshot) => snapshot.snapshotType.toLowerCase().startsWith("manual");

const STATUS: Record<string, { label: string; tone: ConsoleStatusTone }> = {
  COMPLETE: { label: "Completed", tone: "positive" },
  COMPLETED: { label: "Completed", tone: "positive" },
  AVAILABLE: { label: "Completed", tone: "positive" },
  FAILED: { label: "Failed", tone: "danger" },
  DELETING: { label: "Deleting", tone: "warning" },
};

const getStatus = (snapshot: ConsoleSnapshot) =>
  STATUS[snapshot.status.toUpperCase()] || {
    label: snapshot.progress ? `In progress, ${snapshot.progress}%` : "In progress",
    tone: "info" as ConsoleStatusTone,
  };

const isSettled = (snapshot: ConsoleSnapshot) =>
  ["COMPLETE", "COMPLETED", "AVAILABLE", "FAILED"].includes(snapshot.status.toUpperCase());
const isRestorable = (snapshot: ConsoleSnapshot) => getStatus(snapshot).label === "Completed";

const formatSize = (bytes?: number) => {
  if (bytes === undefined) return "-";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MiB`;
};

const formatExpiry = (snapshot: ConsoleSnapshot, retentionDays: number) => {
  if (isManual(snapshot)) return "Never";
  if (!snapshot.createdTime) return "-";
  const expiresAt = new Date(snapshot.createdTime).getTime() + retentionDays * DAY_MS;
  const remaining = expiresAt - Date.now();
  if (remaining <= 0) return "Expired";
  const days = Math.floor(remaining / DAY_MS);
  if (days >= 1) return `In ${days} ${days === 1 ? "day" : "days"}`;
  return `In ${Math.max(1, Math.round(remaining / (60 * 60 * 1000)))} hr.`;
};

type BackupsTabProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  context: InstanceContext;
  region: string;
};

/**
 * Backups of an instance through the customer snapshot API: hourly automated snapshots that
 * expire, manual snapshots that do not, deletion of manual ones and restore to a new instance.
 */
const BackupsTab: FC<BackupsTabProps> = ({ service, instance, context, region }) => {
  const router = useRouter();
  const snackbar = useSnackbar();
  const queryClient = useQueryClient();
  const { offering, subscription, resourceKey } = context;
  const permission = useInstancePermission(subscription, "Update");
  const deletePermission = useInstancePermission(subscription, "Delete");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; snapshot: ConsoleSnapshot } | null>(null);
  const [toDelete, setToDelete] = useState<ConsoleSnapshot | null>(null);
  const [toRestore, setToRestore] = useState<ConsoleSnapshot | null>(null);

  const backupStatus = instance.backupStatus as
    | { backupPeriodInHours?: number; backupRetentionInDays?: number }
    | undefined;
  const periodHours = backupStatus?.backupPeriodInHours || service.detail.backups?.periodHours || 1;
  const retentionDays = backupStatus?.backupRetentionInDays || service.detail.backups?.retentionDays || 7;
  const sourceName = getInstanceName(instance, service);

  const snapshotsQuery = useQuery({
    queryKey: ["console-snapshots", instance.id],
    queryFn: () => getConsoleSnapshots(instance.id as string),
    enabled: !!instance.id,
    refetchInterval: (query) => ((query.state.data || []).some((item) => !isSettled(item)) ? POLL_INTERVAL_MS : false),
  });
  const snapshots = snapshotsQuery.data || [];
  const refetchSnapshots = () => queryClient.invalidateQueries({ queryKey: ["console-snapshots", instance.id] });

  const createMutation = $api.useMutation("post", "/2022-09-01-00/resource-instance/snapshot", {
    onSuccess: () => {
      snackbar.showSuccess("Creating a manual backup. It takes about 20 seconds.");
      refetchSnapshots();
    },
  });

  const deleteMutation = $api.useMutation("delete", "/2022-09-01-00/resource-instance/snapshot/{id}", {
    onSuccess: () => {
      snackbar.showSuccess("Deleting the backup");
      setToDelete(null);
      refetchSnapshots();
    },
  });

  const restoreMutation = $api.useMutation("post", "/2022-09-01-00/resource-instance/snapshot/{snapshotId}/restore");
  const renameMutation = $api.useMutation(
    "patch",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}"
  );

  const restoreForm = useFormik({
    initialValues: { name: `${sourceName}-restore`.slice(0, 63) },
    enableReinitialize: true,
    validationSchema: yup.object({
      name: yup
        .string()
        .trim()
        .required("Name is required")
        .max(63, "Name must be at most 63 characters")
        .matches(NAME_PATTERN, "Use lowercase letters, digits and hyphens; start with a letter"),
    }),
    onSubmit: async (values) => {
      if (!toRestore || !subscription) return;
      // A failed restore, for example on disk quota, shows the platform's message through the global error handler
      let result: { instanceId?: string } | undefined;
      try {
        result = await restoreMutation.mutateAsync({
          params: { path: { snapshotId: toRestore.snapshotId }, query: { subscriptionId: subscription.id } },
          body: {},
        });
      } catch {
        // The global error handler already shows the platform's message; the dialog stays open
        return;
      }
      const newInstanceId = result?.instanceId;
      if (newInstanceId && offering && resourceKey) {
        try {
          await renameMutation.mutateAsync({
            params: {
              path: {
                serviceProviderId: offering.serviceProviderId,
                serviceKey: offering.serviceURLKey,
                serviceAPIVersion: offering.serviceAPIVersion,
                serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
                serviceModelKey: offering.serviceModelURLKey,
                productTierKey: offering.productTierURLKey,
                resourceKey,
                id: newInstanceId,
              },
              query: { subscriptionId: subscription.id },
            },
            body: { customTags: [{ key: service.nameTagKey, value: values.name.trim() }] },
          });
        } catch {
          // The restored cluster still exists; it shows its ID until it is named
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["get", "/2022-09-01-00/resource-instance"] });
      snackbar.showSuccess(`Restoring to new ${service.entity.singular} ${values.name.trim()}`);
      setToRestore(null);
      if (newInstanceId) router.push(getConsoleInstanceRoute(region, service.slug, newInstanceId));
    },
  });

  const createDisabledReason = !permission.allowed
    ? permission.reason
    : instance.status !== "RUNNING"
      ? `Backups can be created when the ${service.entity.singular} is running`
      : "";

  const params = getResultParams(instance);
  const versionKey = Object.keys(service.create.fields).find((key) => /image$/i.test(key));
  const formatParam = (key: string) => {
    const value = params[key];
    if (value === undefined || value === null || value === "") return "-";
    const override = service.create.fields[key];
    const label = override?.optionLabels?.[String(value)] || String(value);
    return override?.unit ? `${label} ${override.unit}` : label;
  };

  return (
    <Box sx={{ maxWidth: 1040 }} data-testid="console-backups-tab">
      <Box sx={{ padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg, mb: "20px" }}>
        <Text size="small" weight="regular" color={consoleColors.infoText}>
          Automated backups run every {periodHours === 1 ? "hour" : `${periodHours} hours`} and are kept for{" "}
          {retentionDays} days. Manual backups are kept until you delete them.{" "}
          {service.detail.backups?.storageDescription} Deleting the {service.entity.singular} deletes its backups,
          including manual ones.
        </Text>
      </Box>

      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: "4px" }}>
        <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
          Backups{snapshots.length ? ` ${snapshots.length}` : ""}
        </Text>
        <ConsoleButton
          onClick={() =>
            subscription &&
            instance.id &&
            createMutation.mutate({
              params: { query: { subscriptionId: subscription.id } },
              body: { instanceId: instance.id },
            })
          }
          disabled={!!createDisabledReason || createMutation.isPending}
          disabledMessage={createDisabledReason}
          isLoading={createMutation.isPending}
          data-testid="console-backup-create"
        >
          Create backup
        </ConsoleButton>
      </Stack>

      <SimpleTable<ConsoleSnapshot>
        ariaLabel="Backups"
        rows={snapshots.slice(0, visibleCount)}
        getRowKey={(snapshot) => snapshot.snapshotId}
        emptyText={
          snapshotsQuery.isPending
            ? "Loading backups"
            : snapshotsQuery.isError
              ? "Backups could not be loaded. Refresh the page to try again."
              : `No backups yet. The first automated backup runs within ${periodHours === 1 ? "an hour" : `${periodHours} hours`}.`
        }
        columns={[
          {
            header: "Created",
            width: "minmax(0, 1.3fr)",
            render: (snapshot) => (
              <Tooltip title={formatDateTime(snapshot.createdTime)}>
                <Box component="span">
                  <CellValue>{formatRelativeTime(snapshot.createdTime)}</CellValue>
                  <Box sx={{ display: "block" }}>
                    <CellValue secondary mono>
                      {snapshot.snapshotId}
                    </CellValue>
                  </Box>
                </Box>
              </Tooltip>
            ),
          },
          {
            header: "Type",
            width: "110px",
            render: (snapshot) => <CellValue>{isManual(snapshot) ? "Manual" : "Automated"}</CellValue>,
          },
          {
            header: "Status",
            width: "150px",
            render: (snapshot) => {
              const { label, tone } = getStatus(snapshot);
              return (
                <Box
                  component="span"
                  sx={{ px: "6px", py: "1px", borderRadius: "4px", bgcolor: STATUS_TONE_COLORS[tone].bg }}
                >
                  <Text component="span" size="small" weight="regular" color={STATUS_TONE_COLORS[tone].text}>
                    {label}
                  </Text>
                </Box>
              );
            },
          },
          {
            header: "Size",
            width: "90px",
            render: (snapshot) => <CellValue secondary>{formatSize(snapshot.sizeBytes)}</CellValue>,
          },
          {
            header: "Expires",
            width: "100px",
            render: (snapshot) => <CellValue secondary>{formatExpiry(snapshot, retentionDays)}</CellValue>,
          },
          {
            header: "",
            width: "48px",
            render: (snapshot) => (
              <IconButton
                size="small"
                aria-label={`Actions for backup ${snapshot.snapshotId}`}
                onClick={(event) => setMenu({ anchor: event.currentTarget, snapshot })}
              >
                <DotsVerticalIcon color={consoleColors.textSecondary} />
              </IconButton>
            ),
          },
        ]}
      />
      {snapshots.length > visibleCount && (
        <ConsoleButton
          tone="secondary"
          onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
          sx={{ mt: "12px" }}
        >
          Show {Math.min(PAGE_SIZE, snapshots.length - visibleCount)} more
        </ConsoleButton>
      )}

      <Menu
        anchorEl={menu?.anchor}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {!!menu && (
          <Tooltip
            title={
              !permission.allowed
                ? permission.reason
                : !isRestorable(menu.snapshot)
                  ? "The backup is not complete yet"
                  : ""
            }
            placement="left"
          >
            <span>
              <MenuItem
                disabled={!permission.allowed || !isRestorable(menu.snapshot)}
                onClick={() => {
                  setToRestore(menu.snapshot);
                  setMenu(null);
                }}
              >
                Restore to new {service.entity.singular}
              </MenuItem>
            </span>
          </Tooltip>
        )}
        {!!menu && (
          <Tooltip
            title={
              !isManual(menu.snapshot)
                ? `Automated backups expire after ${retentionDays} days and cannot be deleted`
                : !deletePermission.allowed
                  ? deletePermission.reason
                  : menu.snapshot.status.toUpperCase() === "DELETING"
                    ? "This backup is already being deleted"
                    : ""
            }
            placement="left"
          >
            <span>
              <MenuItem
                disabled={
                  !isManual(menu.snapshot) ||
                  !deletePermission.allowed ||
                  menu.snapshot.status.toUpperCase() === "DELETING"
                }
                onClick={() => {
                  setToDelete(menu.snapshot);
                  setMenu(null);
                }}
                sx={{ color: consoleColors.dangerText }}
              >
                Delete
              </MenuItem>
            </span>
          </Tooltip>
        )}
      </Menu>

      <TextConfirmationDialog
        open={!!toDelete}
        handleClose={() => setToDelete(null)}
        title="Delete backup"
        subtitle="This deletes the manual backup and its base backup in object storage. You cannot restore from it afterwards."
        confirmationText={toDelete?.snapshotId || ""}
        buttonLabel="Delete backup"
        buttonColor={consoleColors.dangerSolid}
        isLoading={deleteMutation.isPending}
        onConfirm={async () => {
          if (!toDelete || !subscription) return;
          await deleteMutation.mutateAsync({
            params: { path: { id: toDelete.snapshotId }, query: { subscriptionId: subscription.id } },
          });
        }}
      />

      <InformationDialogTopCenter open={!!toRestore} handleClose={() => setToRestore(null)} maxWidth="560px">
        <Box
          component="form"
          onSubmit={restoreForm.handleSubmit}
          noValidate
          aria-label={`Restore to new ${service.entity.singular}`}
        >
          <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
            Restore to new {service.entity.singular}
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "16px" }}>
            The new {service.entity.singular} starts from the backup taken {formatDateTime(toRestore?.createdTime)} with
            the same configuration as {sourceName}.
          </Text>

          <ConsoleFieldLabel htmlFor="console-restore-name" required>
            Name
          </ConsoleFieldLabel>
          <TextField
            id="console-restore-name"
            name="name"
            fullWidth
            value={restoreForm.values.name}
            onChange={restoreForm.handleChange}
            onBlur={restoreForm.handleBlur}
            error={!!(restoreForm.touched.name && restoreForm.errors.name)}
            sx={consoleInputSx}
          />
          <ConsoleFieldHelp error={restoreForm.touched.name ? restoreForm.errors.name : undefined} />

          <Box sx={{ mt: "16px" }}>
            <PropertyList
              rows={[
                { label: "Source", value: `${sourceName} (${instance.id})` },
                { label: "Region", value: instance.region || "-" },
                ...(versionKey
                  ? [{ label: service.create.fields[versionKey]?.label || "Version", value: formatParam(versionKey) }]
                  : []),
                ...["karpenterNodePool", "memberCount", "storageGiB"]
                  .filter((key) => key in params)
                  .map((key) => ({ label: service.create.fields[key]?.label || key, value: formatParam(key) })),
              ]}
            />
          </Box>

          <Box
            sx={{ padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.warningBg, mt: "-16px" }}
          >
            <Text size="small" weight="regular" color={consoleColors.warningText}>
              Keep {sourceName} until the restore finishes. The new {service.entity.singular} reads this backup from the
              source&apos;s storage, and deleting the source deletes its backups. The restore also needs free disk quota
              in {instance.region}.
            </Text>
          </Box>

          <Stack direction="row" justifyContent="flex-end" gap="8px" sx={{ mt: "20px" }}>
            <ConsoleButton tone="secondary" onClick={() => setToRestore(null)}>
              Cancel
            </ConsoleButton>
            <ConsoleButton
              type="submit"
              disabled={restoreMutation.isPending || renameMutation.isPending}
              isLoading={restoreMutation.isPending || renameMutation.isPending}
              data-testid="console-restore-submit"
            >
              Restore
            </ConsoleButton>
          </Stack>
        </Box>
      </InformationDialogTopCenter>
    </Box>
  );
};

export default BackupsTab;
