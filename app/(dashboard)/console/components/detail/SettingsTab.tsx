"use client";

import { FC, useMemo, useState } from "react";
import { Box, Stack } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { useFormik } from "formik";
import * as yup from "yup";

import { $api } from "src/api/query";
import useSnackbar from "src/hooks/useSnackbar";
import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { InputParameter } from "src/types/serviceOffering";
import ConfirmationDialog from "components/Dialog/ConfirmationDialog";
import DeleteCircleIcon from "components/Icons/DeleteCircle/DeleteCircleIcon";
import { Text } from "components/Typography/Typography";

import { InstanceContext } from "../../hooks/useConsoleService";
import { includesOpenToAll } from "../../registry/networkAccess";
import { ConsoleCheckboxGroup, ConsoleServiceDefinition } from "../../registry/types";
import { getDeploymentMode, getInstanceName, getResultParams } from "../../utils";
import ConsoleCheckboxGroupField from "../create/ConsoleCheckboxGroupField";
import ConsoleParamField from "../create/ConsoleParamField";
import {
  confirmKey,
  ConsoleCheckboxItem,
  getCheckboxGroupItems,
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
  // Network access is fixed at creation, so settings show it but never offer a change
  const networkAccessParam = service.detail.networkAccessParam;
  const networkAccess = networkAccessParam ? String(resultParams[networkAccessParam] ?? "") : "";

  const fields = useMemo(
    () =>
      getFieldDescriptors(updateParameters, service)
        .filter((field) => field.key !== networkAccessParam)
        .map((field) => {
          const current = String(resultParams[field.key] ?? "");
          if (field.transitions && field.options.length) {
            // Only the values the current one may change to; the current value is always listed
            const fallback =
              field.key === service.detail.deploymentModes?.param ? getDeploymentMode(service, resultParams) : "";
            const from = current || fallback || "";
            const allowed = field.transitions[from] || [from];
            return { ...field, confirm: false, options: field.options.filter((option) => allowed.includes(option)) };
          }
          const onlyIncrease = !!service.create.fields[field.key]?.onlyIncrease;
          if (onlyIncrease && field.widget === "select") {
            // Options are ordered from oldest to newest, so earlier options would be downgrades
            const currentIndex = field.options.indexOf(String(resultParams[field.key] ?? ""));
            return {
              ...field,
              confirm: false,
              options: currentIndex > 0 ? field.options.slice(currentIndex) : field.options,
            };
          }
          const currentNumber = Number(resultParams[field.key]);
          const keepsCurrentAsMinimum = onlyIncrease && !Number.isNaN(currentNumber);
          return {
            ...field,
            confirm: false,
            min: keepsCurrentAsMinimum ? Math.max(field.min ?? currentNumber, currentNumber) : field.min,
          };
        }),
    [updateParameters, service, resultParams, networkAccessParam]
  );
  // Same order as the create form sections; parameters in no section keep the API order
  const sectionOrder = service.create.sections.flatMap((section) => section.params);
  const orderedFields = [...fields].sort((a, b) => {
    const indexA = sectionOrder.indexOf(a.key);
    const indexB = sectionOrder.indexOf(b.key);
    return (indexA === -1 ? sectionOrder.length : indexA) - (indexB === -1 ? sectionOrder.length : indexB);
  });

  const checkboxGroups = useMemo(
    () =>
      (service.create.checkboxGroups || [])
        .map((group) => ({ group, items: getCheckboxGroupItems(updateParameters, group) }))
        .filter(({ items }) => items.length),
    [service, updateParameters]
  );
  const checkboxKeys = checkboxGroups.flatMap(({ items }) => items.map((item) => item.key));
  const [pendingUncheck, setPendingUncheck] = useState<{
    group: ConsoleCheckboxGroup;
    item: ConsoleCheckboxItem;
  } | null>(null);

  const initialValues = useMemo<SettingsValues>(
    () => ({
      requestParams: Object.fromEntries([
        // The instance's other result parameters, such as create-only ones, so that visibleWhen and
        // requiredWhen can depend on them. Only fields and checkbox items are ever sent.
        ...Object.entries(resultParams)
          .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
          .map(([key, value]): [string, string] => [key, String(value)]),
        ...fields.map((field): [string, string] => {
          const current =
            field.key === service.detail.deploymentModes?.param
              ? getDeploymentMode(service, resultParams)
              : resultParams[field.key];
          return [field.key, current === undefined || current === null ? getInitialParamValue(field) : String(current)];
        }),
        ...checkboxGroups.flatMap(({ items }) =>
          items.map((item): [string, string] => [item.key, String(resultParams[item.key] ?? item.defaultValue)])
        ),
        // Saved ranges that already admit every address were confirmed when they were entered
        ...fields
          .filter((field) => field.widget === "sourceRanges")
          .map((field): [string, string] => [
            confirmKey(field.key),
            includesOpenToAll(String(resultParams[field.key] ?? "")) ? "true" : "",
          ]),
      ]),
    }),
    [fields, resultParams, checkboxGroups, service]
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
      const changedKeys = [...fields.map((field) => field.key), ...checkboxKeys].filter(
        (key) => values.requestParams[key] !== initialValues.requestParams[key]
      );
      if (!changedKeys.length) {
        snackbar.showInfo("Change at least one setting before you save");
        return;
      }
      // A change outside the allowed transitions leaves the instance FAILED, so it is never sent
      const blocked = fields.find(
        (field) =>
          field.transitions &&
          changedKeys.includes(field.key) &&
          !(field.transitions[initialValues.requestParams[field.key]] || []).includes(values.requestParams[field.key])
      );
      if (blocked) {
        snackbar.showError(`${blocked.label} cannot change from its current value to the selected one`);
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
        body: {
          requestParams: {
            ...toRequestParams(fields, values.requestParams, changedKeys),
            ...Object.fromEntries(
              checkboxKeys.filter((key) => changedKeys.includes(key)).map((key) => [key, values.requestParams[key]])
            ),
          },
        },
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
        {!!networkAccessParam && (
          <Box sx={{ mb: "24px" }} data-testid="console-settings-network-access">
            <Text size="small" weight="regular" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
              Network access: {networkAccess === "public" ? "Public" : "Private"}
            </Text>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {networkAccess === "public"
                ? "Network access is fixed at creation. You can change the allowed source ranges below; a change takes effect within about two minutes, and the endpoints keep their addresses."
                : "Network access is fixed at creation. The endpoints of this deployment stay private. To connect from outside the deployment's network, create a deployment with public access."}
            </Text>
          </Box>
        )}
        {orderedFields.length ? (
          orderedFields
            .filter((field) => !field.visibleWhen || field.visibleWhen(formik.values.requestParams))
            .map((field) => (
              <ConsoleParamField
                key={field.key}
                field={field}
                value={formik.values.requestParams[field.key] ?? ""}
                confirmValue={formik.values.requestParams[confirmKey(field.key)] ?? ""}
                error={errors[field.key]}
                disabled={!!formDisabledReason || updateMutation.isPending}
                onChange={(value) => formik.setFieldValue(`requestParams.${field.key}`, value)}
                onConfirmChange={(value) => formik.setFieldValue(`requestParams.${confirmKey(field.key)}`, value)}
                onBlur={() => formik.setFieldTouched(`requestParams.${field.key}`, true)}
              />
            ))
        ) : (
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "24px" }}>
            This plan has no parameters that can be changed after creation.
          </Text>
        )}
        {checkboxGroups.map(({ group, items }) => (
          <Box key={group.id} sx={{ mb: "24px" }}>
            <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mt: "8px" }}>
              {group.title}
            </Text>
            {!!group.description && (
              <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "12px" }}>
                {group.description}
              </Text>
            )}
            <ConsoleCheckboxGroupField
              group={group}
              items={items}
              values={formik.values.requestParams}
              disabled={!!formDisabledReason || updateMutation.isPending}
              onToggle={(item, checked) => {
                const wasChecked = initialValues.requestParams[item.key] === group.checkedValue;
                if (!checked && wasChecked && group.uncheckConfirmation) {
                  setPendingUncheck({ group, item });
                  return;
                }
                formik.setFieldValue(`requestParams.${item.key}`, checked ? group.checkedValue : group.uncheckedValue);
              }}
            />
          </Box>
        ))}
        {(!!fields.length || !!checkboxGroups.length) && (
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

      {!!pendingUncheck?.group.uncheckConfirmation && (
        <ConfirmationDialog
          open
          onClose={() => setPendingUncheck(null)}
          icon={DeleteCircleIcon}
          title={pendingUncheck.group.uncheckConfirmation([pendingUncheck.item.name]).title}
          content={() => (
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {pendingUncheck.group.uncheckConfirmation?.([pendingUncheck.item.name]).message}
            </Text>
          )}
          confirmButtonLabel="Drop on save"
          confirmButtonColor={consoleColors.dangerSolid}
          onConfirm={() => {
            formik.setFieldValue(`requestParams.${pendingUncheck.item.key}`, pendingUncheck.group.uncheckedValue);
            setPendingUncheck(null);
            return true;
          }}
        />
      )}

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
