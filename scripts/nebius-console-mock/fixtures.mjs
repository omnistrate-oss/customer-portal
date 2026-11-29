// Fixture data for the local Nebius console mock backend.
// The values mirror the shape of the customer API responses for the
// "Postgres" service on Nebius. They contain no credentials or tokens.

export const NEBIUS_REGIONS = [
  "eu-north1",
  "eu-north2",
  "eu-west1",
  "eu-west2",
  "eu-south1",
  "uk-south1",
  "uk-south2",
  "us-central1",
  "us-north1",
  "me-west1",
];

export const providerUser = {
  id: "user-provider-mock",
  email: "provider@example.com",
  name: "Provider Admin",
  orgId: "org-t4jxdhqmcq",
  orgName: "Nebius Data Services",
  orgDescription: "Managed data services on Nebius AI Cloud",
  orgSupportEmail: "support@example.com",
  orgLogoURL: "",
  orgFavIconURL: "",
  orgURL: "https://example.com",
  roleType: "root",
  status: "ACTIVE",
};

export const customerUser = {
  id: "user-customer-mock",
  email: "jane.doe@example.com",
  name: "Jane Doe",
  orgId: "org-customer-mock",
  orgName: "Example Corp",
  roleType: "root",
  status: "ACTIVE",
  enabled: true,
  featureFlags: {},
};

const SERVICE_ID = "s-ZPCyCzVQ2b";
const PRODUCT_TIER_ID = "pt-FIQLLlu67N";
const RESOURCE_ID = "r-postgresMock1";

export const serviceOfferings = {
  services: [
    {
      serviceId: SERVICE_ID,
      serviceName: "Postgres",
      serviceDescription: "Managed PostgreSQL on Nebius",
      serviceOrgId: "org-t4jxdhqmcq",
      serviceProviderId: "org-t4jxdhqmcq",
      serviceProviderName: "Nebius Data Services",
      serviceURLKey: "postgres",
      createdAt: "2026-11-20T10:00:00Z",
      isDeprecated: false,
      offerings: [
        {
          AutoApproveSubscription: true,
          productTierID: PRODUCT_TIER_ID,
          productTierName: "Postgres Karpenter",
          productTierURLKey: "postgres-karpenter",
          productTierVersion: "1.0",
          productTierType: "OMNISTRATE_DEDICATED_TENANCY",
          productTierDescription: "Dedicated PostgreSQL clusters on Nebius Managed Kubernetes",
          productTierPlanDescription: "",
          productTierDocumentation: "",
          productTierSupport: "",
          productTierPricing: {},
          productTierFeatures: [],
          cloudProviders: ["nebius"],
          nebiusRegions: NEBIUS_REGIONS,
          awsRegions: [],
          gcpRegions: [],
          azureRegions: [],
          ociRegions: [],
          supportsPublicNetwork: false,
          resourceParameters: [
            {
              resourceId: RESOURCE_ID,
              name: "Postgres",
              urlKey: "postgres",
              resourceType: "HelmChart",
              isBackupEnabled: false,
              isDeprecated: false,
            },
          ],
          serviceAPIID: "sa-mock",
          serviceAPIVersion: "v1",
          serviceEnvironmentID: "se-clOUGzVtkZ",
          serviceEnvironmentName: "Dev",
          serviceEnvironmentType: "DEV",
          serviceEnvironmentURLKey: "dev",
          serviceEnvironmentVisibility: "PUBLIC",
          serviceLogoURL: "",
          serviceModelID: "sm-mock",
          serviceModelName: "Hosted",
          serviceModelStatus: "READY",
          serviceModelType: "OMNISTRATE_HOSTED",
          serviceModelURLKey: "hosted",
        },
      ],
    },
  ],
};

export const subscriptions = {
  subscriptions: [
    {
      id: "sub-nebiusMock1",
      serviceId: SERVICE_ID,
      productTierId: PRODUCT_TIER_ID,
      productTierName: "Postgres Karpenter",
      serviceName: "Postgres",
      serviceLogoURL: "",
      serviceOrgId: "org-t4jxdhqmcq",
      serviceOrgName: "Nebius Data Services",
      roleType: "root",
      rootUserId: customerUser.id,
      rootUserName: customerUser.name,
      subscriptionOwnerName: customerUser.name,
      status: "ACTIVE",
      cloudProviderNames: ["nebius"],
      createdAt: "2026-11-21T09:00:00Z",
      defaultSubscription: true,
      accountConfigIdentityId: "",
      paymentMethodConfigured: true,
    },
  ],
};

const param = (key, displayName, type, extra = {}) => ({
  key,
  displayName,
  description: extra.description || "",
  type,
  required: false,
  modifiable: false,
  custom: true,
  isList: false,
  tabIndex: extra.tabIndex || 0,
  ...extra,
});

const createInputParameters = [
  param("cloud_provider", "Cloud Provider", "String", { custom: false, required: true, tabIndex: 1 }),
  param("region", "Region", "String", { custom: false, required: true, tabIndex: 2 }),
  param("postgresqlUsername", "Username", "String", {
    defaultValue: "app",
    description: "Name of the database owner role",
    tabIndex: 3,
  }),
  param("postgresqlPassword", "Password", "Password", {
    required: true,
    description: "Password for the database owner role",
    tabIndex: 4,
  }),
  param("postgresqlDatabase", "Database", "String", {
    defaultValue: "app",
    description: "Name of the initial database",
    tabIndex: 5,
  }),
  param("memberCount", "Member Count", "Float64", {
    defaultValue: "1",
    modifiable: true,
    description: "Number of PostgreSQL instances in the cluster (1 to 5)",
    tabIndex: 6,
  }),
  param("storageGiB", "Storage (GiB)", "Float64", {
    defaultValue: "10",
    modifiable: true,
    description: "Persistent volume size per instance",
    tabIndex: 7,
  }),
  param("karpenterNodePool", "Node Pool", "String", {
    defaultValue: "nebius-cpu-d3-2vcpu-8gb",
    options: [
      "nebius-cpu-d3-2vcpu-8gb",
      "nebius-cpu-d3-4vcpu-16gb",
      "nebius-cpu-d3-8vcpu-32gb",
      "nebius-cpu-d3-16vcpu-64gb",
    ],
    description: "Node pool that hosts the PostgreSQL pods",
    tabIndex: 8,
  }),
];

const outputParameters = [
  ["postgresqlUsername", "Username"],
  ["postgresqlDatabase", "Database"],
  ["memberCount", "Member Count"],
  ["storageGiB", "Storage (GiB)"],
  ["karpenterNodePool", "Node Pool"],
].map(([key, displayName]) => ({ key, displayName, description: "", type: "String", custom: true, isList: false }));

export const resourceSchema = {
  apis: [
    { verb: "CREATE", inputParameters: createInputParameters, outputParameters: [] },
    { verb: "DESCRIBE", inputParameters: [], outputParameters },
    {
      verb: "UPDATE",
      inputParameters: createInputParameters.filter((p) => p.modifiable),
      outputParameters: [],
    },
    { verb: "DELETE", inputParameters: [], outputParameters: [] },
    { verb: "LIST", inputParameters: [], outputParameters },
  ],
};

export const buildInstance = ({ id, name, region, status, createdAt, params, customTags }) => {
  const resultParams = {
    cloud_provider: "nebius",
    region,
    postgresqlUsername: "app",
    postgresqlDatabase: "app",
    memberCount: 1,
    storageGiB: 10,
    karpenterNodePool: "nebius-cpu-d3-2vcpu-8gb",
    ...params,
  };
  delete resultParams.postgresqlPassword;
  const members = Number(resultParams.memberCount) || 1;
  const running = status === "RUNNING";
  return {
    id,
    resourceID: RESOURCE_ID,
    subscriptionId: "sub-nebiusMock1",
    status,
    region,
    cloud_provider: "nebius",
    // The tenant ID is present in the API response. The Nebius console layout must never show it.
    nebiusTenantID: "tenant-e00a5fz6e9gkzr7emn",
    network_type: "PRIVATE",
    active: true,
    created_at: createdAt,
    last_modified_at: createdAt,
    createdByUserName: customerUser.name,
    highAvailability: members > 1,
    autoscalingEnabled: false,
    serverlessEnabled: false,
    instanceLoadStatus: running ? "LOAD_NORMAL" : "UNKNOWN",
    result_params: resultParams,
    customTags: customTags || (name ? [{ key: "name", value: name }] : []),
    productTierFeatures: {},
    tierVersion: "1.0",
    detailedNetworkTopology: {
      [RESOURCE_ID]: {
        resourceName: "Postgres",
        resourceKey: "postgres",
        resourceType: "HelmChart",
        main: true,
        hasCompute: true,
        isJob: false,
        disabled: false,
        publiclyAccessible: false,
        networkingType: "PRIVATE",
        allowedIPRanges: [],
        clusterEndpoint: "",
        clusterPorts: [5432],
        additionalEndpoints: {
          writer: {
            endpoint: `${id}-rw.postgres.${region}.internal`,
            networkingType: "PRIVATE",
            openPorts: [5432],
            primary: true,
            healthStatus: running ? "HEALTHY" : "UNKNOWN",
          },
          reader: {
            endpoint: `${id}-ro.postgres.${region}.internal`,
            networkingType: "PRIVATE",
            openPorts: [5432],
            primary: false,
            healthStatus: running ? "HEALTHY" : "UNKNOWN",
          },
        },
        nodes: Array.from({ length: members }, (_, i) => ({
          id: `${id}-${i + 1}`,
          endpoint: `${id}-${i + 1}.postgres.${region}.internal`,
          ports: [5432],
          availabilityZone: `${region}-a`,
          status: running ? "RUNNING" : "DEPLOYING",
          healthStatus: running ? "HEALTHY" : "UNKNOWN",
          storageSize: Number(resultParams.storageGiB) || 10,
        })),
      },
    },
  };
};

export const initialInstances = () => [
  buildInstance({
    id: "instance-2gn6cbyor",
    name: "orders-db",
    region: "us-north1",
    status: "RUNNING",
    createdAt: "2026-11-28T18:42:11Z",
    params: { memberCount: 1, storageGiB: 10 },
  }),
  buildInstance({
    id: "instance-k7d2pq9xm",
    name: "analytics-pg",
    region: "us-north1",
    status: "DEPLOYING",
    createdAt: "2026-11-29T08:15:40Z",
    params: { memberCount: 3, storageGiB: 50, karpenterNodePool: "nebius-cpu-d3-4vcpu-16gb" },
  }),
  buildInstance({
    id: "instance-m3w8zr1ta",
    name: "staging-pg",
    region: "eu-north1",
    status: "STOPPED",
    createdAt: "2026-11-25T12:03:09Z",
    params: { memberCount: 2, storageGiB: 20 },
  }),
];
