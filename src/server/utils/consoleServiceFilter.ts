import { isConsoleServiceName } from "src/constants/consoleServiceMatch";

/**
 * Hides every service that is not an NMC² console service from the portal while the console
 * layout is active. The API proxy (pages/api/action.js) applies it to every request and response,
 * so hidden services never reach the browser:
 *
 * - A record that names a hidden service, plan, subscription or resource is removed from every
 *   list in a response, such as offerings, subscriptions, instances, snapshots and audit events.
 * - A response that is itself such a record, such as a hidden instance, becomes a 404.
 * - A request whose path or query names a hidden service, plan or subscription is answered with
 *   a 404 without reaching the backend.
 *
 * A service is visible when its name matches a pattern in src/constants/consoleServiceMatch.ts.
 * The visibility sets come from the user's offerings and subscriptions; without them, records are
 * still filtered by their service name.
 */
export type ConsoleVisibility = {
  hiddenServiceIds: Set<string>;
  hiddenServiceKeys: Set<string>;
  hiddenProductTierIds: Set<string>;
  hiddenSubscriptionIds: Set<string>;
  hiddenResourceIds: Set<string>;
};

type OfferingInput = {
  serviceId?: string;
  serviceName?: string;
  serviceURLKey?: string;
  productTierID?: string;
  resourceParameters?: { resourceId?: string }[];
};
type ServiceInput = OfferingInput & { offerings?: OfferingInput[] };
type SubscriptionInput = { id?: string; serviceId?: string; serviceName?: string };

const add = (set: Set<string>, value: unknown) => {
  if (typeof value === "string" && value) set.add(value);
};

export const emptyConsoleVisibility = (): ConsoleVisibility => ({
  hiddenServiceIds: new Set(),
  hiddenServiceKeys: new Set(),
  hiddenProductTierIds: new Set(),
  hiddenSubscriptionIds: new Set(),
  hiddenResourceIds: new Set(),
});

/** Collects the IDs of the hidden services and of their plans, resources and subscriptions */
export const buildConsoleVisibility = (
  services: ServiceInput[] = [],
  subscriptions: SubscriptionInput[] = []
): ConsoleVisibility => {
  const visibility = emptyConsoleVisibility();
  services.forEach((service) => {
    if (isConsoleServiceName(service.serviceName)) return;
    add(visibility.hiddenServiceIds, service.serviceId);
    add(visibility.hiddenServiceKeys, service.serviceURLKey);
    (service.offerings || []).forEach((offering) => {
      add(visibility.hiddenServiceKeys, offering.serviceURLKey);
      add(visibility.hiddenProductTierIds, offering.productTierID);
      (offering.resourceParameters || []).forEach((resource) => add(visibility.hiddenResourceIds, resource.resourceId));
    });
  });
  subscriptions.forEach((subscription) => {
    const hidden =
      (typeof subscription.serviceId === "string" && visibility.hiddenServiceIds.has(subscription.serviceId)) ||
      (typeof subscription.serviceName === "string" && !isConsoleServiceName(subscription.serviceName));
    if (hidden) {
      add(visibility.hiddenSubscriptionIds, subscription.id);
      add(visibility.hiddenServiceIds, subscription.serviceId);
    }
  });
  return visibility;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const inSet = (set: Set<string>, value: unknown) => typeof value === "string" && set.has(value);

/** Whether a record names a hidden service, by name or through one of the hidden IDs */
export const isHiddenRecord = (record: unknown, visibility: ConsoleVisibility): boolean => {
  if (!isObject(record)) return false;
  if (typeof record.serviceName === "string" && record.serviceName && !isConsoleServiceName(record.serviceName)) {
    return true;
  }
  return (
    inSet(visibility.hiddenServiceIds, record.serviceId) ||
    inSet(visibility.hiddenServiceIds, record.serviceID) ||
    inSet(visibility.hiddenProductTierIds, record.productTierId) ||
    inSet(visibility.hiddenProductTierIds, record.productTierID) ||
    inSet(visibility.hiddenSubscriptionIds, record.subscriptionId) ||
    inSet(visibility.hiddenSubscriptionIds, record.subscriptionID) ||
    inSet(visibility.hiddenResourceIds, record.resourceID) ||
    inSet(visibility.hiddenResourceIds, record.resourceId)
  );
};

/** A copy of the payload without the hidden records in any of its lists */
export const filterConsolePayload = <T>(payload: T, visibility: ConsoleVisibility): T => {
  if (Array.isArray(payload)) {
    return payload
      .filter((item) => !isHiddenRecord(item, visibility))
      .map((item) => filterConsolePayload(item, visibility)) as T;
  }
  if (isObject(payload)) {
    return Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, filterConsolePayload(value, visibility)])
    ) as T;
  }
  return payload;
};

const ID_QUERY_KEYS = ["serviceId", "productTierId", "subscriptionId"];

/**
 * Whether a request names a hidden service, plan or subscription in its path or query. Instance
 * paths (/resource-instance/{serviceProviderId}/{serviceKey}/...) name the service by its URL key.
 */
export const isHiddenRequest = (
  endpoint: string,
  queryParams: Record<string, unknown> | undefined,
  visibility: ConsoleVisibility
): boolean => {
  const [path, embeddedQuery = ""] = endpoint.split("?");
  const segments = path.split("/").filter(Boolean);
  const hiddenIds = [visibility.hiddenServiceIds, visibility.hiddenProductTierIds, visibility.hiddenSubscriptionIds];
  if (segments.some((segment) => hiddenIds.some((set) => set.has(segment)))) return true;
  // resource-instance/{serviceProviderId}/{serviceKey}/{version}/{environment}/{model}/{plan}/{resource}
  const instanceIndex = segments.indexOf("resource-instance");
  if (instanceIndex >= 0 && segments.length >= instanceIndex + 8) {
    if (visibility.hiddenServiceKeys.has(segments[instanceIndex + 2])) return true;
  }
  const embedded = Object.fromEntries(new URLSearchParams(embeddedQuery));
  return ID_QUERY_KEYS.some((key) =>
    hiddenIds.some((set) => inSet(set, queryParams?.[key]) || inSet(set, embedded[key]))
  );
};
