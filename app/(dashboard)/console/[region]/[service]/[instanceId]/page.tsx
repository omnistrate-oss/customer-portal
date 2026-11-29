"use client";

import { use, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Stack } from "@mui/material";

import { Tab, Tabs } from "src/components/Tab/Tab";
import useResourceInstance from "src/hooks/useResourceInstance";
import useServiceOfferingResourceSchema from "src/hooks/useServiceOfferingResourceSchema";
import { consoleColors } from "src/themeConfig";
import { NetworkType } from "src/types/common/enums";
import { getConsoleInstanceRoute, getConsoleServiceRoute } from "src/utils/routes";
import CopyButton from "components/Button/CopyButton";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import Backup from "components/ResourceInstance/Backup/Backup";
import Logs from "components/ResourceInstance/Logs/Logs";
import GrafanaMetrics, { type MetricsFeature } from "components/ResourceInstance/Metrics/GrafanaMetrics";
import { Text } from "components/Typography/Typography";

import ConsoleDeleteDialog from "../../../components/ConsoleDeleteDialog";
import ConsoleRouteState from "../../../components/ConsoleRouteState";
import ConnectionTab from "../../../components/detail/ConnectionTab";
import { TabPlaceholder } from "../../../components/detail/ConsoleDetailParts";
import OverviewTab from "../../../components/detail/OverviewTab";
import SettingsTab from "../../../components/detail/SettingsTab";
import ConsoleEmptyState from "../../../components/list/ConsoleEmptyState";
import {
  ConsoleButton,
  ConsoleLinkButton,
  ConsolePage,
  ConsolePageHeader,
  ConsoleStatusBadge,
} from "../../../components/ui/ConsoleUI";
import useConsoleInstances from "../../../hooks/useConsoleInstances";
import useConsoleService, { useInstanceContext, useInstancePermission } from "../../../hooks/useConsoleService";
import { ConsoleDetailTabId } from "../../../registry/types";
import { getInstanceName } from "../../../utils";

const TAB_LABELS: Record<ConsoleDetailTabId, string> = {
  overview: "Overview",
  connection: "Connection",
  monitoring: "Monitoring",
  logs: "Logs",
  backups: "Backups",
  settings: "Settings",
};

// Doubled selectors outrank the shared Tab styles, which the wrapper applies after sx.
const tabSx = {
  "&&": {
    padding: "0",
    marginRight: "28px",
    fontSize: "16px",
    fontWeight: 500,
    color: consoleColors.textSecondary,
  },
  "&& > *": { padding: "10px 0" },
  "&&::after": { display: "none" },
  "&&::before": { left: 0, right: 0 },
  "&&.Mui-selected": { color: consoleColors.textPrimary },
  "&&.Mui-selected::before": { backgroundColor: "primary.main" },
  "&&:hover": { color: consoleColors.textPrimary },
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

  const tabs = service?.detail.tabs || [];
  const requestedTab = searchParams?.get("tab") as ConsoleDetailTabId | null;
  const currentTab: ConsoleDetailTabId = requestedTab && tabs.includes(requestedTab) ? requestedTab : "overview";

  const selectTab = (tab: ConsoleDetailTabId) => {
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
  const metricsFeature = (instance.productTierFeatures as Record<string, unknown> | undefined)?.METRICS as
    | MetricsFeature
    | undefined;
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
            {tabs.includes("connection") && (
              <ConsoleButton tone="secondary" onClick={() => selectTab("connection")}>
                How to connect
              </ConsoleButton>
            )}
            {tabs.includes("settings") && (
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
            key={tab}
            value={tab}
            label={TAB_LABELS[tab]}
            onClick={() => selectTab(tab)}
            disableRipple
            data-testid={`console-tab-${tab}`}
            sx={tabSx}
          />
        ))}
      </Tabs>

      {currentTab === "overview" && (
        <OverviewTab
          service={service}
          instance={instance}
          planName={subscription?.productTierName}
          outputParameters={schemaQuery.data?.DESCRIBE?.outputParameters || []}
          createParameters={schemaQuery.data?.CREATE?.inputParameters || []}
        />
      )}

      {currentTab === "connection" && <ConnectionTab service={service} instance={instance} />}

      {currentTab === "monitoring" &&
        (details?.isMetricsEnabled && metricsFeature ? (
          <GrafanaMetrics metricsFeature={metricsFeature} instanceStatus={details.status} />
        ) : (
          <TabPlaceholder
            title="Monitoring is not available yet"
            description={`Metrics for this ${service.entity.singular} appear here when the plan enables monitoring. CPU, memory, storage and connection charts will be shown on this tab.`}
          />
        ))}

      {currentTab === "logs" &&
        (details?.isLogsEnabled && details.logsSocketURL ? (
          <Logs
            resourceInstanceId={instanceId}
            nodes={details.nodes}
            socketBaseURL={details.logsSocketURL}
            instanceStatus={details.status}
            resourceKey={details.resourceKey}
            mainResourceHasCompute={details.mainResourceHasCompute}
          />
        ) : (
          <TabPlaceholder
            title="Logs are not available yet"
            description={`Database logs for this ${service.entity.singular} appear here when the plan enables log collection.`}
          />
        ))}

      {currentTab === "backups" &&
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
