import { WorkflowRun } from "./workflowRuns";

/**
 * Keyspaces and repairs of a Cassandra instance as the Cassandra plan's custom workflows return
 * them (omnistrate/nebius-poc#35). Every workflow returns a JSON document in its `result` output.
 * A list result can carry `truncated: true`, because a result holds at most 4096 bytes. The
 * repair fields come from Reaper's REST API, so each of them is optional.
 */

export type CassandraKeyspace = {
  name: string;
  /** True for system, system_* and reaper_db */
  system: boolean;
  strategy?: string;
  /** Replicas in dc1, or null for LocalStrategy keyspaces */
  replicationFactor: number | null;
  durableWrites?: boolean;
};

export type CassandraRepairSchedule = {
  keyspace?: string;
  state?: string;
  intervalDays?: number;
  nextRun?: string;
  repairType?: string;
  intensity?: number;
};

export type CassandraRepairRun = {
  keyspace?: string;
  state?: string;
  startTime?: string;
  endTime?: string;
  segmentsRepaired?: number;
  totalSegments?: number;
  cause?: string;
};

export type CassandraRepairs =
  | { enabled: false; reason?: string }
  | {
      enabled: true;
      schedules: CassandraRepairSchedule[];
      lastRun: CassandraRepairRun | null;
      running: CassandraRepairRun[];
      truncated: boolean;
    };

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);

/** System keyspaces as the plan names them; the result's `system` flag takes precedence */
export const isSystemKeyspaceName = (name: string) => /^(system|system_.*|reaper_db)$/.test(name);

const parseKeyspace = (raw: JsonObject, nameKey: "name" | "keyspace"): CassandraKeyspace | undefined => {
  const name = text(raw[nameKey]);
  if (!name) return undefined;
  return {
    name,
    system: flag(raw.system) ?? isSystemKeyspaceName(name),
    strategy: text(raw.strategy),
    replicationFactor: count(raw.replicationFactor) ?? null,
    durableWrites: flag(raw.durableWrites),
  };
};

export const getListedKeyspaces = (run: WorkflowRun | undefined): CassandraKeyspace[] => {
  const items = run?.result?.keyspaces;
  return (Array.isArray(items) ? items : [])
    .filter(isObject)
    .map((raw) => parseKeyspace(raw, "name"))
    .filter((keyspace): keyspace is CassandraKeyspace => !!keyspace);
};

/** The keyspace that a createKeyspace run created. New keyspaces always have durable writes. */
export const getCreatedKeyspace = (run: WorkflowRun): CassandraKeyspace | undefined => {
  const keyspace = run.result ? parseKeyspace(run.result, "keyspace") : undefined;
  return keyspace ? { ...keyspace, system: false, durableWrites: keyspace.durableWrites ?? true } : undefined;
};

/** The consistency advice that a createKeyspace run returned */
export const getCreatedConsistency = (run: WorkflowRun) => text(run.result?.consistency);

const parseRepairRun = (raw: JsonObject): CassandraRepairRun => ({
  keyspace: text(raw.keyspace),
  state: text(raw.state),
  startTime: text(raw.startTime),
  endTime: text(raw.endTime),
  segmentsRepaired: count(raw.segmentsRepaired),
  totalSegments: count(raw.totalSegments),
  cause: text(raw.cause),
});

/** The repair state from a describeRepairs run, or undefined when the run has no result */
export const getRepairs = (run: WorkflowRun | undefined): CassandraRepairs | undefined => {
  const result = run?.result;
  if (!result) return undefined;
  if (result.enabled === false) return { enabled: false, reason: text(result.reason) };
  const schedules = (Array.isArray(result.schedules) ? result.schedules : []).filter(isObject).map((raw) => ({
    keyspace: text(raw.keyspace),
    state: text(raw.state),
    intervalDays: count(raw.intervalDays),
    nextRun: text(raw.nextRun),
    repairType: text(raw.repairType),
    intensity: count(raw.intensity),
  }));
  const running = (Array.isArray(result.running) ? result.running : []).filter(isObject).map(parseRepairRun);
  return {
    enabled: true,
    schedules,
    lastRun: isObject(result.lastRun) ? parseRepairRun(result.lastRun) : null,
    running,
    truncated: result.truncated === true,
  };
};

/** Renders repair progress, for example "12 of 16 segments" */
export const formatSegments = (run: CassandraRepairRun) =>
  run.segmentsRepaired !== undefined && run.totalSegments !== undefined
    ? `${run.segmentsRepaired} of ${run.totalSegments} segments`
    : run.segmentsRepaired !== undefined
      ? `${run.segmentsRepaired} segments`
      : "-";

/** Renders a Reaper state such as ACTIVE or DONE as "Active" or "Done" */
export const formatState = (state?: string) =>
  state ? state.charAt(0).toUpperCase() + state.slice(1).toLowerCase().replace(/_/g, " ") : "-";
