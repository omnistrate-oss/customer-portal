import { useMemo, useState } from "react";
import useAuditLogs from "app/(dashboard)/audit-logs/hooks/useAuditLogs";
import useInstances from "app/(dashboard)/instances/hooks/useInstances";

import { useGlobalData } from "src/providers/GlobalDataProvider";
import { AuditEvent } from "src/types/auditEvent";
import { ResourceInstance } from "src/types/resourceInstance";

import { CONSOLE_SERVICES } from "../../registry/services";
import { ConsoleServiceDefinition } from "../../registry/types";
import {
  CONSOLE_CLOUD_PROVIDER,
  ConsoleStatusTone,
  getConsoleStatus,
  getDeploymentMode,
  getInstanceName,
  getOfferingRegions,
  getResultParams,
  offeringMatchesService,
} from "../../utils";

import { MAP_REGIONS, REGION_LOCATIONS, RegionLocation } from "./regionLocations";

export type MapCluster = {
  id: string;
  name: string;
  region: string;
  service: ConsoleServiceDefinition;
  status: string;
  statusLabel: string;
  tone: ConsoleStatusTone;
  mode: string | undefined;
  params: Record<string, unknown>;
  instance: ResourceInstance;
};

export type MapRegion = {
  region: string;
  location: RegionLocation;
  /** True when at least one console service is offered in the region */
  offered: boolean;
  clusters: MapCluster[];
  /** Clusters in an error state or in an unknown state */
  attention: number;
  /** Clusters that are being provisioned, updated, started, stopped or deleted */
  changing: number;
  /** Audit events of the region, newest first */
  events: AuditEvent[];
  /** Audit events of the last 24 hours */
  recentEventCount: number;
};

export const needsAttention = (cluster: MapCluster) =>
  cluster.tone === "danger" || cluster.status === "UNKNOWN" || !cluster.status;

export const isChanging = (cluster: MapCluster) => cluster.tone === "info" || cluster.tone === "warning";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Collects the customer's console clusters by region, together with the audit events of each
 * region. It uses the same instance list, subscriptions and audit log as the region home page.
 */
const useMapData = () => {
  const { serviceOfferings, subscriptionsObj, isServiceOfferingsPending, isSubscriptionsPending } = useGlobalData();
  const instancesQuery = useInstances({ onlyInstances: true });
  const auditQuery = useAuditLogs({ eventSourceTypes: ["Customer", "Infra", "Maintenance"], pageSize: 50 });
  // The reference time of "the last 24 hours", taken once and again on every refresh
  const [now, setNow] = useState(() => Date.now());

  const clusters = useMemo<MapCluster[]>(() => {
    const planServices = new Map<string, ConsoleServiceDefinition>();
    CONSOLE_SERVICES.forEach((service) => {
      serviceOfferings
        .filter((offering) => offeringMatchesService(offering, service))
        .forEach((offering) => planServices.set(`${offering.serviceId}:${offering.productTierID}`, service));
    });
    return (instancesQuery.data || []).flatMap((instance) => {
      if (instance.cloud_provider && instance.cloud_provider !== CONSOLE_CLOUD_PROVIDER) return [];
      const subscription = subscriptionsObj[instance.subscriptionId as string];
      const service = subscription && planServices.get(`${subscription.serviceId}:${subscription.productTierId}`);
      if (!service || !instance.region) return [];
      const params = getResultParams(instance);
      const { label, tone } = getConsoleStatus(instance.status);
      return [
        {
          id: instance.id as string,
          name: getInstanceName(instance, service),
          region: instance.region,
          service,
          status: instance.status || "UNKNOWN",
          statusLabel: label,
          tone,
          mode: getDeploymentMode(service, params),
          params,
          instance,
        },
      ];
    });
  }, [instancesQuery.data, serviceOfferings, subscriptionsObj]);

  const offeredRegions = useMemo(() => {
    const offered = new Set<string>();
    serviceOfferings
      .filter((offering) => CONSOLE_SERVICES.some((service) => offeringMatchesService(offering, service)))
      .forEach((offering) => getOfferingRegions(offering).forEach((region) => offered.add(region)));
    return offered;
  }, [serviceOfferings]);

  const regions = useMemo<MapRegion[]>(() => {
    const events = (auditQuery.data?.pages || []).flatMap((page) => page.events || []);
    const clusterRegion = new Map(clusters.map((cluster) => [cluster.id, cluster.region]));
    const names = [...new Set([...MAP_REGIONS, ...offeredRegions, ...clusters.map((cluster) => cluster.region)])];
    return names
      .filter((region) => REGION_LOCATIONS[region])
      .map((region) => {
        const regionClusters = clusters.filter((cluster) => cluster.region === region);
        const regionEvents = events.filter(
          (event) =>
            event.region === region ||
            (!!event.resourceInstanceId && clusterRegion.get(event.resourceInstanceId) === region)
        );
        return {
          region,
          location: REGION_LOCATIONS[region],
          offered: offeredRegions.has(region),
          clusters: regionClusters,
          attention: regionClusters.filter(needsAttention).length,
          changing: regionClusters.filter(isChanging).length,
          events: regionEvents,
          recentEventCount: regionEvents.filter(
            (event) => !!event.time && now - new Date(event.time).getTime() < DAY_MS
          ).length,
        };
      });
  }, [auditQuery.data, clusters, offeredRegions, now]);

  return {
    clusters,
    regions,
    isPending: isServiceOfferingsPending || isSubscriptionsPending || instancesQuery.isPending,
    isEventsPending: auditQuery.isPending,
    refetch: () => {
      setNow(Date.now());
      instancesQuery.refetch();
      auditQuery.refetch();
    },
  };
};

export default useMapData;
