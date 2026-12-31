import { components, operations } from "./schema";

export type AccountConfig = components["schemas"]["DescribeAccountConfigResult"];
export type AccountGovernanceControls = components["schemas"]["AccountGovernanceControls"];

export type SyncAccountConfigCloudNativeNetworksPayload =
  operations["account-config-api/SyncAccountConfigCloudNativeNetworks"]["requestBody"]["content"]["application/json"];

export type NebiusAccountBinding = components["schemas"]["NebiusAccountBindingResult"];
export type NebiusTenantAccountConfig = components["schemas"]["DescribeAccountConfigByNebiusTenantIDResult"];
