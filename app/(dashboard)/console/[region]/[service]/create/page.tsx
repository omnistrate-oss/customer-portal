"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Box, Collapse, Stack } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useQueryClient } from "@tanstack/react-query";
import { useFormik } from "formik";
import * as yup from "yup";

import { $api } from "src/api/query";
import ChevronDownIcon from "src/components/Icons/ChevronDown/ChevronDownIcon";
import useServiceOfferingResourceSchema from "src/hooks/useServiceOfferingResourceSchema";
import useSnackbar from "src/hooks/useSnackbar";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { consoleColors, consoleShape } from "src/themeConfig";
import { getConsoleInstanceRoute, getConsoleServiceRoute, getSubscriptionsRoute } from "src/utils/routes";
import Button from "components/Button/Button";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import { Text } from "components/Typography/Typography";

import ConsoleRouteState from "../../../components/ConsoleRouteState";
import ConsoleCheckboxGroupField from "../../../components/create/ConsoleCheckboxGroupField";
import ConsoleParamField, { ConsoleFieldHelp, ConsoleFieldLabel } from "../../../components/create/ConsoleParamField";
import {
  confirmKey,
  getCheckboxGroupItems,
  getFieldDescriptors,
  getInitialParamValue,
  getParamsValidationSchema,
  groupFields,
  toRequestParams,
} from "../../../components/create/formModel";
import { consoleInputSx, consoleSelectSx } from "../../../components/ui/consoleInputStyles";
import { ConsoleButton, ConsolePageHeader, ConsoleSectionTitle, primaryTint } from "../../../components/ui/ConsoleUI";
import useConsoleService, { useInstancePermission } from "../../../hooks/useConsoleService";
import { CONSOLE_CLOUD_PROVIDER, generateInstanceName, REGION_METADATA } from "../../../utils";

type CreateFormValues = {
  name: string;
  requestParams: Record<string, string>;
};

const NAME_PATTERN = /^[a-z]([a-z0-9-]*[a-z0-9])?$/;

const ConsoleCreatePage = ({ params }: { params: Promise<{ region: string; service: string }> }) => {
  const { service: serviceSlug } = use(params);
  const theme = useTheme();
  const router = useRouter();
  const snackbar = useSnackbar();
  const queryClient = useQueryClient();
  const { service, region, isKnownRegion, regionOfferings, isPending } = useConsoleService(serviceSlug);
  const { subscriptions } = useGlobalData();

  const [selectedPlanId, setSelectedPlanId] = useState("");
  // Query parameters named after create parameters prefill the form, for example a point-in-time
  // recovery started from another instance's Backups tab (omnistrate/nebius-poc#15)
  const searchParams = useSearchParams();
  const prefill = useMemo(() => Object.fromEntries(searchParams?.entries() || []), [searchParams]);
  const [isAdditionalOpen, setIsAdditionalOpen] = useState(Object.keys(prefill).length > 0);
  const [defaultName] = useState(() => generateInstanceName(service?.namePrefix || "instance"));

  const offering = regionOfferings.find((item) => item.productTierID === selectedPlanId) || regionOfferings[0];
  const resource =
    (service?.resourceKey &&
      offering?.resourceParameters.find((item) => item.urlKey.toLowerCase() === service.resourceKey?.toLowerCase())) ||
    offering?.resourceParameters.find((item) => !item.isDeprecated) ||
    offering?.resourceParameters[0];
  const subscription = subscriptions.find(
    (item) => item.serviceId === offering?.serviceId && item.productTierId === offering?.productTierID
  );
  const createPermission = useInstancePermission(subscription, "Create");

  const schemaQuery = useServiceOfferingResourceSchema({
    serviceId: offering?.serviceId || "",
    resourceId: resource?.resourceId || "",
  });

  const fields = useMemo(
    () => (service ? getFieldDescriptors(schemaQuery.data?.CREATE?.inputParameters || [], service) : []),
    [schemaQuery.data, service]
  );
  const groups = useMemo(() => (service ? groupFields(fields, service.create.sections) : []), [fields, service]);
  const checkboxGroups = useMemo(
    () =>
      (service?.create.checkboxGroups || [])
        .map((group) => ({
          group,
          items: getCheckboxGroupItems(schemaQuery.data?.CREATE?.inputParameters || [], group),
        }))
        .filter(({ items }) => items.length),
    [schemaQuery.data, service]
  );

  const initialValues = useMemo<CreateFormValues>(
    () => ({
      name: defaultName,
      requestParams: Object.fromEntries(
        fields
          .flatMap((field) => {
            const entries: [string, string][] = [[field.key, prefill[field.key] ?? getInitialParamValue(field)]];
            if (field.confirm) entries.push([confirmKey(field.key), ""]);
            return entries;
          })
          .concat(
            checkboxGroups.flatMap(({ items }) =>
              items.map((item): [string, string] => [item.key, prefill[item.key] ?? item.defaultValue])
            )
          )
      ),
    }),
    [fields, defaultName, checkboxGroups, prefill]
  );

  const validationSchema = useMemo(
    () =>
      yup.object({
        name: yup
          .string()
          .trim()
          .required("Name is required")
          .max(63, "Name must be at most 63 characters")
          .matches(NAME_PATTERN, "Use lowercase letters, digits and hyphens; start with a letter"),
        requestParams: getParamsValidationSchema(fields),
      }),
    [fields]
  );

  const createMutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}",
    {
      onSuccess: async (response, variables) => {
        await queryClient.invalidateQueries({ queryKey: ["get", "/2022-09-01-00/resource-instance"] });
        const createdName = variables.body?.customTags?.[0]?.value || response?.id;
        snackbar.showSuccess(`Creating ${service?.entity.singular} ${createdName}`);
        if (service && response?.id) {
          router.push(getConsoleInstanceRoute(region, service.slug, response.id));
        }
      },
    }
  );

  const formik = useFormik<CreateFormValues>({
    initialValues,
    enableReinitialize: true,
    validationSchema,
    onSubmit: (values) => {
      if (!service || !offering || !resource || !subscription) return;
      createMutation.mutate({
        params: {
          path: {
            serviceProviderId: offering.serviceProviderId,
            serviceKey: offering.serviceURLKey,
            serviceAPIVersion: offering.serviceAPIVersion,
            serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
            serviceModelKey: offering.serviceModelURLKey,
            productTierKey: offering.productTierURLKey,
            resourceKey: resource.urlKey,
          },
          query: { subscriptionId: subscription.id },
        },
        body: {
          cloud_provider: CONSOLE_CLOUD_PROVIDER,
          region,
          requestParams: {
            ...toRequestParams(fields, values.requestParams),
            ...Object.fromEntries(
              checkboxGroups.flatMap(({ items }) => items.map((item) => [item.key, values.requestParams[item.key]]))
            ),
          },
          customTags: [{ key: service.nameTagKey, value: values.name.trim() }],
        },
      });
    },
  });

  if (!service || isPending || !isKnownRegion) {
    return <ConsoleRouteState service={service} isPending={isPending} />;
  }

  const listRoute = getConsoleServiceRoute(region, service.slug);
  const createDisabledReason = !regionOfferings.length
    ? `${service.navLabel} is not available in ${region}`
    : !subscription
      ? "Subscribe to a plan before you create an instance"
      : !createPermission.allowed
        ? createPermission.reason
        : "";

  const paramErrors = (formik.errors.requestParams || {}) as Record<string, string>;
  const paramTouched = (formik.touched.requestParams || {}) as Record<string, boolean>;
  const showError = (key: string) => (paramTouched[key] || formik.submitCount > 0 ? paramErrors[key] : undefined);

  const checkboxSections = checkboxGroups.map(({ group, items }) => (
    <Box key={group.id} sx={{ mb: "24px" }}>
      <ConsoleSectionTitle mt="16px">{group.title}</ConsoleSectionTitle>
      {!!group.description && (
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "-8px", mb: "12px" }}>
          {group.description}
        </Text>
      )}
      <ConsoleCheckboxGroupField
        group={group}
        items={items}
        values={formik.values.requestParams}
        onToggle={(item, checked) =>
          formik.setFieldValue(`requestParams.${item.key}`, checked ? group.checkedValue : group.uncheckedValue)
        }
      />
    </Box>
  ));

  const isVisible = (field: (typeof fields)[number]) =>
    !field.visibleWhen || field.visibleWhen(formik.values.requestParams);

  const summaryRows: { label: string; value: string }[] = [
    { label: "Region", value: `${REGION_METADATA[region]?.flag || ""} ${region}`.trim() },
    { label: "Plan", value: offering?.productTierName || "-" },
    ...fields
      .filter(isVisible)
      .filter((field) => ["select", "segmented", "cards"].includes(field.widget) || field.unit)
      .map((field) => {
        const raw = formik.values.requestParams[field.key] || "";
        const display = field.optionLabels[raw] || raw;
        return { label: field.label, value: display ? `${display}${field.unit ? ` ${field.unit}` : ""}` : "-" };
      }),
    ...checkboxGroups.map(({ group, items }) => ({
      label: group.title,
      value:
        items
          .filter((item) => formik.values.requestParams[item.key] === group.checkedValue)
          .map((item) => item.name)
          .join(", ") || "None",
    })),
  ];

  return (
    <Box sx={{ padding: { xs: "16px 16px 48px", md: "20px 24px 64px" } }}>
      <Box
        sx={{
          maxWidth: 1060,
          margin: "0 auto",
          display: "grid",
          // Below md the summary moves under the form
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 530px) minmax(280px, 360px)" },
          justifyContent: "space-between",
          columnGap: "64px",
        }}
      >
        <Box component="form" onSubmit={formik.handleSubmit} noValidate aria-label={service.createTitle}>
          <ConsolePageHeader
            title={service.createTitle}
            breadcrumbs={[{ label: service.navLabel, href: listRoute }, { label: `Create ${service.entity.singular}` }]}
          />

          {!subscription && !!offering && (
            <Box
              sx={{
                mb: "24px",
                padding: "12px 16px",
                borderRadius: consoleShape.radius,
                backgroundColor: consoleColors.warningBg,
              }}
            >
              <Text size="small" weight="regular" color={consoleColors.warningText}>
                You need a subscription to {offering.productTierName} before you can create a {service.entity.singular}.{" "}
                <Link href={getSubscriptionsRoute({})} style={{ textDecoration: "underline" }}>
                  Open subscriptions
                </Link>
              </Text>
            </Box>
          )}

          <Box sx={{ mb: "24px" }}>
            <ConsoleFieldLabel htmlFor="console-field-name" required>
              Name
            </ConsoleFieldLabel>
            <TextField
              id="console-field-name"
              name="name"
              value={formik.values.name}
              onChange={formik.handleChange}
              onBlur={formik.handleBlur}
              error={!!(formik.touched.name && formik.errors.name)}
              fullWidth
              sx={consoleInputSx}
            />
            <ConsoleFieldHelp error={formik.touched.name ? formik.errors.name : undefined} />
          </Box>

          {regionOfferings.length > 1 && (
            <Box sx={{ mb: "24px" }}>
              <ConsoleFieldLabel htmlFor="console-field-plan" id="console-field-plan-label">
                Plan
              </ConsoleFieldLabel>
              <Select
                id="console-field-plan"
                value={offering?.productTierID || ""}
                onChange={(event) => setSelectedPlanId(String(event.target.value))}
                inputProps={{ "aria-labelledby": "console-field-plan-label" }}
                sx={consoleSelectSx}
              >
                {regionOfferings.map((item) => (
                  <MenuItem key={item.productTierID} value={item.productTierID}>
                    {item.productTierName}
                  </MenuItem>
                ))}
              </Select>
            </Box>
          )}

          {schemaQuery.isPending && !!offering ? (
            <LoadingSpinner />
          ) : (
            groups.map((group, index) => {
              const content = group.fields
                .filter(isVisible)
                .map((field) => (
                  <ConsoleParamField
                    key={field.key}
                    field={field}
                    value={formik.values.requestParams[field.key] ?? ""}
                    confirmValue={formik.values.requestParams[confirmKey(field.key)] ?? ""}
                    error={showError(field.key)}
                    confirmError={showError(confirmKey(field.key))}
                    onChange={(value) => formik.setFieldValue(`requestParams.${field.key}`, value)}
                    onConfirmChange={(value) => formik.setFieldValue(`requestParams.${confirmKey(field.key)}`, value)}
                    onBlur={() => formik.setFieldTouched(`requestParams.${field.key}`, true)}
                  />
                ));

              if (group.collapsible) {
                return (
                  <Box key={group.title || index} sx={{ mt: "8px" }}>
                    {checkboxSections}
                    <Button
                      variant="text"
                      onClick={() => setIsAdditionalOpen((open) => !open)}
                      aria-expanded={isAdditionalOpen}
                      sx={{
                        width: "100%",
                        justifyContent: "space-between",
                        padding: "8px 0",
                        color: consoleColors.textPrimary,
                        "&:hover": { backgroundColor: "transparent" },
                      }}
                    >
                      <Text component="span" size="large" weight="semibold" color={consoleColors.textPrimary}>
                        {group.title}
                      </Text>
                      <Box sx={{ display: "flex", transform: isAdditionalOpen ? "rotate(180deg)" : "none" }}>
                        <ChevronDownIcon />
                      </Box>
                    </Button>
                    <Collapse in={isAdditionalOpen}>
                      <Box sx={{ pt: "16px" }}>{content}</Box>
                    </Collapse>
                  </Box>
                );
              }

              return (
                <Box key={group.title || index}>
                  {!!group.title && (
                    <ConsoleSectionTitle mt={index === 0 ? "8px" : "16px"}>{group.title}</ConsoleSectionTitle>
                  )}
                  {content}
                </Box>
              );
            })
          )}

          {!groups.some((group) => group.collapsible) && checkboxSections}

          {!!schemaQuery.isError && (
            <ConsoleFieldHelp error="The configuration options could not be loaded. Refresh the page to try again." />
          )}

          <Stack direction="row" gap="8px" sx={{ mt: "32px", flexWrap: "wrap" }}>
            <ConsoleButton
              type="submit"
              disabled={!!createDisabledReason || createMutation.isPending || !fields.length}
              disabledMessage={createDisabledReason}
              isLoading={createMutation.isPending}
              data-testid="console-create-submit"
            >
              Create {service.entity.singular}
            </ConsoleButton>
            <ConsoleButton tone="secondary" onClick={() => router.push(listRoute)}>
              Cancel
            </ConsoleButton>
          </Stack>
        </Box>

        <Box component="aside" sx={{ pt: { xs: "32px", md: "56px" } }}>
          <Box sx={{ position: { xs: "static", md: "sticky" }, top: 24 }}>
            <Box
              sx={{
                display: { xs: "none", md: "flex" },
                width: 120,
                height: 120,
                borderRadius: consoleShape.radius,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: primaryTint(theme.palette.primary.main, 0.07),
                color: "primary.main",
                mb: "28px",
              }}
            >
              <service.icon width={56} height={56} />
            </Box>
            <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
              {service.title} {service.entity.plural}
            </Text>
            <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "12px" }}>
              {service.description}
            </Text>

            <Box sx={{ mt: "28px", border: `1px solid ${consoleColors.line}`, borderRadius: consoleShape.radius }}>
              <Box sx={{ padding: "12px 16px", borderBottom: `1px solid ${consoleColors.line}` }}>
                <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
                  Summary
                </Text>
              </Box>
              <Box sx={{ padding: "8px 16px 12px" }} data-testid="console-create-summary">
                {summaryRows.map((row) => (
                  <Stack key={row.label} direction="row" justifyContent="space-between" gap="12px" sx={{ py: "6px" }}>
                    <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                      {row.label}
                    </Text>
                    <Text size="small" weight="regular" color={consoleColors.textPrimary} sx={{ textAlign: "right" }}>
                      {row.value}
                    </Text>
                  </Stack>
                ))}
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default ConsoleCreatePage;
