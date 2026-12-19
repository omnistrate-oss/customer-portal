import type { ServiceDashboard } from "../types";

import { resourcesSection, volumesSection } from "./containerSections";

/**
 * Object Storage (RustFS) Monitoring tab.
 *
 * Omnistrate scrapes a per-instance OpenTelemetry collector that receives RustFS's metrics, and
 * every series carries namespace="<instance ID>". The S3 request counter labels each request
 * with its operation (op, such as s3:PutObject), method and outcome (2xx, 4xx or 5xx). The
 * per-bucket usage series name the bucket in the "bucket" label.
 */

const NS = `namespace="$namespace"`;
const REQUESTS = `rustfs_s3_http_requests_total{${NS}}`;
const DURATION = `rustfs_http_server_request_duration_seconds_bucket{${NS}}`;
const quantile = (q: number) => `histogram_quantile(${q}, sum by (le) (rate(${DURATION}[$rate])))`;

const objectStorageDashboard: ServiceDashboard = {
  slug: "object-storage",
  sections: [
    {
      id: "capacity",
      title: "Capacity",
      description: "Storage that the object store uses against its usable capacity.",
      tiles: [
        {
          id: "capacity-used",
          label: "Storage used",
          unit: "bytes",
          expr: `max(rustfs_cluster_capacity_used_bytes{${NS}})`,
          limit: { expr: `max(rustfs_cluster_capacity_usable_total_bytes{${NS}})`, label: "usable" },
          thresholds: [
            { level: "warning", ofLimit: 0.8, label: "80% of usable capacity" },
            { level: "critical", ofLimit: 0.9, label: "90% of usable capacity" },
          ],
        },
        {
          id: "capacity-used-percent",
          label: "Capacity used",
          unit: "percent",
          expr: `max(100 * rustfs_cluster_capacity_used_bytes{${NS}} / rustfs_cluster_capacity_usable_total_bytes{${NS}})`,
          thresholds: [
            { level: "warning", value: 80, label: "80% used" },
            { level: "critical", value: 90, label: "90% used" },
          ],
        },
        {
          id: "capacity-free",
          label: "Free space",
          unit: "bytes",
          expr: `max(rustfs_cluster_capacity_free_bytes{${NS}})`,
        },
        { id: "objects", label: "Objects", unit: "count", expr: `max(rustfs_cluster_objects_total{${NS}})` },
        {
          id: "buckets",
          label: "Buckets",
          unit: "count",
          expr: `max(rustfs_cluster_buckets_total{${NS}})`,
          trend: false,
        },
      ],
      charts: [
        {
          id: "capacity-over-time",
          title: "Storage used",
          description: "Bytes stored, against the usable capacity of the object store.",
          kind: "area",
          unit: "bytes",
          queries: [{ id: "used", expr: `max(rustfs_cluster_capacity_used_bytes{${NS}})`, legend: "Used", color: 1 }],
          limit: { expr: `max(rustfs_cluster_capacity_usable_total_bytes{${NS}})`, label: "Usable capacity" },
          thresholds: [{ level: "warning", ofLimit: 0.8, label: "80% of usable capacity" }],
        },
        {
          id: "bucket-size",
          title: "Size by bucket",
          description: "Bytes stored in each bucket at the end of the range.",
          kind: "bar",
          unit: "bytes",
          queries: [
            {
              id: "size",
              expr: `max by (bucket) (rustfs_bucket_usage_usage_bytes{${NS}})`,
              legend: "{{bucket}}",
              color: 1,
            },
          ],
          emptyMessage: "Bucket usage appears after the first scan of the buckets.",
        },
        {
          id: "bucket-objects",
          title: "Objects by bucket",
          description: "Objects in each bucket at the end of the range.",
          kind: "bar",
          unit: "count",
          queries: [
            {
              id: "objects",
              expr: `max by (bucket) (rustfs_bucket_usage_objects_total{${NS}})`,
              legend: "{{bucket}}",
              color: 3,
            },
          ],
          emptyMessage: "Bucket usage appears after the first scan of the buckets.",
        },
        {
          id: "objects-over-time",
          title: "Objects and buckets",
          description: "Objects stored in the object store over time.",
          kind: "line",
          unit: "count",
          queries: [{ id: "objects", expr: `max(rustfs_cluster_objects_total{${NS}})`, legend: "Objects", color: 1 }],
        },
      ],
    },
    {
      id: "requests",
      title: "Requests",
      description: "S3 requests that the object store serves, by operation and by outcome.",
      tiles: [
        {
          id: "requests-rate",
          label: "Requests per second",
          unit: "opsPerSecond",
          expr: `sum(rate(${REQUESTS}[$rate]))`,
        },
        {
          id: "errors-rate",
          label: "Error ratio",
          unit: "ratio",
          expr: `(sum(rate(rustfs_s3_http_requests_total{${NS}, outcome=~"4xx|5xx"}[$rate])) or vector(0)) / sum(rate(${REQUESTS}[$rate]))`,
          thresholds: [
            { level: "warning", value: 0.05, label: "5% of requests fail" },
            { level: "critical", value: 0.2, label: "20% of requests fail" },
          ],
        },
        { id: "latency-p95", label: "Latency p95", unit: "seconds", expr: quantile(0.95) },
      ],
      charts: [
        {
          id: "requests-by-op",
          title: "Requests by operation",
          description: "S3 requests per second for each operation, such as s3:PutObject.",
          kind: "line",
          unit: "opsPerSecond",
          total: true,
          width: "full",
          queries: [{ id: "byOp", expr: `sum by (op) (rate(${REQUESTS}[$rate]))`, legend: "{{op}}" }],
        },
        {
          id: "errors-by-outcome",
          title: "Errors by outcome",
          description: "Requests per second that end in a client (4xx) or server (5xx) error.",
          kind: "line",
          unit: "opsPerSecond",
          queries: [
            {
              id: "byOutcome",
              expr: `sum by (outcome) (rate(rustfs_s3_http_requests_total{${NS}, outcome=~"4xx|5xx"}[$rate]))`,
              legend: "{{outcome}}",
            },
          ],
          emptyMessage: "No request has failed in this range.",
        },
        {
          id: "latency",
          title: "Request latency",
          description: "Median, 95th and 99th percentile time to serve a request.",
          kind: "line",
          unit: "seconds",
          queries: [
            { id: "p50", expr: quantile(0.5), legend: "p50", color: 1 },
            { id: "p95", expr: quantile(0.95), legend: "p95", color: 3 },
            { id: "p99", expr: quantile(0.99), legend: "p99", color: 2 },
          ],
        },
        {
          id: "throughput",
          title: "Throughput",
          description: "Bytes per second that clients upload (ingress) and download (egress).",
          kind: "line",
          unit: "bytesPerSecond",
          width: "full",
          queries: [
            {
              id: "ingress",
              expr: `sum(rate(rustfs_http_server_request_body_size_bytes_sum{${NS}}[$rate]))`,
              legend: "Ingress",
              color: 1,
            },
            {
              id: "egress",
              expr: `sum(rate(rustfs_http_server_response_body_chunk_size_bytes_sum{${NS}}[$rate]))`,
              legend: "Egress",
              color: 2,
            },
          ],
        },
      ],
    },
    resourcesSection(),
    volumesSection(),
  ],
};

export default objectStorageDashboard;
