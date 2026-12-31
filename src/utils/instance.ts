import { ResourceInstance } from "src/types/resourceInstance";

function checkBYOADeploymentInstance(instance: ResourceInstance) {
  if (
    instance.awsAccountID ||
    instance.gcpProjectID ||
    instance.azureSubscriptionID ||
    instance.ociTenancyID ||
    instance.nebiusTenantID
  )
    return true;

  return false;
}

export { checkBYOADeploymentInstance };

const getParameterMap = (params: unknown): Record<string, unknown> =>
  params !== null && typeof params === "object" && !Array.isArray(params) ? (params as Record<string, unknown>) : {};

/**
 * Combines launch-time inputs with rendered results.
 * Rendered results take precedence when both sources contain the same key.
 */

export const getResultParams = (instance?: {
  result_params?: Record<string, any> | unknown;
  launch_input_params?: Record<string, any> | unknown;
}): Record<string, any> => {
  const launchParams = getParameterMap(instance?.launch_input_params);
  const resultParams = getParameterMap(instance?.result_params);
  return { ...launchParams, ...resultParams };
};

export const isPrivateLinkEnabled = (resultParams?: Record<string, any> | null): boolean =>
  resultParams?.private_link === true || resultParams?.private_link === "true";
