import { useMemo } from "react";

import useFeatureFlags from "src/hooks/useFeatureFlags";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { ResourceInstance } from "src/types/resourceInstance";
import { ServiceOffering } from "src/types/serviceOffering";
import { Subscription } from "src/types/subscription";
import {
  getEnumFromUserRoleString,
  isOperationAllowedByRBAC,
  operationEnum,
  viewEnum,
} from "src/utils/isAllowedByRBAC";

import { getConsoleService } from "../registry/services";
import { getOfferingRegions } from "../utils";

import { useConsoleServiceOfferings } from "./useConsoleOfferings";
import useConsoleRegion from "./useConsoleRegion";

/** Resolves the service and region of a `/console/[region]/[service]` route. */
const useConsoleService = (serviceSlug: string) => {
  const service = getConsoleService(serviceSlug);
  const { region, regions, isKnownRegion } = useConsoleRegion();
  const offerings = useConsoleServiceOfferings(service);
  const { isServiceOfferingsPending, isSubscriptionsPending } = useGlobalData();

  const regionOfferings = useMemo(
    () => offerings.filter((offering) => !!region && getOfferingRegions(offering).includes(region)),
    [offerings, region]
  );

  return {
    service,
    region: region || "",
    regions,
    isKnownRegion,
    offerings,
    regionOfferings,
    isPending: isServiceOfferingsPending || isSubscriptionsPending,
  };
};

export default useConsoleService;

export type InstanceContext = {
  subscription?: Subscription;
  offering?: ServiceOffering;
  resourceKey?: string;
  resourceName?: string;
};

/** Finds the subscription, offering and resource that an instance belongs to. */
export const useInstanceContext = (instance?: ResourceInstance): InstanceContext => {
  const { subscriptionsObj, serviceOfferingsObj } = useGlobalData();

  return useMemo(() => {
    if (!instance) return {};
    const subscription = subscriptionsObj[instance.subscriptionId as string];
    const offering = subscription
      ? serviceOfferingsObj[subscription.serviceId]?.[subscription.productTierId]
      : undefined;
    const resource = offering?.resourceParameters.find((item) => item.resourceId === instance.resourceID);
    return { subscription, offering, resourceKey: resource?.urlKey, resourceName: resource?.name };
  }, [instance, subscriptionsObj, serviceOfferingsObj]);
};

/** Returns whether the subscription role may run an operation on instances, and the reason when it may not. */
export const useInstancePermission = (
  subscription: Subscription | undefined,
  operation: "Create" | "Update" | "Delete"
): { allowed: boolean; reason: string } => {
  const { consumptionSubscriptionAdminRBAC } = useFeatureFlags();
  const role = getEnumFromUserRoleString(subscription?.roleType);
  const allowed = isOperationAllowedByRBAC(operationEnum[operation], role, viewEnum.Access_Resources, {
    consumptionSubscriptionAdminRBAC,
  });
  const verb = operation === "Create" ? "create" : operation === "Update" ? "modify" : "delete";
  return { allowed, reason: allowed ? "" : `Your role does not allow you to ${verb} instances` };
};
