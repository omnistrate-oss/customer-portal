import type { ServiceDashboard } from "../types";

/**
 * Postgres Monitoring tab (omnistrate/nebius-poc#73).
 *
 * The series come from the CloudNativePG exporter on port 9187 of every member (the operator's
 * default queries plus the plan's nebius_* custom queries), the PgBouncer exporter on port 9127
 * of every pooler pod, the Barman Cloud plugin, and the kubelet. Database members are the pods
 * named "<instance ID>-<n>"; pooler pods are "<instance ID>-pooler-rw-..." and "-pooler-ro-...".
 */

// Selects the database members' series and leaves out the pooler pods
const DB = `namespace="$namespace", pod!~".*-pooler-.*"`;
// PgBouncer pools without the exporter's own admin console connection
const POOL = `namespace="$namespace", database!="pgbouncer"`;
// Names the pooler ("rw" or "ro") from the pod name and adds up its pods, also a replaced pod and its successor
// 0 while the exporter runs, for counts whose series exist only when the count is above 0
const ZERO_WHEN_UP = `on() (0 * max(cnpg_collector_up{${DB}}))`;
const byPooler = (expr: string, by = "pooler", aggregation = "sum") =>
  `${aggregation} by (${by}) (label_replace(${expr}, "pooler", "$1", "pod", ".*-pooler-(r[wo])-.*"))`;

const postgresqlDashboard: ServiceDashboard = {
  slug: "postgresql",
  modeParam: "deploymentMode",
  members: {
    label: "pod",
    roleExpr: `max by (pod) (cnpg_pg_replication_in_recovery{${DB}})`,
    roleByValue: { "0": "writer", "1": "standby" },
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
          expr: `sum(cnpg_collector_up{${DB}})`,
          limit: { expr: `count(cnpg_collector_up{${DB}})`, label: "members" },
          thresholds: [{ level: "critical", ofLimit: 0.99, direction: "below", label: "A member is down" }],
        },
        {
          id: "uptime",
          label: "Writer uptime",
          unit: "seconds",
          expr: `max(time() - cnpg_pg_postmaster_start_time{${DB}} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
          trend: false,
        },
        {
          id: "version",
          label: "PostgreSQL version",
          unit: "count",
          expr: `max by (full) (cnpg_collector_postgres_version{${DB}})`,
          labelText: "full",
          trend: false,
        },
        {
          id: "deployment-mode",
          label: "Deployment mode",
          unit: "count",
          param: {
            key: "deploymentMode",
            labels: { single: "Single", "ha-standby": "HA with a standby", "ha-readable": "HA with readable standbys" },
          },
        },
        {
          id: "streaming-standbys",
          label: "Streaming standbys",
          unit: "count",
          expr: `max(cnpg_pg_replication_streaming_replicas{${DB}})`,
          modes: ["ha-standby", "ha-readable"],
        },
      ],
      charts: [
        {
          id: "members-up",
          title: "Members up",
          description: "Whether the exporter on each member reaches PostgreSQL.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [{ id: "up", expr: `max by (pod) (cnpg_collector_up{${DB}})`, legend: "{{member}}", member: "pod" }],
        },
        {
          id: "role",
          title: "Member roles",
          description: "1 while a member is in recovery as a standby, 0 while it is the writer.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "in-recovery",
              expr: `max by (pod) (cnpg_pg_replication_in_recovery{${DB}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
    {
      id: "throughput",
      title: "Throughput",
      tiles: [
        {
          id: "tps",
          label: "Transactions per second",
          unit: "opsPerSecond",
          expr: `sum(rate(cnpg_pg_stat_database_xact_commit{${DB}}[$rate]) + rate(cnpg_pg_stat_database_xact_rollback{${DB}}[$rate]))`,
        },
        {
          id: "rollback-ratio",
          label: "Rollback ratio",
          unit: "ratio",
          expr: `sum(rate(cnpg_pg_stat_database_xact_rollback{${DB}}[$rate])) / clamp_min(sum(rate(cnpg_pg_stat_database_xact_commit{${DB}}[$rate]) + rate(cnpg_pg_stat_database_xact_rollback{${DB}}[$rate])), 0.001)`,
          thresholds: [{ level: "warning", value: 0.05, label: "Above 5% of transactions" }],
        },
        {
          id: "rows-written",
          label: "Rows written per second",
          unit: "opsPerSecond",
          expr: `sum(rate(cnpg_pg_stat_database_tup_inserted{${DB}}[$rate]) + rate(cnpg_pg_stat_database_tup_updated{${DB}}[$rate]) + rate(cnpg_pg_stat_database_tup_deleted{${DB}}[$rate]))`,
        },
      ],
      charts: [
        {
          id: "transactions",
          title: "Transactions per second",
          description: "Commits and rollbacks in every database.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "commit",
              expr: `sum(rate(cnpg_pg_stat_database_xact_commit{${DB}}[$rate]))`,
              legend: "Commits",
              color: 1,
            },
            {
              id: "rollback",
              expr: `sum(rate(cnpg_pg_stat_database_xact_rollback{${DB}}[$rate]))`,
              legend: "Rollbacks",
              color: 8,
            },
          ],
        },
        {
          id: "transactions-by-member",
          title: "Transactions per second by member",
          description: "Commits and rollbacks on each member. Standbys count only read-only transactions.",
          kind: "line",
          unit: "opsPerSecond",
          total: true,
          queries: [
            {
              id: "tps",
              expr: `sum by (pod) (rate(cnpg_pg_stat_database_xact_commit{${DB}}[$rate]) + rate(cnpg_pg_stat_database_xact_rollback{${DB}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "tuples-written",
          title: "Rows written per second",
          description: "Rows inserted, updated and deleted on the writer.",
          kind: "area",
          unit: "opsPerSecond",
          queries: [
            {
              id: "inserted",
              expr: `sum(rate(cnpg_pg_stat_database_tup_inserted{${DB}}[$rate]))`,
              legend: "Inserted",
              color: 1,
            },
            {
              id: "updated",
              expr: `sum(rate(cnpg_pg_stat_database_tup_updated{${DB}}[$rate]))`,
              legend: "Updated",
              color: 2,
            },
            {
              id: "deleted",
              expr: `sum(rate(cnpg_pg_stat_database_tup_deleted{${DB}}[$rate]))`,
              legend: "Deleted",
              color: 3,
            },
          ],
        },
        {
          id: "tuples-read",
          title: "Rows read per second",
          description: "Rows fetched through indexes and rows returned by sequential scans.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "fetched",
              expr: `sum(rate(cnpg_pg_stat_database_tup_fetched{${DB}}[$rate]))`,
              legend: "Fetched",
              color: 4,
            },
            {
              id: "returned",
              expr: `sum(rate(cnpg_pg_stat_database_tup_returned{${DB}}[$rate]))`,
              legend: "Returned",
              color: 5,
            },
          ],
        },
      ],
    },
    {
      id: "queries",
      title: "Latency and queries",
      description:
        "Statement times come from pg_stat_statements, without the statements of the operator's own roles. pg_stat_statements keeps no histogram, so the p95 is estimated from each statement's mean and standard deviation.",
      tiles: [
        {
          id: "mean-statement-time",
          label: "Mean statement time",
          unit: "milliseconds",
          expr: `sum(rate(cnpg_nebius_statements_total_exec_time_ms{${DB}}[$rate])) / clamp_min(sum(rate(cnpg_nebius_statements_calls{${DB}}[$rate])), 0.001)`,
        },
        {
          id: "longest-query",
          label: "Longest running query",
          unit: "seconds",
          expr: `max(cnpg_nebius_activity_longest_query_seconds{${DB}})`,
          thresholds: [
            { level: "warning", value: 60, label: "Running longer than 1 minute" },
            { level: "critical", value: 600, label: "Running longer than 10 minutes" },
          ],
        },
        {
          id: "waiting",
          label: "Queries waiting on locks",
          unit: "count",
          expr: `sum(cnpg_backends_waiting_total{${DB}}) or ${ZERO_WHEN_UP}`,
          thresholds: [{ level: "warning", value: 5, label: "5 or more waiting" }],
        },
      ],
      charts: [
        {
          id: "statement-time",
          title: "Statement time",
          description:
            "Mean time of the statements that ran in each interval, and the estimated p95 of the slowest statements.",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "mean",
              expr: `sum(rate(cnpg_nebius_statements_total_exec_time_ms{${DB}}[$rate])) / clamp_min(sum(rate(cnpg_nebius_statements_calls{${DB}}[$rate])), 0.001)`,
              legend: "Mean",
              color: 1,
            },
            {
              id: "p95",
              expr: `max(cnpg_nebius_top_statements_p95_estimate_ms{${DB}})`,
              legend: "p95 estimate",
              color: 2,
            },
          ],
          emptyMessage: "Statement times appear once pg_stat_statements has recorded statements.",
        },
        {
          id: "statements-per-second",
          title: "Statements per second",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "calls",
              expr: `sum by (pod) (rate(cnpg_nebius_statements_calls{${DB}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "slowest-statements",
          title: "Slowest statements",
          description: "Mean time of the ten statements with the most total time since the statistics were reset.",
          kind: "bar",
          unit: "milliseconds",
          width: "full",
          queries: [
            {
              id: "mean",
              expr: `max by (queryid, query) (cnpg_nebius_top_statements_mean_ms{${DB}})`,
              legend: "{{query}}",
              color: 1,
            },
          ],
        },
        {
          id: "activity",
          title: "Longest running query and waiting queries",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "longest",
              expr: `max by (pod) (cnpg_nebius_activity_longest_query_seconds{${DB}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "warning", value: 60, label: "1 minute" }],
        },
        {
          id: "waiting",
          title: "Queries waiting on locks",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "waiting",
              expr: `sum by (pod) (cnpg_backends_waiting_total{${DB}})`,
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
          expr: `sum(cnpg_backends_total{${DB}} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
          limit: {
            expr: `max(cnpg_pg_settings_setting{${DB}, name="max_connections"})`,
            label: "max_connections",
          },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80% of max_connections" },
            { level: "critical", ofLimit: 0.95, label: "95% of max_connections" },
          ],
        },
        {
          id: "idle-in-transaction",
          label: "Idle in transaction",
          unit: "count",
          expr: `sum(cnpg_backends_total{${DB}, state=~"idle in transaction.*"}) or ${ZERO_WHEN_UP}`,
          thresholds: [{ level: "warning", value: 10, label: "10 or more" }],
        },
        {
          id: "pool-waiting",
          label: "Clients waiting in PgBouncer",
          unit: "count",
          expr: `sum(cnpg_pgbouncer_pools_cl_waiting{${POOL}}) or ${ZERO_WHEN_UP}`,
          thresholds: [{ level: "warning", value: 1, label: "Clients are queued" }],
        },
      ],
      charts: [
        {
          id: "by-state",
          title: "Connections by state",
          description: "Backends on every member by state, against max_connections.",
          kind: "area",
          unit: "count",
          queries: [
            {
              id: "active",
              expr: `sum(cnpg_backends_total{${DB}, state="active"})`,
              legend: "Active",
              color: 1,
            },
            { id: "idle", expr: `sum(cnpg_backends_total{${DB}, state="idle"})`, legend: "Idle", color: 2 },
            {
              id: "idle-in-transaction",
              expr: `sum(cnpg_backends_total{${DB}, state=~"idle in transaction.*"})`,
              legend: "Idle in transaction",
              color: 3,
            },
          ],
          limit: { expr: `max(cnpg_pg_settings_setting{${DB}, name="max_connections"})`, label: "max_connections" },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80%" },
            { level: "critical", ofLimit: 0.95, label: "95%" },
          ],
        },
        {
          id: "by-member",
          title: "Connections by member",
          kind: "line",
          unit: "count",
          total: true,
          queries: [
            {
              id: "total",
              expr: `sum by (pod) (cnpg_backends_total{${DB}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "pool-clients",
          title: "PgBouncer clients",
          description: "Client connections per pooler: active and waiting for a server connection.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "active",
              expr: byPooler(`sum by (pod) (cnpg_pgbouncer_pools_cl_active{${POOL}})`),
              legend: "Active, {{pooler}}",
              color: 1,
            },
            {
              id: "waiting",
              expr: byPooler(`sum by (pod) (cnpg_pgbouncer_pools_cl_waiting{${POOL}})`),
              legend: "Waiting, {{pooler}}",
              color: 8,
            },
          ],
          emptyMessage: "PgBouncer pools report clients once an application connects through a pooled endpoint.",
        },
        {
          id: "pool-servers",
          title: "PgBouncer server connections",
          emptyMessage: "PgBouncer opens server connections once an application connects through a pooled endpoint.",
          kind: "area",
          unit: "count",
          queries: [
            {
              id: "active",
              expr: byPooler(`sum by (pod) (cnpg_pgbouncer_pools_sv_active{${POOL}})`),
              legend: "Active, {{pooler}}",
              color: 1,
            },
            {
              id: "idle",
              expr: byPooler(`sum by (pod) (cnpg_pgbouncer_pools_sv_idle{${POOL}})`),
              legend: "Idle, {{pooler}}",
              color: 2,
            },
          ],
        },
        {
          id: "pool-wait",
          title: "PgBouncer wait time",
          emptyMessage: "PgBouncer reports wait times once an application connects through a pooled endpoint.",
          description: "Longest time a client of each pool has waited for a server connection.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "maxwait",
              expr: byPooler(
                `max by (pod, database) (cnpg_pgbouncer_pools_maxwait{${POOL}} + cnpg_pgbouncer_pools_maxwait_us{${POOL}} / 1e6)`,
                "pooler, database",
                "max"
              ),
              legend: "{{database}}, {{pooler}}",
            },
          ],
          thresholds: [{ level: "warning", value: 1, label: "1 s" }],
        },
      ],
    },
    {
      id: "replication",
      title: "Replication",
      modes: ["ha-standby", "ha-readable"],
      tiles: [
        {
          id: "lag-seconds",
          label: "Replication lag",
          unit: "seconds",
          expr: `max(cnpg_pg_replication_lag{${DB}})`,
          thresholds: [
            { level: "warning", value: 10, label: "10 s behind" },
            { level: "critical", value: 60, label: "1 min behind" },
          ],
        },
        {
          id: "lag-bytes",
          label: "Replay lag",
          unit: "bytes",
          expr: `max(cnpg_pg_stat_replication_replay_diff_bytes{${DB}, application_name!~".*-join"})`,
          thresholds: [
            { level: "warning", value: 64 * 1024 * 1024, label: "64 MiB behind" },
            { level: "critical", value: 1024 * 1024 * 1024, label: "1 GiB behind" },
          ],
        },
        {
          id: "sync-standbys",
          label: "Synchronous standbys",
          unit: "count",
          expr: `max(cnpg_collector_sync_replicas{${DB}, value="observed"} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
          limit: {
            expr: `max(cnpg_collector_sync_replicas{${DB}, value="expected"} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
            label: "expected",
          },
          thresholds: [{ level: "critical", ofLimit: 0.99, direction: "below", label: "Fewer than expected" }],
          caption: "standbys that confirm each commit",
          trend: false,
        },
        {
          id: "wal-rate",
          label: "WAL generated per second",
          unit: "bytesPerSecond",
          expr: `sum(rate(cnpg_collector_wal_bytes{${DB}}[$rate]) and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
        },
      ],
      charts: [
        {
          id: "lag-seconds",
          title: "Replication lag in seconds",
          description: "Time since the last transaction replayed on each standby.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "lag",
              expr: `max by (pod) (cnpg_pg_replication_lag{${DB}} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 1))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [
            { level: "warning", value: 10, label: "10 s" },
            { level: "critical", value: 60, label: "1 min" },
          ],
        },
        {
          id: "lag-bytes",
          title: "Replication lag in bytes",
          description: "WAL the writer has sent that each standby has not replayed yet.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "replay",
              expr: `max by (application_name) (cnpg_pg_stat_replication_replay_diff_bytes{${DB}, application_name!~".*-join"})`,
              legend: "{{member}}",
              member: "application_name",
            },
          ],
          thresholds: [{ level: "warning", value: 64 * 1024 * 1024, label: "64 MiB" }],
        },
        {
          id: "wal-rate",
          title: "WAL generation rate",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "wal",
              expr: `sum(rate(cnpg_collector_wal_bytes{${DB}}[$rate]) and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
              legend: "WAL",
              color: 1,
            },
          ],
        },
        {
          id: "slots",
          title: "Replication slot retained WAL",
          description: "WAL that each replication slot keeps on the writer.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "retained",
              expr: `max by (slot_name) (cnpg_pg_replication_slots_pg_wal_lsn_diff{${DB}} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
              legend: "{{slot_name}}",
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
          expr: `max(100 * kubelet_volume_stats_used_bytes{namespace="$namespace", persistentvolumeclaim!~".*-wal"} / kubelet_volume_stats_capacity_bytes{namespace="$namespace", persistentvolumeclaim!~".*-wal"})`,
          caption: "fullest member",
          thresholds: [
            { level: "warning", value: 80, label: "Above 80%" },
            { level: "critical", value: 90, label: "Above 90%" },
          ],
        },
        {
          id: "database-size",
          label: "Database size",
          unit: "bytes",
          expr: `sum(max by (datname) (cnpg_pg_database_size_bytes{${DB}}))`,
          caption: "all databases",
        },
        {
          id: "wal-size",
          label: "WAL on disk",
          unit: "bytes",
          expr: `max(cnpg_collector_pg_wal{${DB}, value="size"})`,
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
              expr: `max by (persistentvolumeclaim) (kubelet_volume_stats_used_bytes{namespace="$namespace"})`,
              legend: "{{member}}",
              member: "persistentvolumeclaim",
            },
          ],
          limit: {
            expr: `max(kubelet_volume_stats_capacity_bytes{namespace="$namespace"})`,
            label: "Capacity",
          },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80%" },
            { level: "critical", ofLimit: 0.9, label: "90%" },
          ],
        },
        {
          id: "database-size",
          title: "Database size",
          kind: "area",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `max by (datname) (cnpg_pg_database_size_bytes{${DB}})`,
              legend: "{{datname}}",
            },
          ],
        },
        {
          id: "bloat",
          title: "Estimated bloat",
          description: "Space held by dead rows in the largest tables and by unused space in the largest indexes.",
          kind: "area",
          unit: "bytes",
          queries: [
            {
              id: "tables",
              expr: `sum(max by (datname, schemaname, relname) (cnpg_nebius_tables_est_bloat_bytes{${DB}}))`,
              legend: "Tables",
              color: 1,
            },
            {
              id: "indexes",
              expr: `sum(max by (datname, schemaname, indexrelname) (cnpg_nebius_index_bloat_est_bloat_bytes{${DB}}))`,
              legend: "Indexes",
              color: 2,
            },
          ],
        },
        {
          id: "wal",
          title: "WAL volume",
          description: "Size of pg_wal on each member.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `max by (pod) (cnpg_collector_pg_wal{${DB}, value="size"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
    {
      id: "cache",
      title: "Cache and I/O",
      tiles: [
        {
          id: "hit-ratio",
          label: "Buffer cache hit ratio",
          unit: "ratio",
          expr: `sum(rate(cnpg_pg_stat_database_blks_hit{${DB}}[$rate])) / clamp_min(sum(rate(cnpg_pg_stat_database_blks_hit{${DB}}[$rate]) + rate(cnpg_pg_stat_database_blks_read{${DB}}[$rate])), 0.001)`,
          thresholds: [{ level: "warning", value: 0.9, direction: "below", label: "Below 90%" }],
        },
        {
          id: "checkpoints",
          label: "Checkpoints in the last hour",
          unit: "count",
          expr: `sum(increase(cnpg_pg_stat_checkpointer_checkpoints_timed{${DB}}[1h]) + increase(cnpg_pg_stat_checkpointer_checkpoints_req{${DB}}[1h]))`,
        },
        {
          id: "temp-bytes",
          label: "Temporary file bytes per second",
          unit: "bytesPerSecond",
          expr: `sum(rate(cnpg_pg_stat_database_temp_bytes{${DB}}[$rate]))`,
        },
      ],
      charts: [
        {
          id: "blocks",
          title: "Blocks read and hit per second",
          description: "Blocks found in shared buffers (hit) and read from the OS or disk (read).",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "hit",
              expr: `sum(rate(cnpg_pg_stat_database_blks_hit{${DB}}[$rate]))`,
              legend: "Hit",
              color: 1,
            },
            {
              id: "read",
              expr: `sum(rate(cnpg_pg_stat_database_blks_read{${DB}}[$rate]))`,
              legend: "Read",
              color: 2,
            },
          ],
        },
        {
          id: "hit-ratio",
          title: "Buffer cache hit ratio",
          kind: "line",
          unit: "ratio",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "ratio",
              expr: `sum by (pod) (rate(cnpg_pg_stat_database_blks_hit{${DB}}[$rate])) / clamp_min(sum by (pod) (rate(cnpg_pg_stat_database_blks_hit{${DB}}[$rate]) + rate(cnpg_pg_stat_database_blks_read{${DB}}[$rate])), 0.001)`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "warning", value: 0.9, direction: "below", label: "90%" }],
        },
        {
          id: "checkpoints",
          title: "Checkpoints",
          description: "Checkpoints in the hour before each time, started by the timeout or requested by WAL volume.",
          kind: "area",
          unit: "count",
          queries: [
            {
              id: "timed",
              expr: `sum(increase(cnpg_pg_stat_checkpointer_checkpoints_timed{${DB}}[1h]))`,
              legend: "Timed",
              color: 1,
            },
            {
              id: "requested",
              expr: `sum(increase(cnpg_pg_stat_checkpointer_checkpoints_req{${DB}}[1h]))`,
              legend: "Requested",
              color: 2,
            },
          ],
        },
        {
          id: "checkpoint-duration",
          title: "Checkpoint duration",
          description: "Mean write and sync time of the checkpoints in the hour before each time.",
          kind: "area",
          unit: "milliseconds",
          queries: [
            {
              id: "write",
              expr: `sum(increase(cnpg_pg_stat_checkpointer_write_time{${DB}}[1h])) / (sum(increase(cnpg_pg_stat_checkpointer_checkpoints_timed{${DB}}[1h]) + increase(cnpg_pg_stat_checkpointer_checkpoints_req{${DB}}[1h])) > 0)`,
              legend: "Write",
              color: 1,
            },
            {
              id: "sync",
              expr: `sum(increase(cnpg_pg_stat_checkpointer_sync_time{${DB}}[1h])) / (sum(increase(cnpg_pg_stat_checkpointer_checkpoints_timed{${DB}}[1h]) + increase(cnpg_pg_stat_checkpointer_checkpoints_req{${DB}}[1h])) > 0)`,
              legend: "Sync",
              color: 2,
            },
          ],
          emptyMessage: "Checkpoint times appear after the first checkpoint in the range.",
        },
        {
          id: "temp",
          title: "Temporary file bytes per second",
          description: "Data that queries spilled to temporary files because it did not fit in work_mem.",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "temp",
              expr: `sum by (pod) (rate(cnpg_pg_stat_database_temp_bytes{${DB}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
    {
      id: "maintenance",
      title: "Maintenance",
      tiles: [
        {
          id: "xid-distance",
          label: "Transaction ID wraparound distance",
          unit: "count",
          expr: `2147483647 - max(cnpg_pg_database_xid_age{${DB}})`,
          caption: "transactions left before wraparound",
          thresholds: [
            { level: "warning", value: 1000000000, direction: "below", label: "Below 1 billion" },
            { level: "critical", value: 500000000, direction: "below", label: "Below 500 million" },
          ],
        },
        {
          id: "dead-tuples",
          label: "Dead rows in the largest tables",
          unit: "count",
          expr: `sum(max by (datname, schemaname, relname) (cnpg_nebius_tables_n_dead_tup{${DB}}))`,
        },
        {
          id: "oldest-autovacuum",
          label: "Longest time since an autovacuum",
          unit: "seconds",
          expr: `max(cnpg_nebius_tables_last_autovacuum_age_seconds{${DB}})`,
          caption: "among the largest tables",
          trend: false,
        },
      ],
      charts: [
        {
          id: "dead-tuples",
          title: "Dead rows by table",
          description: "Dead rows in the ten largest tables, darker for more.",
          kind: "heatmap",
          unit: "count",
          width: "full",
          heatmap: { rowLabel: "table" },
          queries: [
            {
              id: "dead",
              expr: `label_join(max by (datname, schemaname, relname) (cnpg_nebius_tables_n_dead_tup{${DB}}), "table", ".", "datname", "schemaname", "relname")`,
              legend: "{{table}}",
            },
          ],
        },
        {
          id: "autovacuum-age",
          title: "Time since the last autovacuum",
          description: "Per table, among the ten largest tables.",
          kind: "bar",
          unit: "seconds",
          queries: [
            {
              id: "age",
              expr: `label_join(max by (datname, schemaname, relname) (cnpg_nebius_tables_last_autovacuum_age_seconds{${DB}}), "table", ".", "datname", "schemaname", "relname")`,
              legend: "{{table}}",
              color: 1,
            },
          ],
          emptyMessage: "Tables appear here after autovacuum has processed them once.",
        },
        {
          id: "autoanalyze-age",
          title: "Time since the last autoanalyze",
          description: "Per table, among the ten largest tables.",
          kind: "bar",
          unit: "seconds",
          queries: [
            {
              id: "age",
              expr: `label_join(max by (datname, schemaname, relname) (cnpg_nebius_tables_last_autoanalyze_age_seconds{${DB}}), "table", ".", "datname", "schemaname", "relname")`,
              legend: "{{table}}",
              color: 2,
            },
          ],
          emptyMessage: "Tables appear here after autoanalyze has processed them once.",
        },
        {
          id: "xid-age",
          title: "Transaction ID age",
          description:
            "Age of the oldest unfrozen transaction ID in each database. Wraparound happens at about 2.1 billion.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "age",
              expr: `max by (datname) (cnpg_pg_database_xid_age{${DB}})`,
              legend: "{{datname}}",
            },
          ],
          thresholds: [
            { level: "warning", value: 1147483647, label: "1 billion left" },
            { level: "critical", value: 1647483647, label: "500 million left" },
          ],
        },
      ],
    },
    {
      id: "backups",
      title: "Backups",
      tiles: [
        {
          id: "last-backup",
          label: "Last base backup",
          unit: "timestamp",
          expr: `max(barman_cloud_cloudnative_pg_io_last_available_backup_timestamp{${DB}})`,
          trend: false,
          thresholds: [
            { level: "warning", value: 2 * 3600, label: "Older than 2 hours" },
            { level: "critical", value: 26 * 3600, label: "Older than 26 hours" },
          ],
        },
        {
          id: "snapshot-duration",
          label: "Last snapshot duration",
          unit: "seconds",
          snapshot: "lastDuration",
          caption: "the latest completed instance snapshot",
        },
        {
          id: "archive-lag",
          label: "WAL archive lag",
          unit: "seconds",
          // An idle database switches WAL segments rarely, so the time since the last archive only
          // counts as lag while segments wait to be archived; the tile shows 0 otherwise.
          expr: `(min(cnpg_pg_stat_archiver_seconds_since_last_archival{${DB}} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0)) and on() (sum(cnpg_collector_pg_wal_archive_status{${DB}, value="ready"}) > 0)) or ${ZERO_WHEN_UP}`,
          caption: "while WAL segments wait to be archived",
          thresholds: [
            { level: "warning", value: 600, label: "10 minutes" },
            { level: "critical", value: 3600, label: "1 hour" },
          ],
        },
        {
          id: "archive-failures",
          label: "WAL archive failures",
          unit: "count",
          expr: `sum(increase(cnpg_pg_stat_archiver_failed_count{${DB}}[$rate]))`,
          reduce: "max",
          caption: "in the selected range",
          thresholds: [{ level: "critical", value: 1, label: "Archiving failed" }],
        },
      ],
      charts: [
        {
          id: "archive-ready",
          title: "WAL segments waiting to be archived",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "ready",
              expr: `max by (pod) (cnpg_collector_pg_wal_archive_status{${DB}, value="ready"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "warning", value: 10, label: "10 segments" }],
        },
        {
          id: "archive-failures",
          title: "WAL archive failures",
          kind: "bar",
          unit: "count",
          reduce: "max",
          queries: [
            {
              id: "failed",
              expr: `sum by (pod) (increase(cnpg_pg_stat_archiver_failed_count{${DB}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "archive-lag",
          title: "Time since the last archived WAL segment",
          description:
            "An idle database switches WAL segments rarely, so this grows without lag while nothing is written.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "lag",
              expr: `min(cnpg_pg_stat_archiver_seconds_since_last_archival{${DB}} and on (pod) (cnpg_pg_replication_in_recovery{${DB}} == 0))`,
              legend: "Writer",
              color: 1,
            },
          ],
          emptyMessage: "The writer reports the time since its last archived segment once it has archived one.",
        },
        {
          id: "backup-age",
          title: "Base backup age",
          description: "Time since the last available base backup.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "age",
              expr: `time() - max(barman_cloud_cloudnative_pg_io_last_available_backup_timestamp{${DB}})`,
              legend: "Last backup",
              color: 1,
            },
          ],
          thresholds: [{ level: "warning", value: 2 * 3600, label: "2 hours" }],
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
          expr: `sum(rate(container_cpu_usage_seconds_total{namespace="$namespace", container="postgres"}[$rate]))`,
          caption: "cores, all members",
        },
        {
          id: "memory",
          label: "Memory used",
          unit: "bytes",
          expr: `sum(container_memory_working_set_bytes{namespace="$namespace", container="postgres"})`,
          caption: "working set, all members",
        },
      ],
      charts: [
        {
          id: "cpu",
          title: "CPU by member",
          description: "Cores used by the postgres container of each member.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "cpu",
              expr: `sum by (pod) (rate(container_cpu_usage_seconds_total{namespace="$namespace", container="postgres"}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "memory",
          title: "Memory by member",
          description: "Working set of the postgres container of each member.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "memory",
              expr: `sum by (pod) (container_memory_working_set_bytes{namespace="$namespace", container="postgres"})`,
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
              expr: `sum by (pod) (rate(container_network_receive_bytes_total{${DB}}[$rate]) and on (pod) cnpg_collector_up{${DB}})`,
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
              expr: `sum by (pod) (rate(container_network_transmit_bytes_total{${DB}}[$rate]) and on (pod) cnpg_collector_up{${DB}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
  ],
};

export default postgresqlDashboard;
