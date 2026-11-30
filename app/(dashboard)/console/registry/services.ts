import DatabaseIcon from "src/components/Icons/Database/DatabaseIcon";

import { describeFromDescription } from "../components/create/formModel";
import CryptoTab from "../components/extensions/CryptoTab";
import HierarchiesTab from "../components/extensions/HierarchiesTab";
import KeyValueTab from "../components/extensions/KeyValueTab";
import TextSearchTab from "../components/extensions/TextSearchTab";
import VectorSearchTab from "../components/extensions/VectorSearchTab";

import { ConsoleCheckboxGroup, ConsoleNavSection, ConsoleServiceDefinition } from "./types";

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
      { kind: "param", header: "Hosts", paramKey: "memberCount" },
      { kind: "param", header: "Disk size", paramKey: "storageGiB", format: formatGiB },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [
      { params: ["postgresImage"] },
      { title: "Resources", params: ["karpenterNodePool", "storageGiB", "memberCount"] },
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
      memberCount: { label: "Number of hosts", widget: "segmented", min: 1, max: 5 },
      postgresqlDatabase: { label: "DB name" },
      postgresqlUsername: { label: "Username" },
      postgresqlPassword: { label: "Password", widget: "password", confirm: true },
      postgresImage: {
        label: "PostgreSQL version",
        widget: "select",
        onlyIncrease: true,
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
    // Provisional verbs; the live workflow contract is pending
    workflows: { listVectorIndexes: "LISTVECTORINDEXES", createVectorIndex: "CREATEVECTORINDEX" },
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
export const CONSOLE_SERVICES: ConsoleServiceDefinition[] = [postgresql];

export const getConsoleService = (slug: string): ConsoleServiceDefinition | undefined =>
  CONSOLE_SERVICES.find((service) => service.slug === slug);
