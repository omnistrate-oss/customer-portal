import BucketIcon from "src/components/Icons/Bucket/BucketIcon";
import ClusterIcon from "src/components/Icons/Cluster/ClusterIcon";
import QueueIcon from "src/components/Icons/Queue/QueueIcon";
import { CONSOLE_SERVICE_NAME_PATTERNS } from "src/constants/consoleServiceMatch";
import { CONSOLE_WORKFLOW_VERBS } from "src/constants/consoleWorkflows";

import ArmadaQueuesTab from "../components/extensions/ArmadaQueuesTab";
import { ArmadaConnectTab, ObjectStorageConnectTab, SlurmConnectTab } from "../components/extensions/Nmc2ConnectTabs";
import { ArmadaLookoutTab, ObjectStorageConsoleTab } from "../components/extensions/Nmc2LinkTabs";
import { ArmadaJobsTab, SlurmJobsTab, SlurmNodesTab } from "../components/extensions/Nmc2ListTabs";
import { formatQuantity } from "../components/extensions/nmc2Resources";
import ObjectStorageBucketsTab from "../components/extensions/ObjectStorageBucketsTab";

import { withNetworkAccess } from "./networkAccess";
import { ConsoleNavSection, ConsoleServiceDefinition } from "./types";

export const CONSOLE_NAV_SECTIONS: ConsoleNavSection[] = [
  { id: "storage", label: "Storage" },
  { id: "compute", label: "Compute" },
];

// The NMC² services and their tabs follow docs/nmc2-tab-contract.md. Monitoring renders the
// service's dashboard in src/constants/consoleMetrics/dashboards when the plan enables metrics,
// and Logs streams pod logs when the plan enables logs. The plans offer no snapshot backups.
const always = () => true;

const STORAGE_SIZES = ["20Gi", "100Gi", "500Gi", "1000Gi"];

const passwordLength = (value: string) => (value.length < 8 ? "Use at least 8 characters" : undefined);

const objectStorage: ConsoleServiceDefinition = {
  slug: "object-storage",
  navLabel: "Object Storage",
  navSection: "storage",
  icon: BucketIcon,
  title: "Object Storage",
  createTitle: "Create object store",
  entity: { singular: "object store", plural: "object stores" },
  description:
    "An object store runs RustFS, an S3-compatible object storage server, with its own S3 endpoint and web console. Create buckets here and connect any S3 client, such as the AWS CLI, boto3 or rclone.",
  match: { serviceNamePattern: CONSOLE_SERVICE_NAME_PATTERNS["object-storage"] },
  nameTagKey: "name",
  namePrefix: "storage",
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "param", header: "Capacity", paramKey: "storageSize", format: formatQuantity },
      { kind: "param", header: "Root user", paramKey: "rootUser" },
      { kind: "plan", header: "Plan" },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [
      { title: "Capacity", params: ["storageSize"] },
      { title: "Root user", params: ["rootUser", "rootPassword"] },
    ],
    fields: {
      storageSize: {
        label: "Capacity",
        widget: "select",
        options: STORAGE_SIZES,
        optionLabels: Object.fromEntries(STORAGE_SIZES.map((size) => [size, formatQuantity(size)])),
        onlyIncrease: true,
        description: "The storage for objects. It can grow later but cannot shrink.",
      },
      rootUser: {
        label: "Root user",
        description: "The access key of the root user. S3 clients and the console sign in with it.",
      },
      rootPassword: {
        label: "Root password",
        widget: "password",
        confirm: true,
        validate: passwordLength,
        description:
          "The secret key of the root user, at least 8 characters. Keep it safe: the console does not show it again.",
      },
    },
  },
  detail: {
    tabs: ["overview", "monitoring", "logs", "settings"],
    overviewParams: ["storageSize", "rootUser"],
    hiddenOverviewParams: ["rootPassword"],
    workflows: {
      listBuckets: CONSOLE_WORKFLOW_VERBS.listBuckets,
      createBucket: CONSOLE_WORKFLOW_VERBS.createBucket,
      deleteBucket: CONSOLE_WORKFLOW_VERBS.deleteBucket,
    },
    extraTabs: [
      { id: "buckets", label: "Buckets", when: always, component: ObjectStorageBucketsTab },
      { id: "connect", label: "Connect", when: always, component: ObjectStorageConnectTab },
      { id: "console", label: "Console", when: always, component: ObjectStorageConsoleTab },
    ],
  },
};

const batch: ConsoleServiceDefinition = {
  slug: "batch",
  navLabel: "Batch Scheduling",
  navSection: "compute",
  icon: QueueIcon,
  title: "Batch Scheduling",
  createTitle: "Create batch cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A batch cluster runs Armada, which queues batch jobs and schedules them on Kubernetes with fair sharing between queues. Create queues here, submit jobs through the REST API, and follow them in Lookout.",
  match: { serviceNamePattern: CONSOLE_SERVICE_NAME_PATTERNS.batch },
  nameTagKey: "name",
  namePrefix: "batch",
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "plan", header: "Plan" },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [{ title: "Access", params: ["adminPassword"] }],
    fields: {
      adminPassword: {
        label: "Admin password",
        widget: "password",
        confirm: true,
        validate: passwordLength,
        description:
          "The password of the admin user for the REST API and Lookout, at least 8 characters. The console does not show it again.",
      },
    },
  },
  detail: {
    tabs: ["overview", "monitoring", "logs", "settings"],
    overviewParams: [],
    hiddenOverviewParams: ["adminPassword"],
    workflows: {
      listQueues: CONSOLE_WORKFLOW_VERBS.listQueues,
      createQueue: CONSOLE_WORKFLOW_VERBS.createQueue,
      listJobs: CONSOLE_WORKFLOW_VERBS.listJobs,
    },
    extraTabs: [
      { id: "queues", label: "Queues", when: always, component: ArmadaQueuesTab },
      { id: "jobs", label: "Jobs", when: always, component: ArmadaJobsTab },
      { id: "connect", label: "Connect", when: always, component: ArmadaConnectTab },
      { id: "lookout", label: "Lookout", when: always, component: ArmadaLookoutTab },
    ],
  },
};

const slurm: ConsoleServiceDefinition = {
  slug: "slurm",
  navLabel: "Slurm Clusters",
  navSection: "compute",
  icon: ClusterIcon,
  title: "Slurm Clusters",
  createTitle: "Create Slurm cluster",
  entity: { singular: "cluster", plural: "clusters" },
  description:
    "A Slurm cluster runs Slurm on Kubernetes with Soperator. You work on it from the login node over SSH as root with your SSH key, and this console shows its nodes and jobs.",
  match: { serviceNamePattern: CONSOLE_SERVICE_NAME_PATTERNS.slurm },
  nameTagKey: "name",
  namePrefix: "slurm",
  list: {
    columns: [
      { kind: "name", header: "Name and ID" },
      { kind: "status", header: "Status" },
      { kind: "plan", header: "Plan" },
      { kind: "created", header: "Created" },
    ],
  },
  create: {
    sections: [{ title: "Access", params: ["sshPublicKey"] }],
    fields: {
      sshPublicKey: {
        label: "SSH public key",
        description:
          "The public key for root on the login node, such as the contents of ~/.ssh/id_ed25519.pub. You sign in with the matching private key.",
      },
    },
  },
  detail: {
    tabs: ["overview", "monitoring", "logs", "settings"],
    overviewParams: [],
    workflows: {
      slurmNodes: CONSOLE_WORKFLOW_VERBS.slurmNodes,
      slurmJobs: CONSOLE_WORKFLOW_VERBS.slurmJobs,
    },
    extraTabs: [
      { id: "nodes", label: "Nodes", when: always, component: SlurmNodesTab },
      { id: "jobs", label: "Jobs", when: always, component: SlurmJobsTab },
      { id: "connect", label: "Connect", when: always, component: SlurmConnectTab },
    ],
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
export const CONSOLE_SERVICES: ConsoleServiceDefinition[] = [objectStorage, batch, slurm].map(withNetworkAccess);

export const getConsoleService = (slug: string): ConsoleServiceDefinition | undefined =>
  CONSOLE_SERVICES.find((service) => service.slug === slug);
