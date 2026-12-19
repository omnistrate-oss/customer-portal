import type { ServiceDashboard } from "../types";

import { resourcesSection, volumesSection } from "./containerSections";

/**
 * Batch Scheduling (Armada) Monitoring tab.
 *
 * The Armada scheduler, server and executor export armada_* series that every carry
 * namespace="<instance ID>". The executor's cluster capacity series are left out: on the shared
 * plan the executor counts every node of the shared cell, so they do not describe the
 * customer's capacity. The CPU and memory section shows the instance's own pods instead.
 */

const NS = `namespace="$namespace"`;
const durationQuantile = (q: number) =>
  `histogram_quantile(${q}, sum by (le) (rate(armada_scheduler_job_run_completed_duration_seconds_bucket{${NS}}[30m])))`;
const CYCLE_P95 = `histogram_quantile(0.95, sum by (le) (rate(armada_scheduler_scheduling_cycle_times_bucket{${NS}}[$rate])))`;

const batchDashboard: ServiceDashboard = {
  slug: "batch",
  sections: [
    {
      id: "scheduler",
      title: "Scheduler",
      description: "Health of the Armada scheduler and the length of its scheduling cycles.",
      tiles: [
        {
          id: "scheduler-leader",
          label: "Scheduler leader",
          unit: "count",
          expr: `max(armada_scheduler_leader_status{${NS}})`,
          valueText: { "1": "Leading", "0": "No leader" },
          thresholds: [{ level: "critical", value: 0, direction: "below", label: "No scheduler leads" }],
          trend: false,
        },
        { id: "scheduling-cycle-p95", label: "Scheduling cycle p95", unit: "seconds", expr: CYCLE_P95 },
        {
          id: "queued-jobs",
          label: "Queued jobs",
          unit: "count",
          expr: `sum(armada_queue_size{${NS}, state="validated"}) or vector(0)`,
          caption: "across all queues",
        },
        {
          id: "running-pods",
          label: "Running job pods",
          unit: "count",
          expr: `sum(armada_executor_job_pod{${NS}, phase="Running"}) or vector(0)`,
        },
      ],
      charts: [
        {
          id: "scheduling-cycle",
          title: "Scheduling cycle time",
          description: "95th percentile time of one scheduling cycle.",
          kind: "line",
          unit: "seconds",
          queries: [{ id: "p95", expr: CYCLE_P95, legend: "p95", color: 1 }],
        },
        {
          id: "job-pods-by-phase",
          title: "Job pods by phase",
          description: "Pods of Armada jobs on the executor, by Kubernetes phase.",
          kind: "area",
          unit: "count",
          queries: [{ id: "byPhase", expr: `sum by (phase) (armada_executor_job_pod{${NS}})`, legend: "{{phase}}" }],
          emptyMessage: "No job pods ran in this range.",
        },
      ],
    },
    {
      id: "queues",
      title: "Queues and jobs",
      description: "Jobs waiting in each queue, jobs scheduled, and their state changes.",
      charts: [
        {
          id: "queued-by-queue",
          title: "Queued jobs by queue",
          description: "Validated jobs waiting in each queue.",
          kind: "line",
          unit: "count",
          total: true,
          queries: [
            {
              id: "byQueue",
              expr: `sum by (queueName) (armada_queue_size{${NS}, state="validated"})`,
              legend: "{{queueName}}",
            },
          ],
        },
        {
          id: "scheduled-by-queue",
          title: "Jobs scheduled by queue",
          description: "Jobs that the scheduler placed in the last five minutes, per queue.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "byQueue",
              expr: `sum by (queue) (increase(armada_scheduler_scheduled_jobs{${NS}}[5m]))`,
              legend: "{{queue}}",
            },
          ],
          emptyMessage: "No job was scheduled in this range.",
        },
        {
          id: "state-transitions",
          title: "Job state changes",
          description: "Jobs that entered each state in the last five minutes, per queue and state.",
          kind: "line",
          unit: "count",
          width: "full",
          queries: [
            {
              id: "byQueueState",
              expr: `sum by (queue, state) (increase(armada_scheduler_job_state_counter_by_queue{${NS}}[5m]))`,
              legend: "{{queue}} · {{state}}",
            },
          ],
          emptyMessage: "No job changed state in this range.",
        },
        {
          id: "run-duration",
          title: "Job run duration",
          description: "Median and 95th percentile run time of completed jobs, over a 30 minute window.",
          kind: "line",
          unit: "seconds",
          queries: [
            { id: "p50", expr: durationQuantile(0.5), legend: "p50", color: 1 },
            { id: "p95", expr: durationQuantile(0.95), legend: "p95", color: 3 },
          ],
          emptyMessage: "No job completed in this range.",
        },
      ],
    },
    resourcesSection(),
    volumesSection(),
  ],
};

export default batchDashboard;
