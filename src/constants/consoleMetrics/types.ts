/**
 * Registry format for the console's metrics dashboards (omnistrate/nebius-poc#72).
 *
 * Each console service declares its Monitoring tab as plain data in
 * src/constants/consoleMetrics/dashboards/<service slug>.ts and lists it in
 * dashboards/index.ts. The browser renders the dashboard from the declaration, and the portal
 * server reads the same declaration to resolve query IDs to PromQL, so the browser never sends
 * a query expression and never sees a credential or an internal endpoint. A declaration
 * therefore holds data only: no functions, no React components and no imports beyond types.
 *
 * Expressions run against the instance's own Prometheus datasource, which Omnistrate puts
 * behind prom-label-proxy. The proxy adds namespace="<instance ID>" to every selector, so an
 * expression cannot read another instance's series. Expressions may use these placeholders:
 * - $namespace: the instance's namespace, which is the instance ID;
 * - $instance: the instance ID;
 * - $rate: a rate window that covers at least four scrapes and one step, for example 1m;
 * - $step: the query step, for example 30s.
 */

/** How values are formatted. Each unit picks sensible prefixes, for example KiB to TiB for bytes. */
export type MetricUnit =
  /** Bytes, shown with binary prefixes (KiB, MiB, GiB) */
  | "bytes"
  /** Bytes per second, shown as KiB/s, MiB/s */
  | "bytesPerSecond"
  /** Operations or events per second, shown as ops/s with K and M prefixes */
  | "opsPerSecond"
  /** Seconds, shown as ms, s, min, h or d */
  | "seconds"
  /** Milliseconds, shown as µs, ms or s */
  | "milliseconds"
  /** Percent in the range 0 to 100 */
  | "percent"
  /** A ratio in the range 0 to 1, shown as a percentage */
  | "ratio"
  /** A plain count with K, M and B prefixes */
  | "count"
  /**
   * A Unix time in seconds. Tiles show the age, such as "12 min ago", and their thresholds apply
   * to the age in seconds. Charts should plot `time() - expr` with the "seconds" unit instead.
   */
  | "timestamp";

/** Threshold levels use the status palette: warning and critical. Healthy is the absence of a crossing. */
export type MetricThresholdLevel = "warning" | "critical";

/**
 * A threshold line on a chart, or a color change on a stat tile. Give either `value`, in the
 * metric's unit, or `ofLimit`, a fraction of the chart's or tile's `limit` series, such as 0.8
 * for 80 percent of max_connections.
 */
export type MetricThreshold = {
  level: MetricThresholdLevel;
  value?: number;
  ofLimit?: number;
  /** "above" (the default) crosses when the value is at or above the threshold; "below" when at or below */
  direction?: "above" | "below";
  /** Text next to the line and in the tile's status, for example "80% of max connections" */
  label: string;
};

/** Categorical palette slot, 1 to 8. Slot order is fixed; see consoleMetrics palette notes. */
export type MetricColorSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** One PromQL expression of a chart. A chart may have several, for example commits and rollbacks. */
export type MetricQuery = {
  /** Unique within its chart; the API addresses it as "<chart id>.<query id>" */
  id: string;
  expr: string;
  /**
   * Legend text. "{{label}}" is replaced with that label's value, for example "{{datname}}".
   * For a per-member query, "{{member}}" is the member's short name and role, such as "1 · Writer".
   */
  legend: string;
  /**
   * The label that names the member (pod) of each series. With it set, the series is one line per
   * member, the legend shows the member's role, and the color follows the member: the writer or
   * leader takes slot 1 and the other members follow in name order.
   */
  member?: string;
  /** Fixed color slot for this query's series, so a metric family keeps its color everywhere */
  color?: MetricColorSlot;
};

export type MetricChartKind =
  /** Rates and latencies over time */
  | "line"
  /** A stacked breakdown over time, such as storage by type */
  | "area"
  /** Per-member or per-label comparison of one value, reduced over the range */
  | "bar"
  /** One row per series (a histogram bucket or a label value) by time, colored with the sequential palette */
  | "heatmap";

export type MetricChart = {
  /** Unique within the dashboard */
  id: string;
  title: string;
  /** One sentence under the title that says what the chart shows */
  description?: string;
  kind: MetricChartKind;
  unit: MetricUnit;
  queries: MetricQuery[];
  /**
   * A reference series drawn as a labelled line, such as max_connections or the volume capacity.
   * Thresholds with `ofLimit` are fractions of its latest value.
   */
  limit?: { expr: string; label: string };
  thresholds?: MetricThreshold[];
  /** Adds a "Cluster total" line, the sum of the chart's series at each time. For line charts. */
  total?: boolean;
  /** Fixed y-axis bounds. The axis otherwise starts at 0 and ends at a round value above the data. */
  yMin?: number;
  yMax?: number;
  /** "half" (the default) takes one of two columns; "full" spans the section */
  width?: "half" | "full";
  /** Shows the chart only in these deployment modes, for example ["ha-standby", "ha-readable"] */
  modes?: string[];
  /** Why the chart can be empty while the instance runs, for example "Only HA deployments have standbys." */
  emptyMessage?: string;
  /** For "bar": how each series reduces to one bar. The default is "last". */
  reduce?: "last" | "max" | "min" | "avg";
  /**
   * For "heatmap": the label that names each row, and whether rows are cumulative Prometheus
   * histogram buckets ("le"), which the framework turns into per-bucket counts.
   */
  heatmap?: { rowLabel: string; histogram?: boolean };
};

/** A single current value at the start of a section, with its trend over the selected range */
export type MetricTile = {
  /** Unique within the dashboard */
  id: string;
  /** Sentence case, no trailing colon */
  label: string;
  unit: MetricUnit;
  /** Must return one series; extra series are summed. Required unless `param` or `snapshot` is set. */
  expr?: string;
  /**
   * Shows an instance result parameter as text instead of a metric, for example the deployment
   * mode, with display text per value
   */
  param?: { key: string; labels?: Record<string, string> };
  /** How the range reduces to the tile's value. The default is "last". */
  reduce?: "last" | "max" | "min" | "avg";
  /** A reference value shown as "of <limit>", and the base for thresholds with `ofLimit` */
  limit?: { expr: string; label: string };
  thresholds?: MetricThreshold[];
  /** Shows text instead of the number, for example { "1": "Up", "0": "Down" } */
  valueText?: Record<string, string>;
  /** Shows the value of this label instead of the number, for example "full" for the Postgres version */
  labelText?: string;
  /** Hides the sparkline and the change over the range, for values that do not trend */
  trend?: boolean;
  /** Text under the value, for example "across all members" */
  caption?: string;
  /**
   * Reads the tile's value from the instance's completed snapshots (Omnistrate backups) instead of
   * a PromQL expression, for plans whose backup Jobs are too short-lived to be scraped:
   * - "lastCompleted": the completion time of the latest completed snapshot. Use unit "timestamp";
   *   the tile shows its age, and thresholds apply to the age in seconds.
   * - "lastDuration": that snapshot's completion time minus its creation time. Use unit "seconds".
   * The tile has no trend line.
   */
  snapshot?: "lastCompleted" | "lastDuration";
  /** Shows the tile only in these deployment modes */
  modes?: string[];
};

export type MetricSection = {
  /** Unique within the dashboard */
  id: string;
  /** Plain title, for example "Throughput" */
  title: string;
  description?: string;
  /** Sections open on first load unless this is set */
  collapsed?: boolean;
  /** Shows the section only in these deployment modes */
  modes?: string[];
  tiles?: MetricTile[];
  charts?: MetricChart[];
};

/**
 * How the dashboard finds the instance's members and their roles. The framework runs
 * `roleExpr` over the selected range; each series is one member, named by `label`, and its
 * value maps to a role through `roleByValue`. A change of the member in the "writer" role marks
 * a failover on every chart, or a switchover when a switchover run started within two minutes.
 */
export type MetricMembers = {
  /** The label that names a member, usually "pod" */
  label: string;
  roleExpr?: string;
  /** Maps the role expression's value to a role key, for example { "0": "writer", "1": "standby" } */
  roleByValue?: Record<string, string>;
  /** Role for members when there is no role expression, for example "node" */
  defaultRole?: string;
  /** Display text per role key, for example { writer: "Writer", standby: "Standby" } */
  roleLabels: Record<string, string>;
  /**
   * Role keys in color order. The first role's members take the first color slots. The default
   * is the order of roleLabels.
   */
  roleOrder?: string[];
  /** In these deployment modes, members in the "standby" role are shown as this role, such as "reader" */
  standbyRoleInModes?: Record<string, string>;
};

export type ServiceDashboard = {
  /** The console service slug, the same as ConsoleServiceDefinition.slug */
  slug: string;
  /** The deployment mode result parameter, for example "deploymentMode", for `modes` filters */
  modeParam?: string;
  members?: MetricMembers;
  sections: MetricSection[];
};

/** Lifecycle event kinds that appear as markers on every chart */
export type MetricEventKind =
  | "create"
  | "modify"
  | "upgrade"
  | "stop"
  | "start"
  | "restart"
  | "failover"
  | "switchover"
  | "backup"
  | "restore";

export type MetricEvent = {
  /** Unix time in seconds */
  time: number;
  kind: MetricEventKind;
  /** Customer-facing text, for example "Instance stopped" */
  label: string;
};

/** One series of a range query result. Values are [unix seconds, value or null]. */
export type MetricSeries = { labels: Record<string, string>; values: [number, number | null][] };

export type MetricQueryResult = { series: MetricSeries[] } | { error: "query_failed" | "unknown_query" };

export type MetricMember = {
  name: string;
  /** Role at the end of the range */
  role: string;
  /** Times at which this member took the "writer" role during the range, in Unix seconds */
  becameWriterAt: number[];
};

/** Request body of POST /api/console-metrics */
export type ConsoleMetricsRequest = {
  instanceId: string;
  /** The dashboard slug */
  dashboard: string;
  /** "<chart id>.<query id>", "<chart id>.limit", "<tile id>" or "<tile id>.limit" */
  queries: string[];
  /** Unix seconds */
  start: number;
  end: number;
  /** Data points wanted across the range, normally the chart's width in pixels divided by 2 */
  points: number;
  /** Also resolves the members and their roles */
  members?: boolean;
};

export type ConsoleMetricsResponse = {
  /** The step the server used, in seconds */
  step: number;
  results: Record<string, MetricQueryResult>;
  members?: MetricMember[];
  /**
   * True when the instance has no metrics datasource the server can read, for example while the
   * platform has not created prom-<instance ID> yet. Every result is then empty.
   */
  unavailable?: boolean;
};

/** The latest completed snapshot of an instance, in Unix seconds, for tiles with `snapshot` */
export type MetricSnapshotSummary = { lastCompleted?: number; lastDuration?: number };

/** Response of GET /api/console-metrics-events */
export type ConsoleMetricEventsResponse = { events: MetricEvent[]; snapshots: MetricSnapshotSummary };

/** The cell Prometheus keeps 24 hours of samples, so older ranges are empty */
export const METRICS_RETENTION_SECONDS = 24 * 60 * 60;

/** The PodMonitor scrape interval in the cells */
export const METRICS_SCRAPE_SECONDS = 15;
