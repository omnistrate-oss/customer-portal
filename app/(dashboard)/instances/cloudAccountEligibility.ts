import type { AccountConfig } from "src/types/account-config";
import type { ResourceInstance } from "src/types/resourceInstance";
import { getResultParams } from "src/utils/instance";

export type AccountConfigsById = Readonly<Record<string, AccountConfig | undefined>>;

const getInstanceStatus = (instance: ResourceInstance): string => String(instance.status ?? "").toUpperCase();

const getCloudAccountConfigId = (instance: ResourceInstance): string | undefined => {
  const accountConfigId = getResultParams(instance)?.cloud_provider_account_config_id;
  return typeof accountConfigId === "string" && accountConfigId ? accountConfigId : undefined;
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
  // Decision CP-1: loading, failed or missing means not ready, so nobody picks an account that can't deploy.
  return accountConfigId ? accountConfigsById[accountConfigId]?.isDeploymentReady === true : false;
};
