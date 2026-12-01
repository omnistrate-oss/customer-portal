"use client";

import { FC } from "react";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance, ResourceNetworkTopologyAdditionalEndpoint } from "src/types/resourceInstance";
import { saveBlob } from "src/utils/saveBlob";
import CopyButton from "components/Button/CopyButton";
import { Text } from "components/Typography/Typography";

import { ConsoleServiceDefinition } from "../../registry/types";
import { getDeploymentMode, getResultParams } from "../../utils";
import { ConsoleButton } from "../ui/ConsoleUI";

import { CellValue, CodeBlock, SimpleTable } from "./ConsoleDetailParts";

type EndpointRow = {
  /** Key of the endpoint in the plan, such as "writer" or "pooledWriter"; "cluster" for the cluster endpoint */
  key: string;
  name: string;
  endpoint: string;
  port: number;
  /** Every port the endpoint serves, the first one included */
  ports: number[];
  networkingType: string;
  primary: boolean;
};

const endpointLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/** The statement for a private deployment, as the networking design (omnistrate/nebius-poc#46) words it */
export const PRIVATE_ENDPOINTS_TEXT =
  "This deployment has private endpoints. Their addresses are inside the Omnistrate-managed network of the deployment, and only workloads that run there can connect. Nebius does not offer network peering or private endpoints between accounts, so applications in your own Nebius project or elsewhere cannot reach a private endpoint. To connect from your applications, create a deployment with public access and list the source addresses of those applications. All connections use TLS.";

/** Collects the endpoints of the main resource: its cluster endpoint and named endpoints such as writer and reader. */
export const getEndpointRows = (
  instance: ResourceInstance,
  defaultPort: number,
  labels: Record<string, string> = {}
): EndpointRow[] => {
  const rows: EndpointRow[] = [];
  Object.values(instance.detailedNetworkTopology || {})
    .filter((topology) => topology.main)
    .forEach((topology) => {
      const port = topology.clusterPorts?.[0] || defaultPort;
      if (topology.clusterEndpoint) {
        rows.push({
          key: "cluster",
          name: "Cluster",
          endpoint: topology.clusterEndpoint,
          port,
          ports: topology.clusterPorts?.length ? topology.clusterPorts : [port],
          networkingType: topology.networkingType || (topology.publiclyAccessible ? "PUBLIC" : "PRIVATE"),
          primary: true,
        });
      }
      Object.entries(topology.additionalEndpoints || {}).forEach(
        ([name, endpoint]: [string, ResourceNetworkTopologyAdditionalEndpoint]) => {
          if (!endpoint.endpoint) return;
          rows.push({
            key: name,
            name: labels[name] || endpointLabel(name),
            endpoint: endpoint.endpoint,
            port: endpoint.openPorts?.[0] || port,
            ports: endpoint.openPorts?.length ? endpoint.openPorts : [endpoint.openPorts?.[0] || port],
            networkingType: endpoint.networkingType || topology.networkingType || "PRIVATE",
            primary: endpoint.primary,
          });
        }
      );
    });
  // The primary endpoint (the writer) comes first, then the labelled endpoints in their order
  const order = Object.keys(labels);
  const rank = (row: EndpointRow) => (order.includes(row.key) ? order.indexOf(row.key) : order.length);
  return rows.sort((a, b) => Number(b.primary) - Number(a.primary) || rank(a) - rank(b));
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
  const resultParams = getResultParams(instance);
  // A plan that states its network access in a result parameter is followed, because its
  // endpoints carry a static networking type. Instances created before the plan had the
  // parameter were private.
  const networkAccessParam = service.detail.networkAccessParam;
  const networkAccess = networkAccessParam
    ? resultParams[networkAccessParam] === "public"
      ? "public"
      : "private"
    : "";
  const readerEndpoints = connection?.readerEndpoints || ["reader"];
  const endpoints = getEndpointRows(instance, defaultPort, connection?.endpointLabels)
    .filter((row) => showsReader || !readerEndpoints.includes(row.key))
    .map((row) =>
      networkAccess ? { ...row, networkingType: networkAccess === "public" ? "PUBLIC" : "PRIVATE" } : row
    );
  const username = connection?.usernameParam ? String(resultParams[connection.usernameParam] ?? "") : "";
  const database = connection?.databaseParam ? String(resultParams[connection.databaseParam] ?? "") : "";
  const primary = endpoints[0];
  const isPrivateOnly = networkAccess
    ? networkAccess === "private"
    : endpoints.length > 0 && endpoints.every((row) => row.networkingType === "PRIVATE");

  const addressParam = connection?.address ? resultParams[connection.address.param] : undefined;
  const address =
    typeof addressParam === "string" && addressParam
      ? addressParam
      : primary
        ? `${primary.endpoint}:${primary.port}`
        : "";
  const caCertificateParam = connection?.caCertificate ? resultParams[connection.caCertificate.param] : undefined;
  const caCertificate =
    typeof caCertificateParam === "string" && caCertificateParam.includes("BEGIN CERTIFICATE")
      ? caCertificateParam
      : "";
  const clientConfig =
    connection?.clientConfig && address
      ? connection.clientConfig.template.replace("{address}", address).replace("{username}", username || "<username>")
      : "";
  const allowedSourceRanges =
    networkAccess === "public" && typeof resultParams.allowedSourceRanges === "string"
      ? resultParams.allowedSourceRanges
      : "";

  // The host part of a URL or host:port value, such as https://<host>:8443
  const hostParamValue = connection?.hostParam ? resultParams[connection.hostParam] : undefined;
  const exampleHost =
    typeof hostParamValue === "string" && hostParamValue
      ? hostParamValue
          .replace(/^[a-z]+:\/\//i, "")
          .replace(/[/?#].*$/, "")
          .replace(/:\d+$/, "")
      : primary?.endpoint || "";
  const clientExamples = exampleHost
    ? (connection?.clientExamples || [])
        .filter((example) => !example.modes || (!!mode && example.modes.includes(mode)))
        .map((example) => ({
          ...example,
          code: example.template.split("{host}").join(exampleHost),
        }))
    : [];

  const connectionString =
    connection?.scheme && primary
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
        getRowKey={(row) => `${row.key}-${row.endpoint}`}
        emptyText={`Endpoints appear here once the ${service.entity.singular} is running.`}
        columns={[
          { header: "Role", width: "150px", render: (row) => <CellValue>{row.name}</CellValue> },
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
          connection?.portLabels
            ? {
                header: "Ports",
                width: "220px",
                render: (row: EndpointRow) => {
                  const labels = connection.portLabels || {};
                  // An endpoint that reports a single port still serves every port the plan names
                  const ports = row.ports.length > 1 ? row.ports : Object.keys(labels).map(Number);
                  return (
                    <Box>
                      {ports.map((port) => (
                        <Box key={port}>
                          <CellValue>{labels[port] ? `${port} (${labels[port]})` : port}</CellValue>
                        </Box>
                      ))}
                    </Box>
                  );
                },
              }
            : { header: "Port", width: "90px", render: (row: EndpointRow) => <CellValue>{row.port || "-"}</CellValue> },
          {
            header: "Access",
            width: "120px",
            render: (row) => <CellValue secondary>{row.networkingType === "PRIVATE" ? "Private" : "Public"}</CellValue>,
          },
        ]}
      />

      {!!connection?.endpointsDescription && (
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px" }}>
          {connection.endpointsDescription}
        </Text>
      )}

      {!!networkAccess && (
        <Text
          size="small"
          weight="regular"
          color={consoleColors.textSecondary}
          sx={{ mt: "8px" }}
          data-testid="console-connection-tls"
        >
          TLS is required on every endpoint. The server presents a publicly trusted certificate for these host names, so
          clients verify the certificate against the host name with the system trust store and need no CA file
          {connection?.tlsVerification ? `, for example ${connection.tlsVerification}` : ""}.
        </Text>
      )}

      {networkAccess === "public" && (
        <Box
          sx={{ mt: "16px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg }}
          data-testid="console-connection-public"
        >
          <Text size="small" weight="regular" color={consoleColors.infoText}>
            The endpoints have public addresses and accept connections only from the allowed source ranges
            {allowedSourceRanges ? `: ${allowedSourceRanges.split(",").join(", ")}` : ""}. Change the ranges in the
            Settings tab.
          </Text>
        </Box>
      )}

      {!!isPrivateOnly && (
        <Box
          sx={{ mt: "16px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg }}
          data-testid="console-connection-private"
        >
          <Text size="small" weight="regular" color={consoleColors.infoText}>
            {PRIVATE_ENDPOINTS_TEXT}
          </Text>
        </Box>
      )}

      {!!connection?.address && !!address && (
        <Box sx={{ mt: "32px" }}>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
            {connection.address.label}
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
            {connection.address.description}
          </Text>
          <CodeBlock code={address} label={connection.address.label} />
        </Box>
      )}

      {!!connection?.caCertificate && (
        <Box sx={{ mt: "32px" }} data-testid="console-connection-ca-certificate">
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
            CA certificate
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
            {caCertificate
              ? connection.caCertificate.description
              : `The CA certificate appears here once the ${service.entity.singular} is running.`}
          </Text>
          {!!caCertificate && (
            <>
              <ConsoleButton
                tone="secondary"
                onClick={() =>
                  saveBlob(
                    new Blob([caCertificate.endsWith("\n") ? caCertificate : `${caCertificate}\n`], {
                      type: "application/x-pem-file",
                    }),
                    connection.caCertificate?.fileName
                  )
                }
                sx={{ mb: "8px" }}
                data-testid="console-connection-ca-download"
              >
                Download {connection.caCertificate.fileName}
              </ConsoleButton>
              <CodeBlock code={caCertificate} label="CA certificate" />
            </>
          )}
        </Box>
      )}

      {!!connection?.clientConfig && !!clientConfig && (
        <Box sx={{ mt: "32px" }}>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
            {connection.clientConfig.title}
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
            {connection.clientConfig.description}
          </Text>
          <CodeBlock code={clientConfig} label={connection.clientConfig.title} />
        </Box>
      )}

      {clientExamples.length > 0 && (
        <Box sx={{ mt: "32px" }} data-testid="console-connection-client-examples">
          <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
            How to connect
          </Text>
          {clientExamples.map((example, index) => (
            <Box key={example.title} sx={{ mt: index ? "16px" : 0 }}>
              <Text size="small" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "4px" }}>
                {example.title}
              </Text>
              <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
                {example.description}
              </Text>
              <CodeBlock code={example.code} label={example.title} />
            </Box>
          ))}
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
