import type { MetricSection } from "../types";

/**
 * Sections built from the kubelet and cAdvisor series that every instance namespace has:
 * CPU and memory of the instance's containers, and the use of its persistent volumes. The
 * dashboards call these at module load, so the declarations stay plain data.
 */

const NS = `namespace="$namespace"`;
// cAdvisor also reports the pod sandbox ("POD") and a pod-level total without a container name
const CONTAINERS = `${NS}, container!="", container!="POD"`;

/** CPU and memory of the instance's containers, per pod */
export const resourcesSection = (id = "resources", title = "CPU and memory"): MetricSection => ({
  id,
  title,
  description: "CPU and memory that the instance's containers use, from the kubelet.",
  tiles: [
    {
      id: `${id}-cpu`,
      label: "CPU in use",
      unit: "count",
      expr: `sum(rate(container_cpu_usage_seconds_total{${CONTAINERS}}[$rate]))`,
      caption: "cores across all pods",
    },
    {
      id: `${id}-memory`,
      label: "Memory in use",
      unit: "bytes",
      expr: `sum(container_memory_working_set_bytes{${CONTAINERS}})`,
      caption: "working set across all pods",
    },
    {
      id: `${id}-pods`,
      label: "Pods",
      unit: "count",
      expr: `count(count by (pod) (container_memory_working_set_bytes{${CONTAINERS}}))`,
      trend: false,
    },
  ],
  charts: [
    {
      id: `${id}-cpu-by-pod`,
      title: "CPU by pod",
      description: "CPU cores that each pod uses.",
      kind: "line",
      unit: "count",
      total: true,
      queries: [
        {
          id: "cpu",
          expr: `sum by (pod) (rate(container_cpu_usage_seconds_total{${CONTAINERS}}[$rate]))`,
          legend: "{{pod}}",
        },
      ],
    },
    {
      id: `${id}-memory-by-pod`,
      title: "Memory by pod",
      description: "Working set memory of each pod.",
      kind: "line",
      unit: "bytes",
      total: true,
      queries: [
        { id: "memory", expr: `sum by (pod) (container_memory_working_set_bytes{${CONTAINERS}})`, legend: "{{pod}}" },
      ],
    },
  ],
});

/** Use of the instance's persistent volumes */
export const volumesSection = (id = "volumes", title = "Volumes"): MetricSection => ({
  id,
  title,
  description: "Persistent volumes of the instance, from the kubelet volume statistics.",
  tiles: [
    {
      id: `${id}-used-percent`,
      label: "Fullest volume",
      unit: "percent",
      expr: `max(100 * kubelet_volume_stats_used_bytes{${NS}} / kubelet_volume_stats_capacity_bytes{${NS}})`,
      thresholds: [
        { level: "warning", value: 80, label: "A volume is 80% full" },
        { level: "critical", value: 90, label: "A volume is 90% full" },
      ],
    },
    {
      id: `${id}-available`,
      label: "Least free space",
      unit: "bytes",
      expr: `min(kubelet_volume_stats_available_bytes{${NS}})`,
    },
  ],
  charts: [
    {
      id: `${id}-used`,
      title: "Volume use",
      description: "Bytes used on each persistent volume claim.",
      kind: "line",
      unit: "bytes",
      width: "full",
      queries: [
        {
          id: "used",
          expr: `max by (persistentvolumeclaim) (kubelet_volume_stats_used_bytes{${NS}})`,
          legend: "{{persistentvolumeclaim}}",
        },
      ],
      limit: { expr: `max(kubelet_volume_stats_capacity_bytes{${NS}})`, label: "Largest volume capacity" },
      thresholds: [{ level: "warning", ofLimit: 0.8, label: "80% of capacity" }],
    },
  ],
});
