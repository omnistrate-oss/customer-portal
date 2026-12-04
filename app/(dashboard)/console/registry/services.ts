import ColumnStoreIcon from "src/components/Icons/ColumnStore/ColumnStoreIcon";
import DatabaseIcon from "src/components/Icons/Database/DatabaseIcon";
import NodeRingIcon from "src/components/Icons/NodeRing/NodeRingIcon";
import StreamIcon from "src/components/Icons/Stream/StreamIcon";
import { CONSOLE_WORKFLOW_VERBS } from "src/constants/consoleWorkflows";

import { describeFromDescription } from "../components/create/formModel";
import CassandraKeyspacesTab from "../components/extensions/CassandraKeyspacesTab";
import CassandraRepairsTab from "../components/extensions/CassandraRepairsTab";
import ClickHouseQueryTab from "../components/extensions/ClickHouseQueryTab";
import ClickHouseTablesTab from "../components/extensions/ClickHouseTablesTab";
import CryptoTab from "../components/extensions/CryptoTab";
import HierarchiesTab from "../components/extensions/HierarchiesTab";
import KafkaTopicsTab from "../components/extensions/KafkaTopicsTab";
import KafkaUsersTab from "../components/extensions/KafkaUsersTab";
import KeyValueTab from "../components/extensions/KeyValueTab";
import TextSearchTab from "../components/extensions/TextSearchTab";
import VectorSearchTab from "../components/extensions/VectorSearchTab";

import { withNetworkAccess } from "./networkAccess";
import {
  ConsoleCheckboxGroup,
  ConsoleFieldOverride,
  ConsoleListColumn,
  ConsoleNavSection,
  ConsoleOptionCard,
  ConsoleServiceDefinition,
} from "./types";

export const CONSOLE_NAV_SECTIONS: ConsoleNavSection[] = [{ id: "data-infrastructure", label: "Data infrastructure" }];

const KAFKA_DISK_SIZES = ["93", "186", "279", "372", "465", "558", "744", "930", "1116", "1488", "1860"];

const NODE_POOL_LABELS: Record<string, string> = {
  "nebius-cpu-d3-2vcpu-8gb": "2 vCPUs - 8 GiB RAM",
  "nebius-cpu-d3-4vcpu-16gb": "4 vCPUs - 16 GiB RAM",
  "nebius-cpu-d3-8vcpu-32gb": "8 vCPUs - 32 GiB RAM",
  "nebius-cpu-d3-16vcpu-64gb": "16 vCPUs - 64 GiB RAM",
};

const formatNodePool = (value: unknown) => NODE_POOL_LABELS[String(value)] || String(value ?? "-");

const formatGiB = (value: unknown) => (value === undefined || value === null || value === "" ? "-" : `${value} GiB`);

const isPresent = (value: unknown) => value === "present";

const POSTGRES_IMAGE_LABELS_BY_NAME: Record<string, string> = {
  "PostgreSQL 16": "ghcr.io/cloudnative-pg/postgresql:16-standard-trixie",
  "PostgreSQL 17": "ghcr.io/cloudnative-pg/postgresql:17-standard-trixie",
  "PostgreSQL 18": "ghcr.io/cloudnative-pg/postgresql:18-standard-trixie",
};

// Deployment modes contract (omnistrate/nebius-poc#10). Postgres and MySQL share the mode
// values; their member and VM counts differ.
const DEPLOYMENT_MODE_LABELS: Record<string, string> = {
  single: "Single",
  "ha-standby": "HA with standby",
  "ha-readable": "HA with readable standbys",
};

const DEPLOYMENT_MODE_TRANSITIONS: Record<string, string[]> = {
  single: ["single", "ha-standby"],
  "ha-standby": ["ha-standby", "single"],
  "ha-readable": ["ha-readable"],
};

const deploymentModeField = (optionCards: Record<string, ConsoleOptionCard>): ConsoleFieldOverride => ({
  label: "Deployment mode",
  widget: "cards",
  options: Object.keys(DEPLOYMENT_MODE_LABELS),
  optionLabels: DEPLOYMENT_MODE_LABELS,
  optionCards,
  transitions: DEPLOYMENT_MODE_TRANSITIONS,
  description:
    "You can switch between Single and HA with standby later. HA with readable standbys is fixed at creation.",
});

// The member count is superseded by the deployment mode on plans that have it
// The plan specs describe this parameter in terms of the infrastructure, so the console describes it for customers.
const PRESET_DESCRIPTION =
  "The vCPUs and memory of each VM. Every member of the cluster runs on its own VM of this size.";

const legacyMemberCount = (field: ConsoleFieldOverride): ConsoleFieldOverride => ({
  ...field,
  hiddenWhenParamPresent: "deploymentMode",
});

const modeOf = (params: Record<string, unknown>, legacy: (params: Record<string, unknown>) => string | undefined) =>
  typeof params.deploymentMode === "string" && params.deploymentMode && !params.deploymentMode.startsWith("$")
    ? params.deploymentMode
    : legacy(params);

// Instances created before the plan had deploymentMode
// Contract clarification 2: 1 member is single, 2 is ha-standby, 3 or more is ha-readable
const postgresLegacyMode = (params: Record<string, unknown>) => {
  const count = params.memberCount === undefined ? 1 : Number(params.memberCount);
  if (Number.isNaN(count)) return "single";
  return count >= 3 ? "ha-readable" : count === 2 ? "ha-standby" : "single";
};
const mysqlLegacyMode = (params: Record<string, unknown>) =>
  Number(params.memberCount) === 3 ? "ha-readable" : "single";

const deploymentModeColumn = (
  legacy: (params: Record<string, unknown>) => string | undefined,
  labels: Record<string, string> = DEPLOYMENT_MODE_LABELS
): ConsoleListColumn => ({
  kind: "param",
  header: "Deployment mode",
  paramKey: "deploymentMode",
  getValue: (params) => modeOf(params, legacy),
  format: (value) => (value ? labels[String(value)] || String(value) : "-"),
});

const MYSQL_IMAGE_LABELS: Record<string, string> = {
  "percona/percona-xtradb-cluster:8.0.45-36.1": "MySQL 8.0",
  "percona/percona-xtradb-cluster:8.4.8-8.1": "MySQL 8.4",
};

// The database VMs of an instance: one per member. HA modes run 3 members. Instances created
// before deploymentMode existed report their member count instead.
const membersOf = (mode: string | undefined, params: Record<string, unknown>) => {
  if (mode === "single") return 1;
  if (mode) return 3;
  const count = Number(params.memberCount);
  return Number.isFinite(count) && count > 0 ? count : 1;
};
const dbBilling = { nodePoolParam: "karpenterNodePool", storageParam: "storageGiB", vmCount: membersOf };

const mysql: ConsoleServiceDefinition = {
  slug: "mysql",
  navLabel: "MySQL",
  navSection: "data-infrastructure",
  icon: DatabaseIcon,
  title: "Managed MySQL",
  createTitle: "Create Managed MySQL cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A Managed MySQL cluster runs MySQL with a connection proxy in front of it. One host suits development; three hosts replicate synchronously for high availability.",
  match: { serviceNamePattern: /mysql/i },
  resourceKey: "pxc",
  nameTagKey: "name",
  namePrefix: "mysql",
  // Private or public access with allowed source ranges (omnistrate/nebius-poc#46, #52)
  networkAccess: true,
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "param", header: "Preset", paramKey: "karpenterNodePool", format: formatNodePool },
      deploymentModeColumn(mysqlLegacyMode),
      { kind: "param", header: "Disk size", paramKey: "storageGiB", format: formatGiB },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [
      { params: ["mysqlImage"] },
      { title: "Resources", params: ["deploymentMode", "karpenterNodePool", "storageGiB", "memberCount"] },
      { title: "Database", params: ["appDatabase", "appUsername", "appPassword", "rootPassword"] },
      {
        title: "Settings",
        params: [
          "maxConnections",
          "waitTimeout",
          "maxAllowedPacketMiB",
          "slowQueryLog",
          "longQueryTime",
          "transactionIsolation",
        ],
      },
    ],
    // Ranges come from the plan specification, because the customer API does not return limits
    fields: {
      mysqlImage: {
        label: "MySQL version",
        widget: "select",
        onlyIncrease: true,
        options: Object.keys(MYSQL_IMAGE_LABELS),
        optionLabels: MYSQL_IMAGE_LABELS,
        description: "You can upgrade to a later version after creation. Downgrades are not supported.",
      },
      karpenterNodePool: {
        label: "Preset",
        widget: "select",
        optionLabels: NODE_POOL_LABELS,
        description: PRESET_DESCRIPTION,
      },
      storageGiB: {
        label: "Disk size",
        widget: "number",
        unit: "GiB",
        min: 5,
        max: 1024,
        onlyIncrease: true,
        description:
          "Disk size per host, from 5 to 1024 GiB. It can grow but not shrink, and growing it takes the cluster offline for about 2 minutes.",
      },
      deploymentMode: deploymentModeField({
        single: { title: "Single", lines: ["1 member on 1 VM", "Endpoint: writer"] },
        "ha-standby": {
          title: "HA with standby",
          lines: ["3 members on 3 VMs", "Writes and reads go to one member", "Endpoint: writer"],
        },
        "ha-readable": {
          title: "HA with readable standbys",
          lines: ["3 members on 3 VMs", "Reads spread across the other members", "Endpoints: writer and reader"],
        },
      }),
      memberCount: legacyMemberCount({
        label: "Number of hosts",
        widget: "select",
        options: ["1", "3"],
        optionLabels: { "1": "1 host (no HA)", "3": "3 hosts" },
        description: "Three hosts replicate synchronously and keep the cluster available when one host fails.",
      }),
      appDatabase: { label: "DB name" },
      appUsername: { label: "Username" },
      appPassword: { label: "Password", widget: "password", confirm: true },
      rootPassword: { label: "Root password", widget: "password", confirm: true },
      maxConnections: { label: "Max connections", widget: "number", min: 10, max: 5000 },
      waitTimeout: { label: "Wait timeout", widget: "number", unit: "s", min: 60, max: 604800 },
      maxAllowedPacketMiB: { label: "Max allowed packet", widget: "number", unit: "MiB", min: 1, max: 1024 },
      slowQueryLog: { label: "Slow query log", widget: "select", optionLabels: { OFF: "Off", ON: "On" } },
      longQueryTime: { label: "Long query time", widget: "number", unit: "s", min: 0, max: 3600 },
      transactionIsolation: {
        label: "Transaction isolation",
        widget: "select",
        optionLabels: { "REPEATABLE-READ": "Repeatable read", "READ-COMMITTED": "Read committed" },
      },
    },
  },
  detail: {
    tabs: ["overview", "connection", "monitoring", "logs", "backups", "settings"],
    overviewParams: [
      "mysqlImage",
      "karpenterNodePool",
      "memberCount",
      "storageGiB",
      "appDatabase",
      "appUsername",
      "maxConnections",
      "waitTimeout",
      "maxAllowedPacketMiB",
      "slowQueryLog",
      "longQueryTime",
      "transactionIsolation",
    ],
    // Plan outputs that repeat the status and member count or expose the pod address
    hiddenOverviewParams: ["host", "readyMembers", "status"],
    // Plan version 17.0: hourly automated snapshots kept 7 days, full XtraBackup copies in the instance's bucket
    backups: {
      periodHours: 1,
      retentionDays: 7,
      storageDescription:
        "Each backup is a full copy of the cluster's data, stored in this cluster's own object storage bucket.",
    },
    deploymentModes: {
      param: "deploymentMode",
      labels: DEPLOYMENT_MODE_LABELS,
      haModes: ["ha-standby", "ha-readable"],
      readerEndpointModes: ["ha-readable"],
      legacyMode: mysqlLegacyMode,
    },
    billing: dbBilling,
    workflows: {
      describeMembers: CONSOLE_WORKFLOW_VERBS.describeMembers,
      switchover: CONSOLE_WORKFLOW_VERBS.switchover,
    },
    connection: {
      scheme: "mysql",
      defaultPort: 3306,
      usernameParam: "appUsername",
      databaseParam: "appDatabase",
      cliTemplate: "mysql -h {host} -P {port} -u {username} -p {database} --ssl-mode=VERIFY_IDENTITY",
      tlsVerification: "the mysql client with --ssl-mode=VERIFY_IDENTITY",
    },
  },
};

// PostgreSQL extensions: every ext* parameter takes "present" or "absent"
const POSTGRES_EXTENSIONS: ConsoleCheckboxGroup = {
  id: "extensions",
  title: "Extensions",
  description: "Extensions are created in the application database. Clearing one drops it on the next change.",
  match: (key) => /^ext[A-Z]/.test(key),
  checkedValue: "present",
  uncheckedValue: "absent",
  describe: describeFromDescription,
  searchPlaceholder: "Search extensions",
  categories: [
    { title: "Vector and AI", items: ["vector", "vectorscale"] },
    { title: "Text search", items: ["pg_trgm", "unaccent", "fuzzystrmatch", "dict_int", "dict_xsyn", "btree_gin"] },
    { title: "Data types", items: ["hstore", "citext", "ltree", "cube", "seg", "isn", "intarray", "intagg"] },
    { title: "Indexing", items: ["btree_gist", "bloom"] },
    { title: "Crypto and IDs", items: ["pgcrypto", "uuid-ossp"] },
    {
      title: "Triggers and utilities",
      items: [
        "moddatetime",
        "autoinc",
        "insert_username",
        "refint",
        "tcn",
        "tablefunc",
        "tsm_system_rows",
        "tsm_system_time",
        "pgrowlocks",
      ],
    },
  ],
  uncheckConfirmation: (names) => ({
    title: names.length === 1 ? `Drop extension ${names[0]}?` : `Drop ${names.length} extensions?`,
    message: `Saving drops ${names.join(", ")} from the application database, together with every object that depends on ${
      names.length === 1 ? "it" : "them"
    }, such as columns, indexes and functions. You cannot undo this.`,
  }),
};

const postgresql: ConsoleServiceDefinition = {
  slug: "postgresql",
  navLabel: "PostgreSQL",
  navSection: "data-infrastructure",
  icon: DatabaseIcon,
  title: "Managed PostgreSQL",
  createTitle: "Create Managed PostgreSQL cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A Managed PostgreSQL cluster provides a scalable and fault-tolerant relational database. Each cluster runs in the selected region with private writer and reader endpoints.",
  match: { serviceNamePattern: /postgres/i },
  nameTagKey: "name",
  namePrefix: "postgresql",
  // Private or public access with allowed source ranges (omnistrate/nebius-poc#46, #52)
  networkAccess: true,
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "param", header: "Preset", paramKey: "karpenterNodePool", format: formatNodePool },
      deploymentModeColumn(postgresLegacyMode),
      { kind: "param", header: "Disk size", paramKey: "storageGiB", format: formatGiB },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [
      { params: ["postgresImage"] },
      {
        title: "Resources",
        params: ["deploymentMode", "synchronousDurability", "karpenterNodePool", "storageGiB", "memberCount"],
      },
      { title: "Database", params: ["postgresqlDatabase", "postgresqlUsername", "postgresqlPassword"] },
    ],
    fields: {
      karpenterNodePool: {
        label: "Preset",
        widget: "select",
        optionLabels: NODE_POOL_LABELS,
        description: PRESET_DESCRIPTION,
      },
      storageGiB: {
        label: "Disk size",
        widget: "number",
        unit: "GiB",
        min: 1,
        onlyIncrease: true,
        description: "After you create a cluster, you can only increase its disk size.",
      },
      deploymentMode: deploymentModeField({
        single: { title: "Single", lines: ["1 instance on 1 VM", "Endpoint: writer"] },
        "ha-standby": {
          title: "HA with standby",
          lines: ["2 instances on 2 VMs", "A synchronous standby takes over on failure", "Endpoint: writer"],
        },
        "ha-readable": {
          title: "HA with readable standbys",
          lines: ["3 instances on 3 VMs", "Two standbys serve reads", "Endpoints: writer and reader"],
        },
      }),
      synchronousDurability: {
        label: "Synchronous durability",
        widget: "cards",
        options: ["required", "preferred"],
        optionLabels: { required: "Required", preferred: "Preferred" },
        optionCards: {
          required: {
            title: "Required",
            lines: ["Each commit waits for a standby. Writes pause while no standby is available."],
          },
          preferred: {
            title: "Preferred",
            lines: ["Each commit waits for a standby when one is available. Writes continue without one."],
          },
        },
        visibleWhen: (values) => !!values.deploymentMode && values.deploymentMode !== "single",
      },
      memberCount: legacyMemberCount({ label: "Number of hosts", widget: "segmented", min: 1, max: 5 }),
      postgresqlDatabase: { label: "DB name" },
      postgresqlUsername: { label: "Username" },
      postgresqlPassword: { label: "Password", widget: "password", confirm: true },
      postgresImage: {
        label: "PostgreSQL version",
        widget: "select",
        onlyIncrease: true,
        // Fallback when the API omits labeledOptions; values match plan version 4.0
        options: Object.values(POSTGRES_IMAGE_LABELS_BY_NAME),
        optionLabels: Object.fromEntries(
          Object.entries(POSTGRES_IMAGE_LABELS_BY_NAME).map(([label, image]) => [image, label])
        ),
        description: "You can upgrade to a later major version after creation. Downgrades are not supported.",
      },
    },
    checkboxGroups: [POSTGRES_EXTENSIONS],
  },
  detail: {
    tabs: ["overview", "connection", "monitoring", "logs", "backups", "settings"],
    overviewParams: [
      "postgresImage",
      "karpenterNodePool",
      "memberCount",
      "storageGiB",
      "postgresqlDatabase",
      "postgresqlUsername",
    ],
    // Plan outputs that repeat the version and status or hold raw topology JSON
    hiddenOverviewParams: ["postgresContainerImage", "status", "topology"],
    extraTabs: [
      {
        id: "vector",
        label: "Vector search",
        when: (params) => isPresent(params.extVector) || isPresent(params.extVectorscale),
        component: VectorSearchTab,
      },
      {
        id: "text-search",
        label: "Text search",
        when: (params) => isPresent(params.extPgTrgm),
        component: TextSearchTab,
      },
      { id: "key-value", label: "Key-value", when: (params) => isPresent(params.extHstore), component: KeyValueTab },
      {
        id: "hierarchies",
        label: "Hierarchies",
        when: (params) => isPresent(params.extLtree),
        component: HierarchiesTab,
      },
      {
        id: "crypto",
        label: "Crypto and UUIDs",
        when: (params) => isPresent(params.extPgcrypto) || isPresent(params.extUuidOssp),
        component: CryptoTab,
      },
    ],
    // Plan version 11.0: hourly automated snapshots kept 7 days, WAL archived to the instance's bucket
    backups: {
      periodHours: 1,
      retentionDays: 7,
      storageDescription: "Write-ahead logs are archived continuously to this cluster's own object storage bucket.",
    },
    deploymentModes: {
      param: "deploymentMode",
      labels: DEPLOYMENT_MODE_LABELS,
      haModes: ["ha-standby", "ha-readable"],
      readerEndpointModes: ["ha-readable"],
      legacyMode: postgresLegacyMode,
      durabilityParam: "synchronousDurability",
    },
    billing: dbBilling,
    workflows: {
      // Verified on plan version 8.0; the workflow IDs are resolved from the instance by verb
      listVectorIndexes: CONSOLE_WORKFLOW_VERBS.listVectorIndexes,
      createVectorIndex: CONSOLE_WORKFLOW_VERBS.createVectorIndex,
      describeMembers: CONSOLE_WORKFLOW_VERBS.describeMembers,
      switchover: CONSOLE_WORKFLOW_VERBS.switchover,
      recoveryWindow: CONSOLE_WORKFLOW_VERBS.recoveryWindow,
    },
    connection: {
      scheme: "postgresql",
      defaultPort: 5432,
      usernameParam: "postgresqlUsername",
      databaseParam: "postgresqlDatabase",
      cliTemplate:
        'psql "host={host} port={port} dbname={database} user={username} sslmode=verify-full sslrootcert=system"',
      tlsVerification: "psql with sslmode=verify-full and sslrootcert=system (libpq 16 or later)",
      // PgBouncer endpoints (omnistrate/nebius-poc#12)
      endpointLabels: {
        writer: "Writer",
        reader: "Reader",
        pooledWriter: "Writer (pooled)",
        pooledReader: "Reader (pooled)",
      },
      readerEndpoints: ["reader", "pooledReader"],
      endpointsDescription:
        "The pooled endpoints go through PgBouncer in session mode: each client connection keeps one server connection until it disconnects, so SET, prepared statements, advisory locks, LISTEN and temporary tables behave as on a direct connection. PgBouncer queues clients beyond its pool of 40 server connections per database. The writer and reader endpoints connect to PostgreSQL directly. Every endpoint requires TLS, and the server presents a publicly trusted certificate for its host name.",
    },
  },
};

// Kafka Hosted plan (omnistrate/nebius-poc#27). Deployment modes are fixed at creation.
const KAFKA_MODE_LABELS: Record<string, string> = { single: "Single", ha: "High availability" };

const KAFKA_VERSION_LABELS: Record<string, string> = { "4.2.2": "Kafka 4.2", "4.3.2": "Kafka 4.3" };

const KAFKA_LOCAL_RETENTION_LABELS: Record<string, string> = {
  "600000": "10 minutes",
  "3600000": "1 hour",
  "21600000": "6 hours",
  "86400000": "1 day",
};

// Compares dotted versions numerically, so that "4.10.0" sorts after "4.9.0"
const compareVersions = (a: string, b: string) => {
  const partsA = a.split(".");
  const partsB = b.split(".");
  for (let index = 0; index < Math.max(partsA.length, partsB.length); index += 1) {
    const difference = (Number(partsA[index]) || 0) - (Number(partsB[index]) || 0);
    if (difference) return difference;
  }
  return a.localeCompare(b);
};

const isKafkaHa = (values: Record<string, string>) => values.deploymentMode === "ha";
const kafka: ConsoleServiceDefinition = {
  slug: "kafka",
  navLabel: "Kafka",
  navSection: "data-infrastructure",
  icon: StreamIcon,
  title: "Managed Kafka",
  createTitle: "Create Managed Kafka cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A Managed Kafka cluster runs Apache Kafka in KRaft mode with TLS and SCRAM-SHA-512 authentication. One node suits development; three nodes replicate every partition for high availability. Closed log segments move to the cluster's own object storage bucket.",
  match: { serviceNamePattern: /kafka/i },
  resourceKey: "kafka",
  nameTagKey: "name",
  namePrefix: "kafka",
  // Private or public access with allowed source ranges (omnistrate/nebius-poc#46, #52)
  networkAccess: true,
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "param", header: "Preset", paramKey: "karpenterNodePool", format: formatNodePool },
      deploymentModeColumn(() => undefined, KAFKA_MODE_LABELS),
      { kind: "param", header: "Disk size", paramKey: "storageGiB", format: formatGiB },
      {
        kind: "param",
        header: "Version",
        paramKey: "kafkaVersion",
        format: (value) => (value ? KAFKA_VERSION_LABELS[String(value)] || String(value) : "-"),
      },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [
      { params: ["kafkaVersion"] },
      { title: "Resources", params: ["deploymentMode", "karpenterNodePool", "storageGiB"] },
      {
        title: "Durability and retention",
        params: ["minInsyncReplicas", "flushEveryMessage", "retentionHours", "localRetentionMs"],
      },
      { title: "Admin user", params: ["adminPassword"] },
    ],
    // Ranges come from the plan specification, because the customer API does not return limits
    fields: {
      kafkaVersion: {
        label: "Kafka version",
        widget: "select",
        onlyIncrease: true,
        compareOptions: compareVersions,
        options: Object.keys(KAFKA_VERSION_LABELS),
        optionLabels: KAFKA_VERSION_LABELS,
        description: "You can upgrade to a later version after creation. Downgrades are not supported.",
      },
      deploymentMode: {
        label: "Deployment mode",
        widget: "cards",
        options: Object.keys(KAFKA_MODE_LABELS),
        optionLabels: KAFKA_MODE_LABELS,
        optionCards: {
          single: {
            title: "Single",
            lines: ["1 node on 1 VM", "Replication factor 1", "For development: data is lost with the disk"],
          },
          ha: {
            title: "High availability",
            lines: ["3 nodes on 3 VMs", "Replication factor 3", "Writes continue while one node is down"],
          },
        },
        // Both modes are create-only
        transitions: { single: ["single"], ha: ["ha"] },
        description: "The deployment mode is fixed at creation.",
      },
      karpenterNodePool: {
        label: "Preset",
        widget: "select",
        optionLabels: NODE_POOL_LABELS,
        description: PRESET_DESCRIPTION,
      },
      // Nebius allocates NETWORK_SSD_IO_M3 disks in steps of 93 GiB, so the plan offers fixed sizes
      storageGiB: {
        label: "Disk size",
        widget: "select",
        onlyIncrease: true,
        options: KAFKA_DISK_SIZES,
        optionLabels: Object.fromEntries(KAFKA_DISK_SIZES.map((size) => [size, `${size} GiB`])),
        description:
          "Local disk per node, in steps of 93 GiB. Older log segments live in object storage. The disk can grow but not shrink, and growing it restarts one node at a time.",
      },
      minInsyncReplicas: {
        label: "Min in-sync replicas",
        widget: "select",
        options: ["2", "3"],
        optionLabels: { "2": "2", "3": "3" },
        visibleWhen: isKafkaHa,
        description:
          "The number of replicas that must have a write before it is acknowledged. With 3, every acknowledged write reaches all 3 nodes, and writes stop while a node is down.",
      },
      flushEveryMessage: {
        label: "Flush every message",
        widget: "select",
        options: ["false", "true"],
        optionLabels: { false: "No", true: "Yes" },
        visibleWhen: isKafkaHa,
        description:
          "Writes every message to disk before it is acknowledged. A single node always does this, because it has no replica.",
      },
      retentionHours: {
        label: "Default retention",
        widget: "number",
        unit: "hours",
        min: 1,
        max: 87600,
        description: "How long a topic keeps messages unless it sets its own retention.",
      },
      localRetentionMs: {
        label: "Local retention",
        widget: "select",
        compareOptions: (a, b) => Number(a) - Number(b),
        options: Object.keys(KAFKA_LOCAL_RETENTION_LABELS),
        optionLabels: KAFKA_LOCAL_RETENTION_LABELS,
        description: "How long closed log segments stay on the broker disks after they are copied to object storage.",
      },
      adminPassword: {
        label: "Admin password",
        widget: "password",
        confirm: true,
        description:
          "Password of the Kafka super user admin, which signs in with SCRAM-SHA-512. Use 12 to 128 characters from letters, digits and !#%+,./:=?@^_~-.",
      },
      // Output parameters, labelled for the overview
      bootstrapServers: { label: "Bootstrap address" },
      adminUsername: { label: "Admin username" },
      clusterId: { label: "Cluster ID" },
    },
  },
  detail: {
    // The plan has no backups, so there is no Backups tab
    tabs: ["overview", "connection", "monitoring", "logs", "settings"],
    overviewParams: [
      "kafkaVersion",
      "bootstrapServers",
      "adminUsername",
      "clusterId",
      "karpenterNodePool",
      "storageGiB",
      "minInsyncReplicas",
      "flushEveryMessage",
      "retentionHours",
      "localRetentionMs",
    ],
    hiddenOverviewParams: ["clusterCaCert"],
    notice: {
      title: "Durability",
      text: "Kafka has no backups. Durability comes from replication across the 3 nodes of an HA cluster, the local NETWORK_SSD_IO_M3 disks, and tiered storage of closed log segments in this cluster's own object storage bucket. A single-node cluster has no replica and loses data if its disk is lost. Deleted topics cannot be recovered.",
    },
    extraTabs: [
      { id: "topics", label: "Topics", when: () => true, component: KafkaTopicsTab },
      { id: "users", label: "Users", when: () => true, component: KafkaUsersTab },
    ],
    deploymentModes: {
      param: "deploymentMode",
      labels: KAFKA_MODE_LABELS,
      haModes: ["ha"],
      // Kafka has one bootstrap endpoint and no reader endpoint
      readerEndpointModes: [],
      // Every Kafka instance has the deploymentMode output
      legacyMode: () => undefined,
      members: {
        title: "Nodes",
        roleLabels: { "controller+broker": "Controller and broker" },
        showReplicationLag: false,
      },
    },
    billing: dbBilling,
    workflows: {
      describeMembers: CONSOLE_WORKFLOW_VERBS.describeMembers,
      listTopics: CONSOLE_WORKFLOW_VERBS.listTopics,
      createTopic: CONSOLE_WORKFLOW_VERBS.createTopic,
      deleteTopic: CONSOLE_WORKFLOW_VERBS.deleteTopic,
      listUsers: CONSOLE_WORKFLOW_VERBS.listUsers,
      createUser: CONSOLE_WORKFLOW_VERBS.createUser,
      deleteUser: CONSOLE_WORKFLOW_VERBS.deleteUser,
    },
    connection: {
      defaultPort: 9094,
      tlsVerification:
        "Kafka clients with SASL_SSL, whose default ssl.endpoint.identification.algorithm=https checks the host name",
      usernameParam: "adminUsername",
      address: {
        param: "bootstrapServers",
        label: "Bootstrap address",
        description:
          "Clients connect to this address first and then to each node at b<node ID>-<bootstrap host> on the same port. Connections use TLS and SCRAM-SHA-512. The brokers present a publicly trusted certificate for these names, so clients verify the host name with the system trust store and need no CA file.",
      },
      clientConfig: {
        title: "Client properties",
        description:
          "A properties file for the Kafka command-line tools and Java clients. Replace the password placeholder with the admin password that you set when you created the cluster, or sign in as a user from the Users tab.",
        template: [
          "bootstrap.servers={address}",
          "security.protocol=SASL_SSL",
          "sasl.mechanism=SCRAM-SHA-512",
          'sasl.jaas.config=org.apache.kafka.common.security.scram.ScramLoginModule required username="{username}" password="<password>";',
        ].join("\n"),
      },
    },
  },
};

// ClickHouse Hosted plan (omnistrate/nebius-poc#43). Deployment modes are fixed at creation.
const CLICKHOUSE_MODE_LABELS: Record<string, string> = { single: "Single", ha: "High availability" };

const CLICKHOUSE_VERSION_LABELS: Record<string, string> = {
  "26.3.76.2": "ClickHouse 26.3 LTS",
  "26.8.51.4": "ClickHouse 26.8 LTS",
};

const isClickHouseHa = (values: Record<string, string>) => values.deploymentMode === "ha";

const clickhouse: ConsoleServiceDefinition = {
  slug: "clickhouse",
  navLabel: "ClickHouse",
  navSection: "data-infrastructure",
  icon: ColumnStoreIcon,
  title: "Managed ClickHouse",
  createTitle: "Create Managed ClickHouse cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A Managed ClickHouse cluster runs the ClickHouse column-oriented database for analytics. One server suits development; three replicas with embedded ClickHouse Keeper acknowledge each insert only after a quorum of replicas has it. Clients connect over HTTPS or the native protocol with TLS.",
  match: { serviceNamePattern: /clickhouse/i },
  resourceKey: "clickhouse",
  nameTagKey: "name",
  namePrefix: "clickhouse",
  // Private or public access with allowed source ranges (omnistrate/nebius-poc#46, #52)
  networkAccess: true,
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "param", header: "Preset", paramKey: "karpenterNodePool", format: formatNodePool },
      deploymentModeColumn(() => undefined, CLICKHOUSE_MODE_LABELS),
      { kind: "param", header: "Disk size", paramKey: "storageGiB", format: formatGiB },
      {
        kind: "param",
        header: "Version",
        paramKey: "clickhouseVersion",
        format: (value) => (value ? CLICKHOUSE_VERSION_LABELS[String(value)] || String(value) : "-"),
      },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [
      { params: ["clickhouseVersion"] },
      { title: "Resources", params: ["deploymentMode", "insertQuorum", "karpenterNodePool", "storageGiB"] },
      { title: "Admin user", params: ["adminPassword"] },
    ],
    // Ranges come from the plan specification, because the customer API does not return limits
    fields: {
      clickhouseVersion: {
        label: "ClickHouse version",
        widget: "select",
        onlyIncrease: true,
        compareOptions: compareVersions,
        options: Object.keys(CLICKHOUSE_VERSION_LABELS),
        optionLabels: CLICKHOUSE_VERSION_LABELS,
        description: "You can upgrade to a later version after creation. Downgrades are not supported.",
      },
      deploymentMode: {
        label: "Deployment mode",
        widget: "cards",
        options: Object.keys(CLICKHOUSE_MODE_LABELS),
        optionLabels: CLICKHOUSE_MODE_LABELS,
        optionCards: {
          single: {
            title: "Single",
            lines: ["1 server on 1 VM", "No replication and no Keeper", "For development"],
          },
          ha: {
            title: "High availability",
            lines: [
              "3 replicas on 3 VMs",
              "Embedded ClickHouse Keeper on each replica",
              "Inserts are acknowledged after a quorum of replicas has them",
            ],
          },
        },
        // Both modes are create-only
        transitions: { single: ["single"], ha: ["ha"] },
        description: "The deployment mode is fixed at creation.",
      },
      insertQuorum: {
        label: "Insert quorum",
        widget: "select",
        options: ["2", "3"],
        optionLabels: { "2": "2 replicas", "3": "3 replicas" },
        visibleWhen: isClickHouseHa,
        description:
          "The number of replicas that must have an insert before ClickHouse acknowledges it. With 3, every acknowledged insert reaches all 3 replicas, and inserts fail while a replica is down.",
      },
      karpenterNodePool: {
        label: "Preset",
        widget: "select",
        optionLabels: NODE_POOL_LABELS,
        description: PRESET_DESCRIPTION,
      },
      storageGiB: {
        label: "Disk size",
        widget: "number",
        unit: "GiB",
        min: 10,
        max: 4096,
        onlyIncrease: true,
        description: "Disk size per server, from 10 to 4096 GiB. It can grow but not shrink.",
      },
      adminPassword: {
        label: "Admin password",
        widget: "password",
        confirm: true,
        description:
          "Password of the ClickHouse user admin. Use 12 to 128 characters from letters, digits and !#%+,./:=?@^_~-. It cannot be changed after creation.",
      },
      // Output parameters, labelled for the overview
      adminUsername: { label: "Admin username" },
      httpsEndpoint: { label: "HTTPS endpoint" },
      nativeEndpoint: { label: "Native protocol endpoint" },
    },
  },
  detail: {
    tabs: ["overview", "connection", "monitoring", "logs", "backups", "settings"],
    overviewParams: [
      "clickhouseVersion",
      "httpsEndpoint",
      "nativeEndpoint",
      "adminUsername",
      "karpenterNodePool",
      "storageGiB",
      "insertQuorum",
    ],
    // The plan output repeats the instance status
    hiddenOverviewParams: ["status"],
    // Hourly automated snapshots kept 7 days (omnistrate/nebius-poc#42)
    backups: {
      periodHours: 1,
      retentionDays: 7,
      storageDescription:
        "Each backup is a full copy of the cluster's databases, stored in this cluster's own object storage bucket.",
    },
    extraTabs: [
      { id: "tables", label: "Databases & tables", when: () => true, component: ClickHouseTablesTab },
      { id: "query", label: "Query", when: () => true, component: ClickHouseQueryTab },
    ],
    deploymentModes: {
      param: "deploymentMode",
      labels: CLICKHOUSE_MODE_LABELS,
      haModes: ["ha"],
      // ClickHouse has one endpoint and no reader endpoint
      readerEndpointModes: [],
      // Every ClickHouse instance has the deploymentMode output
      legacyMode: () => undefined,
      members: {
        title: "Servers",
        roleLabels: { writer: "Writer", replica: "Replica" },
        showReplicationLag: false,
        showKeeperRole: true,
        showReplicationQueue: true,
      },
    },
    workflows: {
      describeMembers: CONSOLE_WORKFLOW_VERBS.describeMembers,
      listTables: CONSOLE_WORKFLOW_VERBS.listTables,
      runQuery: CONSOLE_WORKFLOW_VERBS.runQuery,
      createDatabase: CONSOLE_WORKFLOW_VERBS.createDatabase,
      dropDatabase: CONSOLE_WORKFLOW_VERBS.dropDatabase,
    },
    connection: {
      defaultPort: 8443,
      tlsVerification: "clickhouse-client with --secure and HTTPS clients such as curl",
      usernameParam: "adminUsername",
      portLabels: { 8443: "HTTPS", 9440: "native protocol" },
      endpointsDescription:
        "Both ports require TLS, and the ports without TLS are not exposed. The server presents a publicly trusted certificate for this host name, so clients verify it with the system trust store and need no CA file. The user name is admin.",
      hostParam: "nativeEndpoint",
      clientExamples: [
        {
          title: "clickhouse-client",
          description:
            "Connects over the native protocol with TLS. The client asks for the admin password that you set when you created the cluster.",
          template: "clickhouse-client --host {host} --port 9440 --secure --user admin --password",
        },
        {
          title: "HTTPS with curl",
          description: "Runs a query over the HTTPS interface. curl asks for the admin password.",
          template: "curl --user admin 'https://{host}:8443/?query=SELECT%201'",
        },
      ],
    },
  },
};

// Cassandra Hosted plan (omnistrate/nebius-poc#35). Deployment modes are fixed at creation.
const CASSANDRA_MODE_LABELS: Record<string, string> = { single: "Single", ha: "High availability" };

const CASSANDRA_VERSION_LABELS: Record<string, string> = { "5.0.8": "Cassandra 5.0.8", "5.0.9": "Cassandra 5.0.9" };

const isCassandraHa = (values: Record<string, string>) => values.deploymentMode === "ha";

const CASSANDRA_JAVA_CONFIG_LINES = [
  "datastax-java-driver {",
  '  basic.contact-points = ["{host}:9042"]',
  "  basic.load-balancing-policy.local-datacenter = dc1",
  "  basic.request.consistency = LOCAL_QUORUM",
  "  advanced.auth-provider {",
  "    class = PlainTextAuthProvider",
  "    username = admin",
  '    password = "<password>"',
  "  }",
  "  advanced.ssl-engine-factory {",
  "    class = DefaultSslEngineFactory",
  "    hostname-validation = true",
  "  }",
];

const cassandra: ConsoleServiceDefinition = {
  slug: "cassandra",
  navLabel: "Cassandra",
  navSection: "data-infrastructure",
  icon: NodeRingIcon,
  title: "Managed Cassandra",
  createTitle: "Create Managed Cassandra cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A Managed Cassandra cluster runs Apache Cassandra 5.0, a wide-column database that keeps replicas of every row on several nodes. One node suits development; three nodes on separate VMs keep three replicas of each row, serve reads and writes at LOCAL_QUORUM, and are repaired every week. Clients connect over CQL with TLS.",
  match: { serviceNamePattern: /cassandra/i },
  resourceKey: "cassandra",
  nameTagKey: "name",
  namePrefix: "cassandra",
  // Private or public access with allowed source ranges (omnistrate/nebius-poc#46, #50)
  networkAccess: true,
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "param", header: "Preset", paramKey: "karpenterNodePool", format: formatNodePool },
      deploymentModeColumn(() => undefined, CASSANDRA_MODE_LABELS),
      { kind: "param", header: "Disk size", paramKey: "storageGiB", format: formatGiB },
      {
        kind: "param",
        header: "Version",
        paramKey: "cassandraVersion",
        format: (value) => (value ? CASSANDRA_VERSION_LABELS[String(value)] || String(value) : "-"),
      },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [
      { params: ["cassandraVersion"] },
      { title: "Resources", params: ["deploymentMode", "syncCommitLog", "karpenterNodePool", "storageGiB"] },
      { title: "Admin user", params: ["adminPassword"] },
    ],
    // Values come from the plan specification, because the customer API does not return limits
    fields: {
      cassandraVersion: {
        label: "Cassandra version",
        widget: "select",
        onlyIncrease: true,
        compareOptions: compareVersions,
        options: Object.keys(CASSANDRA_VERSION_LABELS),
        optionLabels: CASSANDRA_VERSION_LABELS,
        description:
          "You can upgrade to a later version after creation, and the nodes restart one at a time. Downgrades are not supported.",
      },
      deploymentMode: {
        label: "Deployment mode",
        widget: "cards",
        options: Object.keys(CASSANDRA_MODE_LABELS),
        optionLabels: CASSANDRA_MODE_LABELS,
        optionCards: {
          single: {
            title: "Single",
            lines: ["1 node on 1 VM", "Replication factor 1", "For development only: data is lost with the disk"],
          },
          ha: {
            title: "High availability",
            lines: [
              "3 nodes on separate VMs",
              "Replication factor 3 with LOCAL_QUORUM",
              "Weekly full repair by Reaper",
            ],
          },
        },
        // Both modes are create-only
        transitions: { single: ["single"], ha: ["ha"] },
        description: "The deployment mode is fixed at creation.",
      },
      syncCommitLog: {
        label: "Sync commit log",
        widget: "select",
        options: ["false", "true"],
        optionLabels: { false: "No", true: "Yes" },
        visibleWhen: isCassandraHa,
        description:
          "Syncs the commit log to disk before a node acknowledges each write. Without it, the commit log is synced every 10 seconds, and the replicas on the other VMs protect recent writes. A single node always syncs, because it has no replica.",
      },
      karpenterNodePool: {
        label: "Preset",
        widget: "select",
        optionLabels: NODE_POOL_LABELS,
        description: PRESET_DESCRIPTION,
      },
      // Nebius allocates NETWORK_SSD_IO_M3 disks in steps of 93 GiB, so the plan offers the Kafka sizes
      storageGiB: {
        label: "Disk size",
        widget: "select",
        onlyIncrease: true,
        options: KAFKA_DISK_SIZES,
        optionLabels: Object.fromEntries(KAFKA_DISK_SIZES.map((size) => [size, `${size} GiB`])),
        description:
          "Data disk per node, in steps of 93 GiB. Leave free space for compaction, which can need as much as the largest table. The disk can grow but not shrink, and growing it restarts one node at a time.",
      },
      adminPassword: {
        label: "Admin password",
        widget: "password",
        confirm: true,
        description:
          "Password of the Cassandra role admin. Use 12 to 128 characters from letters, digits and !#%+,./:=?@^_~-. It cannot be changed after creation.",
      },
      // Output parameters, labelled for the overview
      contactPoint: { label: "Contact point" },
      localDatacenter: { label: "Local datacenter" },
      replicationFactor: { label: "Replication factor" },
      adminUsername: { label: "Admin username" },
    },
  },
  detail: {
    tabs: ["overview", "connection", "monitoring", "logs", "backups", "settings"],
    overviewParams: [
      "cassandraVersion",
      "contactPoint",
      "localDatacenter",
      "replicationFactor",
      "adminUsername",
      "karpenterNodePool",
      "storageGiB",
      "syncCommitLog",
    ],
    // Hourly automated snapshots kept 7 days (omnistrate/nebius-poc#34)
    backups: {
      periodHours: 1,
      retentionDays: 7,
      storageDescription:
        "Each backup is a copy of every node's data, stored in this cluster's own object storage bucket.",
    },
    extraTabs: [
      { id: "keyspaces", label: "Keyspaces", when: () => true, component: CassandraKeyspacesTab },
      { id: "repairs", label: "Repairs", when: () => true, component: CassandraRepairsTab },
    ],
    deploymentModes: {
      param: "deploymentMode",
      labels: CASSANDRA_MODE_LABELS,
      haModes: ["ha"],
      // Cassandra has one contact point and no reader endpoint
      readerEndpointModes: [],
      // Every Cassandra instance has the deploymentMode output
      legacyMode: () => undefined,
      members: {
        title: "Nodes",
        roleLabels: { node: "Node" },
        showReplicationLag: false,
        showGossipState: true,
      },
    },
    billing: dbBilling,
    workflows: {
      describeMembers: CONSOLE_WORKFLOW_VERBS.describeMembers,
      listKeyspaces: CONSOLE_WORKFLOW_VERBS.listKeyspaces,
      createKeyspace: CONSOLE_WORKFLOW_VERBS.createKeyspace,
      describeRepairs: CONSOLE_WORKFLOW_VERBS.describeRepairs,
    },
    connection: {
      defaultPort: 9042,
      usernameParam: "adminUsername",
      endpointLabels: { cql: "CQL" },
      tlsVerification: "cqlsh with --ssl and SSL_VALIDATE=true, or the Python driver with ssl.create_default_context()",
      endpointsDescription:
        "The CQL endpoint serves the Cassandra native protocol on port 9042 and is the contact point for drivers. It requires TLS and refuses plaintext connections. Sign in as admin with the admin password that you set when you created the cluster. The admin role is not a superuser, and every keyspace keeps at least the replication factor of the deployment mode. The local datacenter is dc1. In an HA cluster, use LOCAL_QUORUM for reads and writes.",
      clientExamples: [
        {
          title: "cqlsh",
          description:
            "SSL_VALIDATE and SSL_CHECK_HOSTNAME make cqlsh verify the certificate and the host name with the system trust store. validate = true in the [ssl] section of cqlshrc does the same. cqlsh asks for the admin password.",
          template: "SSL_VALIDATE=true SSL_CHECK_HOSTNAME=true cqlsh --ssl -u admin {host} 9042",
        },
        {
          title: "Node host names",
          description:
            "Each node of an HA cluster also has its own load balancer and host name on port 9042, and advertises that address to drivers. Drivers discover the nodes from the contact point and connect to every node directly. All nodes present the same wildcard certificate for this cluster's domain.",
          template: ["n0-{host}", "n1-{host}", "n2-{host}"].join("\n"),
          modes: ["ha"],
        },
        {
          title: "Python driver",
          description:
            "The server_hostname option makes the driver check the certificate of every node against the cluster's host name. Every node presents the same wildcard certificate, so the check passes for each of them. Replace the password placeholder with the admin password.",
          template: [
            "import ssl",
            "",
            "from cassandra import ConsistencyLevel",
            "from cassandra.auth import PlainTextAuthProvider",
            "from cassandra.cluster import EXEC_PROFILE_DEFAULT, Cluster, ExecutionProfile",
            "from cassandra.policies import DCAwareRoundRobinPolicy, TokenAwarePolicy",
            "",
            'host = "{host}"',
            "ctx = ssl.create_default_context()",
            "profile = ExecutionProfile(",
            '    load_balancing_policy=TokenAwarePolicy(DCAwareRoundRobinPolicy(local_dc="dc1")),',
            "    consistency_level=ConsistencyLevel.LOCAL_QUORUM,",
            ")",
            "cluster = Cluster(",
            "    [host],",
            "    port=9042,",
            "    ssl_context=ctx,",
            '    ssl_options={"server_hostname": host},',
            '    auth_provider=PlainTextAuthProvider("admin", "<password>"),',
            "    execution_profiles={EXEC_PROFILE_DEFAULT: profile},",
            ")",
            "session = cluster.connect()",
          ].join("\n"),
        },
        {
          title: "Java driver 4.x (application.conf)",
          description:
            "The driver verifies the certificate and the host name with the system trust store. Replace the password placeholder with the admin password.",
          template: [...CASSANDRA_JAVA_CONFIG_LINES, "}"].join("\n"),
          modes: ["single"],
        },
        {
          title: "Java driver 4.x (application.conf)",
          description:
            "The driver discovers the other nodes by IP address, and host name validation fails for an IP address. This configuration maps each node address to its n<i>- host name with the address translator below. Instead of the translator, you can set hostname-validation = false, which still verifies the certificate chain. Without either, the driver uses only the contact point. Replace the password placeholder with the admin password.",
          template: [
            ...CASSANDRA_JAVA_CONFIG_LINES,
            "  advanced.address-translator.class = com.example.NodeHostNames",
            "}",
          ].join("\n"),
          modes: ["ha"],
        },
        {
          title: "Java driver 4.x address translator",
          description:
            "The translator resolves the host names of the three nodes once and maps each node's address to its host name.",
          template: [
            "package com.example;",
            "",
            "import com.datastax.oss.driver.api.core.addresstranslation.AddressTranslator;",
            "import com.datastax.oss.driver.api.core.context.DriverContext;",
            "import java.net.InetAddress;",
            "import java.net.InetSocketAddress;",
            "import java.net.UnknownHostException;",
            "import java.util.HashMap;",
            "import java.util.Map;",
            "",
            "public class NodeHostNames implements AddressTranslator {",
            "  private final Map<InetAddress, String> names = new HashMap<>();",
            "",
            "  public NodeHostNames(DriverContext context) {",
            "    for (int i = 0; i < 3; i++) {",
            '      String name = "n" + i + "-{host}";',
            "      try {",
            "        for (InetAddress address : InetAddress.getAllByName(name)) names.put(address, name);",
            "      } catch (UnknownHostException e) {",
            "        // The node keeps its address when its host name does not resolve",
            "      }",
            "    }",
            "  }",
            "",
            "  @Override",
            "  public InetSocketAddress translate(InetSocketAddress address) {",
            "    String name = names.get(address.getAddress());",
            "    return name == null ? address : InetSocketAddress.createUnresolved(name, address.getPort());",
            "  }",
            "",
            "  @Override",
            "  public void close() {}",
            "}",
          ].join("\n"),
          modes: ["ha"],
        },
      ],
    },
  },
};

/**
 * Services shown in the console layout, in navigation order.
 *
 * To add a service, append a definition with its slug, navigation label, offering match,
 * list columns, form sections and detail tabs. Leave "backups" out of the tabs when the
 * offering has none. Set `networkAccess: true` when the plan offers private and public access
 * through the networkAccess and allowedSourceRanges parameters. The routes, navigation, list,
 * create form and detail page pick it up without new pages.
 */
export const CONSOLE_SERVICES: ConsoleServiceDefinition[] = [postgresql, mysql, kafka, clickhouse, cassandra].map(
  withNetworkAccess
);

export const getConsoleService = (slug: string): ConsoleServiceDefinition | undefined =>
  CONSOLE_SERVICES.find((service) => service.slug === slug);
