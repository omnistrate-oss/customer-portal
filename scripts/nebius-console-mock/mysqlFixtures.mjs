// Fixtures for the MySQL service (Percona XtraDB Cluster with HAProxy), modelled on
// /Users/aloknikhil/nebius-demo/mysql/spec.yaml, plan version 6.0.

const SERVICE_ID = "s-huBFekAwWr";
const PRODUCT_TIER_ID = "pt-7qvJo9I4xj";
const RESOURCE_ID = "r-pxcMock1";
const SUBSCRIPTION_ID = "sub-mysqlMock1";

export const MYSQL_RESOURCE_ID = RESOURCE_ID;

export const MYSQL_IMAGES = {
  "MySQL 8.0": "percona/percona-xtradb-cluster:8.0.45-36.1",
  "MySQL 8.4": "percona/percona-xtradb-cluster:8.4.8-8.1",
};

export const buildMysqlService = (regions, customerUser) => ({
  service: {
    serviceId: SERVICE_ID,
    serviceName: "MySQL",
    serviceDescription: "Managed MySQL on Nebius",
    serviceOrgId: "org-t4jxdhqmcq",
    serviceProviderId: "org-t4jxdhqmcq",
    serviceProviderName: "Nebius Data Services",
    serviceURLKey: "mysql",
    createdAt: "2026-11-27T10:00:00Z",
    isDeprecated: false,
    offerings: [
      {
        AutoApproveSubscription: true,
        productTierID: PRODUCT_TIER_ID,
        productTierName: "MySQL Karpenter",
        productTierURLKey: "mysql-karpenter",
        productTierVersion: "6.0",
        productTierType: "OMNISTRATE_DEDICATED_TENANCY",
        productTierDescription: "Percona XtraDB Cluster on Nebius Managed Kubernetes",
        productTierPlanDescription: "",
        productTierDocumentation: "",
        productTierSupport: "",
        productTierPricing: {},
        productTierFeatures: [],
        cloudProviders: ["nebius"],
        nebiusRegions: regions,
        awsRegions: [],
        gcpRegions: [],
        azureRegions: [],
        ociRegions: [],
        supportsPublicNetwork: false,
        resourceParameters: [
          {
            resourceId: RESOURCE_ID,
            name: "PXC",
            urlKey: "pxc",
            resourceType: "OperatorCRD",
            isBackupEnabled: false,
            isDeprecated: false,
          },
        ],
        serviceAPIID: "sa-mysql-mock",
        serviceAPIVersion: "v1",
        serviceEnvironmentID: "se-mysqlMockDev",
        serviceEnvironmentName: "Dev",
        serviceEnvironmentType: "DEV",
        serviceEnvironmentURLKey: "dev",
        serviceEnvironmentVisibility: "PUBLIC",
        serviceLogoURL: "",
        serviceModelID: "sm-mysql-mock",
        serviceModelName: "Hosted",
        serviceModelStatus: "READY",
        serviceModelType: "OMNISTRATE_HOSTED",
        serviceModelURLKey: "hosted",
      },
    ],
  },
  subscription: {
    id: SUBSCRIPTION_ID,
    serviceId: SERVICE_ID,
    productTierId: PRODUCT_TIER_ID,
    productTierName: "MySQL Karpenter",
    serviceName: "MySQL",
    serviceLogoURL: "",
    serviceOrgId: "org-t4jxdhqmcq",
    serviceOrgName: "Nebius Data Services",
    roleType: "root",
    rootUserId: customerUser.id,
    rootUserName: customerUser.name,
    subscriptionOwnerName: customerUser.name,
    status: "ACTIVE",
    cloudProviderNames: ["nebius"],
    createdAt: "2026-11-27T09:00:00Z",
    defaultSubscription: false,
    accountConfigIdentityId: "",
    paymentMethodConfigured: true,
  },
});

const param = (key, displayName, type, extra = {}) => ({
  key,
  displayName,
  description: "",
  type,
  required: false,
  modifiable: false,
  custom: true,
  isList: false,
  tabIndex: 0,
  ...extra,
});

const NODE_POOLS = [
  "nebius-cpu-d3-2vcpu-8gb",
  "nebius-cpu-d3-4vcpu-16gb",
  "nebius-cpu-d3-8vcpu-32gb",
  "nebius-cpu-d3-16vcpu-64gb",
];

const createInputParameters = [
  param("cloud_provider", "Cloud Provider", "String", { custom: false, required: true }),
  param("region", "Region", "String", { custom: false, required: true }),
  param("rootPassword", "Root Password", "Password", {
    required: true,
    description: "Password of the MySQL root user",
  }),
  param("appUsername", "Application Username", "String", {
    defaultValue: "app",
    regex: "^[a-zA-Z][a-zA-Z0-9_]{0,31}$",
    description: "Application user, granted all privileges on the application database",
  }),
  param("appPassword", "Application Password", "Password", {
    required: true,
    description: "Password of the application user",
  }),
  param("appDatabase", "Application Database", "String", {
    defaultValue: "app",
    description: "Application database, created at instance creation",
  }),
  param("memberCount", "Member Count", "Float64", {
    defaultValue: "1",
    options: ["1", "3"],
    modifiable: true,
    description: "Number of PXC members (1 for development, 3 for high availability)",
  }),
  param("storageGiB", "Storage (GiB)", "Float64", {
    defaultValue: "10",
    modifiable: true,
    description:
      "Storage size per member in GiB. The size can grow but cannot shrink. Growing it takes the cluster offline for a few minutes.",
  }),
  param("karpenterNodePool", "Karpenter Node Pool", "String", {
    defaultValue: NODE_POOLS[0],
    options: NODE_POOLS,
    modifiable: true,
    description: "Karpenter CPU node pool (Nebius cpu-d3 preset) for the MySQL pods",
  }),
  param("mysqlImage", "MySQL Version", "String", {
    defaultValue: MYSQL_IMAGES["MySQL 8.4"],
    labeledOptions: MYSQL_IMAGES,
    options: Object.values(MYSQL_IMAGES),
    modifiable: true,
    description: "MySQL (Percona XtraDB Cluster) version. Upgrades only; the version cannot be downgraded.",
  }),
  param("maxConnections", "Max Connections", "Float64", {
    defaultValue: "151",
    modifiable: true,
    description: "max_connections: maximum number of simultaneous client connections",
  }),
  param("waitTimeout", "Wait Timeout (seconds)", "Float64", {
    defaultValue: "28800",
    modifiable: true,
    description: "wait_timeout: seconds an idle non-interactive connection is kept open",
  }),
  param("maxAllowedPacketMiB", "Max Allowed Packet (MiB)", "Float64", {
    defaultValue: "64",
    modifiable: true,
    description: "max_allowed_packet: largest packet or row in MiB",
  }),
  param("slowQueryLog", "Slow Query Log", "String", {
    defaultValue: "OFF",
    options: ["OFF", "ON"],
    modifiable: true,
    description: "slow_query_log: write statements slower than long_query_time to the slow query log",
  }),
  param("longQueryTime", "Long Query Time (seconds)", "Float64", {
    defaultValue: "10",
    modifiable: true,
    description: "long_query_time: threshold in seconds for the slow query log",
  }),
  param("transactionIsolation", "Transaction Isolation", "String", {
    defaultValue: "REPEATABLE-READ",
    options: ["REPEATABLE-READ", "READ-COMMITTED"],
    modifiable: true,
    description: "transaction_isolation: default transaction isolation level",
  }),
];

const outputParameters = createInputParameters
  .filter((p) => p.type !== "Password" && p.custom)
  .map(({ key, displayName }) => ({ key, displayName, description: "", type: "String", custom: true, isList: false }));

export const mysqlResourceSchema = {
  apis: [
    { verb: "CREATE", inputParameters: createInputParameters, outputParameters: [] },
    { verb: "DESCRIBE", inputParameters: [], outputParameters },
    { verb: "UPDATE", inputParameters: createInputParameters.filter((p) => p.modifiable), outputParameters: [] },
    { verb: "DELETE", inputParameters: [], outputParameters: [] },
    { verb: "LIST", inputParameters: [], outputParameters },
  ],
};

// System workflows of the plan; stop and start are supported, backups are not
const SYSTEM_OPERATIONS = ["CREATE", "MODIFY", "STOP", "START", "DELETE"].map((verb) => ({
  verb,
  name: verb.toLowerCase(),
  source: "SYSTEM_WORKFLOW",
  apiParameters: [],
}));

export const buildMysqlInstance = ({ id, name, region, status, createdAt, params, customTags }) => {
  const resultParams = {
    cloud_provider: "nebius",
    region,
    appUsername: "app",
    appDatabase: "app",
    memberCount: 1,
    storageGiB: 10,
    karpenterNodePool: NODE_POOLS[0],
    mysqlImage: MYSQL_IMAGES["MySQL 8.4"],
    maxConnections: 151,
    waitTimeout: 28800,
    maxAllowedPacketMiB: 64,
    slowQueryLog: "OFF",
    longQueryTime: 10,
    transactionIsolation: "REPEATABLE-READ",
    ...params,
  };
  delete resultParams.rootPassword;
  delete resultParams.appPassword;
  const members = Number(resultParams.memberCount) || 1;
  const running = status === "RUNNING";
  const host = `${id}.pxc.${region}.internal`;
  return {
    id,
    resourceID: RESOURCE_ID,
    subscriptionId: SUBSCRIPTION_ID,
    status,
    region,
    cloud_provider: "nebius",
    nebiusTenantID: "tenant-e00a5fz6e9gkzr7emn",
    network_type: "PRIVATE",
    active: true,
    created_at: createdAt,
    last_modified_at: createdAt,
    createdByUserName: "Jane Doe",
    highAvailability: members > 1,
    autoscalingEnabled: false,
    serverlessEnabled: false,
    instanceLoadStatus: running ? "LOAD_NORMAL" : "UNKNOWN",
    result_params: resultParams,
    customTags: customTags || (name ? [{ key: "name", value: name }] : []),
    productTierFeatures: {},
    supportedOperations: SYSTEM_OPERATIONS,
    tierVersion: "6.0",
    detailedNetworkTopology: {
      [RESOURCE_ID]: {
        resourceName: "PXC",
        resourceKey: "pxc",
        resourceType: "OperatorCRD",
        main: true,
        hasCompute: true,
        isJob: false,
        disabled: false,
        publiclyAccessible: false,
        networkingType: "PRIVATE",
        allowedIPRanges: [],
        clusterEndpoint: "",
        clusterPorts: [3306],
        additionalEndpoints: {
          writer: { endpoint: host, networkingType: "PRIVATE", openPorts: [3306], primary: true },
          reader: { endpoint: `reader-${host}`, networkingType: "PRIVATE", openPorts: [3306], primary: false },
        },
        nodes: Array.from({ length: members }, (_, i) => ({
          id: `${id}-pxc-${i}`,
          endpoint: `${id}-pxc-${i}.pxc.${region}.internal`,
          ports: [3306],
          availabilityZone: `${region}-a`,
          status: running ? "RUNNING" : status === "STOPPED" ? "STOPPED" : "DEPLOYING",
          healthStatus: running ? "HEALTHY" : "UNKNOWN",
          storageSize: Number(resultParams.storageGiB) || 10,
        })),
      },
    },
  };
};

export const initialMysqlInstances = () => [
  buildMysqlInstance({
    id: "instance-pxc7vq2kd",
    name: "inventory-mysql",
    region: "us-north1",
    status: "RUNNING",
    createdAt: "2026-11-28T09:12:40Z",
    params: { memberCount: 3, storageGiB: 50, karpenterNodePool: NODE_POOLS[1], slowQueryLog: "ON", longQueryTime: 2 },
  }),
  buildMysqlInstance({
    id: "instance-pxc3m8wta",
    name: "sessions-mysql",
    region: "us-north1",
    status: "STOPPED",
    createdAt: "2026-11-26T15:30:05Z",
    params: { mysqlImage: MYSQL_IMAGES["MySQL 8.0"] },
  }),
];
