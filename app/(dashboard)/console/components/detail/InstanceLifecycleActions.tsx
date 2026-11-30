"use client";

import { FC, useState } from "react";

import { $api } from "src/api/query";
import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import ConfirmationDialog from "components/Dialog/ConfirmationDialog";
import StopCircleIcon from "components/Icons/Stop/StopCircleIcon";
import { Text } from "components/Typography/Typography";

import { InstanceContext, useInstancePermission } from "../../hooks/useConsoleService";
import { ConsoleServiceDefinition } from "../../registry/types";
import { getInstanceName } from "../../utils";
import { ConsoleButton } from "../ui/ConsoleUI";

type InstanceLifecycleActionsProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  context: InstanceContext;
  onChanged: () => void;
};

const STOPPABLE = ["RUNNING", "FAILED"];

/**
 * Stop and Start buttons for the instance header. They appear only when the instance's
 * supported operations list STOP or START, so services without those system workflows
 * show neither button.
 */
const InstanceLifecycleActions: FC<InstanceLifecycleActionsProps> = ({ service, instance, context, onChanged }) => {
  const snackbar = useSnackbar();
  const [isStopDialogOpen, setIsStopDialogOpen] = useState(false);
  const { offering, subscription, resourceKey } = context;
  const permission = useInstancePermission(subscription, "Update");
  // Unlike the default layout, the console shows the actions only when the instance lists them
  const operations = (instance.supportedOperations as { verb?: string }[] | undefined) || [];
  const supportsStop = operations.some((operation) => operation.verb?.toUpperCase() === "STOP");
  const supportsStart = operations.some((operation) => operation.verb?.toUpperCase() === "START");
  const name = getInstanceName(instance, service);
  const status = instance.status || "";

  const path =
    offering && resourceKey && instance.id
      ? {
          serviceProviderId: offering.serviceProviderId,
          serviceKey: offering.serviceURLKey,
          serviceAPIVersion: offering.serviceAPIVersion,
          serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
          serviceModelKey: offering.serviceModelURLKey,
          productTierKey: offering.productTierURLKey,
          resourceKey,
          id: instance.id,
        }
      : undefined;

  const stopMutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}/stop",
    {
      onSuccess: () => {
        snackbar.showSuccess(`Stopping ${service.entity.singular} ${name}`);
        setIsStopDialogOpen(false);
        onChanged();
      },
    }
  );

  const startMutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}/start",
    {
      onSuccess: () => {
        snackbar.showSuccess(`Starting ${service.entity.singular} ${name}`);
        onChanged();
      },
    }
  );

  const showStart = supportsStart && status === "STOPPED";
  const showStop = supportsStop && !showStart;

  const stopReason = !permission.allowed
    ? permission.reason
    : !STOPPABLE.includes(status)
      ? `The ${service.entity.singular} must be running to stop it`
      : "";
  const startReason = !permission.allowed ? permission.reason : "";

  return (
    <>
      {!!showStop && (
        <ConsoleButton
          tone="secondary"
          onClick={() => setIsStopDialogOpen(true)}
          disabled={!!stopReason || !path}
          disabledMessage={stopReason}
          data-testid="console-stop-button"
        >
          Stop
        </ConsoleButton>
      )}
      {!!showStart && (
        <ConsoleButton
          tone="secondary"
          onClick={() =>
            path && startMutation.mutate({ params: { path, query: { subscriptionId: subscription?.id } } })
          }
          disabled={!!startReason || !path || startMutation.isPending}
          disabledMessage={startReason}
          isLoading={startMutation.isPending}
          data-testid="console-start-button"
        >
          Start
        </ConsoleButton>
      )}
      {!!isStopDialogOpen && (
        <ConfirmationDialog
          open
          onClose={() => setIsStopDialogOpen(false)}
          icon={StopCircleIcon}
          title={`Stop ${service.entity.singular} ${name}?`}
          content={() => (
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              Stopping shuts down every host. Clients cannot connect until you start the {service.entity.singular}{" "}
              again. Your data and settings are kept.
            </Text>
          )}
          confirmButtonLabel="Stop"
          confirmButtonColor={consoleColors.dangerSolid}
          isLoading={stopMutation.isPending}
          onConfirm={async () => {
            if (!path) return false;
            await stopMutation.mutateAsync({ params: { path, query: { subscriptionId: subscription?.id } } });
            return true;
          }}
        />
      )}
    </>
  );
};

export default InstanceLifecycleActions;
