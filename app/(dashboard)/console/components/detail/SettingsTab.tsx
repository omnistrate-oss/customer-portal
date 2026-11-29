"use client";

import { FC, useMemo } from "react";
import { Box, Stack } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { useFormik } from "formik";
import * as yup from "yup";

import { $api } from "src/api/query";
import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { InputParameter } from "src/types/serviceOffering";
import { Text } from "components/Typography/Typography";

import { InstanceContext } from "../../hooks/useConsoleService";
import { ConsoleServiceDefinition } from "../../registry/types";
import { getInstanceName, getResultParams } from "../../utils";
import ConsoleParamField from "../create/ConsoleParamField";
import {
  getFieldDescriptors,
  getInitialParamValue,
  getParamsValidationSchema,
  toRequestParams,
} from "../create/formModel";
import { ConsoleButton } from "../ui/ConsoleUI";

type SettingsTabProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  context: InstanceContext;
  updateParameters: InputParameter[];
  updateDisabledReason: string;
  deleteDisabledReason: string;
  onDelete: () => void;
  onUpdated: () => void;
};

type SettingsValues = { requestParams: Record<string, string> };

/**
 * Settings tab: the offering's modifiable parameters (the UPDATE API) prefilled from the
 * instance, and the delete action, as on the Nebius console's settings tab.
 */
const SettingsTab: FC<SettingsTabProps> = ({
  service,
  instance,
  context,
  updateParameters,
  updateDisabledReason,
  deleteDisabledReason,
  onDelete,
  onUpdated,
}) => {
  const snackbar = useSnackbar();
  const queryClient = useQueryClient();
  const { offering, subscription, resourceKey } = context;
  const resultParams = getResultParams(instance);

  const fields = useMemo(
    () =>
      getFieldDescriptors(updateParameters, service).map((field) => {
        const current = Number(resultParams[field.key]);
        const keepsCurrentAsMinimum = service.create.fields[field.key]?.onlyIncrease && !Number.isNaN(current);
        return {
          ...field,
          confirm: false,
          min: keepsCurrentAsMinimum ? Math.max(field.min ?? current, current) : field.min,
        };
      }),
    [updateParameters, service, resultParams]
  );

  const initialValues = useMemo<SettingsValues>(
    () => ({
      requestParams: Object.fromEntries(
        fields.map((field) => {
          const current = resultParams[field.key];
          return [field.key, current === undefined || current === null ? getInitialParamValue(field) : String(current)];
        })
      ),
    }),
    [fields, resultParams]
  );

  const validationSchema = useMemo(() => yup.object({ requestParams: getParamsValidationSchema(fields) }), [fields]);

  const updateMutation = $api.useMutation(
    "patch",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}",
    {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["get", "/2022-09-01-00/resource-instance"] });
        snackbar.showSuccess(`Updating ${service.entity.singular} ${getInstanceName(instance, service)}`);
        onUpdated();
      },
    }
  );

  const formik = useFormik<SettingsValues>({
    initialValues,
    enableReinitialize: true,
    validationSchema,
    onSubmit: (values) => {
      if (!offering || !subscription || !resourceKey || !instance.id) return;
      const changedKeys = fields
        .filter((field) => values.requestParams[field.key] !== initialValues.requestParams[field.key])
        .map((field) => field.key);
      if (!changedKeys.length) {
        snackbar.showInfo("Change at least one setting before you save");
        return;
      }
      updateMutation.mutate({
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
        body: { requestParams: toRequestParams(fields, values.requestParams, changedKeys) },
      });
    },
  });

  const errors = (formik.errors.requestParams || {}) as Record<string, string>;
  const isBusy = instance.status !== "RUNNING";
  const formDisabledReason =
    updateDisabledReason || (isBusy ? `Settings can be changed when the ${service.entity.singular} is running` : "");

  return (
    <Box sx={{ maxWidth: 530 }} data-testid="console-settings-tab">
      <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label="Settings">
        <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "16px" }}>
          Parameters
        </Text>
        {fields.length ? (
          fields.map((field) => (
            <ConsoleParamField
              key={field.key}
              field={field}
              value={formik.values.requestParams[field.key] ?? ""}
              error={errors[field.key]}
              disabled={!!formDisabledReason || updateMutation.isPending}
              onChange={(value) => formik.setFieldValue(`requestParams.${field.key}`, value)}
              onBlur={() => formik.setFieldTouched(`requestParams.${field.key}`, true)}
            />
          ))
        ) : (
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "24px" }}>
            This plan has no parameters that can be changed after creation.
          </Text>
        )}
        {!!fields.length && (
          <Stack direction="row" gap="8px">
            <ConsoleButton
              type="submit"
              disabled={!!formDisabledReason || updateMutation.isPending || !formik.dirty}
              disabledMessage={formDisabledReason}
              isLoading={updateMutation.isPending}
              data-testid="console-settings-save"
            >
              Save changes
            </ConsoleButton>
            <ConsoleButton tone="secondary" disabled={!formik.dirty} onClick={() => formik.resetForm()}>
              Discard
            </ConsoleButton>
          </Stack>
        )}
      </Box>

      <Box sx={{ mt: "48px", pt: "24px", borderTop: `1px solid ${consoleColors.line}` }}>
        <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
          Delete {service.entity.singular}
        </Text>
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px", mb: "16px" }}>
          Deleting the {service.entity.singular} removes its hosts and data. You cannot undo this action.
        </Text>
        <ConsoleButton
          tone="danger"
          onClick={onDelete}
          disabled={!!deleteDisabledReason}
          disabledMessage={deleteDisabledReason}
          data-testid="console-delete-button"
        >
          Delete {service.entity.singular}
        </ConsoleButton>
      </Box>
    </Box>
  );
};

export default SettingsTab;
