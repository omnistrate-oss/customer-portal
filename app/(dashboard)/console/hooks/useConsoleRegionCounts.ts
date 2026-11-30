import { useMemo } from "react";
import useInstances from "app/(dashboard)/instances/hooks/useInstances";

import { useGlobalData } from "src/providers/GlobalDataProvider";

import { CONSOLE_SERVICES } from "../registry/services";
import { CONSOLE_CLOUD_PROVIDER, offeringMatchesService } from "../utils";

export type RegionCounts = Record<string, number>;

/**
 * Counts instances per region, for every console service and in total. Instances carry no
 * service or plan ID, so the subscription of each instance identifies its service.
 */
const useConsoleRegionCounts = () => {
  const { serviceOfferings, subscriptionsObj } = useGlobalData();
  const instancesQuery = useInstances({ onlyInstances: true });

  const counts = useMemo(() => {
    const byService: Record<string, RegionCounts> = {};
    const total: RegionCounts = {};
    const planToService = new Map<string, string>();
    CONSOLE_SERVICES.forEach((service) => {
      byService[service.slug] = {};
      serviceOfferings
        .filter((offering) => offeringMatchesService(offering, service))
        .forEach((offering) => planToService.set(`${offering.serviceId}:${offering.productTierID}`, service.slug));
    });
    (instancesQuery.data || []).forEach((instance) => {
      if (!instance.region) return;
      if (instance.cloud_provider && instance.cloud_provider !== CONSOLE_CLOUD_PROVIDER) return;
      const subscription = subscriptionsObj[instance.subscriptionId as string];
      const slug = subscription
        ? planToService.get(`${subscription.serviceId}:${subscription.productTierId}`)
        : undefined;
      if (!slug) return;
      byService[slug][instance.region] = (byService[slug][instance.region] || 0) + 1;
      total[instance.region] = (total[instance.region] || 0) + 1;
    });
    return { byService, total };
  }, [instancesQuery.data, serviceOfferings, subscriptionsObj]);

  return { ...counts, isPending: instancesQuery.isPending };
};

export default useConsoleRegionCounts;

/**
 * The region the console opens on: the stored region when it is still offered, otherwise the
 * region with the most instances, otherwise the first offered region.
 */
export const pickDefaultRegion = (
  regions: string[],
  storedRegion: string | null | undefined,
  totals: RegionCounts
): string | undefined => {
  if (storedRegion && regions.includes(storedRegion)) return storedRegion;
  const busiest = regions.reduce<string | undefined>(
    (best, region) => ((totals[region] || 0) > (best ? totals[best] || 0 : 0) ? region : best),
    undefined
  );
  return busiest || regions[0];
};
