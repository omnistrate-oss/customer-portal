import type { ServiceDashboard } from "../types";

import { resourcesSection, volumesSection } from "./containerSections";

/**
 * Slurm Clusters (Soperator) Monitoring tab.
 *
 * The Soperator exporter publishes slurm_* series that every carry namespace="<instance ID>".
 * Cluster-wide node and job counts have no other labels, the per-node series carry "node", and
 * the per-partition series carry "partition". The scheduler series come from sdiag. The names of
 * the memory and scheduler series follow the families the plan reports (slurm_node_memory_*_bytes,
 * slurm_sched_*, slurm_bf_*) and were not checked one by one; a wrong name leaves its chart empty.
 */

const NS = `namespace="$namespace"`;
const series = (name: string, labels = "") => `${name}{${NS}${labels}}`;

const NODE_STATES: [string, string][] = [
  ["slurm_nodes_idle", "Idle"],
  ["slurm_nodes_alloc", "Allocated"],
  ["slurm_nodes_mixed", "Mixed"],
  ["slurm_nodes_drain", "Draining"],
  ["slurm_nodes_down", "Down"],
];

const JOB_STATES: [string, string][] = [
  ["slurm_jobs_running", "Running"],
  ["slurm_jobs_pending", "Pending"],
  ["slurm_jobs_completed", "Completed"],
  ["slurm_jobs_failed", "Failed"],
  ["slurm_jobs_cancelled", "Cancelled"],
  ["slurm_jobs_timeout", "Timed out"],
];

const slurmDashboard: ServiceDashboard = {
  slug: "slurm",
  sections: [
    {
      id: "nodes",
      title: "Nodes",
      description: "Slurm compute nodes by state, and the CPUs and memory that jobs hold on each node.",
      tiles: [
        {
          id: "nodes-total",
          label: "Nodes",
          unit: "count",
          expr: `max(${series("slurm_nodes")})`,
          trend: false,
        },
        {
          id: "nodes-idle",
          label: "Idle nodes",
          unit: "count",
          expr: `max(${series("slurm_nodes_idle")})`,
          limit: { expr: `max(${series("slurm_nodes")})`, label: "nodes" },
        },
        {
          id: "nodes-down",
          label: "Down or draining",
          unit: "count",
          expr: `max(${series("slurm_nodes_down")}) + max(${series("slurm_nodes_drain")})`,
          thresholds: [{ level: "warning", value: 1, label: "A node is down or draining" }],
        },
        {
          id: "cpus-allocated",
          label: "CPUs allocated",
          unit: "count",
          expr: `sum(${series("slurm_node_cpus_alloc")})`,
          limit: { expr: `sum(${series("slurm_node_cpus")})`, label: "CPUs" },
          thresholds: [{ level: "warning", ofLimit: 0.9, label: "90% of CPUs allocated" }],
        },
      ],
      charts: [
        {
          id: "nodes-by-state",
          title: "Nodes by state",
          description: "Compute nodes that are idle, allocated, mixed, draining or down.",
          kind: "area",
          unit: "count",
          queries: NODE_STATES.map(([name, legend], index) => ({
            id: name.replace("slurm_nodes_", ""),
            expr: `max(${series(name)})`,
            legend,
            color: (index + 1) as 1 | 2 | 3 | 4 | 5,
          })),
        },
        {
          id: "cpus-by-node",
          title: "Allocated CPUs by node",
          description: "CPUs that jobs hold on each node, against the node's CPUs.",
          kind: "bar",
          unit: "count",
          queries: [
            { id: "alloc", expr: `max by (node) (${series("slurm_node_cpus_alloc")})`, legend: "{{node}}", color: 1 },
          ],
          limit: { expr: `max(${series("slurm_node_cpus")})`, label: "CPUs per node" },
        },
        {
          id: "memory-by-node",
          title: "Allocated memory by node",
          description: "Memory that jobs hold on each node.",
          kind: "bar",
          unit: "bytes",
          queries: [
            {
              id: "alloc",
              expr: `max by (node) (${series("slurm_node_memory_alloc_bytes")})`,
              legend: "{{node}}",
              color: 3,
            },
          ],
          limit: { expr: `max(${series("slurm_node_memory_total_bytes")})`, label: "Memory per node" },
          emptyMessage: "The nodes report no allocated memory.",
        },
        {
          id: "cpu-allocation",
          title: "CPU allocation",
          description: "Allocated and idle CPUs across all nodes.",
          kind: "area",
          unit: "count",
          queries: [
            { id: "alloc", expr: `sum(${series("slurm_node_cpus_alloc")})`, legend: "Allocated", color: 1 },
            { id: "idle", expr: `sum(${series("slurm_node_cpus_idle")})`, legend: "Idle", color: 3 },
          ],
        },
      ],
    },
    {
      id: "jobs",
      title: "Jobs",
      description: "Jobs by state across the cluster and per partition.",
      tiles: [
        { id: "jobs-running", label: "Running jobs", unit: "count", expr: `max(${series("slurm_jobs_running")})` },
        { id: "jobs-pending", label: "Pending jobs", unit: "count", expr: `max(${series("slurm_jobs_pending")})` },
        {
          id: "jobs-failed",
          label: "Failed jobs",
          unit: "count",
          expr: `max(${series("slurm_jobs_failed")}) + max(${series("slurm_jobs_timeout")})`,
          caption: "failed or timed out, as Slurm reports them now",
        },
      ],
      charts: [
        {
          id: "jobs-by-state",
          title: "Jobs by state",
          description: "Jobs that Slurm reports in each state. Finished jobs drop out after a few minutes.",
          kind: "line",
          unit: "count",
          width: "full",
          queries: JOB_STATES.map(([name, legend], index) => ({
            id: name.replace("slurm_jobs_", ""),
            expr: `max(${series(name)})`,
            legend,
            color: (index + 1) as 1 | 2 | 3 | 4 | 5 | 6,
          })),
        },
        {
          id: "partition-jobs",
          title: "Jobs by partition",
          description: "Running and pending jobs in each partition.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "running",
              expr: `max by (partition) (${series("slurm_partition_jobs_running")})`,
              legend: "{{partition}} running",
            },
            {
              id: "pending",
              expr: `max by (partition) (${series("slurm_partition_jobs_pending")})`,
              legend: "{{partition}} pending",
            },
          ],
        },
        {
          id: "partition-cpus",
          title: "CPUs by partition",
          description: "Allocated and idle CPUs of the nodes in each partition.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "alloc",
              expr: `max by (partition) (${series("slurm_partition_nodes_cpus_alloc")})`,
              legend: "{{partition}} allocated",
            },
            {
              id: "idle",
              expr: `max by (partition) (${series("slurm_partition_nodes_cpus_idle")})`,
              legend: "{{partition}} idle",
            },
          ],
        },
      ],
    },
    {
      id: "scheduler",
      title: "Scheduler",
      description: "How long the main scheduler and the backfill scheduler take per cycle, from sdiag.",
      tiles: [
        {
          id: "sched-cycle",
          label: "Last scheduling cycle",
          unit: "milliseconds",
          expr: `max(${series("slurm_sched_cycle_last_microseconds")}) / 1000`,
        },
        {
          id: "bf-cycle",
          label: "Last backfill cycle",
          unit: "milliseconds",
          expr: `max(${series("slurm_bf_cycle_last_microseconds")}) / 1000`,
        },
        {
          id: "bf-jobs",
          label: "Jobs started by backfill",
          unit: "count",
          expr: `max(${series("slurm_bf_backfilled_jobs")})`,
          caption: "since the scheduler started",
        },
      ],
      charts: [
        {
          id: "cycle-times",
          title: "Cycle time",
          description: "Duration of the latest main and backfill scheduling cycles.",
          kind: "line",
          unit: "milliseconds",
          width: "full",
          queries: [
            {
              id: "main",
              expr: `max(${series("slurm_sched_cycle_last_microseconds")}) / 1000`,
              legend: "Main",
              color: 1,
            },
            {
              id: "backfill",
              expr: `max(${series("slurm_bf_cycle_last_microseconds")}) / 1000`,
              legend: "Backfill",
              color: 2,
            },
          ],
          emptyMessage: "The scheduler reports no cycle times yet.",
        },
      ],
    },
    resourcesSection(),
    volumesSection(),
  ],
};

export default slurmDashboard;
