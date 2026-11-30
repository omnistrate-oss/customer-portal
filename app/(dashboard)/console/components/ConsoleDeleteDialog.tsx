"use client";

import { FC } from "react";

import { $api } from "src/api/query";
import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import TextConfirmationDialog from "components/TextConfirmationDialog/TextConfirmationDialog";

import { useInstanceContext } from "../hooks/useConsoleService";
import { ConsoleServiceDefinition } from "../registry/types";
import { getInstanceName } from "../utils";

type ConsoleDeleteDialogProps = {
  service: ConsoleServiceDefinition;
  instance?: ResourceInstance;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
};

/** Type-to-confirm delete, as in the Nebius console: the user types the instance name. */
const ConsoleDeleteDialog: FC<ConsoleDeleteDialogProps> = ({ service, instance, open, onClose, onDeleted }) => {
  const snackbar = useSnackbar();
  const { offering, subscription, resourceKey } = useInstanceContext(instance);
  const name = getInstanceName(instance, service);

  const deleteMutation = $api.useMutation(
    "delete",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}",
    {
      onSuccess: () => {
        snackbar.showSuccess(`Deleting ${service.entity.singular} ${name}`);
        onClose();
        onDeleted();
      },
    }
  );

  return (
    <TextConfirmationDialog
      open={open}
      handleClose={onClose}
      title={`Delete ${service.entity.singular}`}
      subtitle={
        service.detail.backups
          ? `This permanently deletes ${name}, its data and every backup of it, including manual backups. You cannot restore it afterwards.`
          : `This permanently deletes ${name} and its data.`
      }
      confirmationText={name}
      buttonLabel={`Delete ${service.entity.singular}`}
      buttonColor={consoleColors.dangerSolid}
      isLoading={deleteMutation.isPending}
      onConfirm={async () => {
        if (!instance?.id || !offering || !subscription || !resourceKey) {
          snackbar.showError(`Unable to delete this ${service.entity.singular}. Please try again later.`);
          return;
        }
        await deleteMutation.mutateAsync({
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
            },
            query: { subscriptionId: subscription.id },
          },
        });
      }}
    />
  );
};

export default ConsoleDeleteDialog;
