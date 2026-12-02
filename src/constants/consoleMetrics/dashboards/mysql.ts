import type { ServiceDashboard } from "../types";

/**
 * MySQL Monitoring tab (omnistrate/nebius-poc#74).
 *
 * The series come from the mysqld-exporter sidecar of every Percona XtraDB Cluster member (port
 * 9104), from HAProxy's built-in Prometheus exporter (port 8404, the plan's haproxy scrape
 * target), and from the kubelet. Members are the pods named "<instance ID>-pxc-<n>".
 *
 * Every member of a Galera cluster accepts writes, and HAProxy sends all writes to one of them.
 * HAProxy's writer backend is "galera-nodes", or "omni-writer" after a switchover, and only the
 * writer receives sessions there: the PXC operator connects through it every few seconds. The
 * writer is therefore the server of that backend with the most recent session.
 */

// Series of the mysqld-exporter sidecars
const MY = `namespace="$namespace", container="mysqld-exporter"`;
// HAProxy's writer backend, with servers that have had a session
const LAST_SESSION = `haproxy_server_last_session_seconds{namespace="$namespace", proxy=~"galera-nodes|omni-writer"} >= 0`;
// 1 for the member that takes writes, 0 for the others
const WRITER = `max by (pod) (label_replace(min by (server) (${LAST_SESSION}) == bool on () group_left () min(${LAST_SESSION}), "pod", "$1", "server", "(.*)")) or on (pod) (max by (pod) (mysql_up{${MY}}) * 0)`;
// Restricts an expression with a pod label to the writer
const onWriter = (expr: string) => `${expr} and on (pod) ((${WRITER}) == 1)`;
// The member pod of a data volume, from its claim name "datadir-<pod>"
const byVolume = (expr: string) => `label_replace(${expr}, "pod", "$1", "persistentvolumeclaim", "datadir-(.*)")`;
// The backup Jobs' xtrabackup containers, which run for the length of each backup
const BACKUP = `namespace="$namespace", container="xtrabackup"`;

const mysqlDashboard: ServiceDashboard = {
  slug: "mysql",
  modeParam: "deploymentMode",
  members: {
    label: "pod",
    roleExpr: WRITER,
    roleByValue: { "1": "writer", "0": "standby" },
    roleLabels: { writer: "Writer", standby: "Standby", reader: "Reader" },
    roleOrder: ["writer", "standby", "reader"],
    standbyRoleInModes: { "ha-readable": "reader" },
  },
  sections: [
    {
      id: "overview",
      title: "Overview",
      tiles: [
        {
          id: "members-up",
          label: "Members up",
          unit: "count",
          expr: `sum(mysql_up{${MY}})`,
          limit: { expr: `count(mysql_up{${MY}})`, label: "members" },
          thresholds: [{ level: "critical", ofLimit: 0.99, direction: "below", label: "A member is down" }],
        },
        {
          id: "writer",
          label: "Writer",
          unit: "count",
          expr: `max by (member) (label_replace((${WRITER}) == 1, "member", "$1", "pod", ".*-(pxc-[0-9]+)"))`,
          labelText: "member",
          trend: false,
          caption: "member that takes writes",
        },
        {
          id: "uptime",
          label: "Writer uptime",
          unit: "seconds",
          expr: `max(${onWriter(`mysql_global_status_uptime{${MY}}`)})`,
          trend: false,
        },
        {
          id: "version",
          label: "MySQL version",
          unit: "count",
          expr: `max by (version) (mysql_version_info{${MY}})`,
          labelText: "version",
          trend: false,
        },
        {
          id: "deployment-mode",
          label: "Deployment mode",
          unit: "count",
          param: {
            key: "deploymentMode",
            labels: { single: "Single", "ha-standby": "HA with standbys", "ha-readable": "HA with readable standbys" },
          },
        },
      ],
      charts: [
        {
          id: "members-up",
          title: "Members up",
          description: "Whether the exporter on each member reaches MySQL.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [{ id: "up", expr: `max by (pod) (mysql_up{${MY}})`, legend: "{{member}}", member: "pod" }],
        },
        {
          id: "role",
          title: "Member roles",
          description: "1 while a member takes the writes through HAProxy, 0 while it is a standby.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [{ id: "writer", expr: WRITER, legend: "{{member}}", member: "pod" }],
        },
      ],
    },
    {
      id: "throughput",
      title: "Throughput",
      tiles: [
        {
          id: "qps",
          label: "Queries per second",
          unit: "opsPerSecond",
          expr: `sum(rate(mysql_global_status_questions{${MY}}[$rate]))`,
          caption: "statements from clients, all members",
        },
        {
          id: "tps",
          label: "Write transactions per second",
          unit: "opsPerSecond",
          expr: `sum(rate(mysql_global_status_wsrep_replicated{${MY}}[$rate]))`,
          caption: "replicated to the cluster",
        },
        {
          id: "slow-queries",
          label: "Slow queries per second",
          unit: "opsPerSecond",
          expr: `sum(rate(mysql_global_status_slow_queries{${MY}}[$rate]))`,
          thresholds: [{ level: "warning", value: 1, label: "1 or more per second" }],
        },
      ],
      charts: [
        {
          id: "commands",
          title: "Queries per second by command",
          description:
            "SELECT statements on all members, and INSERT, UPDATE and DELETE statements on the writer. The standbys also count the writes they apply, so their write counters are left out.",
          kind: "area",
          unit: "opsPerSecond",
          queries: [
            {
              id: "select",
              expr: `sum(rate(mysql_global_status_commands_total{${MY}, command="select"}[$rate]))`,
              legend: "Select",
              color: 1,
            },
            {
              id: "insert",
              expr: `sum(${onWriter(`rate(mysql_global_status_commands_total{${MY}, command="insert"}[$rate])`)})`,
              legend: "Insert",
              color: 2,
            },
            {
              id: "update",
              expr: `sum(${onWriter(`rate(mysql_global_status_commands_total{${MY}, command="update"}[$rate])`)})`,
              legend: "Update",
              color: 3,
            },
            {
              id: "delete",
              expr: `sum(${onWriter(`rate(mysql_global_status_commands_total{${MY}, command="delete"}[$rate])`)})`,
              legend: "Delete",
              color: 4,
            },
          ],
        },
        {
          id: "questions-by-member",
          title: "Queries per second by member",
          description: "Statements that clients sent to each member.",
          kind: "line",
          unit: "opsPerSecond",
          total: true,
          queries: [
            {
              id: "questions",
              expr: `sum by (pod) (rate(mysql_global_status_questions{${MY}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "transactions",
          title: "Write transactions per second by member",
          description:
            "Write transactions that each member certified and replicated to the cluster, autocommit statements included.",
          kind: "line",
          unit: "opsPerSecond",
          total: true,
          queries: [
            {
              id: "replicated",
              expr: `sum by (pod) (rate(mysql_global_status_wsrep_replicated{${MY}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "slow-queries",
          title: "Slow queries per second",
          description: "Queries that ran longer than long_query_time.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "slow",
              expr: `sum by (pod) (rate(mysql_global_status_slow_queries{${MY}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
    {
      id: "connections",
      title: "Connections",
      tiles: [
        {
          id: "connections",
          label: "Connections on the writer",
          unit: "count",
          expr: `sum(${onWriter(`mysql_global_status_threads_connected{${MY}}`)})`,
          limit: { expr: `max(mysql_global_variables_max_connections{${MY}})`, label: "max_connections" },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80% of max_connections" },
            { level: "critical", ofLimit: 0.95, label: "95% of max_connections" },
          ],
        },
        {
          id: "threads-running",
          label: "Threads running",
          unit: "count",
          expr: `sum(mysql_global_status_threads_running{${MY}})`,
          caption: "all members",
        },
        {
          id: "aborted",
          label: "Aborted connections per second",
          unit: "opsPerSecond",
          expr: `sum(rate(mysql_global_status_aborted_connects{${MY}}[$rate]) + rate(mysql_global_status_aborted_clients{${MY}}[$rate]))`,
          thresholds: [{ level: "warning", value: 1, label: "1 or more per second" }],
        },
      ],
      charts: [
        {
          id: "connected",
          title: "Connections by member",
          description: "Client threads connected to each member, against max_connections.",
          kind: "line",
          unit: "count",
          total: true,
          queries: [
            {
              id: "connected",
              expr: `max by (pod) (mysql_global_status_threads_connected{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          limit: { expr: `max(mysql_global_variables_max_connections{${MY}})`, label: "max_connections" },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80%" },
            { level: "critical", ofLimit: 0.95, label: "95%" },
          ],
        },
        {
          id: "running",
          title: "Threads running by member",
          description: "Threads that are executing a statement.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "running",
              expr: `max by (pod) (mysql_global_status_threads_running{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "aborted",
          title: "Aborted connections per second",
          description: "Failed connection attempts and clients that disconnected without closing the connection.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "connects",
              expr: `sum(rate(mysql_global_status_aborted_connects{${MY}}[$rate]))`,
              legend: "Failed connection attempts",
              color: 1,
            },
            {
              id: "clients",
              expr: `sum(rate(mysql_global_status_aborted_clients{${MY}}[$rate]))`,
              legend: "Aborted clients",
              color: 2,
            },
          ],
        },
        {
          id: "haproxy-sessions",
          title: "HAProxy sessions by backend",
          description:
            "Sessions open through HAProxy on all HAProxy pods. The writer backend serves the writer endpoint and the readers backend the reader endpoint of ha-readable.",
          kind: "area",
          unit: "count",
          queries: [
            {
              id: "writer",
              expr: `sum(haproxy_backend_current_sessions{namespace="$namespace", proxy=~"galera-nodes|omni-writer"})`,
              legend: "Writer",
              color: 1,
            },
            {
              id: "readers",
              expr: `sum(haproxy_backend_current_sessions{namespace="$namespace", proxy=~"galera-replica-nodes|omni-readers"})`,
              legend: "Readers",
              color: 2,
            },
          ],
        },
      ],
    },
    {
      id: "replication",
      title: "Replication",
      description:
        "Galera replicates every write synchronously to all members. Flow control pauses the cluster when a member cannot apply writes as fast as they arrive.",
      tiles: [
        {
          id: "cluster-size",
          label: "Galera cluster size",
          unit: "count",
          expr: `min(mysql_global_status_wsrep_cluster_size{${MY}})`,
          thresholds: [{ level: "critical", value: 2, direction: "below", label: "Below 3 members" }],
          caption: "of 3 members",
          modes: ["ha-standby", "ha-readable"],
        },
        {
          id: "cluster-size-single",
          label: "Galera cluster size",
          unit: "count",
          expr: `min(mysql_global_status_wsrep_cluster_size{${MY}})`,
          thresholds: [{ level: "critical", value: 0, direction: "below", label: "The member is not in the cluster" }],
          caption: "of 1 member",
          modes: ["single"],
        },
        {
          id: "cluster-status",
          label: "Cluster status",
          unit: "count",
          expr: `min(mysql_global_status_wsrep_cluster_status{${MY}})`,
          valueText: { "1": "Primary", "0": "Non-primary" },
          thresholds: [{ level: "critical", value: 0, direction: "below", label: "No primary component" }],
          trend: false,
        },
        {
          id: "flow-control",
          label: "Flow control paused",
          unit: "ratio",
          expr: `max(rate(mysql_global_status_wsrep_flow_control_paused_ns{${MY}}[$rate])) / 1e9`,
          caption: "of the time, most paused member",
          thresholds: [
            { level: "warning", value: 0.05, label: "Paused 5% of the time" },
            { level: "critical", value: 0.2, label: "Paused 20% of the time" },
          ],
        },
        {
          id: "cert-failures",
          label: "Certification failures per second",
          unit: "opsPerSecond",
          expr: `sum(rate(mysql_global_status_wsrep_local_cert_failures{${MY}}[$rate]))`,
        },
      ],
      charts: [
        {
          id: "cluster-size",
          title: "Galera cluster size",
          description:
            "Members in the primary component, as each member sees it. A backup adds its Galera arbitrator as one more member while it runs.",
          kind: "line",
          unit: "count",
          yMin: 0,
          queries: [
            {
              id: "size",
              expr: `max by (pod) (mysql_global_status_wsrep_cluster_size{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "critical", value: 2, direction: "below", label: "Below 3 members" }],
          modes: ["ha-standby", "ha-readable"],
        },
        {
          id: "local-state",
          title: "Local state of each member",
          description: "4 is Synced, 2 is Donor or Desynced, 1 is Joining and 3 is Joined.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 4,
          queries: [
            {
              id: "state",
              expr: `max by (pod) (mysql_global_status_wsrep_local_state{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "warning", value: 3, direction: "below", label: "Not synced" }],
        },
        {
          id: "flow-control",
          title: "Flow control paused",
          description: "Fraction of the time that flow control paused replication on each member.",
          kind: "line",
          unit: "ratio",
          yMin: 0,
          queries: [
            {
              id: "paused",
              expr: `max by (pod) (rate(mysql_global_status_wsrep_flow_control_paused_ns{${MY}}[$rate])) / 1e9`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [
            { level: "warning", value: 0.05, label: "5%" },
            { level: "critical", value: 0.2, label: "20%" },
          ],
        },
        {
          id: "recv-queue",
          title: "Receive queue",
          description: "Write sets waiting to be applied on each member.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "recv",
              expr: `max by (pod) (mysql_global_status_wsrep_local_recv_queue{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "send-queue",
          title: "Send queue",
          description: "Write sets waiting to be sent from each member.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "send",
              expr: `max by (pod) (mysql_global_status_wsrep_local_send_queue{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "cert-failures",
          title: "Certification failures per second",
          description: "Transactions that conflicted with a write set from another member and rolled back.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "failures",
              expr: `sum by (pod) (rate(mysql_global_status_wsrep_local_cert_failures{${MY}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "latency",
          title: "Replication latency",
          description: "Mean group communication latency of each member, measured by Galera.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "avg",
              expr: `max by (pod) (mysql_galera_evs_repl_latency_avg_seconds{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          modes: ["ha-standby", "ha-readable"],
        },
      ],
    },
    {
      id: "innodb",
      title: "Cache and I/O",
      tiles: [
        {
          id: "hit-ratio",
          label: "Buffer pool hit ratio",
          unit: "ratio",
          expr: `1 - sum(rate(mysql_global_status_innodb_buffer_pool_reads{${MY}}[$rate])) / clamp_min(sum(rate(mysql_global_status_innodb_buffer_pool_read_requests{${MY}}[$rate])), 0.001)`,
          thresholds: [{ level: "warning", value: 0.95, direction: "below", label: "Below 95%" }],
        },
        {
          id: "buffer-pool-used",
          label: "Buffer pool used",
          unit: "ratio",
          expr: `max(sum by (pod) (mysql_global_status_buffer_pool_pages{${MY}, state=~"data|misc"}) / sum by (pod) (mysql_global_status_buffer_pool_pages{${MY}}))`,
          caption: "fullest member",
        },
        {
          id: "deadlocks",
          label: "Deadlocks",
          unit: "count",
          expr: `sum(increase(mysql_info_schema_innodb_metrics_lock_lock_deadlocks_total{${MY}}[$rate]))`,
          reduce: "max",
          thresholds: [{ level: "warning", value: 1, label: "Deadlocks occurred" }],
        },
      ],
      charts: [
        {
          id: "hit-ratio",
          title: "Buffer pool hit ratio",
          description: "Page reads served from the buffer pool instead of the disk.",
          kind: "line",
          unit: "ratio",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "ratio",
              expr: `1 - sum by (pod) (rate(mysql_global_status_innodb_buffer_pool_reads{${MY}}[$rate])) / clamp_min(sum by (pod) (rate(mysql_global_status_innodb_buffer_pool_read_requests{${MY}}[$rate])), 0.001)`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "warning", value: 0.95, direction: "below", label: "95%" }],
        },
        {
          id: "buffer-pool",
          title: "Buffer pool pages",
          description: "Pages holding data, free pages and pages used for other purposes, summed over the members.",
          kind: "area",
          unit: "count",
          queries: [
            {
              id: "data",
              expr: `sum(mysql_global_status_buffer_pool_pages{${MY}, state="data"})`,
              legend: "Data",
              color: 1,
            },
            {
              id: "misc",
              expr: `sum(mysql_global_status_buffer_pool_pages{${MY}, state="misc"})`,
              legend: "Other",
              color: 3,
            },
            {
              id: "free",
              expr: `sum(mysql_global_status_buffer_pool_pages{${MY}, state="free"})`,
              legend: "Free",
              color: 2,
            },
          ],
        },
        {
          id: "row-ops",
          title: "Row operations per second",
          description:
            "Rows read, inserted, updated and deleted by InnoDB, summed over the members. Every member applies each write, so a written row counts once per member.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "read",
              expr: `sum(rate(mysql_global_status_innodb_row_ops_total{${MY}, operation="read"}[$rate]))`,
              legend: "Read",
              color: 1,
            },
            {
              id: "inserted",
              expr: `sum(rate(mysql_global_status_innodb_row_ops_total{${MY}, operation="inserted"}[$rate]))`,
              legend: "Inserted",
              color: 2,
            },
            {
              id: "updated",
              expr: `sum(rate(mysql_global_status_innodb_row_ops_total{${MY}, operation="updated"}[$rate]))`,
              legend: "Updated",
              color: 3,
            },
            {
              id: "deleted",
              expr: `sum(rate(mysql_global_status_innodb_row_ops_total{${MY}, operation="deleted"}[$rate]))`,
              legend: "Deleted",
              color: 4,
            },
          ],
        },
        {
          id: "row-locks",
          title: "Row lock waits per second",
          description: "Row lock waits on each member.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "waits",
              expr: `sum by (pod) (rate(mysql_global_status_innodb_row_lock_waits{${MY}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "row-lock-time",
          title: "Row lock wait time",
          description: "Mean time of the row lock waits in each interval.",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "time",
              expr: `sum by (pod) (rate(mysql_global_status_innodb_row_lock_time{${MY}}[$rate])) / clamp_min(sum by (pod) (rate(mysql_global_status_innodb_row_lock_waits{${MY}}[$rate])), 0.0001)`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          emptyMessage: "Row lock wait times appear once a transaction has waited for a row lock.",
        },
        {
          id: "deadlocks",
          title: "Deadlocks",
          description: "Deadlocks that InnoDB detected and resolved by rolling back a transaction.",
          kind: "bar",
          unit: "count",
          reduce: "max",
          queries: [
            {
              id: "deadlocks",
              expr: `sum by (pod) (increase(mysql_info_schema_innodb_metrics_lock_lock_deadlocks_total{${MY}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "log-writes",
          title: "Redo log writes",
          description: "Bytes written to the InnoDB redo log on each member.",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "written",
              expr: `sum by (pod) (rate(mysql_global_status_innodb_os_log_written{${MY}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "checkpoint-age",
          title: "Checkpoint age",
          description:
            "Redo log not yet checkpointed on each member, against the age at which InnoDB forces a checkpoint.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "age",
              expr: `max by (pod) (mysql_global_status_innodb_checkpoint_age{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          limit: { expr: `max(mysql_global_status_innodb_checkpoint_max_age{${MY}})`, label: "Maximum age" },
          thresholds: [{ level: "warning", ofLimit: 0.8, label: "80%" }],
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
          expr: `max(100 * kubelet_volume_stats_used_bytes{namespace="$namespace", persistentvolumeclaim=~"datadir-.*"} / kubelet_volume_stats_capacity_bytes{namespace="$namespace", persistentvolumeclaim=~"datadir-.*"})`,
          caption: "fullest member",
          thresholds: [
            { level: "warning", value: 80, label: "Above 80%" },
            { level: "critical", value: 90, label: "Above 90%" },
          ],
        },
        {
          id: "volume-free",
          label: "Data volume free",
          unit: "bytes",
          expr: `min(kubelet_volume_stats_available_bytes{namespace="$namespace", persistentvolumeclaim=~"datadir-.*"})`,
          caption: "least free member",
        },
        {
          id: "data-size",
          label: "Data and indexes",
          unit: "bytes",
          expr: `sum(max by (schema, component) (mysql_info_schema_table_size{${MY}, component=~"data_length|index_length"}))`,
          caption: "all schemas",
        },
        {
          id: "binlog-size",
          label: "Binary logs",
          unit: "bytes",
          expr: `max(mysql_binlog_size_bytes{${MY}})`,
          caption: "largest member",
        },
      ],
      charts: [
        {
          id: "volume",
          title: "Data volume used",
          description: "Used space of each member's volume against its capacity.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "used",
              expr: byVolume(
                `max by (persistentvolumeclaim) (kubelet_volume_stats_used_bytes{namespace="$namespace", persistentvolumeclaim=~"datadir-.*"})`
              ),
              legend: "{{member}}",
              member: "pod",
            },
          ],
          limit: {
            expr: `max(kubelet_volume_stats_capacity_bytes{namespace="$namespace", persistentvolumeclaim=~"datadir-.*"})`,
            label: "Capacity",
          },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80%" },
            { level: "critical", ofLimit: 0.9, label: "90%" },
          ],
        },
        {
          id: "schema-size",
          title: "Data and index size by schema",
          description: "Data and index length of the tables in each schema, from the writer.",
          kind: "area",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `label_join(sum by (schema, component) (${onWriter(`mysql_info_schema_table_size{${MY}, component=~"data_length|index_length"}`)}), "series", " ", "schema", "component")`,
              legend: "{{series}}",
            },
          ],
          emptyMessage: "Sizes appear once a schema holds a table.",
        },
        {
          id: "binlog-size",
          title: "Binary log size",
          description: "Binary logs kept on each member.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `max by (pod) (mysql_binlog_size_bytes{${MY}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
    {
      id: "backups",
      title: "Backups",
      description:
        "Each backup runs Percona XtraBackup in a Job of its own. The tiles read the latest completed backup of the instance. The chart shows each backup Job while its container runs, within the 24-hour retention of the metrics.",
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
      charts: [
        {
          id: "backup-running",
          title: "Backup runs",
          description: "1 while a backup Job runs. The width of each step is the backup's duration.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "running",
              expr: `max(max_over_time(container_last_seen{${BACKUP}}[$step]) > bool 0) or vector(0)`,
              legend: "Backup running",
              color: 1,
            },
          ],
        },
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
          expr: `sum(rate(container_cpu_usage_seconds_total{namespace="$namespace", container="pxc"}[$rate]))`,
          caption: "cores, all members",
        },
        {
          id: "memory",
          label: "Memory used",
          unit: "bytes",
          expr: `sum(container_memory_working_set_bytes{namespace="$namespace", container="pxc"})`,
          caption: "working set, all members",
        },
      ],
      charts: [
        {
          id: "cpu",
          title: "CPU by member",
          description: "Cores used by the MySQL container of each member.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "cpu",
              expr: `sum by (pod) (rate(container_cpu_usage_seconds_total{namespace="$namespace", container="pxc"}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "memory",
          title: "Memory by member",
          description: "Working set of the MySQL container of each member.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "memory",
              expr: `sum by (pod) (container_memory_working_set_bytes{namespace="$namespace", container="pxc"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "network-in",
          title: "Network received by member",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "rx",
              expr: `sum by (pod) (rate(container_network_receive_bytes_total{namespace="$namespace", pod=~".*-pxc-[0-9]+"}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "network-out",
          title: "Network sent by member",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "tx",
              expr: `sum by (pod) (rate(container_network_transmit_bytes_total{namespace="$namespace", pod=~".*-pxc-[0-9]+"}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
  ],
};

export default mysqlDashboard;
