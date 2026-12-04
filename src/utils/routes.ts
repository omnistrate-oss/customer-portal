import { CurrentTab } from "app/(dashboard)/instances/[serviceId]/[servicePlanId]/[resourceId]/[instanceId]/[subscriptionId]/page";

export const getDashboardRoute = () => {
  return "/dashboard";
};

export const getInstancesRoute = () => {
  return "/instances";
};

export const getInstanceSnapshotsRoute = () => {
  return "/instance-snapshots";
};

export const getSnapshotDetailsRoute = (snapshotId: string): string => {
  return `/instance-snapshots/${snapshotId}`;
};

type InstanceDetailsRouteParams = {
  serviceId: string;
  servicePlanId: string;
  resourceId: string;
  instanceId: string;
  subscriptionId: string;
  viewType?: CurrentTab;
};

export const getInstanceDetailsRoute = ({
  serviceId,
  servicePlanId,
  resourceId,
  instanceId,
  subscriptionId,
  viewType,
}: InstanceDetailsRouteParams): string => {
  let url = `/instances/${serviceId}/${servicePlanId}/${resourceId}/${instanceId}/${subscriptionId}`;
  if (viewType) {
    url = url + `?view=${viewType}`;
  }
  return url;
};

export const getCustomNetworksRoute = ({ overlay }: { overlay?: string }) => {
  if (overlay) {
    return `/custom-networks?overlay=${overlay}`;
  }

  return "/custom-networks";
};

export const getCloudAccountsRoute = ({
  serviceId,
  servicePlanId,
  subscriptionId,
}: {
  serviceId?: string;
  servicePlanId?: string;
  subscriptionId?: string;
}) => {
  if (serviceId && servicePlanId && subscriptionId) {
    return `/cloud-accounts?serviceId=${serviceId}&servicePlanId=${servicePlanId}&subscriptionId=${subscriptionId}`;
  }
  return "/cloud-accounts";
};

export type CloudAccountTab = "Account Details" | "Governance Controls";

type CloudAccountDetailsRouteParams = {
  serviceId: string;
  servicePlanId: string;
  instanceId: string;
  subscriptionId: string;
  view?: CloudAccountTab;
};

export const getCloudAccountDetailsRoute = ({
  serviceId,
  servicePlanId,
  instanceId,
  subscriptionId,
  view,
}: CloudAccountDetailsRouteParams): string => {
  const url = `/cloud-accounts/${serviceId}/${servicePlanId}/${instanceId}/${subscriptionId}`;
  return view ? `${url}?view=${encodeURIComponent(view)}` : url;
};

export const getAccessControlRoute = (userId?: string) => {
  if (userId) {
    return `/access-control?userId=${userId}`;
  }
  return "/access-control";
};

export const getEventsRoute = () => {
  return "/audit-logs";
};

export const getNotificationsRoute = () => {
  return "/alerts";
};

export const getBillingRoute = () => {
  return "/billing";
};

export const getPaymentSettingsRoute = () => {
  return "/payment-methods";
};

export const getCostExplorerRoute = () => {
  return "/cost-explorer";
};

export const getSettingsRoute = () => {
  return "/settings";
};

export const getSubscriptionsRoute = ({
  subscriptionId,
  serviceId,
  servicePlanId,
}: {
  subscriptionId?: string;
  serviceId?: string;
  servicePlanId?: string;
}) => {
  if (subscriptionId) {
    return `/subscriptions?subscriptionId=${subscriptionId}`;
  }
  if (serviceId && servicePlanId) {
    return `/subscriptions?serviceId=${serviceId}&servicePlanId=${servicePlanId}`;
  }
  return "/subscriptions";
};

export const getSigninRoute = () => {
  return "/signin";
};

export const getSignupRoute = () => {
  return "/signup";
};

export const getReleaseHistoryRoute = () => {
  return "/release-history";
};

export const getResetPasswordRoute = () => {
  return "/reset-password";
};

export const getTermsOfUseRoute = () => {
  return "/terms-of-use";
};

export const getPrivacyPolicyRoute = () => {
  return "/privacy-policy";
};

export const getCookiePolicyRoute = () => {
  return "/cookie-policy";
};

export const getConsoleRoute = (): string => {
  return "/console";
};

export const getConsoleMapRoute = (): string => {
  return "/console/map";
};

export const getConsoleRegionRoute = (region: string): string => {
  return `/console/${encodeURIComponent(region)}`;
};

export const getConsoleServiceRoute = (region: string, serviceSlug: string): string => {
  return `${getConsoleRegionRoute(region)}/${serviceSlug}`;
};

export type ConsoleBillingTab = "overview" | "usage" | "invoices" | "payment-methods";

export const getConsoleBillingRoute = (tab?: ConsoleBillingTab, subscriptionId?: string): string => {
  const params = new URLSearchParams();
  if (tab && tab !== "overview") params.set("tab", tab);
  if (subscriptionId) params.set("subscription", subscriptionId);
  const query = params.toString();
  return query ? `/console/billing?${query}` : "/console/billing";
};

export const getConsoleCreateRoute = (region: string, serviceSlug: string): string => {
  return `${getConsoleServiceRoute(region, serviceSlug)}/create`;
};

export const getConsoleInstanceRoute = (
  region: string,
  serviceSlug: string,
  instanceId: string,
  tab?: string
): string => {
  const url = `${getConsoleServiceRoute(region, serviceSlug)}/${encodeURIComponent(instanceId)}`;
  return tab ? `${url}?tab=${tab}` : url;
};
