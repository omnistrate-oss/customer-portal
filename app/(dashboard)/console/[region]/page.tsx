"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Box, IconButton, Stack } from "@mui/material";
import useAuditLogs from "app/(dashboard)/audit-logs/hooks/useAuditLogs";
import useInstances from "app/(dashboard)/instances/hooks/useInstances";

import ChevronDownIcon from "src/components/Icons/ChevronDown/ChevronDownIcon";
import PlusIcon from "src/components/Icons/Plus/PlusIcon";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { consoleColors, consoleShape } from "src/themeConfig";
import {
  getConsoleCreateRoute,
  getConsoleInstanceRoute,
  getConsoleRegionRoute,
  getConsoleServiceRoute,
  getEventsRoute,
} from "src/utils/routes";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import Menu from "components/Menu/Menu";
import MenuItem from "components/MenuItem/MenuItem";
import { Text } from "components/Typography/Typography";

import ConsoleRouteState from "../components/ConsoleRouteState";
import OtherRegionsLinks, { getOtherRegions } from "../components/list/OtherRegionsLinks";
import {
  ConsoleButton,
  ConsoleCard,
  ConsolePage,
  ConsolePageHeader,
  ConsoleStatusBadge,
} from "../components/ui/ConsoleUI";
import useConsoleRegion from "../hooks/useConsoleRegion";
import useConsoleRegionCounts from "../hooks/useConsoleRegionCounts";
import { CONSOLE_SERVICES } from "../registry/services";
import { ConsoleServiceDefinition } from "../registry/types";
import {
  CONSOLE_CLOUD_PROVIDER,
  formatRelativeTime,
  getConsoleStatus,
  getOfferingRegions,
  offeringMatchesService,
  REGION_METADATA,
} from "../utils";

type ServiceSummary = {
  service: ConsoleServiceDefinition;
  available: boolean;
  total: number;
  statusCounts: { label: string; count: number; status: string }[];
};

const SectionTitle = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
  <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: "32px", mb: "12px" }}>
    <Text size="medium" weight="semibold" color={consoleColors.textSecondary}>
      {children}
    </Text>
    {action}
  </Stack>
);

/**
 * Region home, modelled on the Nebius console project home: a summary of the resources
 * of every registered service in the region, quick create actions and recent activity.
 */
const ConsoleRegionHomePage = () => {
  const { region, isKnownRegion } = useConsoleRegion();
  const { serviceOfferings, subscriptionsObj, isServiceOfferingsPending, isSubscriptionsPending } = useGlobalData();
  const instancesQuery = useInstances({ onlyInstances: true });
  const auditQuery = useAuditLogs({ eventSourceTypes: ["Customer", "Infra", "Maintenance"], pageSize: 25 });
  const [createAnchor, setCreateAnchor] = useState<HTMLElement | null>(null);
  const { byService, total: regionTotals } = useConsoleRegionCounts();

  const regionInstances = useMemo(
    () =>
      (instancesQuery.data || []).filter(
        (instance) =>
          instance.region === region && (!instance.cloud_provider || instance.cloud_provider === CONSOLE_CLOUD_PROVIDER)
      ),
    [instancesQuery.data, region]
  );

  const summaries = useMemo<ServiceSummary[]>(
    () =>
      CONSOLE_SERVICES.map((service) => {
        const offerings = serviceOfferings.filter((offering) => offeringMatchesService(offering, service));
        const planKeys = new Set(offerings.map((offering) => `${offering.serviceId}:${offering.productTierID}`));
        const instances = regionInstances.filter((instance) => {
          const subscription = subscriptionsObj[instance.subscriptionId as string];
          return !!subscription && planKeys.has(`${subscription.serviceId}:${subscription.productTierId}`);
        });
        const counts = new Map<string, { label: string; count: number; status: string }>();
        instances.forEach((instance) => {
          const { label } = getConsoleStatus(instance.status);
          const current = counts.get(label) || { label, count: 0, status: instance.status || "UNKNOWN" };
          counts.set(label, { ...current, count: current.count + 1 });
        });
        return {
          service,
          available: offerings.some((offering) => !!region && getOfferingRegions(offering).includes(region)),
          total: instances.length,
          statusCounts: [...counts.values()],
        };
      }),
    [serviceOfferings, regionInstances, subscriptionsObj, region]
  );

  const instanceServices = useMemo(() => {
    const map = new Map<string, ConsoleServiceDefinition>();
    summaries.forEach(({ service }) => {
      const offerings = serviceOfferings.filter((offering) => offeringMatchesService(offering, service));
      regionInstances.forEach((instance) => {
        const subscription = subscriptionsObj[instance.subscriptionId as string];
        if (
          subscription &&
          offerings.some(
            (offering) =>
              offering.serviceId === subscription.serviceId && offering.productTierID === subscription.productTierId
          )
        ) {
          map.set(instance.id as string, service);
        }
      });
    });
    return map;
  }, [summaries, serviceOfferings, regionInstances, subscriptionsObj]);

  const recentEvents = useMemo(
    () =>
      (auditQuery.data?.pages || [])
        .flatMap((page) => page.events || [])
        .filter((event) => event.region === region || instanceServices.has(event.resourceInstanceId))
        .slice(0, 8),
    [auditQuery.data, region, instanceServices]
  );

  if (isServiceOfferingsPending || isSubscriptionsPending || !region || !isKnownRegion) {
    return (
      <ConsoleRouteState
        service={CONSOLE_SERVICES[0]}
        isPending={isServiceOfferingsPending || isSubscriptionsPending}
      />
    );
  }

  const availableSummaries = summaries.filter((summary) => summary.available);
  const metadata = REGION_METADATA[region];

  return (
    <ConsolePage>
      <ConsolePageHeader
        title={`${region}${metadata?.flag ? ` ${metadata.flag}` : ""}`}
        subtitle={
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            {metadata?.location ? `${metadata.location} · ` : ""}All resources on this page run in this region
          </Text>
        }
        actions={
          availableSummaries.length ? (
            <>
              <ConsoleButton onClick={(event) => setCreateAnchor(event.currentTarget)} aria-haspopup="menu">
                Create resource
                <ChevronDownIcon />
              </ConsoleButton>
              <Menu
                anchorEl={createAnchor}
                open={!!createAnchor}
                onClose={() => setCreateAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
              >
                {availableSummaries.map(({ service }) => (
                  <Link key={service.slug} href={getConsoleCreateRoute(region, service.slug)}>
                    <MenuItem onClick={() => setCreateAnchor(null)}>
                      <Stack direction="row" alignItems="center" gap="10px">
                        <service.icon />
                        {service.navLabel} {service.entity.singular}
                      </Stack>
                    </MenuItem>
                  </Link>
                ))}
              </Menu>
            </>
          ) : undefined
        }
      />

      {regionInstances.length === 0 && getOtherRegions(regionTotals, region).length > 0 && (
        <Box
          sx={{
            mt: "8px",
            padding: "12px 16px",
            borderRadius: consoleShape.radius,
            backgroundColor: consoleColors.infoBg,
          }}
          data-testid="console-home-other-regions"
        >
          <OtherRegionsLinks
            counts={regionTotals}
            currentRegion={region}
            noun={{ singular: "instance", plural: "instances" }}
            getHref={(target) => getConsoleRegionRoute(target)}
            intro={`You have no instances in ${region}. Your instances run in these regions:`}
          />
        </Box>
      )}

      <SectionTitle>My resources</SectionTitle>
      {instancesQuery.isPending ? (
        <LoadingSpinner />
      ) : (
        <Box
          sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))", gap: "16px" }}
          data-testid="console-home-resources"
        >
          {summaries.map(({ service, total, statusCounts, available }) => (
            <ConsoleCard key={service.slug} sx={{ padding: "16px 20px" }}>
              <Stack direction="row" alignItems="center" gap="12px">
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: consoleShape.radius,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "var(--console-primary-tint)",
                    color: "primary.main",
                    flexShrink: 0,
                  }}
                >
                  <service.icon width={22} height={22} />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Link href={getConsoleServiceRoute(region, service.slug)}>
                    <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
                      {total} {total === 1 ? service.entity.singular : service.entity.plural}
                    </Text>
                  </Link>
                  <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                    {available ? service.title : `${service.navLabel} is not offered in this region`}
                  </Text>
                </Box>
                {!!available && (
                  <Link
                    href={getConsoleCreateRoute(region, service.slug)}
                    aria-label={`Create ${service.entity.singular}`}
                  >
                    <IconButton
                      component="span"
                      size="small"
                      sx={{
                        border: `1px solid ${consoleColors.inputBorder}`,
                        color: consoleColors.textPrimary,
                        width: { xs: 40, md: "auto" },
                        height: { xs: 40, md: "auto" },
                      }}
                    >
                      <PlusIcon />
                    </IconButton>
                  </Link>
                )}
              </Stack>
              {!!statusCounts.length && (
                <Stack direction="row" gap="8px" flexWrap="wrap" sx={{ mt: "12px" }}>
                  {statusCounts.map((entry) => (
                    <Stack key={entry.label} direction="row" alignItems="center" gap="6px">
                      <ConsoleStatusBadge status={entry.status} />
                      <Text component="span" size="small" weight="regular" color={consoleColors.textSecondary}>
                        {entry.count}
                      </Text>
                    </Stack>
                  ))}
                </Stack>
              )}
              {total === 0 && (
                <Box sx={{ mt: "12px" }}>
                  <OtherRegionsLinks
                    counts={byService[service.slug] || {}}
                    currentRegion={region}
                    noun={service.entity}
                    getHref={(target) => getConsoleServiceRoute(target, service.slug)}
                  />
                </Box>
              )}
            </ConsoleCard>
          ))}
        </Box>
      )}

      {!!availableSummaries.length && (
        <>
          <SectionTitle>Featured</SectionTitle>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))",
              gap: "16px",
            }}
          >
            {availableSummaries.map(({ service }) => (
              <ConsoleCard key={service.slug} sx={{ overflow: "hidden" }}>
                <Box
                  sx={{
                    height: 104,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: consoleColors.surfaceMuted,
                    color: "primary.main",
                  }}
                >
                  <service.icon width={44} height={44} />
                </Box>
                <Box sx={{ padding: "16px 20px 20px" }}>
                  <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
                    {service.title}
                  </Text>
                  <Text
                    size="small"
                    weight="regular"
                    color={consoleColors.textSecondary}
                    sx={{ mt: "6px", minHeight: 60 }}
                  >
                    {service.description}
                  </Text>
                  <Stack
                    direction="row"
                    justifyContent="flex-end"
                    gap="8px"
                    sx={{ mt: "16px", pt: "16px", borderTop: `1px solid ${consoleColors.line}` }}
                  >
                    <Link href={getConsoleServiceRoute(region, service.slug)}>
                      <ConsoleButton tone="secondary" component="span">
                        View {service.entity.plural}
                      </ConsoleButton>
                    </Link>
                    <Link href={getConsoleCreateRoute(region, service.slug)}>
                      <ConsoleButton component="span">Create {service.entity.singular}</ConsoleButton>
                    </Link>
                  </Stack>
                </Box>
              </ConsoleCard>
            ))}
          </Box>
        </>
      )}

      <SectionTitle
        action={
          <Link href={getEventsRoute()}>
            <Text size="small" weight="regular" color={consoleColors.link}>
              View audit logs
            </Text>
          </Link>
        }
      >
        Recent activity
      </SectionTitle>
      <ConsoleCard data-testid="console-home-activity">
        {auditQuery.isPending ? (
          <LoadingSpinner />
        ) : recentEvents.length ? (
          recentEvents.map((event, index) => {
            const service = instanceServices.get(event.resourceInstanceId);
            return (
              <Stack
                key={event.id}
                direction="row"
                alignItems="center"
                gap={{ xs: "4px 12px", tablet: "16px" }}
                sx={{
                  // Phones put the message on its own line above the time, instance and user
                  flexWrap: { xs: "wrap", tablet: "nowrap" },
                  padding: { xs: "12px 16px", tablet: "12px 20px" },
                  borderTop: index === 0 ? "none" : `1px solid ${consoleColors.line}`,
                }}
              >
                <Box sx={{ width: { xs: "auto", tablet: 110 }, flexShrink: 0 }}>
                  <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                    {formatRelativeTime(event.time)}
                  </Text>
                </Box>
                <Box sx={{ flex: { xs: "1 0 100%", tablet: 1 }, order: { xs: -1, tablet: 0 }, minWidth: 0 }}>
                  <Text size="small" weight="regular" color={consoleColors.textPrimary}>
                    {event.message}
                  </Text>
                </Box>
                {service ? (
                  <Link href={getConsoleInstanceRoute(region, service.slug, event.resourceInstanceId)}>
                    <Text size="small" weight="regular" color={consoleColors.link}>
                      {event.resourceInstanceId}
                    </Text>
                  </Link>
                ) : (
                  <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                    {event.resourceInstanceId}
                  </Text>
                )}
                <Box
                  sx={{
                    width: { xs: "auto", tablet: 120 },
                    ml: { xs: "auto", tablet: 0 },
                    flexShrink: 0,
                    textAlign: "right",
                  }}
                >
                  <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                    {event.userName || (event.eventSource === "Infra" ? "System" : event.eventSource || "-")}
                  </Text>
                </Box>
              </Stack>
            );
          })
        ) : (
          <Box sx={{ padding: "20px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              No activity in this region yet
            </Text>
          </Box>
        )}
      </ConsoleCard>
    </ConsolePage>
  );
};

export default ConsoleRegionHomePage;
