import DatabaseIcon from "src/components/Icons/Database/DatabaseIcon";
import { CONSOLE_WORKFLOW_VERBS } from "src/constants/consoleWorkflows";

import { describeFromDescription } from "../components/create/formModel";
import CryptoTab from "../components/extensions/CryptoTab";
import HierarchiesTab from "../components/extensions/HierarchiesTab";
import KeyValueTab from "../components/extensions/KeyValueTab";
import TextSearchTab from "../components/extensions/TextSearchTab";
import VectorSearchTab from "../components/extensions/VectorSearchTab";

import {
  ConsoleCheckboxGroup,
  ConsoleFieldOverride,
  ConsoleListColumn,
  ConsoleNavSection,
  ConsoleOptionCard,
  ConsoleServiceDefinition,
} from "./types";

export const CONSOLE_NAV_SECTIONS: ConsoleNavSection[] = [{ id: "data-infrastructure", label: "Data infrastructure" }];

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
const legacyMemberCount = (field: ConsoleFieldOverride): ConsoleFieldOverride => ({
  ...field,
  hiddenWhenParamPresent: "deploymentMode",
});

const modeOf = (params: Record<string, unknown>, legacy: (params: Record<string, unknown>) => string | undefined) =>
  typeof params.deploymentMode === "string" && params.deploymentMode ? params.deploymentMode : legacy(params);

// Instances created before the plan had deploymentMode
// Contract clarification 2: 1 member is single, 2 is ha-standby, 3 or more is ha-readable
const postgresLegacyMode = (params: Record<string, unknown>) => {
  const count = params.memberCount === undefined ? 1 : Number(params.memberCount);
  if (Number.isNaN(count)) return undefined;
  return count >= 3 ? "ha-readable" : count === 2 ? "ha-standby" : "single";
};
const mysqlLegacyMode = (params: Record<string, unknown>) =>
  Number(params.memberCount) === 3 ? "ha-readable" : "single";

const deploymentModeColumn = (legacy: (params: Record<string, unknown>) => string | undefined): ConsoleListColumn => ({
  kind: "param",
  header: "Deployment mode",
  paramKey: "deploymentMode",
  getValue: (params) => modeOf(params, legacy),
  format: (value) => (value ? DEPLOYMENT_MODE_LABELS[String(value)] || String(value) : "-"),
});

const MYSQL_IMAGE_LABELS: Record<string, string> = {
  "percona/percona-xtradb-cluster:8.0.45-36.1": "MySQL 8.0",
  "percona/percona-xtradb-cluster:8.4.8-8.1": "MySQL 8.4",
};

const mysql: ConsoleServiceDefinition = {
  slug: "mysql",
  navLabel: "MySQL",
  navSection: "data-infrastructure",
  icon: DatabaseIcon,
  title: "Managed MySQL",
  createTitle: "Create Managed MySQL cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A Managed MySQL cluster runs Percona XtraDB Cluster with HAProxy in front of it. One host suits development; three hosts replicate synchronously for high availability.",
  match: { serviceNamePattern: /mysql/i },
  resourceKey: "pxc",
  nameTagKey: "name",
  namePrefix: "mysql",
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
      karpenterNodePool: { label: "Preset", widget: "select", optionLabels: NODE_POOL_LABELS },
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
    // Plan version 17.0: hourly automated snapshots kept 7 days, full XtraBackup copies in the instance's bucket
    backups: {
      periodHours: 1,
      retentionDays: 7,
      storageDescription:
        "Each backup is a full Percona XtraBackup copy stored in this cluster's own object storage bucket.",
    },
    deploymentModes: {
      param: "deploymentMode",
      labels: DEPLOYMENT_MODE_LABELS,
      haModes: ["ha-standby", "ha-readable"],
      readerEndpointModes: ["ha-readable"],
      legacyMode: mysqlLegacyMode,
    },
    workflows: {
      describeMembers: CONSOLE_WORKFLOW_VERBS.describeMembers,
      switchover: CONSOLE_WORKFLOW_VERBS.switchover,
    },
    connection: {
      scheme: "mysql",
      defaultPort: 3306,
      usernameParam: "appUsername",
      databaseParam: "appDatabase",
      cliTemplate: "mysql -h {host} -P {port} -u {username} -p {database} --ssl-mode=REQUIRED",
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
    { title: "Vector and AI", items: ["vector"] },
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
      karpenterNodePool: { label: "Preset", widget: "select", optionLabels: NODE_POOL_LABELS },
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
    extraTabs: [
      {
        id: "vector",
        label: "Vector search",
        when: (params) => isPresent(params.extVector),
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
    workflows: {
      // Verified on plan version 8.0; the workflow IDs are resolved from the instance by verb
      listVectorIndexes: CONSOLE_WORKFLOW_VERBS.listVectorIndexes,
      createVectorIndex: CONSOLE_WORKFLOW_VERBS.createVectorIndex,
      describeMembers: CONSOLE_WORKFLOW_VERBS.describeMembers,
      switchover: CONSOLE_WORKFLOW_VERBS.switchover,
    },
    connection: {
      scheme: "postgresql",
      defaultPort: 5432,
      usernameParam: "postgresqlUsername",
      databaseParam: "postgresqlDatabase",
      cliTemplate: 'psql "host={host} port={port} dbname={database} user={username} sslmode=require"',
    },
  },
};

/**
 * Services shown in the console layout, in navigation order.
 *
 * To add a service, append a definition. For example, a Kafka entry would set
 * slug "kafka", navLabel "Kafka", match { serviceNamePattern: /kafka/i }, its list
 * columns and form sections, and detail tabs without "backups" if the offering has none.
 * The routes, navigation, list, create form and detail page pick it up without new pages.
 */
export const CONSOLE_SERVICES: ConsoleServiceDefinition[] = [postgresql, mysql];

export const getConsoleService = (slug: string): ConsoleServiceDefinition | undefined =>
  CONSOLE_SERVICES.find((service) => service.slug === slug);
