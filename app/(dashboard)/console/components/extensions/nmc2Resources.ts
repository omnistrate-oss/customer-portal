import { ResourceInstance } from "src/types/resourceInstance";

import { getEndpointRows } from "../detail/ConnectionTab";

import { flagOf, JsonObject, listItems, numberOf, textOf } from "./workflowResults";
import { WorkflowRun } from "./workflowRuns";

/**
 * The results of the NMC² custom workflows, as docs/nmc2-tab-contract.md defines them. Every
 * result is { "ok": true, ... } or { "ok": false, "error": "..." }; toWorkflowRun turns the
 * second form into a failed run, so the parsers here only see successful results.
 */

// Object Storage (RustFS)

export type Bucket = { name: string; created?: string; objects?: number; sizeBytes?: number };

export const getListedBuckets = (run: WorkflowRun | undefined): Bucket[] =>
  listItems(run, "buckets", (raw: JsonObject) => {
    const name = textOf(raw.name);
    if (!name) return undefined;
    return { name, created: textOf(raw.created), objects: numberOf(raw.objects), sizeBytes: numberOf(raw.sizeBytes) };
  });

/** The bucket that a createBucket or deleteBucket run names */
export const getRunBucket = (run: WorkflowRun) => textOf(run.result?.bucket);

/** Bucket names that the createBucket workflow accepts: 3 to 63 lowercase letters, digits, dots and hyphens */
export const BUCKET_NAME = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

// Batch Scheduling (Armada)

export type ArmadaQueue = { name: string; priorityFactor?: number; cordoned?: boolean };

export const getListedQueues = (run: WorkflowRun | undefined): ArmadaQueue[] =>
  listItems(run, "queues", (raw) => {
    const name = textOf(raw.name);
    if (!name) return undefined;
    return { name, priorityFactor: numberOf(raw.priorityFactor), cordoned: flagOf(raw.cordoned) };
  });

export const getRunQueue = (run: WorkflowRun) => textOf(run.result?.queue);

/** Queue names that the createQueue workflow accepts: 1 to 63 lowercase letters, digits and hyphens */
export const QUEUE_NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export type ArmadaJob = { jobId: string; queue?: string; jobSet?: string; state?: string; submitted?: string };

export const getListedArmadaJobs = (run: WorkflowRun | undefined): ArmadaJob[] =>
  listItems(run, "jobs", (raw) => {
    const jobId = textOf(raw.jobId);
    if (!jobId) return undefined;
    return {
      jobId,
      queue: textOf(raw.queue),
      jobSet: textOf(raw.jobSet),
      state: textOf(raw.state),
      submitted: textOf(raw.submitted),
    };
  });

// Slurm Clusters (Soperator)

export type SlurmNode = { name: string; state?: string; cpus?: number; memoryMb?: number; partitions: string[] };

export const getListedSlurmNodes = (run: WorkflowRun | undefined): SlurmNode[] =>
  listItems(run, "nodes", (raw) => {
    const name = textOf(raw.name);
    if (!name) return undefined;
    return {
      name,
      state: textOf(raw.state),
      cpus: numberOf(raw.cpus),
      memoryMb: numberOf(raw.memoryMb),
      partitions: (Array.isArray(raw.partitions) ? raw.partitions : []).filter(
        (partition): partition is string => typeof partition === "string"
      ),
    };
  });

export type SlurmJob = {
  jobId: string;
  name?: string;
  user?: string;
  state?: string;
  nodes?: string;
  elapsed?: string;
};

export const getListedSlurmJobs = (run: WorkflowRun | undefined): SlurmJob[] =>
  listItems(run, "jobs", (raw) => {
    const jobId = textOf(raw.jobId) || (numberOf(raw.jobId) !== undefined ? String(raw.jobId) : undefined);
    if (!jobId) return undefined;
    return {
      jobId,
      name: textOf(raw.name),
      user: textOf(raw.user),
      state: textOf(raw.state),
      nodes: textOf(raw.nodes),
      elapsed: textOf(raw.elapsed),
    };
  });

// Sizes and endpoints

const BINARY_UNITS: Record<string, number> = {
  "": 1,
  Ki: 1024,
  Mi: 1024 ** 2,
  Gi: 1024 ** 3,
  Ti: 1024 ** 4,
  Pi: 1024 ** 5,
  K: 1000,
  M: 1000 ** 2,
  G: 1000 ** 3,
  T: 1000 ** 4,
};

/** Bytes in a Kubernetes quantity such as "20Gi", or undefined when the value does not parse */
export const parseQuantity = (value: unknown): number | undefined => {
  const match = String(value ?? "")
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s*(Ki|Mi|Gi|Ti|Pi|K|M|G|T)?$/);
  if (!match) return undefined;
  return Number(match[1]) * BINARY_UNITS[match[2] || ""];
};

/** Renders a Kubernetes quantity for people, for example "20Gi" as "20 GiB" */
export const formatQuantity = (value: unknown): string => {
  const match = String(value ?? "").match(/^(\d+(?:\.\d+)?)\s*(Ki|Mi|Gi|Ti|Pi)$/);
  return match ? `${match[1]} ${match[2]}B` : String(value ?? "-") || "-";
};

const SIZE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];

/** Renders a byte count, for example 5242880 as "5.0 MiB" */
export const formatBytes = (bytes?: number): string => {
  if (bytes === undefined) return "-";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${value} B` : `${value.toFixed(value < 10 ? 1 : 0)} ${SIZE_UNITS[unit]}`;
};

/**
 * A named endpoint on any resource of the instance. getEndpointRows reads only the main resource,
 * but a plan can expose an endpoint on another resource: the Slurm plan's "login" endpoint belongs
 * to its slurmCluster resource, while the resource that customers create is "slurm".
 */
const findEndpointOnAnyResource = (
  instance: ResourceInstance,
  key: string
): { endpoint: string; port?: number } | undefined => {
  for (const topology of Object.values(instance.detailedNetworkTopology || {})) {
    const endpoint = topology.additionalEndpoints?.[key];
    if (endpoint?.endpoint) return { endpoint: endpoint.endpoint, port: endpoint.openPorts?.[0] };
  }
  return undefined;
};

/**
 * The HTTPS URL of one of the instance's named endpoints, such as "s3" or "lookout", or an empty
 * string while the instance does not report it. The endpoints serve HTTPS on port 443, so the URL
 * names a port only when the endpoint reports another one.
 */
export const getEndpointURL = (instance: ResourceInstance, key: string): string => {
  const row =
    getEndpointRows(instance, 443).find((endpoint) => endpoint.key === key) || findEndpointOnAnyResource(instance, key);
  if (!row?.endpoint) return "";
  const host = row.endpoint.replace(/^[a-z]+:\/\//i, "").replace(/\/+$/, "");
  const hasPort = /:\d+$/.test(host);
  return `https://${host}${hasPort || !row.port || row.port === 443 ? "" : `:${row.port}`}`;
};
