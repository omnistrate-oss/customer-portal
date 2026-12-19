"use client";

import { use, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Stack } from "@mui/material";

import { Tab, Tabs } from "src/components/Tab/Tab";
import { getConsoleDashboard } from "src/constants/consoleMetrics/dashboards";
import useResourceInstance from "src/hooks/useResourceInstance";
import useServiceOfferingResourceSchema from "src/hooks/useServiceOfferingResourceSchema";
import { consoleColors } from "src/themeConfig";
import { NetworkType } from "src/types/common/enums";
import { getConsoleInstanceRoute, getConsoleServiceRoute } from "src/utils/routes";
import CopyButton from "components/Button/CopyButton";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import Backup from "components/ResourceInstance/Backup/Backup";
import { Text } from "components/Typography/Typography";

import ConsoleDeleteDialog from "../../../components/ConsoleDeleteDialog";
import ConsoleRouteState from "../../../components/ConsoleRouteState";
import BackupsTab from "../../../components/detail/BackupsTab";
import ConnectionTab, { getEndpointRows } from "../../../components/detail/ConnectionTab";
import { TabPlaceholder } from "../../../components/detail/ConsoleDetailParts";
import ConsoleLogsTab from "../../../components/detail/ConsoleLogsTab";
import InstanceLifecycleActions from "../../../components/detail/InstanceLifecycleActions";
import OverviewTab from "../../../components/detail/OverviewTab";
import SettingsTab from "../../../components/detail/SettingsTab";
import SwitchoverAction from "../../../components/detail/SwitchoverAction";
import ConsoleEmptyState from "../../../components/list/ConsoleEmptyState";
import MetricsDashboard from "../../../components/metrics/MetricsDashboard";
import { consoleTabSx } from "../../../components/ui/consoleTabStyles";
import {
  ConsoleButton,
  ConsoleLinkButton,
  ConsolePage,
  ConsolePageHeader,
  ConsoleStatusBadge,
} from "../../../components/ui/ConsoleUI";
import useConsoleInstances from "../../../hooks/useConsoleInstances";
import useConsoleService, { useInstanceContext, useInstancePermission } from "../../../hooks/useConsoleService";
import { ConsoleConnectionDetails, ConsoleDetailTabId } from "../../../registry/types";
import { getInstanceName, getResultParams } from "../../../utils";

const TAB_LABELS: Record<ConsoleDetailTabId, string> = {
  overview: "Overview",
  connection: "Connection",
  monitoring: "Monitoring",
  logs: "Logs",
  backups: "Backups",
  settings: "Settings",
};

const ConsoleInstancePage = ({
  params,
}: {
  params: Promise<{ region: string; service: string; instanceId: string }>;
}) => {
  const { service: serviceSlug, instanceId: rawInstanceId } = use(params);
  const instanceId = decodeURIComponent(rawInstanceId);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const { service, region, isKnownRegion, isPending } = useConsoleService(serviceSlug);
  const { instances, isPending: isInstancesPending, refetch: refetchInstances } = useConsoleInstances(service, region);
  const listInstance = instances.find((item) => item.id === instanceId);
  const context = useInstanceContext(listInstance);
  const { offering, subscription, resourceKey } = context;

  const resourceInstanceQuery = useResourceInstance({
    serviceProviderId: offering?.serviceProviderId,
    serviceKey: offering?.serviceURLKey,
    serviceAPIVersion: offering?.serviceAPIVersion,
    serviceEnvironmentKey: offering?.serviceEnvironmentURLKey,
    serviceModelKey: offering?.serviceModelURLKey,
    productTierKey: offering?.productTierURLKey,
    resourceKey,
    resourceInstanceId: instanceId,
    resourceId: listInstance?.resourceID,
    subscriptionId: subscription?.id,
  });
  const details = resourceInstanceQuery.data;
  const instance = details?.unprocessedData || listInstance;

  const schemaQuery = useServiceOfferingResourceSchema({
    serviceId: offering?.serviceId || "",
    resourceId: listInstance?.resourceID || "",
    instanceId,
  });

  const updatePermission = useInstancePermission(subscription, "Update");
  const deletePermission = useInstancePermission(subscription, "Delete");

  const baseTabs = service?.detail.tabs || [];
  const instanceParams = getResultParams(instance);
  const extraTabs = (service?.detail.extraTabs || []).filter((tab) => tab.when(instanceParams));
  // Conditional tabs sit right after Connection, or after Overview when there is no Connection tab
  const anchorIndex = Math.max(baseTabs.indexOf("connection"), baseTabs.indexOf("overview")) + 1;
  const tabs: { id: string; label: string }[] = [
    ...baseTabs.slice(0, anchorIndex).map((id) => ({ id, label: TAB_LABELS[id] })),
    ...extraTabs.map((tab) => ({ id: tab.id, label: tab.label })),
    ...baseTabs.slice(anchorIndex).map((id) => ({ id, label: TAB_LABELS[id] })),
  ];
  const requestedTab = searchParams?.get("tab");
  const currentTab: string = requestedTab && tabs.some((tab) => tab.id === requestedTab) ? requestedTab : "overview";
  const currentExtraTab = extraTabs.find((tab) => tab.id === currentTab);
  // "How to connect" opens the standard Connection tab, or a service's own Connect tab
  const connectTabId = baseTabs.includes("connection")
    ? "connection"
    : extraTabs.some((tab) => tab.id === "connect")
      ? "connect"
      : "";

  const primaryEndpoint = instance
    ? getEndpointRows(instance, service?.detail.connection?.defaultPort || 0)[0]
    : undefined;
  const connectionDetails: ConsoleConnectionDetails | undefined = primaryEndpoint
    ? {
        host: primaryEndpoint.endpoint,
        port: primaryEndpoint.port,
        database: service?.detail.connection?.databaseParam
          ? String(instanceParams[service.detail.connection.databaseParam] ?? "")
          : "",
        username: service?.detail.connection?.usernameParam
          ? String(instanceParams[service.detail.connection.usernameParam] ?? "")
          : "",
      }
    : undefined;

  const selectTab = (tab: string) => {
    router.replace(tab === "overview" ? pathname || "" : `${pathname}?tab=${tab}`, { scroll: false });
  };

  if (!service || isPending || !isKnownRegion) {
    return <ConsoleRouteState service={service} isPending={isPending} />;
  }

  const listRoute = getConsoleServiceRoute(region, service.slug);

  if (isInstancesPending) return <LoadingSpinner />;

  if (!instance) {
    return (
      <ConsolePage>
        <ConsoleEmptyState
          icon={service.icon}
          title={`${service.entity.singular.charAt(0).toUpperCase()}${service.entity.singular.slice(1)} not found`}
          description={`No ${service.entity.singular} with this ID exists in ${region}. It may have been deleted, or it may run in another region.`}
          action={
            <ConsoleLinkButton href={listRoute} data-variant="outlined">
              Back to {service.navLabel}
            </ConsoleLinkButton>
          }
        />
      </ConsolePage>
    );
  }

  const name = getInstanceName(instance, service);
  const isDeleting = instance.status === "DELETING";
  const deleteDisabledReason = !deletePermission.allowed
    ? deletePermission.reason
    : isDeleting
      ? `This ${service.entity.singular} is already being deleted`
      : "";
  const metricsDashboard = getConsoleDashboard(service.slug);
  const backupPeriod = (details?.backupStatus as { backupPeriodInHours?: number } | undefined)?.backupPeriodInHours;

  return (
    <ConsolePage>
      <ConsolePageHeader
        breadcrumbs={[{ label: service.navLabel, href: listRoute }, { label: name }]}
        title={
          <Stack direction="row" alignItems="center" gap="12px" component="span">
            <span>{name}</span>
            <ConsoleStatusBadge status={instance.status} />
          </Stack>
        }
        subtitle={
          <Stack direction="row" alignItems="center" gap="2px" sx={{ mt: "2px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {instance.id}
            </Text>
            <CopyButton
              text={instance.id}
              iconButtonProps={{ padding: "2px" }}
              iconProps={{ color: consoleColors.textHint }}
              iconStyle={{ width: "13px", height: "13px" }}
            />
          </Stack>
        }
        actions={
          <>
            <SwitchoverAction service={service} instance={instance} />
            <InstanceLifecycleActions
              service={service}
              instance={instance}
              context={context}
              onChanged={() => {
                resourceInstanceQuery.refetch();
                refetchInstances();
              }}
            />
            {!!connectTabId && (
              <ConsoleButton tone="secondary" onClick={() => selectTab(connectTabId)}>
                How to connect
              </ConsoleButton>
            )}
            {baseTabs.includes("settings") && (
              <ConsoleButton tone="secondary" onClick={() => selectTab("settings")}>
                Edit
              </ConsoleButton>
            )}
            <ConsoleButton
              tone="danger"
              onClick={() => setIsDeleteOpen(true)}
              disabled={!!deleteDisabledReason}
              disabledMessage={deleteDisabledReason}
            >
              Delete
            </ConsoleButton>
          </>
        }
      />

      <Tabs
        value={currentTab}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: "24px", "& .MuiTabs-flexContainer": { borderBottom: "none" } }}
      >
        {tabs.map((tab) => (
          <Tab
            key={tab.id}
            value={tab.id}
            label={tab.label}
            onClick={() => selectTab(tab.id)}
            disableRipple
            data-testid={`console-tab-${tab.id}`}
            sx={consoleTabSx}
          />
        ))}
      </Tabs>

      {currentTab === "overview" && (
        <OverviewTab
          service={service}
          instance={instance}
          planName={subscription?.productTierName}
          subscriptionId={subscription?.id}
          outputParameters={schemaQuery.data?.DESCRIBE?.outputParameters || []}
          createParameters={schemaQuery.data?.CREATE?.inputParameters || []}
        />
      )}

      {currentTab === "connection" && <ConnectionTab service={service} instance={instance} />}

      {!!currentExtraTab && (
        <currentExtraTab.component
          service={service}
          instance={instance}
          connection={connectionDetails}
          refetchInstance={resourceInstanceQuery.refetch}
        />
      )}

      {/* Charts from the service's metrics dashboard registry (omnistrate/nebius-poc#72) */}
      {currentTab === "monitoring" &&
        (details?.isMetricsEnabled && metricsDashboard ? (
          <MetricsDashboard
            dashboard={metricsDashboard}
            instanceId={instanceId}
            status={instance.status}
            createdAt={instance.created_at}
            params={instanceParams}
          />
        ) : (
          <TabPlaceholder
            title="Monitoring is not available yet"
            description={`Metrics for this ${service.entity.singular} appear here when the plan enables monitoring. CPU, memory, storage and connection charts will be shown on this tab.`}
          />
        ))}

      {currentTab === "logs" &&
        (details?.isLogsEnabled && details.logsSocketURL ? (
          <ConsoleLogsTab
            service={service}
            instance={instance}
            instanceId={instanceId}
            nodes={details.nodes || []}
            socketBaseURL={details.logsSocketURL}
            status={details.status}
            resourceKey={details.resourceKey}
            mainResourceHasCompute={details.mainResourceHasCompute}
          />
        ) : (
          <TabPlaceholder
            title="Logs are not available yet"
            description={`Logs for this ${service.entity.singular} appear here when the plan enables log collection.`}
          />
        ))}

      {currentTab === "backups" && !!service.detail.backups && (
        <BackupsTab service={service} instance={instance} context={context} region={region} />
      )}

      {currentTab === "backups" &&
        !service.detail.backups &&
        (backupPeriod && details && offering ? (
          <Backup
            // @ts-ignore The shared component's props are not typed
            backupStatus={details.backupStatus}
            instanceId={instanceId}
            accessQueryParams={{
              serviceProviderId: offering.serviceProviderId,
              serviceKey: offering.serviceURLKey,
              serviceAPIVersion: offering.serviceAPIVersion,
              serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
              serviceModelKey: offering.serviceModelURLKey,
              productTierKey: offering.productTierURLKey,
              subscriptionId: subscription?.id,
              resourceKey,
            }}
            resourceName={context.resourceName}
            networkType={(details.connectivity?.networkType?.toUpperCase() || "PRIVATE") as NetworkType}
            offering={offering}
            cloudProvider={details.cloudProvider}
            instanceRegion={details.region}
            tab="backups"
            setCurrentTab={() => selectTab("overview")}
            customNetworkExists={false}
          />
        ) : (
          <TabPlaceholder
            title="No backups configured"
            description={`Automatic backups are not enabled for this ${service.entity.singular}'s plan. When the plan enables them, backups and point-in-time restore appear on this tab.`}
          />
        ))}

      {currentTab === "settings" && (
        <SettingsTab
          service={service}
          instance={instance}
          context={context}
          updateParameters={schemaQuery.data?.UPDATE?.inputParameters || []}
          updateDisabledReason={updatePermission.reason}
          deleteDisabledReason={deleteDisabledReason}
          onDelete={() => setIsDeleteOpen(true)}
          onUpdated={() => {
            resourceInstanceQuery.refetch();
            router.replace(getConsoleInstanceRoute(region, service.slug, instanceId));
          }}
        />
      )}

      <ConsoleDeleteDialog
        service={service}
        instance={instance}
        open={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onDeleted={() => {
          refetchInstances();
          router.push(listRoute);
        }}
      />
    </ConsolePage>
  );
};

export default ConsoleInstancePage;
