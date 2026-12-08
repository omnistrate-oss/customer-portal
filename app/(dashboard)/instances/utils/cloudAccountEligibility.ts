import type { AccountConfig } from "src/types/account-config";
import type { ResourceInstance } from "src/types/resourceInstance";
import type { Subscription } from "src/types/subscription";
import { getResultParams } from "src/utils/instance";

export type AccountConfigsById = Readonly<Record<string, AccountConfig | undefined>>;

export type CloudAccountScope = {
  serviceId: string;
  servicePlanId: string;
  subscriptionId: string;
};

const getInstanceStatus = (instance: ResourceInstance): string => String(instance.status ?? "").toUpperCase();

const getCloudAccountConfigId = (instance: ResourceInstance): string | undefined => {
  const accountConfigId = getResultParams(instance)?.cloud_provider_account_config_id;
  return typeof accountConfigId === "string" && accountConfigId ? accountConfigId : undefined;
};

/**
 * Whether a cloud account belongs to the selected Product, Plan and Subscription. Readiness
 * requests are scoped by these (not by cloud provider), so switching cloud provider reuses them.
 */
export const isCloudAccountInScope = (
  instance: ResourceInstance,
  scope: CloudAccountScope,
  subscriptionsObj: Readonly<Record<string, Subscription | undefined>>
): boolean => {
  const { serviceId, servicePlanId, subscriptionId } = scope;
  if (!serviceId || !servicePlanId || !subscriptionId || instance.subscriptionId !== subscriptionId) return false;

  const subscription = subscriptionsObj[subscriptionId];
  return subscription?.serviceId === serviceId && subscription?.productTierId === servicePlanId;
};

/** Account configuration IDs to fetch: only instances in PENDING_UPDATE need a readiness check. */
export const getPendingUpdateAccountConfigIds = (instances: ResourceInstance[]): string[] => {
  const ids = new Set<string>();

  instances.forEach((instance) => {
    if (getInstanceStatus(instance) !== "PENDING_UPDATE") return;

    const accountConfigId = getCloudAccountConfigId(instance);
    if (accountConfigId) ids.add(accountConfigId);
  });

  return Array.from(ids);
};

/**
 * READY cloud accounts are eligible without an account configuration request.
 * A PENDING_UPDATE cloud account is eligible only when its account configuration reports
 * `isDeploymentReady: true`. Every other status is ineligible.
 */
export const isCloudAccountDeploymentEligible = (
  instance: ResourceInstance,
  accountConfigsById: AccountConfigsById
): boolean => {
  const instanceStatus = getInstanceStatus(instance);

  if (instanceStatus === "READY") return true;
  if (instanceStatus !== "PENDING_UPDATE") return false;

  const accountConfigId = getCloudAccountConfigId(instance);
  return accountConfigId ? accountConfigsById[accountConfigId]?.isDeploymentReady === true : false;
};
