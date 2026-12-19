"use client";

import { FC } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors, consoleShape } from "src/themeConfig";
import { ResourceInstance, ResourceInstanceNode } from "src/types/resourceInstance";
import { InputParameter, OutputParameter } from "src/types/serviceOffering";
import Tooltip from "components/Tooltip/Tooltip";
import { Text } from "components/Typography/Typography";

import { ConsoleServiceDefinition } from "../../registry/types";
import { formatDateTime, getDeploymentMode, getInstanceName, getResultParams, REGION_METADATA } from "../../utils";
import { getCheckboxGroupItems } from "../create/formModel";
import { getWorkflowOperation } from "../extensions/workflowRuns";
import { ConsoleStatusBadge } from "../ui/ConsoleUI";

import { CellValue, PropertyList, PropertyRow, SimpleTable } from "./ConsoleDetailParts";
import DbInstancesSection from "./DbInstancesSection";
import InstanceUsageSection from "./InstanceUsageSection";

type NodeRow = ResourceInstanceNode;

// Result parameters that the page shows elsewhere or that must never be displayed.
// The Nebius tenant is fixed for the deployment and stays hidden.
const HIDDEN_RESULT_KEYS = [
  "cloud_provider",
  "region",
  "nebiusTenantID",
  "nebius_tenant_id",
  "cloud_provider_account_config_id",
];

type OverviewTabProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
  planName?: string;
  outputParameters: OutputParameter[];
  createParameters: InputParameter[];
  subscriptionId?: string;
};

const OverviewTab: FC<OverviewTabProps> = ({
  service,
  instance,
  planName,
  outputParameters,
  createParameters,
  subscriptionId,
}) => {
  const resultParams = getResultParams(instance);
  const modes = service.detail.deploymentModes;
  const mode = getDeploymentMode(service, resultParams);
  const passwordKeys = new Set(
    createParameters.filter((param) => param.type.toLowerCase() === "password").map((param) => param.key)
  );
  const labelFor = (key: string) =>
    service.create.fields[key]?.label ||
    outputParameters.find((param) => param.key === key)?.displayName ||
    createParameters.find((param) => param.key === key)?.displayName ||
    key;
  const formatValue = (key: string, value: unknown) => {
    const override = service.create.fields[key];
    const text = typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
    const apiLabels = (
      createParameters.find((param) => param.key === key) as { labeledOptions?: Record<string, string> } | undefined
    )?.labeledOptions;
    const apiLabel = apiLabels ? Object.entries(apiLabels).find(([, option]) => option === text)?.[0] : undefined;
    const label = override?.optionLabels?.[text] || apiLabel || text;
    return override?.unit ? `${label} ${override.unit}` : label;
  };

  const checkboxGroups = (service.create.checkboxGroups || []).map((group) => ({
    group,
    enabled: getCheckboxGroupItems(createParameters, group).filter(
      (item) => resultParams[item.key] === group.checkedValue
    ),
  }));

  // Fields that the create form hides for this instance's values, such as HA-only settings in single mode
  const visibilityValues = Object.fromEntries(
    Object.entries(resultParams)
      .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
      .map(([key, value]) => [key, String(value)])
  );
  const isVisibleForInstance = (key: string) => {
    const visibleWhen = service.create.fields[key]?.visibleWhen;
    return !visibleWhen || visibleWhen(visibilityValues);
  };

  const orderedKeys = [
    ...service.detail.overviewParams.filter((key) => key in resultParams),
    ...Object.keys(resultParams)
      .filter((key) => !service.detail.overviewParams.includes(key))
      .sort(),
  ]
    .filter((key) => !HIDDEN_RESULT_KEYS.includes(key) && !passwordKeys.has(key) && !/password|secret|token/i.test(key))
    .filter((key) => !service.detail.hiddenOverviewParams?.includes(key) && key !== service.detail.networkAccessParam)
    .filter(isVisibleForInstance)
    .filter((key) => !checkboxGroups.some(({ group }) => group.match(key)))
    // Shown in General, or superseded by the deployment mode
    .filter(
      (key) =>
        key !== modes?.param &&
        key !== modes?.durabilityParam &&
        !(modes && service.create.fields[key]?.hiddenWhenParamPresent)
    )
    // Values the plan failed to render, such as "$tasks.applycluster.resource.status.image"
    .filter((key) => !(typeof resultParams[key] === "string" && (resultParams[key] as string).startsWith("$tasks.")));

  const configurationRows: PropertyRow[] = orderedKeys.map((key) => ({
    label: labelFor(key),
    value: resultParams[key] === undefined || resultParams[key] === "" ? "-" : formatValue(key, resultParams[key]),
  }));

  const region = instance.region || "";
  // The main resource's named endpoints (writer, reader) are what clients connect to. Its own
  // networkingType and the platform's helper resources report PUBLIC even when every client
  // endpoint is private, so they decide only when there are no named endpoints.
  const endpointsArePublic = Object.values(instance.detailedNetworkTopology || {})
    .filter((topology) => topology.main)
    .some((topology) => {
      const named = Object.values(topology.additionalEndpoints || {});
      return named.length
        ? named.some((endpoint) => endpoint.networkingType === "PUBLIC")
        : topology.networkingType === "PUBLIC";
    });
  // A plan with network access states the mode in a result parameter, and the overview follows it.
  // The resource's networkingType and publiclyAccessible say PUBLIC for every instance, and the
  // endpoints' networking type is a static label, so neither decides for such a plan. Instances
  // created before the plan had the parameter were private.
  const networkAccess = service.detail.networkAccessParam ? resultParams[service.detail.networkAccessParam] : undefined;
  const networkAccessLabel = service.detail.networkAccessParam
    ? networkAccess === "public"
      ? "Public"
      : "Private"
    : endpointsArePublic
      ? "Public and private"
      : "Private";
  const generalRows: PropertyRow[] = [
    { label: "Name", value: getInstanceName(instance, service) },
    { label: "ID", value: instance.id || "-", copyText: instance.id },
    { label: "Status", value: <ConsoleStatusBadge status={instance.status} /> },
    { label: "Region", value: `${REGION_METADATA[region]?.flag || ""} ${region}`.trim() || "-" },
    { label: "Plan", value: planName || "-" },
    // The row follows the endpoints or the network access parameter rather than network_type
    { label: "Network access", value: networkAccessLabel },
    ...(modes
      ? [
          { label: "Deployment mode", value: mode ? modes.labels[mode] || mode : "Not reported" },
          ...(modes.durabilityParam && mode && modes.haModes.includes(mode)
            ? [
                {
                  label: "Synchronous durability",
                  value: formatValue(modes.durabilityParam, resultParams[modes.durabilityParam] ?? "required"),
                },
              ]
            : []),
        ]
      : [{ label: "High availability", value: instance.highAvailability ? "Yes" : "No" }]),
    { label: "Created", value: formatDateTime(instance.created_at) },
    { label: "Last modified", value: formatDateTime(instance.last_modified_at) },
  ];

  const nodes: NodeRow[] = Object.values(instance.detailedNetworkTopology || {})
    .filter((topology) => topology.main)
    .flatMap((topology) => topology.nodes || []);

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-overview-tab">
      <PropertyList title="General" rows={generalRows} />
      {!!service.detail.notice && (
        <Box
          sx={{
            mb: "32px",
            padding: "12px 16px",
            borderRadius: consoleShape.radius,
            backgroundColor: consoleColors.infoBg,
          }}
          data-testid="console-overview-notice"
        >
          <Text size="small" weight="semibold" color={consoleColors.infoText}>
            {service.detail.notice.title}
          </Text>
          <Text size="small" weight="regular" color={consoleColors.infoText} sx={{ mt: "4px" }}>
            {service.detail.notice.text}
          </Text>
        </Box>
      )}
      {!!configurationRows.length && <PropertyList title="Configuration" rows={configurationRows} />}
      <InstanceUsageSection service={service} instance={instance} subscriptionId={subscriptionId} />
      {checkboxGroups.map(({ group, enabled }) => (
        <Box key={group.id} sx={{ mb: "32px" }} data-testid={`console-overview-${group.id}`}>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
            {group.title}
          </Text>
          {enabled.length ? (
            <Stack direction="row" gap="8px" flexWrap="wrap">
              {enabled.map((item) => (
                <Tooltip key={item.key} title={item.summary}>
                  <Box
                    sx={{ px: "8px", py: "2px", borderRadius: consoleShape.radius, bgcolor: consoleColors.neutralBg }}
                  >
                    <Text
                      component="span"
                      size="small"
                      weight="regular"
                      color={consoleColors.neutralText}
                      sx={{ fontFamily: "monospace" }}
                    >
                      {item.name}
                    </Text>
                  </Box>
                </Tooltip>
              ))}
            </Stack>
          ) : (
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              None enabled. Turn them on in the Settings tab.
            </Text>
          )}
        </Box>
      ))}
      {getWorkflowOperation(instance, service.detail.workflows?.describeMembers) ? (
        <DbInstancesSection service={service} instance={instance} />
      ) : nodes.length > 0 ? (
        // Helm and operator resources report no hosts, so the section appears only when there are some
        <Box>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
            Hosts
          </Text>
          <SimpleTable<NodeRow>
            ariaLabel="Hosts"
            rows={nodes}
            getRowKey={(node) => node.id || ""}
            emptyText="Hosts appear here once the cluster is provisioned."
            columns={[
              { header: "Host", width: "minmax(0, 2fr)", render: (node) => <CellValue>{node.id}</CellValue> },
              {
                header: "Availability zone",
                render: (node) => <CellValue secondary>{node.availabilityZone || "-"}</CellValue>,
              },
              { header: "Status", render: (node) => <ConsoleStatusBadge status={node.status} /> },
              {
                header: "Health",
                render: (node) => (
                  <CellValue secondary>
                    {node.healthStatus ? node.healthStatus.charAt(0) + node.healthStatus.slice(1).toLowerCase() : "-"}
                  </CellValue>
                ),
              },
              {
                header: "Disk size",
                render: (node) => <CellValue secondary>{node.storageSize ? `${node.storageSize} GiB` : "-"}</CellValue>,
              },
            ]}
          />
        </Box>
      ) : null}
    </Box>
  );
};

export default OverviewTab;
