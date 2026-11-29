"use client";

import { FC } from "react";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance, ResourceInstanceNode } from "src/types/resourceInstance";
import { InputParameter, OutputParameter } from "src/types/serviceOffering";
import { Text } from "components/Typography/Typography";

import { ConsoleServiceDefinition } from "../../registry/types";
import { formatDateTime, getInstanceName, getResultParams, REGION_METADATA } from "../../utils";
import { ConsoleStatusBadge } from "../ui/ConsoleUI";

import { CellValue, PropertyList, PropertyRow, SimpleTable } from "./ConsoleDetailParts";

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
};

const OverviewTab: FC<OverviewTabProps> = ({ service, instance, planName, outputParameters, createParameters }) => {
  const resultParams = getResultParams(instance);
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
    const label = override?.optionLabels?.[text] || text;
    return override?.unit ? `${label} ${override.unit}` : label;
  };

  const orderedKeys = [
    ...service.detail.overviewParams.filter((key) => key in resultParams),
    ...Object.keys(resultParams)
      .filter((key) => !service.detail.overviewParams.includes(key))
      .sort(),
  ].filter((key) => !HIDDEN_RESULT_KEYS.includes(key) && !passwordKeys.has(key) && !/password|secret|token/i.test(key));

  const configurationRows: PropertyRow[] = orderedKeys.map((key) => ({
    label: labelFor(key),
    value: resultParams[key] === undefined || resultParams[key] === "" ? "-" : formatValue(key, resultParams[key]),
  }));

  const region = instance.region || "";
  const generalRows: PropertyRow[] = [
    { label: "Name", value: getInstanceName(instance, service) },
    { label: "ID", value: instance.id || "-", copyText: instance.id },
    { label: "Status", value: <ConsoleStatusBadge status={instance.status} /> },
    { label: "Region", value: `${REGION_METADATA[region]?.flag || ""} ${region}`.trim() || "-" },
    { label: "Plan", value: planName || "-" },
    { label: "Network access", value: instance.network_type === "PUBLIC" ? "Public and private" : "Private only" },
    { label: "High availability", value: instance.highAvailability ? "Yes" : "No" },
    { label: "Created", value: formatDateTime(instance.created_at) },
    { label: "Last modified", value: formatDateTime(instance.last_modified_at) },
  ];

  const nodes: NodeRow[] = Object.values(instance.detailedNetworkTopology || {})
    .filter((topology) => topology.main)
    .flatMap((topology) => topology.nodes || []);

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-overview-tab">
      <PropertyList title="General" rows={generalRows} />
      {!!configurationRows.length && <PropertyList title="Configuration" rows={configurationRows} />}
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
    </Box>
  );
};

export default OverviewTab;
