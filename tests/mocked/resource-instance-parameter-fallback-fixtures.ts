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
