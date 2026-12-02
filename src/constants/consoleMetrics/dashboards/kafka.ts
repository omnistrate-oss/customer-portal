import type { ServiceDashboard } from "../types";

/**
 * Kafka Monitoring tab (omnistrate/nebius-poc#75).
 *
 * The brokers export their JMX metrics through Strimzi's JMX Prometheus exporter, with Strimzi's
 * example rules plus the plan's request, latency and version rules, and the Strimzi Kafka Exporter
 * exports consumer group lag. Both listen on port 9404, which the plan's scrape target scrapes.
 * Every node is a combined KRaft controller and broker named "<instance ID>-combined-<n>". The
 * KRaft quorum leader is the active controller; the dashboard shows it as the leader role, so a
 * change of the active controller draws a failover marker.
 */

const NS = `namespace="$namespace"`;
// The broker pods, without the Kafka Exporter and the entity operator
const BROKER = `${NS}, pod=~".+-combined-[0-9]+"`;
// The broker data volumes, "data-0-<pod>", with the pod name as a label
const VOLUME = `${NS}, persistentvolumeclaim=~"data-0-.+-combined-[0-9]+"`;
const byPod = (expr: string) => `label_replace(${expr}, "pod", "$1", "persistentvolumeclaim", "data-0-(.+)")`;
// 1 on the quorum leader and 0 on the other nodes
const LEADER = `max by (pod) (kafka_server_raftmetrics_current_state{${BROKER}, current_state="leader"}) or max by (pod) (0 * kafka_server_raftmetrics_current_state{${BROKER}})`;
// Broker-wide BrokerTopicMetrics have no topic label
const ALL_TOPICS = `${BROKER}, topic=""`;
const PER_TOPIC = `${BROKER}, topic!=""`;

const kafkaDashboard: ServiceDashboard = {
  slug: "kafka",
  modeParam: "deploymentMode",
  members: {
    label: "pod",
    roleExpr: LEADER,
    roleByValue: { "1": "writer", "0": "follower" },
    roleLabels: { writer: "Active controller", follower: "Broker" },
    roleOrder: ["writer", "follower"],
  },
  sections: [
    {
      id: "overview",
      title: "Overview",
      tiles: [
        {
          id: "brokers-online",
          label: "Brokers online",
          unit: "count",
          expr: `sum(up{${BROKER}})`,
          limit: { expr: `count(up{${BROKER}})`, label: "brokers" },
          thresholds: [{ level: "critical", ofLimit: 0.99, direction: "below", label: "A broker is down" }],
        },
        {
          id: "active-controllers",
          label: "Active controllers",
          unit: "count",
          expr: `sum(kafka_controller_kafkacontroller_activecontrollercount{${BROKER}})`,
          thresholds: [
            { level: "critical", value: 0, direction: "below", label: "No active controller" },
            { level: "critical", value: 2, label: "More than one active controller" },
          ],
        },
        {
          id: "active-controller",
          label: "Active controller",
          unit: "count",
          expr: `label_replace(max by (pod) (kafka_server_raftmetrics_current_state{${BROKER}, current_state="leader"}), "node", "$1", "pod", ".*-(combined-[0-9]+)")`,
          labelText: "node",
          trend: false,
        },
        {
          id: "quorum-epoch",
          label: "KRaft quorum epoch",
          unit: "count",
          expr: `max(kafka_server_raftmetrics_current_epoch{${BROKER}})`,
          caption: "Rises with every controller election",
        },
        {
          id: "version",
          label: "Kafka version",
          unit: "count",
          expr: `max by (version) (kafka_server_version{${BROKER}})`,
          labelText: "version",
          trend: false,
        },
        {
          id: "deployment-mode",
          label: "Deployment mode",
          unit: "count",
          param: { key: "deploymentMode", labels: { single: "Single node", ha: "HA with 3 nodes" } },
        },
      ],
      charts: [
        {
          id: "brokers-up",
          title: "Brokers up",
          description: "Whether Prometheus reaches the metrics endpoint of each node.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [{ id: "up", expr: `max by (pod) (up{${BROKER}})`, legend: "{{member}}", member: "pod" }],
        },
        {
          id: "quorum-state",
          title: "KRaft quorum leader",
          description: "1 while a node leads the KRaft quorum and is the active controller.",
          kind: "line",
          unit: "count",
          yMin: 0,
          yMax: 1,
          queries: [{ id: "leader", expr: LEADER, legend: "{{member}}", member: "pod" }],
        },
      ],
    },
    {
      id: "throughput",
      title: "Throughput",
      tiles: [
        {
          id: "messages-in",
          label: "Messages in per second",
          unit: "opsPerSecond",
          expr: `sum(rate(kafka_server_brokertopicmetrics_messagesin_total{${ALL_TOPICS}}[$rate]))`,
        },
        {
          id: "bytes-in",
          label: "Bytes in per second",
          unit: "bytesPerSecond",
          expr: `sum(rate(kafka_server_brokertopicmetrics_bytesin_total{${ALL_TOPICS}}[$rate]))`,
        },
        {
          id: "bytes-out",
          label: "Bytes out per second",
          unit: "bytesPerSecond",
          expr: `sum(rate(kafka_server_brokertopicmetrics_bytesout_total{${ALL_TOPICS}}[$rate]))`,
        },
      ],
      charts: [
        {
          id: "bytes-in-by-member",
          title: "Bytes in by broker",
          description: "Bytes that producers send to each broker, without replication traffic.",
          kind: "line",
          unit: "bytesPerSecond",
          total: true,
          queries: [
            {
              id: "in",
              expr: `sum by (pod) (rate(kafka_server_brokertopicmetrics_bytesin_total{${ALL_TOPICS}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "bytes-out-by-member",
          title: "Bytes out by broker",
          description: "Bytes that consumers fetch from each broker, without replication traffic.",
          kind: "line",
          unit: "bytesPerSecond",
          total: true,
          queries: [
            {
              id: "out",
              expr: `sum by (pod) (rate(kafka_server_brokertopicmetrics_bytesout_total{${ALL_TOPICS}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "messages-in-by-member",
          title: "Messages in by broker",
          kind: "line",
          unit: "opsPerSecond",
          total: true,
          queries: [
            {
              id: "messages",
              expr: `sum by (pod) (rate(kafka_server_brokertopicmetrics_messagesin_total{${ALL_TOPICS}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "bytes-in-by-topic",
          title: "Bytes in by topic",
          description: "The eight topics with the most incoming bytes.",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "in",
              expr: `topk(8, sum by (topic) (rate(kafka_server_brokertopicmetrics_bytesin_total{${PER_TOPIC}}[$rate])))`,
              legend: "{{topic}}",
            },
          ],
        },
        {
          id: "bytes-out-by-topic",
          title: "Bytes out by topic",
          description: "The eight topics with the most outgoing bytes.",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "out",
              expr: `topk(8, sum by (topic) (rate(kafka_server_brokertopicmetrics_bytesout_total{${PER_TOPIC}}[$rate])))`,
              legend: "{{topic}}",
            },
          ],
        },
        {
          id: "messages-in-by-topic",
          title: "Messages in by topic",
          description: "The eight topics with the most incoming messages.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "messages",
              expr: `topk(8, sum by (topic) (rate(kafka_server_brokertopicmetrics_messagesin_total{${PER_TOPIC}}[$rate])))`,
              legend: "{{topic}}",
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
          id: "produce-requests",
          label: "Produce requests per second",
          unit: "opsPerSecond",
          expr: `sum(rate(kafka_network_requestmetrics_requests_total{${BROKER}, request="Produce"}[$rate]))`,
        },
        {
          id: "fetch-requests",
          label: "Fetch requests per second",
          unit: "opsPerSecond",
          expr: `sum(rate(kafka_network_requestmetrics_requests_total{${BROKER}, request="Fetch"}[$rate]))`,
        },
        {
          id: "produce-p99",
          label: "Produce latency p99",
          unit: "milliseconds",
          expr: `max(kafka_network_requestmetrics_totaltimems{${BROKER}, request="Produce", quantile="0.99"})`,
        },
      ],
      charts: [
        {
          id: "request-rate",
          title: "Produce and fetch requests per second",
          description: "Fetch requests include the followers' replication fetches.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "produce",
              expr: `sum(rate(kafka_network_requestmetrics_requests_total{${BROKER}, request="Produce"}[$rate]))`,
              legend: "Produce",
              color: 1,
            },
            {
              id: "fetch",
              expr: `sum(rate(kafka_network_requestmetrics_requests_total{${BROKER}, request="Fetch"}[$rate]))`,
              legend: "Fetch",
              color: 2,
            },
          ],
        },
        {
          id: "latency-p99",
          title: "Request latency p99",
          description:
            "Total time of a request at the broker. A fetch waits up to 500 ms for new data, so fetch times stay near 500 ms while consumers and followers are caught up.",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "p99",
              expr: `max by (request) (kafka_network_requestmetrics_totaltimems{${BROKER}, quantile="0.99"})`,
              legend: "{{request}}",
            },
          ],
        },
        {
          id: "latency-p50",
          title: "Request latency p50",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "p50",
              expr: `max by (request) (kafka_network_requestmetrics_totaltimems{${BROKER}, quantile="0.50"})`,
              legend: "{{request}}",
            },
          ],
        },
        {
          id: "produce-latency-by-member",
          title: "Produce latency p99 by broker",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "p99",
              expr: `max by (pod) (kafka_network_requestmetrics_totaltimems{${BROKER}, request="Produce", quantile="0.99"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "queue-time",
          title: "Request queue time p99",
          description: "Time a request waits in the request queue before a handler thread takes it.",
          kind: "line",
          unit: "milliseconds",
          queries: [
            {
              id: "p99",
              expr: `max by (request) (kafka_network_requestmetrics_requestqueuetimems{${BROKER}, quantile="0.99"})`,
              legend: "{{request}}",
            },
          ],
        },
        {
          id: "handler-idle",
          title: "Request handler idle",
          description: "Share of time the request handler threads are idle. Low values mean the brokers are saturated.",
          kind: "line",
          unit: "ratio",
          yMin: 0,
          yMax: 1,
          queries: [
            {
              id: "idle",
              expr: `max by (pod) (kafka_server_kafkarequesthandlerpool_requesthandleravgidle_percent{${BROKER}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          thresholds: [{ level: "warning", value: 0.3, direction: "below", label: "Below 30% idle" }],
        },
      ],
    },
    {
      id: "partitions",
      title: "Partitions",
      tiles: [
        {
          id: "under-replicated",
          label: "Under-replicated partitions",
          unit: "count",
          expr: `sum(kafka_server_replicamanager_underreplicatedpartitions{${BROKER}})`,
          thresholds: [{ level: "critical", value: 1, label: "A partition is under-replicated" }],
        },
        {
          id: "offline",
          label: "Offline partitions",
          unit: "count",
          expr: `max(kafka_controller_kafkacontroller_offlinepartitionscount{${BROKER}})`,
          thresholds: [{ level: "critical", value: 1, label: "A partition has no leader" }],
        },
        {
          id: "under-min-isr",
          label: "Under min ISR partitions",
          unit: "count",
          expr: `sum(kafka_server_replicamanager_underminisrpartitioncount{${BROKER}})`,
          thresholds: [{ level: "critical", value: 1, label: "Writes with acks=all fail" }],
        },
        {
          id: "partition-count",
          label: "Partitions",
          unit: "count",
          expr: `max(kafka_controller_kafkacontroller_globalpartitioncount{${BROKER}})`,
        },
        {
          id: "topic-count",
          label: "Topics",
          unit: "count",
          expr: `max(kafka_controller_kafkacontroller_globaltopiccount{${BROKER}})`,
        },
      ],
      charts: [
        {
          id: "partition-health",
          title: "Partition health",
          description:
            "Partitions with fewer in-sync replicas than replicas, below min.insync.replicas, or without a leader.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "under-replicated",
              expr: `sum(kafka_server_replicamanager_underreplicatedpartitions{${BROKER}})`,
              legend: "Under-replicated",
              color: 1,
            },
            {
              id: "under-min-isr",
              expr: `sum(kafka_server_replicamanager_underminisrpartitioncount{${BROKER}})`,
              legend: "Under min ISR",
              color: 2,
            },
            {
              id: "offline",
              expr: `max(kafka_controller_kafkacontroller_offlinepartitionscount{${BROKER}})`,
              legend: "Offline",
              color: 3,
            },
          ],
          thresholds: [{ level: "critical", value: 1, label: "Any partition" }],
        },
        {
          id: "isr-changes",
          title: "ISR shrinks and expands",
          description: "A shrink removes a lagging replica from the in-sync set; an expand adds it back.",
          kind: "line",
          unit: "opsPerSecond",
          modes: ["ha"],
          queries: [
            {
              id: "shrinks",
              expr: `sum(rate(kafka_server_replicamanager_isrshrinks_total{${BROKER}}[$rate]))`,
              legend: "Shrinks",
              color: 1,
            },
            {
              id: "expands",
              expr: `sum(rate(kafka_server_replicamanager_isrexpands_total{${BROKER}}[$rate]))`,
              legend: "Expands",
              color: 2,
            },
          ],
        },
        {
          id: "partitions-by-member",
          title: "Partition replicas by broker",
          kind: "bar",
          unit: "count",
          queries: [
            {
              id: "replicas",
              expr: `max by (pod) (kafka_server_replicamanager_partitioncount{${BROKER}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "leaders-by-member",
          title: "Partition leaders by broker",
          kind: "bar",
          unit: "count",
          queries: [
            {
              id: "leaders",
              expr: `max by (pod) (kafka_server_replicamanager_leadercount{${BROKER}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
    {
      id: "consumers",
      title: "Consumers",
      tiles: [
        {
          id: "total-lag",
          label: "Total consumer lag",
          unit: "count",
          expr: `sum(kafka_consumergroup_lag{${NS}})`,
          thresholds: [
            { level: "warning", value: 1000, label: "Above 1,000 messages" },
            { level: "critical", value: 10000, label: "Above 10,000 messages" },
          ],
        },
        {
          id: "groups",
          label: "Consumer groups",
          unit: "count",
          expr: `count(count by (consumergroup) (kafka_consumergroup_lag{${NS}}))`,
        },
      ],
      charts: [
        {
          id: "lag",
          title: "Consumer lag by group and topic",
          description: "Messages that each consumer group has not consumed yet, from the Kafka Exporter.",
          kind: "line",
          unit: "count",
          width: "full",
          emptyMessage: "No consumer group has committed an offset yet.",
          queries: [
            {
              id: "lag",
              expr: `topk(8, sum by (consumergroup, topic) (kafka_consumergroup_lag{${NS}}))`,
              legend: "{{consumergroup}} · {{topic}}",
            },
          ],
          thresholds: [
            { level: "warning", value: 1000, label: "1,000 messages" },
            { level: "critical", value: 10000, label: "10,000 messages" },
          ],
        },
        {
          id: "consumption",
          title: "Messages consumed by group",
          description: "Rate at which each group commits offsets.",
          kind: "line",
          unit: "opsPerSecond",
          emptyMessage: "No consumer group has committed an offset yet.",
          queries: [
            {
              id: "rate",
              expr: `topk(8, sum by (consumergroup) (rate(kafka_consumergroup_current_offset_sum{${NS}}[$rate])))`,
              legend: "{{consumergroup}}",
            },
          ],
        },
        {
          id: "members",
          title: "Consumer group members",
          kind: "line",
          unit: "count",
          emptyMessage: "No consumer group has committed an offset yet.",
          queries: [
            {
              id: "members",
              expr: `topk(8, max by (consumergroup) (kafka_consumergroup_members{${NS}}))`,
              legend: "{{consumergroup}}",
            },
          ],
        },
      ],
    },
    {
      id: "tiered-storage",
      title: "Tiered storage",
      description:
        "Closed log segments move to the instance's object storage bucket and stay on the brokers for the local retention time.",
      tiles: [
        {
          id: "remote-size",
          label: "Remote log size",
          unit: "bytes",
          expr: `sum(kafka_server_brokertopicmetrics_remotelogsizebytes{${PER_TOPIC}})`,
        },
        {
          id: "copy-lag",
          label: "Copy lag",
          unit: "bytes",
          expr: `sum(kafka_server_brokertopicmetrics_remotecopylagbytes{${PER_TOPIC}})`,
          thresholds: [
            { level: "warning", value: 536870912, label: "Above 512 MiB" },
            { level: "critical", value: 2147483648, label: "Above 2 GiB" },
          ],
        },
        {
          id: "remote-errors",
          label: "Remote storage errors",
          unit: "count",
          expr: `sum(increase(kafka_server_brokertopicmetrics_remotecopyerrors_total{${ALL_TOPICS}}[$rate]) + increase(kafka_server_brokertopicmetrics_remotefetcherrors_total{${ALL_TOPICS}}[$rate]) + increase(kafka_server_brokertopicmetrics_remotedeleteerrors_total{${ALL_TOPICS}}[$rate]))`,
          reduce: "max",
          thresholds: [{ level: "critical", value: 1, label: "Any copy, fetch or delete error" }],
        },
      ],
      charts: [
        {
          id: "copy-fetch",
          title: "Remote copy and fetch rate",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "copy",
              expr: `sum(rate(kafka_server_brokertopicmetrics_remotecopybytes_total{${ALL_TOPICS}}[$rate]))`,
              legend: "Copied to the bucket",
              color: 1,
            },
            {
              id: "fetch",
              expr: `sum(rate(kafka_server_brokertopicmetrics_remotefetchbytes_total{${ALL_TOPICS}}[$rate]))`,
              legend: "Fetched from the bucket",
              color: 2,
            },
          ],
        },
        {
          id: "local-remote",
          title: "Local and remote bytes",
          description: "Local bytes count every replica on every broker; remote bytes count each segment once.",
          kind: "line",
          unit: "bytes",
          queries: [
            { id: "local", expr: `sum(kafka_log_log_size{${BROKER}})`, legend: "Local", color: 1 },
            {
              id: "remote",
              expr: `sum(kafka_server_brokertopicmetrics_remotelogsizebytes{${PER_TOPIC}})`,
              legend: "Remote",
              color: 2,
            },
          ],
        },
        {
          id: "remote-size-by-topic",
          title: "Remote log size by topic",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `topk(8, sum by (topic) (kafka_server_brokertopicmetrics_remotelogsizebytes{${PER_TOPIC}}))`,
              legend: "{{topic}}",
            },
          ],
        },
        {
          id: "copy-lag-by-topic",
          title: "Copy lag by topic",
          description: "Bytes in closed segments that are not in the bucket yet.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "lag",
              expr: `topk(8, sum by (topic) (kafka_server_brokertopicmetrics_remotecopylagbytes{${PER_TOPIC}}))`,
              legend: "{{topic}}",
            },
          ],
          thresholds: [
            { level: "warning", value: 536870912, label: "512 MiB" },
            { level: "critical", value: 2147483648, label: "2 GiB" },
          ],
        },
        {
          id: "remote-errors-by-kind",
          title: "Remote storage errors",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "copy",
              expr: `sum(increase(kafka_server_brokertopicmetrics_remotecopyerrors_total{${ALL_TOPICS}}[$rate]))`,
              legend: "Copy errors",
              color: 1,
            },
            {
              id: "fetch",
              expr: `sum(increase(kafka_server_brokertopicmetrics_remotefetcherrors_total{${ALL_TOPICS}}[$rate]))`,
              legend: "Fetch errors",
              color: 2,
            },
            {
              id: "delete",
              expr: `sum(increase(kafka_server_brokertopicmetrics_remotedeleteerrors_total{${ALL_TOPICS}}[$rate]))`,
              legend: "Delete errors",
              color: 3,
            },
          ],
          thresholds: [{ level: "critical", value: 1, label: "Any error" }],
        },
      ],
    },
    {
      id: "storage",
      title: "Storage",
      tiles: [
        {
          id: "disk-used",
          label: "Disk used (fullest broker)",
          unit: "percent",
          expr: `max(100 * kubelet_volume_stats_used_bytes{${VOLUME}} / kubelet_volume_stats_capacity_bytes{${VOLUME}})`,
          thresholds: [
            { level: "warning", value: 80, label: "Above 80%" },
            { level: "critical", value: 90, label: "Above 90%" },
          ],
        },
      ],
      charts: [
        {
          id: "disk-used-by-member",
          title: "Disk used by broker",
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
            { level: "warning", value: 80, label: "80%" },
            { level: "critical", value: 90, label: "90%" },
          ],
        },
        {
          id: "log-size-by-member",
          title: "Local log size by broker",
          description: "Bytes of every partition replica on each broker, against the volume size.",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `sum by (pod) (kafka_log_log_size{${BROKER}})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          limit: { expr: `max(kubelet_volume_stats_capacity_bytes{${VOLUME}})`, label: "Volume size" },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80% of the volume" },
            { level: "critical", ofLimit: 0.9, label: "90% of the volume" },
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
          title: "CPU by broker",
          description: "CPU cores in use by the Kafka container.",
          kind: "line",
          unit: "count",
          queries: [
            {
              id: "cpu",
              expr: `sum by (pod) (rate(container_cpu_usage_seconds_total{${BROKER}, container="kafka"}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "memory",
          title: "Memory by broker",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "memory",
              expr: `sum by (pod) (container_memory_working_set_bytes{${BROKER}, container="kafka"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "heap",
          title: "JVM heap used by broker",
          kind: "line",
          unit: "bytes",
          queries: [
            {
              id: "heap",
              expr: `max by (pod) (jvm_memory_used_bytes{${BROKER}, area="heap"})`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
          limit: { expr: `max(jvm_memory_max_bytes{${BROKER}, area="heap"})`, label: "Maximum heap" },
        },
        {
          id: "gc",
          title: "GC time by broker",
          description: "Seconds per second that the JVM spends in garbage collection.",
          kind: "line",
          unit: "seconds",
          queries: [
            {
              id: "gc",
              expr: `sum by (pod) (rate(jvm_gc_collection_seconds_sum{${BROKER}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "network-received",
          title: "Network received by broker",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "rx",
              expr: `sum by (pod) (rate(container_network_receive_bytes_total{${BROKER}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
        {
          id: "network-sent",
          title: "Network sent by broker",
          kind: "line",
          unit: "bytesPerSecond",
          queries: [
            {
              id: "tx",
              expr: `sum by (pod) (rate(container_network_transmit_bytes_total{${BROKER}}[$rate]))`,
              legend: "{{member}}",
              member: "pod",
            },
          ],
        },
      ],
    },
  ],
};

export default kafkaDashboard;
