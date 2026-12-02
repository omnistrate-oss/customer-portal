import type { ServiceDashboard } from "../types";

/**
 * Cassandra Monitoring tab (omnistrate/nebius-poc#77).
 *
 * The series come from four sources:
 * - the management API metrics endpoint of every node (port 9000), named "<instance ID>-dc1-r1-sts-<n>";
 * - the plan's status exporter, which reports the gossip state of every node, the effective ring
 *   ownership, schema agreement and the Medusa backups, with the node in the pod_name label;
 * - Reaper's repair metrics (ha only);
 * - the kubelet.
 * Every node takes reads and writes, so all members have the role "node".
 */

const NS = `namespace="$namespace"`;
// Per-node series of the status exporter; a node that the exporter cannot match to a pod keeps its address and is left out
const EXPORTED_NODE = `${NS}, pod_name=~".+-dc1-r1-sts-[0-9]+"`;
// The Cassandra pods, without Reaper and the status exporter
const NODE = `${NS}, pod=~".+-dc1-r1-sts-[0-9]+"`;
// Tables of the customer's keyspaces
const USER = `${NODE}, keyspace!~"system.*|reaper_db"`;
// The data volumes, "server-data-<pod>", with the pod name as a label
const VOLUME = `${NS}, persistentvolumeclaim=~"server-data-.+-dc1-r1-sts-[0-9]+"`;
const byPod = (expr: string) => `label_replace(${expr}, "pod", "$1", "persistentvolumeclaim", "server-data-(.+)")`;
// Coordinator latency histograms are in microseconds; the dashboard shows milliseconds
const latency = (q: string, type: string) =>
  `histogram_quantile(${q}, sum by (le) (rate(org_apache_cassandra_metrics_client_request_latency_bucket{${NODE}, request_type="${type}"}[$rate]))) / 1000`;

const cassandraDashboard: ServiceDashboard = {
  slug: "cassandra",
  modeParam: "deploymentMode",
  members: {
    label: "pod",
    defaultRole: "node",
    roleLabels: { node: "Node" },
  },
  sections: [
    {
      id: "overview",
      title: "Overview",
      tiles: [
        {
          id: "nodes-up-normal",
          label: "Nodes up and normal",
          unit: "count",
          expr: `max(cassandra_cluster_nodes_up_normal{${NS}})`,
          limit: { expr: `max(cassandra_cluster_nodes_expected{${NS}})`, label: "nodes" },
          thresholds: [{ level: "critical", ofLimit: 0.99, direction: "below", label: "A node is not up and normal" }],
        },
        {
          id: "schema-versions",
          label: "Schema versions",
          unit: "count",
          expr: `max(cassandra_cluster_schema_versions{${NS}})`,
          caption: "1 when every live node agrees on the schema",
          thresholds: [{ level: "critical", value: 2, label: "The nodes disagree on the schema" }],
        },
        {
          id: "version",
          label: "Cassandra version",
          unit: "count",
          expr: `max by (version) (cassandra_node_info{${NS}})`,
          labelText: "version",
          trend: false,
        },
        {
          id: "deployment-mode",
          label: "Deployment mode",
          unit: "count",
          param: { key: "deploymentMode", labels: { single: "Single node", ha: "HA with 3 nodes" } },
        },
        {
          id: "load",
          label: "Data on disk",
          unit: "bytes",
          expr: `sum(org_apache_cassandra_metrics_storage_load{${NODE}})`,
          caption: "Live SSTables of every node, replicas included",
        },
      ],
      charts: [
        {
          id: "up-normal",
          title: "Node up and normal",
          description:
            "1 while a node is alive in gossip and in the NORMAL state, as one node's management API reports it.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "state",
              expr: `max by (pod_name) (cassandra_node_up_normal{${EXPORTED_NODE}})`,
              legend: "{{member}}",
              member: "pod_name",
            },
          ],
        },
        {
          id: "ownership",
          title: "Effective ring ownership",
          description:
            "Share of the token ring that each node holds a replica of, at the keyspaces' replication factor.",
          kind: "bar",
          unit: "ratio",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "owns",
              expr: `max by (pod_name) (cassandra_node_ownership_ratio{${EXPORTED_NODE}})`,
              legend: "{{member}}",
              member: "pod_name",
            },
          ],
        },
      ],
    },
    {
      id: "requests",
      title: "Requests",
      tiles: [
        {
          id: "reads",
          label: "Reads per second",
          unit: "opsPerSecond",
          expr: `sum(rate(org_apache_cassandra_metrics_client_request_latency_count{${NODE}, request_type="Read"}[$rate]))`,
        },
        {
          id: "writes",
          label: "Writes per second",
          unit: "opsPerSecond",
          expr: `sum(rate(org_apache_cassandra_metrics_client_request_latency_count{${NODE}, request_type="Write"}[$rate]))`,
        },
        { id: "read-p99", label: "Read latency p99", unit: "milliseconds", expr: latency("0.99", "Read") },
        { id: "write-p99", label: "Write latency p99", unit: "milliseconds", expr: latency("0.99", "Write") },
      ],
      charts: [
        {
          id: "request-rate",
          title: "Requests per second",
          description: "Requests that the nodes coordinate. Range slices are reads of a token range.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "read",
              expr: `sum(rate(org_apache_cassandra_metrics_client_request_latency_count{${NODE}, request_type="Read"}[$rate]))`,
              legend: "Reads",
              color: 1,
            },
            {
              id: "write",
              expr: `sum(rate(org_apache_cassandra_metrics_client_request_latency_count{${NODE}, request_type="Write"}[$rate]))`,
              legend: "Writes",
              color: 2,
            },
            {
              id: "range",
              expr: `sum(rate(org_apache_cassandra_metrics_client_request_latency_count{${NODE}, request_type="RangeSlice"}[$rate]))`,
              legend: "Range slices",
              color: 3,
            },
          ],
        },
        {
          id: "writes-by-member",
          title: "Writes coordinated by node",
          kind: "line",
          unit: "opsPerSecond",
          total: true,
          queries: [
            {
              id: "writes",
              expr: `sum by (pod) (rate(org_apache_cassandra_metrics_client_request_latency_count{${NODE}, request_type="Write"}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "latency-p99",
          title: "Coordinator latency p99",
          kind: "line",
          unit: "milliseconds",
          queries: [
            { id: "read", expr: latency("0.99", "Read"), legend: "Reads", color: 1 },
            { id: "write", expr: latency("0.99", "Write"), legend: "Writes", color: 2 },
            { id: "range", expr: latency("0.99", "RangeSlice"), legend: "Range slices", color: 3 },
          ],
        },
        {
          id: "latency-p50",
          title: "Coordinator latency p50",
          kind: "line",
          unit: "milliseconds",
          queries: [
            { id: "read", expr: latency("0.5", "Read"), legend: "Reads", color: 1 },
            { id: "write", expr: latency("0.5", "Write"), legend: "Writes", color: 2 },
            { id: "range", expr: latency("0.5", "RangeSlice"), legend: "Range slices", color: 3 },
          ],
        },
        {
          id: "errors",
          title: "Timeouts and unavailables",
          description:
            "Requests that timed out waiting for replicas, or that failed because too few replicas were alive.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "timeouts",
              expr: `sum(increase(org_apache_cassandra_metrics_client_request_timeouts_total{${NODE}}[$rate]))`,
              legend: "Timeouts",
              color: 1,
            },
            {
              id: "unavailables",
              expr: `sum(increase(org_apache_cassandra_metrics_client_request_unavailables_total{${NODE}}[$rate]))`,
              legend: "Unavailables",
              color: 2,
            },
          ],
          thresholds: [{ level: "critical", value: 1, label: "Any failed request" }],
        },
      ],
    },
    {
      id: "storage-engine",
      title: "Storage engine",
      tiles: [
        {
          id: "pending-compactions",
          label: "Pending compactions",
          unit: "count",
          expr: `max(org_apache_cassandra_metrics_compaction_pending_tasks{${NODE}})`,
          caption: "On the busiest node",
          thresholds: [
            { level: "warning", value: 20, label: "20 or more pending" },
            { level: "critical", value: 100, label: "100 or more pending" },
          ],
        },
        {
          id: "sstables",
          label: "SSTables (customer tables)",
          unit: "count",
          expr: `max(sum by (pod) (org_apache_cassandra_metrics_table_live_ss_table_count{${USER}}))`,
          caption: "On the node with the most",
        },
      ],
      charts: [
        {
          id: "sstables-by-table",
          title: "SSTables by table",
          description: "Live SSTables of the customer's tables, on the node with the most.",
          kind: "line",
          unit: "count",
          emptyMessage: "No customer table exists yet.",
          queries: [
            {
              id: "sstables",
              expr: `topk(8, label_join(max by (keyspace, table) (org_apache_cassandra_metrics_table_live_ss_table_count{${USER}}), "name", ".", "keyspace", "table"))`,
              legend: "{{name}}",
            },
          ],
        },
        {
          id: "pending-by-member",
          title: "Pending compactions by node",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "pending",
              expr: `max by (pod) (org_apache_cassandra_metrics_compaction_pending_tasks{${NODE}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [
            { level: "warning", value: 20, label: "20" },
            { level: "critical", value: 100, label: "100" },
          ],
        },
        {
          id: "completed-compactions",
          title: "Completed compactions by node",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "completed",
              expr: `max by (pod) (rate(org_apache_cassandra_metrics_compaction_completed_tasks{${NODE}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "memtables",
          title: "Memtable data by node",
          description: "Live data in the memtables of the customer's tables.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `sum by (pod) (org_apache_cassandra_metrics_table_memtable_live_data_size{${USER}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "flushes",
          title: "Memtable flushes by node",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "flushes",
              expr: `sum by (pod) (rate(org_apache_cassandra_metrics_table_memtable_switch_count{${NODE}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "tombstones",
          title: "Tombstones scanned per read p99",
          description: "Tombstones that a read scans on each node, at the 99th percentile.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "p99",
              expr: `max by (pod) (org_apache_cassandra_metrics_table_tombstone_scanned_histogram_all{${NODE}, quantile="0.99"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "warning", value: 1000, label: "1,000 tombstones" }],
        },
      ],
    },
    {
      id: "repairs",
      title: "Repairs",
      description: "Reaper repairs every keyspace once a week. Single mode has one replica and no Reaper.",
      modes: ["ha"],
      tiles: [
        {
          id: "oldest-repair",
          label: "Oldest last repair",
          unit: "seconds",
          expr: `max(min by (keyspace) (io_cassandrareaper_service_RepairRunner_millisSinceLastRepair{${NS}})) / 1000`,
          caption: "Time since the last repair of the least recently repaired keyspace",
          thresholds: [
            { level: "warning", value: 604800, label: "Older than the weekly schedule" },
            { level: "critical", value: 691200, label: "A day past the weekly schedule" },
          ],
        },
        {
          id: "schedules",
          label: "Repair schedules",
          unit: "count",
          expr: `count(io_cassandrareaper_service_RepairScheduleService_millisSinceLastRepairForSchedule{${NS}})`,
        },
        {
          id: "unfulfilled",
          label: "Schedules not run on time",
          unit: "count",
          expr: `sum(io_cassandrareaper_service_RepairScheduleService_unfulfilledRepairSchedule{${NS}})`,
          thresholds: [{ level: "critical", value: 1, label: "A scheduled repair did not run" }],
        },
      ],
      charts: [
        {
          id: "since-repair",
          title: "Time since the last repair by keyspace",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "since",
              expr: `topk(8, min by (keyspace) (io_cassandrareaper_service_RepairRunner_millisSinceLastRepair{${NS}}) / 1000)`,
              legend: "{{keyspace}}",
            },
          ],
          thresholds: [
            { level: "warning", value: 604800, label: "7 days" },
            { level: "critical", value: 691200, label: "8 days" },
          ],
        },
        {
          id: "progress",
          title: "Repair progress by keyspace",
          description: "Share of the token range segments that the latest repair run of each keyspace has repaired.",
          kind: "line",
          unit: "ratio",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "progress",
              expr: `topk(8, max by (keyspace) (io_cassandrareaper_service_RepairRunner_repairProgress{${NS}}))`,
              legend: "{{keyspace}}",
            },
          ],
        },
      ],
    },
    {
      id: "hints",
      title: "Hints and consistency",
      tiles: [
        {
          id: "dropped",
          label: "Dropped messages",
          unit: "count",
          expr: `sum(increase(org_apache_cassandra_metrics_dropped_message_dropped_total{${NODE}}[$rate]))`,
          reduce: "max",
          thresholds: [{ level: "critical", value: 1, label: "A node dropped messages" }],
        },
        {
          id: "hints-in-progress",
          label: "Hints in progress",
          unit: "count",
          expr: `sum(org_apache_cassandra_metrics_storage_total_hints_in_progress{${NODE}})`,
        },
      ],
      charts: [
        {
          id: "dropped-by-type",
          title: "Dropped messages by type",
          description: "Messages that a node dropped because it could not process them within the timeout.",
          kind: "line",
          unit: "count",
          emptyMessage: "No node dropped a message in this range.",
          queries: [
            {
              id: "dropped",
              expr: `topk(8, sum by (message_type) (increase(org_apache_cassandra_metrics_dropped_message_dropped_total{${NODE}}[$rate])) > 0)`,
              legend: "{{message_type}}",
            },
          ],
          thresholds: [{ level: "critical", value: 1, label: "Any dropped message" }],
        },
        {
          id: "hints-by-member",
          title: "Hints in progress by node",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "hints",
              expr: `max by (pod) (org_apache_cassandra_metrics_storage_total_hints_in_progress{${NODE}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "hints-stored",
          title: "Hints stored by node",
          description: "Writes that a node stored as hints for a replica that was down.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "stored",
              expr: `max by (pod) (rate(org_apache_cassandra_metrics_storage_total_hints{${NODE}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
    {
      id: "storage",
      title: "Storage",
      tiles: [
        {
          id: "disk-used",
          label: "Disk used (fullest node)",
          unit: "percent",
          expr: `max(100 * kubelet_volume_stats_used_bytes{${VOLUME}} / kubelet_volume_stats_capacity_bytes{${VOLUME}})`,
          caption: "Compaction needs free space as large as the data it compacts",
          thresholds: [
            { level: "warning", value: 40, label: "Above 40%" },
            { level: "critical", value: 50, label: "Above 50%" },
          ],
        },
      ],
      charts: [
        {
          id: "disk-used-by-member",
          title: "Disk used by node",
          kind: "line",
          unit: "percent",
          yMin: 0,
          yMax: 100,
          queries: [
            {
              id: "used",
              expr: byPod(
                `max by (persistentvolumeclaim) (100 * kubelet_volume_stats_used_bytes{${VOLUME}} / kubelet_volume_stats_capacity_bytes{${VOLUME}})`
              ),
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [
            { level: "warning", value: 40, label: "40%" },
            { level: "critical", value: 50, label: "50%" },
          ],
        },
        {
          id: "space-by-member",
          title: "Live and total disk space by node",
          description:
            "Live SSTables, and all SSTables including those that compaction has not removed yet, against the volume size.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "live",
              expr: `max by (pod) (org_apache_cassandra_metrics_table_live_disk_space_used_all{${NODE}})`,
              legend: "{{member}} live",
              member: "pod",
            },
            {
              id: "total",
              expr: `max by (pod) (org_apache_cassandra_metrics_table_total_disk_space_used_all{${NODE}})`,
              legend: "{{member}} total",
              member: "pod",
            },
          ],
          limit: { expr: `max(kubelet_volume_stats_capacity_bytes{${VOLUME}})`, label: "Volume size" },
          thresholds: [{ level: "critical", ofLimit: 0.5, label: "50% of the volume" }],
        },
        {
          id: "space-by-table",
          title: "Live disk space by table",
          description: "Live SSTables of the customer's tables on the node with the most.",
          kind: "line",
          unit: "bytes",
          width: "full",
          emptyMessage: "No customer table exists yet.",
          queries: [
            {
              id: "live",
              expr: `topk(8, label_join(max by (keyspace, table) (org_apache_cassandra_metrics_table_live_disk_space_used{${USER}}), "name", ".", "keyspace", "table"))`,
              legend: "{{name}}",
            },
          ],
        },
      ],
    },
    {
      id: "backups",
      title: "Backups",
      description: "Medusa backs up every node to the instance's bucket every hour.",
      tiles: [
        {
          id: "last-backup",
          label: "Last successful backup",
          unit: "timestamp",
          expr: `max(cassandra_medusa_backup_last_success_timestamp_seconds{${NS}})`,
          thresholds: [
            { level: "warning", value: 7200, label: "Older than 2 hours" },
            { level: "critical", value: 21600, label: "Older than 6 hours" },
          ],
        },
        {
          id: "duration",
          label: "Duration of the last backup",
          unit: "seconds",
          expr: `max(cassandra_medusa_backup_last_duration_seconds{${NS}})`,
        },
        {
          id: "size",
          label: "Size of the last backup",
          unit: "bytes",
          expr: `max(cassandra_medusa_backup_last_size_bytes{${NS}})`,
          caption: "Files uploaded by the last backup; unchanged SSTables are not uploaded again",
        },
        {
          id: "failed-jobs",
          label: "Failed backup jobs",
          unit: "count",
          expr: `max(cassandra_medusa_backup_jobs_failed{${NS}})`,
          thresholds: [{ level: "critical", value: 1, label: "A backup failed on a node" }],
        },
      ],
      charts: [
        {
          id: "backup-age",
          title: "Time since the last successful backup",
          kind: "line",
          unit: "seconds",
          emptyMessage: "No backup has completed yet.",
          queries: [
            {
              id: "age",
              expr: `time() - max(cassandra_medusa_backup_last_success_timestamp_seconds{${NS}})`,
              legend: "Age",
              color: 1,
            },
          ],
          thresholds: [
            { level: "warning", value: 7200, label: "2 hours" },
            { level: "critical", value: 21600, label: "6 hours" },
          ],
        },
        {
          id: "backup-duration",
          title: "Backup duration",
          kind: "line",
          unit: "seconds",
          emptyMessage: "No backup has completed yet.",
          queries: [
            {
              id: "duration",
              expr: `max(cassandra_medusa_backup_last_duration_seconds{${NS}})`,
              legend: "Last backup",
              color: 1,
            },
          ],
        },
      ],
    },
    {
      id: "resources",
      title: "Resources",
      charts: [
        {
          id: "cpu",
          title: "CPU by node",
          description: "CPU cores in use by the Cassandra container.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "cpu",
              expr: `sum by (pod) (rate(container_cpu_usage_seconds_total{${NODE}, container="cassandra"}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "memory",
          title: "Memory by node",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "memory",
              expr: `sum by (pod) (container_memory_working_set_bytes{${NODE}, container="cassandra"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "heap",
          title: "JVM heap used by node",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "heap",
              expr: `max by (pod) (jvm_memory_bytes_used{${NODE}, area="heap"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          limit: { expr: `max(jvm_memory_bytes_max{${NODE}, area="heap"})`, label: "Maximum heap" },
        },
        {
          id: "gc",
          title: "GC pause time by node",
          description: "Seconds per second that the JVM spends in garbage collection.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "gc",
              expr: `sum by (pod) (rate(jvm_gc_collection_seconds_sum{${NODE}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "network-received",
          title: "Network received by node",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "rx",
              expr: `sum by (pod) (rate(container_network_receive_bytes_total{${NODE}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "network-sent",
          title: "Network sent by node",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "tx",
              expr: `sum by (pod) (rate(container_network_transmit_bytes_total{${NODE}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
  ],
};

export default cassandraDashboard;
