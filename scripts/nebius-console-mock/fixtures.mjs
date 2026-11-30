// Fixture data for the local Nebius console mock backend.
// The values mirror the shape of the customer API responses for the
// "Postgres" service on Nebius. They contain no credentials or tokens.

import { buildMysqlService, initialMysqlInstances } from "./mysqlFixtures.mjs";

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
          productTierVersion: "11.0",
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
              resourceType: "OperatorCRD",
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

const IMAGE_BASE = "ghcr.io/cloudnative-pg/postgresql";
export const POSTGRES_IMAGES = {
  "PostgreSQL 16": `${IMAGE_BASE}:16-standard-trixie`,
  "PostgreSQL 17": `${IMAGE_BASE}:17-standard-trixie`,
  "PostgreSQL 18": `${IMAGE_BASE}:18-standard-trixie`,
};

// [parameter key, extension name, summary], matching the live plan version 4.0
export const EXTENSIONS = [
  ["extBtreeGin", "btree_gin", "GIN operator classes that implement B-tree equivalent behavior"],
  ["extBtreeGist", "btree_gist", "GiST operator classes that implement B-tree equivalent behavior"],
  ["extBloom", "bloom", "Bloom filter index access method"],
  ["extCitext", "citext", "Case-insensitive character string type"],
  ["extCube", "cube", "Data type for multidimensional cubes"],
  ["extDictInt", "dict_int", "Text search dictionary template for integers"],
  ["extDictXsyn", "dict_xsyn", "Text search dictionary template for extended synonym processing"],
  ["extFuzzystrmatch", "fuzzystrmatch", "Similarities and distance between strings"],
  ["extHstore", "hstore", "Data type for storing sets of key/value pairs"],
  ["extIntagg", "intagg", "Integer aggregator and enumerator (obsolete)"],
  ["extIntarray", "intarray", "Functions, operators and index support for 1-D arrays of integers"],
  ["extIsn", "isn", "Data types for international product numbering standards"],
  ["extLtree", "ltree", "Data type for hierarchical tree-like structures"],
  ["extModdatetime", "moddatetime", "Functions for tracking last modification time"],
  ["extAutoinc", "autoinc", "Functions for autoincrementing fields"],
  ["extInsertUsername", "insert_username", "Functions for tracking who changed a table"],
  ["extRefint", "refint", "Functions for implementing referential integrity (obsolete)"],
  ["extPgTrgm", "pg_trgm", "Text similarity measurement and index searching based on trigrams"],
  ["extPgcrypto", "pgcrypto", "Cryptographic functions"],
  ["extPgrowlocks", "pgrowlocks", "Show row-level locking information"],
  ["extSeg", "seg", "Data type for representing line segments or floating-point intervals"],
  ["extTablefunc", "tablefunc", "Functions that manipulate whole tables, including crosstab"],
  ["extTcn", "tcn", "Triggered change notifications"],
  ["extTsmSystemRows", "tsm_system_rows", "TABLESAMPLE method which accepts number of rows as a limit"],
  ["extTsmSystemTime", "tsm_system_time", "TABLESAMPLE method which accepts time in milliseconds as a limit"],
  ["extUnaccent", "unaccent", "Text search dictionary that removes accents"],
  ["extUuidOssp", "uuid-ossp", "Generate universally unique identifiers (UUIDs)"],
  ["extVector", "vector", "Vector data type and ivfflat and hnsw access methods"],
];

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
  param("postgresImage", "PostgreSQL Image", "String", {
    defaultValue: POSTGRES_IMAGES["PostgreSQL 18"],
    labeledOptions: POSTGRES_IMAGES,
    options: Object.values(POSTGRES_IMAGES),
    modifiable: true,
    description: "PostgreSQL major version. Upgrades are supported; downgrades are rejected.",
    tabIndex: 9,
  }),
  ...EXTENSIONS.map(([key, name, summary], index) =>
    param(key, `Extension ${name}`, "String", {
      defaultValue: "absent",
      options: ["absent", "present"],
      modifiable: true,
      description: `${name}: ${summary}`,
      tabIndex: 20 + index,
    })
  ),
];

const outputParameters = [
  ["postgresqlUsername", "Username"],
  ["postgresqlDatabase", "Database"],
  ["memberCount", "Member Count"],
  ["storageGiB", "Storage (GiB)"],
  ["karpenterNodePool", "Node Pool"],
  ["postgresImage", "PostgreSQL Image"],
  ...EXTENSIONS.map(([key, name]) => [key, `Extension ${name}`]),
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

// Custom workflows of the Postgres plan, as verified on plan version 8.0
const workflowParam = (key, displayName, type, extra = {}) => ({
  key,
  displayName,
  description: extra.description || "",
  type,
  required: !!extra.required,
  modifiable: true,
  custom: true,
  isList: false,
  tabIndex: 0,
  ...extra,
});

export const CUSTOM_WORKFLOWS = [
  {
    id: "cwf-mock-vectorlistindexes",
    verb: "VECTORLISTINDEXES",
    name: "List vector columns and indexes",
    description: "List vector columns and their indexes",
    source: "CUSTOM_WORKFLOW",
    apiParameters: [],
  },
  {
    id: "cwf-mock-vectorcreateindex",
    verb: "VECTORCREATEINDEX",
    name: "Create vector index",
    description: "Create an HNSW or IVFFlat index on a vector column",
    source: "CUSTOM_WORKFLOW",
    // Verified contract: every input is a string, and the platform applies no defaults
    apiParameters: [
      workflowParam("schemaName", "Schema", "String", { defaultValue: "public" }),
      workflowParam("tableName", "Table", "String", { required: true }),
      workflowParam("columnName", "Column", "String", { required: true }),
      workflowParam("method", "Method", "String", { options: ["hnsw", "ivfflat"], defaultValue: "hnsw" }),
      workflowParam("distance", "Distance", "String", {
        options: ["l2", "cosine", "inner_product"],
        defaultValue: "cosine",
      }),
      workflowParam("hnswM", "m", "String", { defaultValue: "16" }),
      workflowParam("hnswEfConstruction", "ef_construction", "String", { defaultValue: "64" }),
      workflowParam("ivfflatLists", "lists", "String", { defaultValue: "100" }),
    ],
  },
];

export const buildInstance = ({ id, name, region, status, createdAt, params, customTags, backups }) => {
  const resultParams = {
    cloud_provider: "nebius",
    region,
    postgresqlUsername: "app",
    postgresqlDatabase: "app",
    memberCount: 1,
    storageGiB: 10,
    karpenterNodePool: "nebius-cpu-d3-2vcpu-8gb",
    postgresImage: POSTGRES_IMAGES["PostgreSQL 18"],
    // The live plan currently returns these create outputs unrendered; the console hides them
    postgresContainerImage: "$tasks.applycluster.resource.status.image",
    status: "$tasks.applycluster.resource.status.phase",
    topology: "$tasks.applycluster.resource.status.topology",
    ...Object.fromEntries(EXTENSIONS.map(([key]) => [key, "absent"])),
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
    // Postgres lists create, modify and delete plus its custom workflows; it has no stop or start
    supportedOperations: [
      ...["CREATE", "MODIFY", "DELETE"].map((verb) => ({
        verb,
        name: verb.toLowerCase(),
        source: "SYSTEM_WORKFLOW",
        apiParameters: [],
      })),
      ...CUSTOM_WORKFLOWS,
    ],
    ...(backups
      ? {
          backupStatus: {
            backupPeriodInHours: 1,
            backupRetentionInDays: 7,
            lastBackupTime: "2026-11-29T02:00:00Z",
            earliestRestoreTime: "2026-11-28T18:50:00Z",
          },
        }
      : {}),
    tierVersion: "1.0",
    detailedNetworkTopology: {
      [RESOURCE_ID]: {
        resourceName: "Postgres",
        resourceKey: "postgres",
        resourceType: "OperatorCRD",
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

const initialPostgresInstances = () => [
  buildInstance({
    id: "instance-2gn6cbyor",
    name: "orders-db",
    region: "us-north1",
    status: "RUNNING",
    createdAt: "2026-11-28T18:42:11Z",
    backups: true,
    params: {
      memberCount: 1,
      storageGiB: 10,
      postgresImage: POSTGRES_IMAGES["PostgreSQL 17"],
      extVector: "present",
      extPgTrgm: "present",
      extUnaccent: "present",
      extHstore: "present",
      extPgcrypto: "present",
    },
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
    status: "RUNNING",
    backups: true,
    createdAt: "2026-11-25T12:03:09Z",
    params: { memberCount: 2, storageGiB: 20 },
  }),
];

// ---------------------------------------------------------------------------
// Billing, usage, invoices, payment methods, users and audit events
// ---------------------------------------------------------------------------

export const billingStatus = { enabled: true };

export const billingDetails = {
  paymentConfigured: true,
  customPaymentPortalEnabled: false,
  billingProviders: [{ type: "STRIPE", name: "Credit card", paymentConfigured: true, paymentConfigurable: true }],
};

const DAY = 24 * 60 * 60 * 1000;
const startOfMonth = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
};

// Daily usage per built-in dimension, deterministic so screenshots stay stable.
export const buildUsagePerDay = (days = 30) => {
  const today = new Date();
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const usage = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const start = new Date(end - i * DAY);
    const stop = new Date(start.getTime() + DAY);
    const wave = 1 + 0.25 * Math.sin(i / 3);
    const growth = i < 10 ? 1.6 : 1;
    [
      ["CPU core hours", 48 * wave * growth],
      ["Memory GiB hours", 192 * wave * growth],
      ["Storage GiB hours", 1440 * growth],
      ["Replica hours", 72 * growth],
    ].forEach(([dimension, total]) => {
      usage.push({
        dimension,
        startTime: start.toISOString(),
        endTime: stop.toISOString(),
        total: Math.round(total * 100) / 100,
      });
    });
  }
  return {
    startTime: new Date(end - (days - 1) * DAY).toISOString(),
    endTime: new Date(end + DAY).toISOString(),
    usage,
  };
};

export const buildCurrentUsage = () => {
  const perDay = buildUsagePerDay(30);
  const monthStart = startOfMonth().getTime();
  const totals = {};
  perDay.usage
    .filter((entry) => new Date(entry.startTime).getTime() >= monthStart)
    .forEach((entry) => {
      totals[entry.dimension] = (totals[entry.dimension] || 0) + entry.total;
    });
  return {
    startTime: startOfMonth().toISOString(),
    endTime: new Date().toISOString(),
    usage: Object.entries(totals).map(([dimension, total]) => ({
      dimension,
      startTime: startOfMonth().toISOString(),
      endTime: new Date().toISOString(),
      total: Math.round(total * 100) / 100,
    })),
  };
};

export const invoices = {
  invoices: [
    {
      invoiceId: "in_mock_2026_11",
      invoiceNumber: "NDS-2026-0011",
      invoiceDate: "2026-11-01T00:00:00Z",
      dueDate: "2026-12-01T00:00:00Z",
      invoiceStatus: "open",
      currency: "usd",
      totalAmount: 412.37,
      totalAmountWithoutTax: 381.82,
      taxAmount: 30.55,
      paymentTerms: "Net 30",
    },
    {
      invoiceId: "in_mock_2026_10",
      invoiceNumber: "NDS-2026-0010",
      invoiceDate: "2026-10-01T00:00:00Z",
      dueDate: "2026-10-31T00:00:00Z",
      invoiceStatus: "paid",
      currency: "usd",
      totalAmount: 356.1,
      totalAmountWithoutTax: 329.72,
      taxAmount: 26.38,
      paymentTerms: "Net 30",
    },
    {
      invoiceId: "in_mock_2026_09",
      invoiceNumber: "NDS-2026-0009",
      invoiceDate: "2026-09-01T00:00:00Z",
      dueDate: "2026-10-01T00:00:00Z",
      invoiceStatus: "paid",
      currency: "usd",
      totalAmount: 298.44,
      totalAmountWithoutTax: 276.33,
      taxAmount: 22.11,
      paymentTerms: "Net 30",
    },
  ],
};

export const paymentMethods = {
  paymentMethods: [
    {
      id: "pm_mock_visa",
      type: "card",
      brand: "visa",
      last4: "4242",
      expMonth: 8,
      expYear: 2028,
      isDefault: true,
      displayName: "Visa ending in 4242",
    },
    {
      id: "pm_mock_mc",
      type: "card",
      brand: "mastercard",
      last4: "4444",
      expMonth: 3,
      expYear: 2027,
      isDefault: false,
      displayName: "Mastercard ending in 4444",
    },
  ],
};

export const subscriptionUsers = {
  subscriptionUsers: [
    {
      userId: customerUser.id,
      name: customerUser.name,
      email: customerUser.email,
      roleType: "root",
      subscriptionId: "sub-nebiusMock1",
    },
    {
      userId: "user-mock-reader",
      name: "Sam Lee",
      email: "sam.lee@example.com",
      roleType: "reader",
      subscriptionId: "sub-nebiusMock1",
    },
  ],
};

const EVENT_TEMPLATES = [
  ["Customer", 0, "Create request received"],
  ["Infra", 3, "Deployment started"],
  ["Infra", 14, "Instance is running"],
];

export const buildAuditEvents = (instances) =>
  instances
    .flatMap((instance) =>
      EVENT_TEMPLATES.map(([eventSource, minutes, message], index) => ({
        id: `${instance.id}-event-${index}`,
        eventSource,
        message: `${message}: ${instance.customTags?.[0]?.value || instance.id}`,
        resourceInstanceId: instance.id,
        resourceName: "Postgres",
        subscriptionId: instance.subscriptionId,
        serviceId: "s-ZPCyCzVQ2b",
        serviceName: "Postgres",
        servicePlanName: "Postgres Karpenter",
        productTierId: "pt-FIQLLlu67N",
        region: instance.region,
        cloudProvider: "nebius",
        userName: eventSource === "Customer" ? customerUser.name : undefined,
        time: new Date(new Date(instance.created_at).getTime() + minutes * 60000).toISOString(),
      }))
    )
    .filter((event) => new Date(event.time).getTime() <= Date.now())
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

export const buildSnapshots = (instance) =>
  instance.backupStatus
    ? [0, 1].map((daysAgo) => ({
        snapshotId: `snapshot-${instance.id}-${daysAgo}`,
        createdTime: new Date(Date.UTC(2026, 10, 29 - daysAgo, 2)).toISOString(),
        completeTime: new Date(Date.UTC(2026, 10, 29 - daysAgo, 2, 6)).toISOString(),
        encrypted: true,
        progress: 100,
        status: "COMPLETE",
        snapshotType: "AutomatedSnapshot",
        region: instance.region,
      }))
    : [];

// MySQL joins the same catalog, subscriptions and instance list
const mysql = buildMysqlService(NEBIUS_REGIONS, customerUser);
serviceOfferings.services.push(mysql.service);
subscriptions.subscriptions.push(mysql.subscription);

export const initialInstances = () => [...initialPostgresInstances(), ...initialMysqlInstances()];
