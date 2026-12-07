import type { AccountConfig } from "src/types/account-config";
import type { ResourceInstance } from "src/types/resourceInstance";
import { getResultParams } from "src/utils/instance";

export type DeploymentReadinessByAccountConfigId = Readonly<Record<string, boolean>>;
export type AccountConfigReadinessResult = {
  data?: AccountConfig;
  isError: boolean;
  isFetching: boolean;
  isPending: boolean;
};

const getCloudAccountConfigId = (instance: ResourceInstance): string | undefined => {
  const accountConfigId = getResultParams(instance)?.cloud_provider_account_config_id;
  return typeof accountConfigId === "string" && accountConfigId ? accountConfigId : undefined;
};

export const getPendingUpdateAccountConfigIds = (instances: ResourceInstance[]): string[] => {
  const ids = new Set<string>();

  instances.forEach((instance) => {
    if (instance.status !== "PENDING_UPDATE") return;

    const accountConfigId = getCloudAccountConfigId(instance);
    if (accountConfigId) ids.add(accountConfigId);
  });

  return Array.from(ids);
};

export const getDeploymentReadinessByAccountConfigId = (
  accountConfigIds: string[],
  results: AccountConfigReadinessResult[]
): DeploymentReadinessByAccountConfigId =>
  results.reduce<Record<string, boolean>>((readinessById, result, index) => {
    if (result.isPending || result.isFetching || result.isError) return readinessById;

    if (result.data?.isDeploymentReady === true) {
      readinessById[accountConfigIds[index]] = true;
    }

    return readinessById;
  }, {});

export const isCloudAccountDeploymentEligible = (
  instance: ResourceInstance,
  deploymentReadinessByAccountConfigId: DeploymentReadinessByAccountConfigId
): boolean => {
  if (instance.status === "READY") return true;
  if (instance.status !== "PENDING_UPDATE") return false;

  const accountConfigId = getCloudAccountConfigId(instance);
  return accountConfigId ? deploymentReadinessByAccountConfigId[accountConfigId] === true : false;
};
