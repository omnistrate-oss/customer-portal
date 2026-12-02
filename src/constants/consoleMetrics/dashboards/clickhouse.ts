import type { ServiceDashboard } from "../types";

/**
 * ClickHouse Monitoring tab (omnistrate/nebius-poc#76).
 *
 * The series come from the built-in Prometheus endpoint of every ClickHouse server (port 9363),
 * which also reports the embedded ClickHouse Keeper in ha, and from the kubelet. The server
 * pods are named "chi-<instance ID>-c-0-<n>-0" and their volumes "data-chi-<instance ID>-c-0-<n>-0",
 * so the queries name each member "replica-<n>" through the "replica" label.
 *
 * Every replica accepts reads and writes. In ha, the Keeper leader coordinates the replicated
 * tables, so the dashboard shows it in the writer role, and a change of the leader is marked.
 */

// Series of the ClickHouse servers
const CH = `namespace="$namespace", container="clickhouse"`;
// The data volumes of the servers
const DATA = `namespace="$namespace", persistentvolumeclaim=~"data-chi-.*"`;
// Names the member "replica-<n>" from a pod or volume name
const byReplica = (expr: string, from = "pod") =>
  `label_replace(${expr}, "replica", "replica-$1", "${from}", ".*-c-0-([0-9]+)-0")`;
// 1 for the Keeper leader, 0 for the other replicas and for the replica of the single mode
const LEADER = `max by (replica) (${byReplica(`ClickHouseAsyncMetrics_KeeperIsLeader{${CH}}`)}) or on (replica) (max by (replica) (${byReplica(`ClickHouseMetrics_VersionInteger{${CH}}`)}) * 0)`;

// A MergeTree total of the customer databases on each server: the server's total less the system database
const customer = (metric: string) =>
  `(max by (pod) (ClickHouseAsyncMetrics_${metric}{${CH}}) - max by (pod) (ClickHouseAsyncMetrics_${metric}System{${CH}}))`;

const clickhouseDashboard: ServiceDashboard = {
  slug: "clickhouse",
  modeParam: "deploymentMode",
  members: {
    label: "replica",
    roleExpr: LEADER,
    roleByValue: { "1": "writer", "0": "standby" },
    roleLabels: { writer: "Keeper leader", standby: "Replica" },
    roleOrder: ["writer", "standby"],
  },
  sections: [
    {
      id: "overview",
      title: "Overview",
      tiles: [
        {
          id: "replicas-online",
          label: "Replicas online",
          unit: "count",
          expr: `count(ClickHouseMetrics_VersionInteger{${CH}})`,
          limit: { expr: `vector(3)`, label: "replicas" },
          thresholds: [{ level: "critical", ofLimit: 0.99, direction: "below", label: "A replica is down" }],
          modes: ["ha"],
        },
        {
          id: "replica-online",
          label: "Replicas online",
          unit: "count",
          expr: `count(ClickHouseMetrics_VersionInteger{${CH}})`,
          limit: { expr: `vector(1)`, label: "replica" },
          thresholds: [{ level: "critical", ofLimit: 0.99, direction: "below", label: "The server is down" }],
          modes: ["single"],
        },
        {
          id: "keeper-quorum",
          label: "Keeper members in quorum",
          unit: "count",
          expr: `max(ClickHouseAsyncMetrics_KeeperSyncedFollowers{${CH}} and on (pod) (ClickHouseAsyncMetrics_KeeperIsLeader{${CH}} == 1)) + 1`,
          caption: "of 3, leader included",
          thresholds: [
            { level: "warning", value: 2, direction: "below", label: "A Keeper member is out of sync" },
            { level: "critical", value: 1, direction: "below", label: "Keeper has no quorum" },
          ],
          modes: ["ha"],
        },
        {
          id: "keeper-leader",
          label: "Keeper leader",
          unit: "count",
          expr: `max by (replica) (${byReplica(`ClickHouseAsyncMetrics_KeeperIsLeader{${CH}}`)} == 1)`,
          labelText: "replica",
          trend: false,
          modes: ["ha"],
        },
        {
          id: "version",
          label: "ClickHouse version",
          unit: "count",
          param: { key: "clickhouseVersion" },
        },
        {
          id: "deployment-mode",
          label: "Deployment mode",
          unit: "count",
          param: { key: "deploymentMode", labels: { single: "Single", ha: "HA with 3 replicas" } },
        },
      ],
      charts: [
        {
          id: "replicas-up",
          title: "Replicas up",
          description: "Whether Prometheus reaches the metrics endpoint of each replica.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [
            { id: "up", expr: `max by (replica) (${byReplica(`up{${CH}}`)})`, legend: "{{member}}", member: "replica" },
          ],
        },
        {
          id: "keeper-role",
          title: "Keeper leader",
          description: "1 while a replica's Keeper is the leader of the Keeper ensemble.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [{ id: "leader", expr: LEADER, legend: "{{member}}", member: "replica" }],
          modes: ["ha"],
        },
      ],
    },
    {
      id: "queries",
      title: "Latency and queries",
      description:
        "The server's Prometheus endpoint counts queries and their total time but keeps no query time histogram, so the charts show the mean time per query.",
      tiles: [
        {
          id: "qps",
          label: "Queries per second",
          unit: "opsPerSecond",
          expr: `sum(rate(ClickHouseProfileEvents_Query{${CH}}[$rate]))`,
          caption: "all replicas",
        },
        {
          id: "failed",
          label: "Failed queries per second",
          unit: "opsPerSecond",
          expr: `sum(rate(ClickHouseProfileEvents_FailedQuery{${CH}}[$rate]))`,
          thresholds: [{ level: "warning", value: 0.1, label: "A query fails every 10 seconds" }],
        },
        {
          id: "mean-select-time",
          label: "Mean SELECT time",
          unit: "milliseconds",
          expr: `sum(rate(ClickHouseProfileEvents_SelectQueryTimeMicroseconds{${CH}}[$rate])) / 1000 / clamp_min(sum(rate(ClickHouseProfileEvents_SelectQuery{${CH}}[$rate])), 0.001)`,
        },
        {
          id: "running",
          label: "Queries running",
          unit: "count",
          expr: `sum(ClickHouseMetrics_Query{${CH}})`,
        },
      ],
      charts: [
        {
          id: "queries-by-type",
          title: "Queries per second by type",
          kind: "area",
          unit: "opsPerSecond",
          queries: [
            {
              id: "select",
              expr: `sum(rate(ClickHouseProfileEvents_SelectQuery{${CH}}[$rate]))`,
              legend: "Select",
              color: 1,
            },
            {
              id: "insert",
              expr: `sum(rate(ClickHouseProfileEvents_InsertQuery{${CH}}[$rate]))`,
              legend: "Insert",
              color: 2,
            },
            {
              id: "other",
              expr: `clamp_min(sum(rate(ClickHouseProfileEvents_Query{${CH}}[$rate])) - sum(rate(ClickHouseProfileEvents_SelectQuery{${CH}}[$rate])) - sum(rate(ClickHouseProfileEvents_InsertQuery{${CH}}[$rate])), 0)`,
              legend: "Other",
              color: 3,
            },
          ],
        },
        {
          id: "queries-by-replica",
          title: "Queries per second by replica",
          kind: "line",
          unit: "opsPerSecond",
          total: true,
          queries: [
            {
              id: "queries",
              expr: `sum by (replica) (${byReplica(`rate(ClickHouseProfileEvents_Query{${CH}}[$rate])`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "failed",
          title: "Failed queries per second",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "select",
              expr: `sum(rate(ClickHouseProfileEvents_FailedSelectQuery{${CH}}[$rate]))`,
              legend: "Select",
              color: 1,
            },
            {
              id: "insert",
              expr: `sum(rate(ClickHouseProfileEvents_FailedInsertQuery{${CH}}[$rate]))`,
              legend: "Insert",
              color: 2,
            },
            {
              id: "all",
              expr: `sum(rate(ClickHouseProfileEvents_FailedQuery{${CH}}[$rate]))`,
              legend: "All",
              color: 8,
            },
          ],
        },
        {
          id: "query-time",
          title: "Mean query time",
          description: "Total time of the queries that finished in each interval, divided by their number.",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "select",
              expr: `sum(rate(ClickHouseProfileEvents_SelectQueryTimeMicroseconds{${CH}}[$rate])) / 1000 / clamp_min(sum(rate(ClickHouseProfileEvents_SelectQuery{${CH}}[$rate])), 0.001)`,
              legend: "Select",
              color: 1,
            },
            {
              id: "insert",
              expr: `sum(rate(ClickHouseProfileEvents_InsertQueryTimeMicroseconds{${CH}}[$rate])) / 1000 / clamp_min(sum(rate(ClickHouseProfileEvents_InsertQuery{${CH}}[$rate])), 0.001)`,
              legend: "Insert",
              color: 2,
            },
          ],
          emptyMessage: "Query times appear once queries have run in the range.",
        },
        {
          id: "query-memory",
          title: "Memory of running queries",
          description: "Memory that the running queries of each replica use, and the mean per running query.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "total",
              expr: `max by (replica) (${byReplica(`ClickHouseAsyncMetrics_QueriesMemoryUsage{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
            {
              id: "per-query",
              expr: `sum(ClickHouseAsyncMetrics_QueriesMemoryUsage{${CH}}) / clamp_min(sum(ClickHouseMetrics_Query{${CH}}), 1)`,
              legend: "Mean per query",
              color: 8,
            },
          ],
        },
        {
          id: "read",
          title: "Rows read per second",
          description: "Rows that SELECT queries read from tables on all replicas.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "rows",
              expr: `sum(rate(ClickHouseProfileEvents_SelectedRows{${CH}}[$rate]))`,
              legend: "Rows",
              color: 1,
            },
          ],
        },
        {
          id: "read-bytes",
          title: "Bytes read per second",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "bytes",
              expr: `sum(rate(ClickHouseProfileEvents_SelectedBytes{${CH}}[$rate]))`,
              legend: "Bytes",
              color: 2,
            },
          ],
        },
      ],
    },
    {
      id: "inserts",
      title: "Inserts",
      tiles: [
        {
          id: "inserted-rows",
          label: "Rows inserted per second",
          unit: "opsPerSecond",
          expr: `sum(rate(ClickHouseProfileEvents_InsertedRows{${CH}}[$rate]))`,
          caption: "all replicas, system log tables included",
        },
        {
          id: "max-parts",
          label: "Most parts in a partition",
          unit: "count",
          expr: `max(ClickHouseAsyncMetrics_MaxPartCountForPartition{${CH}})`,
          limit: { expr: `vector(3000)`, label: "parts_to_throw_insert" },
          thresholds: [
            { level: "warning", value: 1000, label: "Inserts are delayed at 1000 parts" },
            { level: "critical", value: 2500, label: "Near the limit of 3000 parts" },
          ],
        },
        {
          id: "rejected",
          label: "Rejected inserts",
          unit: "count",
          expr: `sum(increase(ClickHouseProfileEvents_RejectedInserts{${CH}}[$rate]))`,
          reduce: "max",
          thresholds: [{ level: "critical", value: 1, label: "Inserts were rejected" }],
        },
        {
          id: "quorum-failures",
          label: "Insert quorum failures",
          unit: "count",
          expr: `sum(increase(ClickHouseProfileEvents_QuorumFailedInserts{${CH}}[$rate]))`,
          reduce: "max",
          thresholds: [{ level: "warning", value: 1, label: "Inserts missed the quorum" }],
          modes: ["ha"],
        },
      ],
      charts: [
        {
          id: "inserted-rows",
          title: "Rows inserted per second",
          description:
            "Rows that inserts wrote on the replica that received them. The count includes the rows that ClickHouse writes to its own system log tables, about 340 per second on an idle replica.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "rows",
              expr: `sum by (replica) (${byReplica(`rate(ClickHouseProfileEvents_InsertedRows{${CH}}[$rate])`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "inserted-bytes",
          title: "Bytes inserted per second",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "bytes",
              expr: `sum by (replica) (${byReplica(`rate(ClickHouseProfileEvents_InsertedBytes{${CH}}[$rate])`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "delayed-rejected",
          title: "Delayed and rejected inserts",
          description: "Inserts that ClickHouse slowed down or refused because a partition had too many parts.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "delayed",
              expr: `sum(rate(ClickHouseProfileEvents_DelayedInserts{${CH}}[$rate]))`,
              legend: "Delayed",
              color: 3,
            },
            {
              id: "rejected",
              expr: `sum(rate(ClickHouseProfileEvents_RejectedInserts{${CH}}[$rate]))`,
              legend: "Rejected",
              color: 8,
            },
          ],
        },
        {
          id: "quorum-failures",
          title: "Insert quorum failures per second",
          description: "Inserts that did not reach insert_quorum replicas in time and failed.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "failed",
              expr: `sum(rate(ClickHouseProfileEvents_QuorumFailedInserts{${CH}}[$rate]))`,
              legend: "Quorum failures",
              color: 8,
            },
          ],
          modes: ["ha"],
        },
        {
          id: "parts",
          title: "Most parts in a partition",
          description:
            "The largest number of active parts in one partition on each replica, against the limit of 3000.",
          kind: "line",
          unit: "count",
          width: "full",
          queries: [
            {
              id: "parts",
              expr: `max by (replica) (${byReplica(`ClickHouseAsyncMetrics_MaxPartCountForPartition{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
          limit: { expr: `vector(3000)`, label: "parts_to_throw_insert" },
          thresholds: [
            { level: "warning", value: 1000, label: "Delayed at 1000" },
            { level: "critical", value: 2500, label: "2500" },
          ],
        },
      ],
    },
    {
      id: "replication",
      title: "Replication",
      modes: ["ha"],
      tiles: [
        {
          id: "readonly",
          label: "Read-only replicas",
          unit: "count",
          expr: `sum(ClickHouseMetrics_ReadonlyReplica{${CH}})`,
          caption: "replicated tables that lost Keeper",
          thresholds: [{ level: "critical", value: 1, label: "A table is read-only" }],
        },
        {
          id: "delay",
          label: "Replica delay",
          unit: "seconds",
          expr: `max(ClickHouseAsyncMetrics_ReplicasMaxAbsoluteDelay{${CH}})`,
          caption: "most delayed table",
          thresholds: [
            { level: "warning", value: 60, label: "1 minute behind" },
            { level: "critical", value: 300, label: "5 minutes behind" },
          ],
        },
        {
          id: "queue",
          label: "Replication queue",
          unit: "count",
          expr: `sum(ClickHouseAsyncMetrics_ReplicasSumQueueSize{${CH}})`,
          caption: "entries, all replicas",
        },
      ],
      charts: [
        {
          id: "delay",
          title: "Replica delay",
          description: "Delay of the most delayed replicated table on each replica.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "delay",
              expr: `max by (replica) (${byReplica(`ClickHouseAsyncMetrics_ReplicasMaxAbsoluteDelay{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
          thresholds: [
            { level: "warning", value: 60, label: "1 minute" },
            { level: "critical", value: 300, label: "5 minutes" },
          ],
        },
        {
          id: "queue",
          title: "Replication queue size",
          description: "Fetches, merges and mutations waiting in the replication queues of each replica.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "queue",
              expr: `max by (replica) (${byReplica(`ClickHouseAsyncMetrics_ReplicasSumQueueSize{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "queue-kinds",
          title: "Inserts and merges waiting to replicate",
          kind: "area",
          unit: "count",
          queries: [
            {
              id: "inserts",
              expr: `sum(ClickHouseAsyncMetrics_ReplicasSumInsertsInQueue{${CH}})`,
              legend: "Inserts",
              color: 1,
            },
            {
              id: "merges",
              expr: `sum(ClickHouseAsyncMetrics_ReplicasSumMergesInQueue{${CH}})`,
              legend: "Merges",
              color: 2,
            },
          ],
        },
        {
          id: "readonly",
          title: "Read-only replicated tables",
          description: "Replicated tables that cannot accept inserts because their replica lost its Keeper session.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "readonly",
              expr: `max by (replica) (${byReplica(`ClickHouseMetrics_ReadonlyReplica{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
          thresholds: [{ level: "critical", value: 1, label: "Read-only" }],
        },
      ],
    },
    {
      id: "merges",
      title: "Maintenance",
      tiles: [
        {
          id: "merges",
          label: "Merges running",
          unit: "count",
          expr: `sum(ClickHouseMetrics_Merge{${CH}})`,
        },
        {
          id: "mutations",
          label: "Mutations running",
          unit: "count",
          expr: `sum(ClickHouseMetrics_PartMutation{${CH}})`,
        },
        {
          id: "longest-merge",
          label: "Longest running merge",
          unit: "seconds",
          expr: `max(ClickHouseAsyncMetrics_LongestRunningMerge{${CH}})`,
          thresholds: [{ level: "warning", value: 3600, label: "Running longer than 1 hour" }],
        },
      ],
      charts: [
        {
          id: "active-merges",
          title: "Merges running",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "merges",
              expr: `max by (replica) (${byReplica(`ClickHouseMetrics_Merge{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "merge-rate",
          title: "Merges per second",
          description: "Merges that finished on each replica.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "rate",
              expr: `sum by (replica) (${byReplica(`rate(ClickHouseProfileEvents_Merge{${CH}}[$rate])`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "merged-rows",
          title: "Rows merged per second",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "rows",
              expr: `sum(rate(ClickHouseProfileEvents_MergedRows{${CH}}[$rate]))`,
              legend: "Rows merged",
              color: 1,
            },
          ],
        },
        {
          id: "mutations",
          title: "Mutations running",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "mutations",
              expr: `max by (replica) (${byReplica(`ClickHouseMetrics_PartMutation{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
      ],
    },
    {
      id: "keeper",
      title: "Keeper",
      description:
        "Every server runs a member of the ClickHouse Keeper ensemble, which coordinates the replicated tables.",
      modes: ["ha"],
      tiles: [
        {
          id: "keeper-latency",
          label: "Keeper mean latency",
          unit: "milliseconds",
          expr: `max(ClickHouseAsyncMetrics_KeeperAvgLatency{${CH}})`,
          caption: "slowest member",
        },
        {
          id: "keeper-outstanding",
          label: "Outstanding Keeper requests",
          unit: "count",
          expr: `sum(ClickHouseMetrics_KeeperOutstandingRequests{${CH}})`,
        },
        {
          id: "znodes",
          label: "Znodes",
          unit: "count",
          expr: `max(ClickHouseAsyncMetrics_KeeperZnodeCount{${CH}})`,
        },
        {
          id: "leader-changes",
          label: "Leader changes",
          unit: "count",
          expr: `sum(changes(ClickHouseAsyncMetrics_KeeperIsLeader{${CH}}[$rate])) / 2`,
          reduce: "max",
          caption: "in the selected range",
        },
      ],
      charts: [
        {
          id: "keeper-latency",
          title: "Keeper response time",
          description: "Time that each Keeper member took to answer requests, darker for more requests.",
          kind: "heatmap",
          unit: "milliseconds",
          width: "full",
          heatmap: { rowLabel: "le", histogram: true },
          queries: [
            {
              id: "buckets",
              expr: `sum by (le) (rate(ClickHouseHistogramMetrics_keeper_response_time_ms_bucket{${CH}}[$rate]))`,
              legend: "{{le}}",
            },
          ],
        },
        {
          id: "keeper-avg-latency",
          title: "Keeper mean and maximum latency",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "avg",
              expr: `max by (replica) (${byReplica(`ClickHouseAsyncMetrics_KeeperAvgLatency{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
            {
              id: "max",
              expr: `max(ClickHouseAsyncMetrics_KeeperMaxLatency{${CH}})`,
              legend: "Maximum",
              color: 8,
            },
          ],
        },
        {
          id: "keeper-outstanding",
          title: "Outstanding Keeper requests",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "outstanding",
              expr: `max by (replica) (${byReplica(`ClickHouseMetrics_KeeperOutstandingRequests{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "znodes",
          title: "Znodes",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "znodes",
              expr: `max(ClickHouseAsyncMetrics_KeeperZnodeCount{${CH}})`,
              legend: "Znodes",
              color: 1,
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
          id: "volume-used",
          label: "Data volume used",
          unit: "percent",
          expr: `max(100 * kubelet_volume_stats_used_bytes{${DATA}} / kubelet_volume_stats_capacity_bytes{${DATA}})`,
          caption: "fullest replica",
          thresholds: [
            { level: "warning", value: 80, label: "Above 80%" },
            { level: "critical", value: 90, label: "Above 90%" },
          ],
        },
        {
          id: "volume-free",
          label: "Data volume free",
          unit: "bytes",
          expr: `min(kubelet_volume_stats_available_bytes{${DATA}})`,
          caption: "least free replica",
        },
        {
          id: "table-size",
          label: "Table data",
          unit: "bytes",
          expr: `max(${customer("TotalBytesOfMergeTreeTables")})`,
          caption: "compressed, largest replica",
        },
        {
          id: "compression",
          label: "Compression ratio",
          unit: "count",
          expr: `max(${customer("TotalUncompressedBytesOfMergeTreeTables")}) / clamp_min(max(${customer("TotalBytesOfMergeTreeTables")}), 1)`,
          caption: "uncompressed to compressed",
        },
      ],
      charts: [
        {
          id: "volume",
          title: "Data volume used",
          description: "Used space of each replica's volume against its capacity.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "used",
              expr: `max by (replica) (${byReplica(`kubelet_volume_stats_used_bytes{${DATA}}`, "persistentvolumeclaim")})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
          limit: { expr: `max(kubelet_volume_stats_capacity_bytes{${DATA}})`, label: "Capacity" },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80%" },
            { level: "critical", ofLimit: 0.9, label: "90%" },
          ],
        },
        {
          id: "table-size",
          title: "Table data",
          description:
            "Compressed and uncompressed size of the MergeTree tables of customer databases, on the largest replica.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "compressed",
              expr: `max(${customer("TotalBytesOfMergeTreeTables")})`,
              legend: "Compressed",
              color: 1,
            },
            {
              id: "uncompressed",
              expr: `max(${customer("TotalUncompressedBytesOfMergeTreeTables")})`,
              legend: "Uncompressed",
              color: 2,
            },
          ],
        },
        {
          id: "rows",
          title: "Rows in tables",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "rows",
              expr: `max(${customer("TotalRowsOfMergeTreeTables")})`,
              legend: "Rows",
              color: 1,
            },
          ],
        },
        {
          id: "parts",
          title: "Active parts",
          description: "Active data parts of the MergeTree tables of customer databases on each replica.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "parts",
              expr: `max by (replica) (${byReplica(customer("TotalPartsOfMergeTreeTables"))})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
      ],
    },
    {
      id: "backups",
      title: "Backups",
      description:
        "clickhouse-backup uploads each backup from a Job of its own. The tiles read the latest completed backup of the instance.",
      tiles: [
        {
          id: "last-backup",
          label: "Last successful backup",
          unit: "timestamp",
          snapshot: "lastCompleted",
          thresholds: [
            { level: "warning", value: 2 * 3600, label: "Older than 2 hours" },
            { level: "critical", value: 6 * 3600, label: "Older than 6 hours" },
          ],
        },
        { id: "last-backup-duration", label: "Last backup duration", unit: "seconds", snapshot: "lastDuration" },
      ],
    },
    {
      id: "resources",
      title: "Resources",
      tiles: [
        {
          id: "cpu",
          label: "CPU used",
          unit: "count",
          expr: `sum(rate(container_cpu_usage_seconds_total{${CH}}[$rate]))`,
          caption: "cores, all replicas",
        },
        {
          id: "memory",
          label: "Memory used",
          unit: "bytes",
          expr: `sum(container_memory_working_set_bytes{${CH}})`,
          caption: "working set, all replicas",
        },
      ],
      charts: [
        {
          id: "cpu",
          title: "CPU by replica",
          description: "Cores used by the ClickHouse container of each replica.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "cpu",
              expr: `sum by (replica) (${byReplica(`rate(container_cpu_usage_seconds_total{${CH}}[$rate])`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "memory",
          title: "Memory by replica",
          description: "Working set of the ClickHouse container of each replica, against its memory limit.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "memory",
              expr: `sum by (replica) (${byReplica(`container_memory_working_set_bytes{${CH}}`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
          limit: { expr: `max(ClickHouseAsyncMetrics_CGroupMemoryTotal{${CH}})`, label: "Memory limit" },
        },
        {
          id: "network-in",
          title: "Network received by replica",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "rx",
              expr: `sum by (replica) (${byReplica(`rate(container_network_receive_bytes_total{namespace="$namespace", pod=~"chi-.*"}[$rate])`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
        {
          id: "network-out",
          title: "Network sent by replica",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "tx",
              expr: `sum by (replica) (${byReplica(`rate(container_network_transmit_bytes_total{namespace="$namespace", pod=~"chi-.*"}[$rate])`)})`,
              legend: "{{member}}",
              member: "replica",
            },
          ],
        },
      ],
    },
  ],
};

export default clickhouseDashboard;
