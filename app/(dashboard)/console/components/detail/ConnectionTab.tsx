"use client";

import { FC } from "react";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance, ResourceNetworkTopologyAdditionalEndpoint } from "src/types/resourceInstance";
import CopyButton from "components/Button/CopyButton";
import { Text } from "components/Typography/Typography";

import { ConsoleServiceDefinition } from "../../registry/types";
import { getDeploymentMode, getResultParams } from "../../utils";

import { CellValue, CodeBlock, SimpleTable } from "./ConsoleDetailParts";

type EndpointRow = {
  name: string;
  endpoint: string;
  port: number;
  networkingType: string;
  primary: boolean;
};

const endpointLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/** Collects the endpoints of the main resource: its cluster endpoint and named endpoints such as writer and reader. */
export const getEndpointRows = (instance: ResourceInstance, defaultPort: number): EndpointRow[] => {
  const rows: EndpointRow[] = [];
  Object.values(instance.detailedNetworkTopology || {})
    .filter((topology) => topology.main)
    .forEach((topology) => {
      const port = topology.clusterPorts?.[0] || defaultPort;
      if (topology.clusterEndpoint) {
        rows.push({
          name: "Cluster",
          endpoint: topology.clusterEndpoint,
          port,
          networkingType: topology.networkingType || (topology.publiclyAccessible ? "PUBLIC" : "PRIVATE"),
          primary: true,
        });
      }
      Object.entries(topology.additionalEndpoints || {}).forEach(
        ([name, endpoint]: [string, ResourceNetworkTopologyAdditionalEndpoint]) => {
          if (!endpoint.endpoint) return;
          rows.push({
            name: endpointLabel(name),
            endpoint: endpoint.endpoint,
            port: endpoint.openPorts?.[0] || port,
            networkingType: endpoint.networkingType || topology.networkingType || "PRIVATE",
            primary: endpoint.primary,
          });
        }
      );
    });
  // The primary endpoint (the writer) comes first
  return rows.sort((a, b) => Number(b.primary) - Number(a.primary));
};

type ConnectionTabProps = {
  service: ConsoleServiceDefinition;
  instance: ResourceInstance;
};

const ConnectionTab: FC<ConnectionTabProps> = ({ service, instance }) => {
  const connection = service.detail.connection;
  const defaultPort = connection?.defaultPort || 0;
  const mode = getDeploymentMode(service, getResultParams(instance));
  // The reader endpoint serves reads from standbys only in modes such as ha-readable; in the other
  // modes it points at the primary, so only the writer is shown
  const showsReader =
    !service.detail.deploymentModes || (!!mode && service.detail.deploymentModes.readerEndpointModes.includes(mode));
  const endpoints = getEndpointRows(instance, defaultPort).filter((row) => showsReader || row.name !== "Reader");
  const resultParams = getResultParams(instance);
  const username = connection?.usernameParam ? String(resultParams[connection.usernameParam] ?? "") : "";
  const database = connection?.databaseParam ? String(resultParams[connection.databaseParam] ?? "") : "";
  const primary = endpoints[0];
  const isPrivateOnly = endpoints.length > 0 && endpoints.every((row) => row.networkingType === "PRIVATE");

  const connectionString =
    connection && primary
      ? `${connection.scheme}://${username || "<username>"}:<password>@${primary.endpoint}:${primary.port}/${database || "<database>"}`
      : "";
  const cliCommand =
    connection?.cliTemplate && primary
      ? connection.cliTemplate
          .replace("{host}", primary.endpoint)
          .replace("{port}", String(primary.port))
          .replace("{username}", username || "<username>")
          .replace("{database}", database || "<database>")
      : "";

  return (
    <Box sx={{ maxWidth: 960 }} data-testid="console-connection-tab">
      <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
        Endpoints
      </Text>
      <SimpleTable<EndpointRow>
        ariaLabel="Endpoints"
        rows={endpoints}
        getRowKey={(row) => `${row.name}-${row.endpoint}`}
        emptyText={`Endpoints appear here once the ${service.entity.singular} is running.`}
        columns={[
          { header: "Role", width: "120px", render: (row) => <CellValue>{row.name}</CellValue> },
          {
            header: "Host",
            width: "minmax(0, 3fr)",
            render: (row) => (
              <Box sx={{ display: "flex", alignItems: "center", gap: "2px", minWidth: 0 }}>
                <CellValue>{row.endpoint}</CellValue>
                <CopyButton
                  text={row.endpoint}
                  iconButtonProps={{ padding: "2px" }}
                  iconProps={{ color: consoleColors.textHint }}
                  iconStyle={{ width: "13px", height: "13px" }}
                />
              </Box>
            ),
          },
          { header: "Port", width: "90px", render: (row) => <CellValue>{row.port || "-"}</CellValue> },
          {
            header: "Access",
            width: "120px",
            render: (row) => <CellValue secondary>{row.networkingType === "PRIVATE" ? "Private" : "Public"}</CellValue>,
          },
        ]}
      />

      {!!isPrivateOnly && (
        <Box sx={{ mt: "16px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg }}>
          <Text size="small" weight="regular" color={consoleColors.infoText}>
            The endpoints are reachable only from the private network of this region. Connect from a workload that runs
            in the same network.
          </Text>
        </Box>
      )}

      {!!connectionString && (
        <Box sx={{ mt: "32px" }}>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
            How to connect
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
            Connection string for the primary endpoint. Replace the password placeholder with the password you set when
            you created the {service.entity.singular}.
          </Text>
          <CodeBlock code={connectionString} label="Connection string" />
          {!!cliCommand && (
            <>
              <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "16px", mb: "8px" }}>
                Command-line client
              </Text>
              <CodeBlock code={cliCommand} label="Command-line client" />
            </>
          )}
        </Box>
      )}
    </Box>
  );
};

export default ConnectionTab;
