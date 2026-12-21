import type { ResourceInstance } from "src/types/resourceInstance";
import type { ServiceOffering } from "src/types/serviceOffering";
import type { Subscription } from "src/types/subscription";

export const parameterFallbackIds = {
  service: "service-parameter-fallback",
  plan: "plan-parameter-fallback",
  resource: "resource-parameter-fallback",
  instance: "instance-parameter-fallback",
  subscription: "subscription-parameter-fallback",
} as const;

const parameterSchemas = [
  {
    key: "launchOnly",
    displayName: "Launch only parameter",
    description: "A parameter restored from launch inputs when results are partial.",
    type: "STRING",
    custom: true,
    isList: false,
    modifiable: true,
    required: false,
    tabIndex: 1,
  },
  {
    key: "shared",
    displayName: "Shared parameter",
    description: "A parameter present in both sources, where the result value must win.",
    type: "STRING",
    custom: true,
    isList: false,
    modifiable: true,
    required: false,
    tabIndex: 2,
  },
  {
    key: "resultOnly",
    displayName: "Result only parameter",
    description: "A parameter available only in rendered results.",
    type: "STRING",
    custom: true,
    isList: false,
    modifiable: true,
    required: false,
    tabIndex: 3,
  },
];

export const parameterFallbackResourceSchema = {
  apis: [
    { verb: "CREATE", inputParameters: parameterSchemas, outputParameters: [] },
    { verb: "UPDATE", inputParameters: parameterSchemas, outputParameters: [] },
    { verb: "DESCRIBE", inputParameters: [], outputParameters: parameterSchemas },
  ],
};

export const parameterFallbackSubscription = {
  id: parameterFallbackIds.subscription,
  serviceId: parameterFallbackIds.service,
  productTierId: parameterFallbackIds.plan,
  serviceName: "Parameter Fallback Product",
  productTierName: "Parameter Fallback Plan",
  subscriptionOwnerName: "Parameter Test User",
  roleType: "root",
  status: "ACTIVE",
  paymentMethodConfigured: true,
} as Subscription;

export const parameterFallbackOffering = {
  serviceId: parameterFallbackIds.service,
  serviceName: parameterFallbackSubscription.serviceName,
  serviceDescription: "Product used to verify resource instance parameter fallback behavior.",
  createdAt: "2026-12-04T00:00:00Z",
  serviceProviderId: "provider-parameter-fallback",
  serviceURLKey: "parameter-fallback",
  serviceAPIVersion: "v1",
  serviceEnvironmentURLKey: "production",
  serviceModelURLKey: "customer-hosted",
  productTierID: parameterFallbackIds.plan,
  productTierName: parameterFallbackSubscription.productTierName,
  productTierURLKey: "parameter-fallback-plan",
  productTierType: "OMNISTRATE_DEDICATED_TENANCY",
  serviceModelType: "CUSTOMER_HOSTED",
  cloudProviders: ["aws"],
  supportsPublicNetwork: true,
  resourceParameters: [
    {
      resourceId: parameterFallbackIds.resource,
      name: "Postgres",
      urlKey: "postgres",
      resourceType: "Kustomize",
    },
  ],
} as ServiceOffering;

export const parameterFallbackServiceOfferingResponse = {
  services: [
    {
      serviceId: parameterFallbackOffering.serviceId,
      serviceName: parameterFallbackOffering.serviceName,
      serviceDescription: parameterFallbackOffering.serviceDescription,
      createdAt: parameterFallbackOffering.createdAt,
      offerings: [
        {
          serviceProviderId: parameterFallbackOffering.serviceProviderId,
          serviceURLKey: parameterFallbackOffering.serviceURLKey,
          serviceAPIVersion: parameterFallbackOffering.serviceAPIVersion,
          serviceEnvironmentURLKey: parameterFallbackOffering.serviceEnvironmentURLKey,
          serviceModelURLKey: parameterFallbackOffering.serviceModelURLKey,
          productTierID: parameterFallbackOffering.productTierID,
          productTierName: parameterFallbackOffering.productTierName,
          productTierURLKey: parameterFallbackOffering.productTierURLKey,
          productTierType: parameterFallbackOffering.productTierType,
          serviceModelType: parameterFallbackOffering.serviceModelType,
          cloudProviders: parameterFallbackOffering.cloudProviders,
          supportsPublicNetwork: parameterFallbackOffering.supportsPublicNetwork,
          resourceParameters: parameterFallbackOffering.resourceParameters,
        },
      ],
    },
  ],
};

type ParameterSources = {
  launchInputParams?: Record<string, unknown> | null;
  resultParams?: Record<string, unknown> | null;
};

export const createParameterFallbackInstance = ({
  launchInputParams = null,
  resultParams = null,
}: ParameterSources = {}): ResourceInstance =>
  ({
    id: parameterFallbackIds.instance,
    subscriptionId: parameterFallbackIds.subscription,
    resourceID: parameterFallbackIds.resource,
    status: "FAILED",
    cloud_provider: "aws",
    region: "us-east-1",
    network_type: "PUBLIC",
    created_at: "2026-12-04T00:00:00Z",
    last_modified_at: "2026-12-04T00:00:00Z",
    active: true,
    customTags: [],
    launch_input_params: launchInputParams,
    result_params: resultParams,
    detailedNetworkTopology: {
      [parameterFallbackIds.resource]: {
        resourceName: "Postgres",
        resourceKey: "postgres",
        main: true,
        isJob: false,
        disabled: false,
        hasCompute: false,
        clusterEndpoint: "postgres.example.com",
        networkingType: "PUBLIC",
        publiclyAccessible: true,
        allowedIPRanges: [],
        customDNSEndpoint: { enabled: false },
      },
    },
  }) as ResourceInstance;

type ModifyParameterOptions = {
  key: string;
  displayName: string;
  type: string;
  required?: boolean;
  /** Defaults to true; a non-custom parameter is one the plan defines rather than the service author. */
  custom?: boolean;
  options?: string[];
  isList?: boolean;
  /** Renders as a select of the instance ids of this resource. */
  dependentResourceID?: string;
  scope?: { cloudProviders: string[] };
  /** Exported parameters are listed in DESCRIBE outputParameters, so the UI receives their stored value. */
  exported?: boolean;
  stored?: unknown;
};

const modifyParameter = (tabIndex: number, spec: ModifyParameterOptions) => ({
  key: spec.key,
  displayName: spec.displayName,
  description: `${spec.displayName} for the deployment.`,
  type: spec.type,
  custom: spec.custom ?? true,
  isList: spec.isList ?? false,
  modifiable: true,
  required: spec.required ?? true,
  tabIndex,
  ...(spec.options ? { options: spec.options } : {}),
  ...(spec.dependentResourceID ? { dependentResourceID: spec.dependentResourceID } : {}),
  ...(spec.scope ? { scope: spec.scope } : {}),
});

/**
 * Required parameters for the modify-instance required-field specs. Parameters with `exported: true` are
 * returned by DESCRIBE (their stored value reaches the form); the others are required but write-only.
 */
export const modifyRequiredFieldSpecs: ModifyParameterOptions[] = [
  { key: "notes", displayName: "Notes", type: "STRING", required: false, exported: true, stored: "Orders cluster" },
  { key: "dbPassword", displayName: "Database password", type: "PASSWORD" },
  { key: "adminEmail", displayName: "Admin email", type: "STRING" },
  { key: "instanceSize", displayName: "Instance size", type: "STRING", options: ["Small", "Medium", "Large"] },
  { key: "enableBackups", displayName: "Enable backups", type: "BOOLEAN" },
  { key: "cpuLimit", displayName: "CPU limit", type: "FLOAT64" },
  {
    key: "allowedRegions",
    displayName: "Allowed regions",
    type: "STRING",
    isList: true,
    options: ["us-east-1", "eu-west-1"],
  },
  { key: "advancedConfig", displayName: "Advanced config", type: "ANY" },
  { key: "clusterName", displayName: "Cluster name", type: "STRING", exported: true, stored: "orders-db" },
  { key: "adminPassword", displayName: "Admin password", type: "PASSWORD", exported: true, stored: "S3cr3t-Passw0rd" },
  { key: "replicaCount", displayName: "Replica count", type: "NUMBER", exported: true, stored: 0 },
  { key: "autoScale", displayName: "Auto scale", type: "BOOLEAN", exported: true, stored: false },
  { key: "licenseKey", displayName: "License key", type: "STRING", custom: false, exported: true, stored: "lic-1234" },
  {
    key: "azureResourceGroup",
    displayName: "Azure resource group",
    type: "STRING",
    scope: { cloudProviders: ["azure"] },
  },
];

const modifyRequiredInputs = modifyRequiredFieldSpecs.map((spec, index) => modifyParameter(index + 1, spec));

export const modifyRequiredResourceSchema = {
  apis: [
    { verb: "CREATE", inputParameters: modifyRequiredInputs, outputParameters: [] },
    { verb: "UPDATE", inputParameters: modifyRequiredInputs, outputParameters: [] },
    {
      verb: "DESCRIBE",
      inputParameters: [],
      outputParameters: modifyRequiredFieldSpecs
        .filter((spec) => spec.exported)
        .map((spec, index) => modifyParameter(index + 1, spec)),
    },
  ],
};

/** An instance whose result parameters hold only the exported values, as the API returns them. */
export const createModifyRequiredInstance = (): ResourceInstance =>
  createParameterFallbackInstance({
    launchInputParams: null,
    resultParams: Object.fromEntries(
      modifyRequiredFieldSpecs.filter((spec) => spec.exported).map((spec) => [spec.key, spec.stored])
    ),
  });

/**
 * A plan upgrade added a required NUMBER parameter with no default. It is exported (listed in DESCRIBE), modifiable
 * and custom, but the instance was created before the upgrade and has no stored value for it.
 */
const addedRequiredSpec: ModifyParameterOptions = {
  key: "gpuCount",
  displayName: "GPU count",
  type: "NUMBER",
  exported: true,
};

const addedRequiredInputs = [...modifyRequiredFieldSpecs, addedRequiredSpec].map((spec, index) =>
  modifyParameter(index + 1, spec)
);

export const addedRequiredResourceSchema = {
  apis: [
    { verb: "CREATE", inputParameters: addedRequiredInputs, outputParameters: [] },
    { verb: "UPDATE", inputParameters: addedRequiredInputs, outputParameters: [] },
    {
      verb: "DESCRIBE",
      inputParameters: [],
      outputParameters: [...modifyRequiredFieldSpecs, addedRequiredSpec]
        .filter((spec) => spec.exported)
        .map((spec, index) => modifyParameter(index + 1, spec)),
    },
  ],
};

/** A second resource, so a parameter can depend on another resource's instances. It sorts after Postgres. */
export const redisResourceId = "resource-redis-parameter-fallback";
export const redisInstanceIds = ["redis-instance-1", "redis-instance-2"];

export const multiResourceServiceOfferingResponse = {
  services: parameterFallbackServiceOfferingResponse.services.map((service) => ({
    ...service,
    offerings: service.offerings.map((offering) => ({
      ...offering,
      resourceParameters: [
        ...offering.resourceParameters,
        { resourceId: redisResourceId, name: "Redis", urlKey: "redis", resourceType: "Kustomize" },
      ],
    })),
  })),
};

/** Parameters the modify form must handle for every kind of field it renders (see modify-required-fields.spec.ts). */
export const fieldKindSpecs: ModifyParameterOptions[] = [
  ...modifyRequiredFieldSpecs,
  { key: "cacheInstance", displayName: "Cache instance", type: "STRING", dependentResourceID: redisResourceId },
  {
    key: "exportedTier",
    displayName: "Exported tier",
    type: "STRING",
    options: ["Small", "Medium", "Large"],
    exported: true,
    stored: "Medium",
  },
  {
    key: "exportedRegions",
    displayName: "Exported regions",
    type: "STRING",
    isList: true,
    options: ["us-east-1", "eu-west-1"],
    exported: true,
    stored: ["us-east-1"],
  },
  { key: "exportedConfig", displayName: "Exported config", type: "ANY", exported: true, stored: '{"retries":3}' },
  { key: "exportedSecret", displayName: "Exported secret", type: "PASSWORD", exported: true, stored: "kept-secret" },
  { key: "unsetNote", displayName: "Unset note", type: "STRING", exported: true },
  { key: "unsetFlag", displayName: "Unset flag", type: "BOOLEAN", exported: true },
];

const fieldKindInputs = fieldKindSpecs.map((spec, index) => modifyParameter(index + 1, spec));

export const fieldKindResourceSchema = {
  apis: [
    { verb: "CREATE", inputParameters: fieldKindInputs, outputParameters: [] },
    { verb: "UPDATE", inputParameters: fieldKindInputs, outputParameters: [] },
    {
      verb: "DESCRIBE",
      inputParameters: [],
      outputParameters: fieldKindSpecs
        .filter((spec) => spec.exported)
        .map((spec, index) => modifyParameter(index + 1, spec)),
    },
  ],
};

export const createFieldKindInstance = (): ResourceInstance =>
  createParameterFallbackInstance({
    launchInputParams: null,
    resultParams: Object.fromEntries(
      fieldKindSpecs.filter((spec) => spec.exported && spec.stored !== undefined).map((spec) => [spec.key, spec.stored])
    ),
  });

const createFormSpecs: ModifyParameterOptions[] = [
  { key: "dbPassword", displayName: "Database password", type: "PASSWORD" },
  { key: "tier", displayName: "Tier", type: "STRING", options: ["Small", "Medium", "Large"] },
  { key: "zones", displayName: "Zones", type: "STRING", isList: true, options: ["zone-a", "zone-b"] },
  { key: "cacheInstance", displayName: "Cache instance", type: "STRING", dependentResourceID: redisResourceId },
  { key: "replicas", displayName: "Replicas", type: "NUMBER" },
  { key: "enableBackups", displayName: "Enable backups", type: "BOOLEAN" },
  { key: "notes", displayName: "Notes", type: "STRING", required: false },
];

const createFormInputs = createFormSpecs.map((spec, index) => modifyParameter(index + 1, spec));

/** CREATE form with a password, a single select, a multi-select, a dependent-resource select, a number and a boolean. */
export const createFormResourceSchema = {
  apis: [
    { verb: "CREATE", inputParameters: createFormInputs, outputParameters: [] },
    { verb: "UPDATE", inputParameters: createFormInputs, outputParameters: [] },
    { verb: "DESCRIBE", inputParameters: [], outputParameters: [] },
  ],
};
