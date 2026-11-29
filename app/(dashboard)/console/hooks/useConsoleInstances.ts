import { useMemo } from "react";
import useInstances from "app/(dashboard)/instances/hooks/useInstances";

import { useGlobalData } from "src/providers/GlobalDataProvider";
import { ResourceInstance } from "src/types/resourceInstance";

import { ConsoleServiceDefinition } from "../registry/types";
import { CONSOLE_CLOUD_PROVIDER } from "../utils";

import { useConsoleServiceOfferings } from "./useConsoleOfferings";

/** Lists the instances of one console service in one region. */
const useConsoleInstances = (service: ConsoleServiceDefinition | undefined, region: string | undefined) => {
  const { subscriptionsObj } = useGlobalData();
  const offerings = useConsoleServiceOfferings(service);
  const instancesQuery = useInstances({ onlyInstances: true });

  const instances = useMemo<ResourceInstance[]>(() => {
    const planKeys = new Set(offerings.map((offering) => `${offering.serviceId}:${offering.productTierID}`));
    return (instancesQuery.data || []).filter((instance) => {
      const subscription = subscriptionsObj[instance.subscriptionId as string];
      if (!subscription) return false;
      if (!planKeys.has(`${subscription.serviceId}:${subscription.productTierId}`)) return false;
      if (instance.cloud_provider && instance.cloud_provider !== CONSOLE_CLOUD_PROVIDER) return false;
      return instance.region === region;
    });
  }, [instancesQuery.data, offerings, subscriptionsObj, region]);

  return { ...instancesQuery, instances };
};

export default useConsoleInstances;
