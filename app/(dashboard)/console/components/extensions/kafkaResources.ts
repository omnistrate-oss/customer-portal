import { WorkflowRun } from "./workflowRuns";

/**
 * Topics and users of a Kafka instance as the Kafka plan's custom workflows return them
 * (omnistrate/nebius-poc#27). Every workflow returns a JSON document in its `result` output.
 * A list result can carry `truncated: true`, because a result holds at most 4096 bytes.
 */

export type KafkaTopic = {
  name: string;
  partitions?: number;
  replicationFactor?: number;
  /** Milliseconds, -1 for no limit, or null when the topic uses the broker default */
  retentionMs: number | null;
  remoteStorage?: boolean;
  ready?: boolean;
};

export type KafkaAcl = { resource: string; name: string; patternType: string; operations: string[] };

export type KafkaUser = {
  name: string;
  admin: boolean;
  authentication?: string;
  acls: KafkaAcl[];
  ready?: boolean;
};

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);

const parseTopic = (raw: JsonObject, nameKey: "name" | "topic"): KafkaTopic | undefined => {
  const name = text(raw[nameKey]);
  if (!name) return undefined;
  return {
    name,
    partitions: count(raw.partitions),
    replicationFactor: count(raw.replicationFactor),
    retentionMs: count(raw.retentionMs) ?? null,
    remoteStorage: flag(raw.remoteStorage),
    ready: flag(raw.ready),
  };
};

const parseAcls = (value: unknown): KafkaAcl[] =>
  (Array.isArray(value) ? value : []).filter(isObject).map((acl) => ({
    resource: text(acl.resource) || "",
    name: text(acl.name) || "",
    patternType: text(acl.patternType) || "literal",
    operations: (Array.isArray(acl.operations) ? acl.operations : []).filter(
      (operation): operation is string => typeof operation === "string"
    ),
  }));

const parseUser = (raw: JsonObject, nameKey: "name" | "user"): KafkaUser | undefined => {
  const name = text(raw[nameKey]);
  if (!name) return undefined;
  return {
    name,
    admin: flag(raw.admin) ?? name === "admin",
    authentication: text(raw.authentication),
    acls: parseAcls(raw.acls),
    ready: flag(raw.ready),
  };
};

const listItems = <T>(run: WorkflowRun | undefined, key: string, parse: (raw: JsonObject) => T | undefined): T[] => {
  const items = run?.result?.[key];
  return (Array.isArray(items) ? items : [])
    .filter(isObject)
    .map(parse)
    .filter((item): item is T => !!item);
};

export const getListedTopics = (run: WorkflowRun | undefined) =>
  listItems(run, "topics", (raw) => parseTopic(raw, "name"));

export const getListedUsers = (run: WorkflowRun | undefined) =>
  listItems(run, "users", (raw) => parseUser(raw, "name"));

export const getCreatedTopic = (run: WorkflowRun) => (run.result ? parseTopic(run.result, "topic") : undefined);

export const getCreatedUser = (run: WorkflowRun) => (run.result ? parseUser(run.result, "user") : undefined);

export const getDeletedName = (run: WorkflowRun) => text(run.result?.deleted);

export const isTruncated = (run: WorkflowRun | undefined) => run?.result?.truncated === true;

const timeOf = (isoDate?: string) => (isoDate ? new Date(isoDate).getTime() : Number.NaN);

/** Runs sorted from the newest start to the oldest */
export const newestFirst = (runs: WorkflowRun[]) =>
  [...runs].sort((a, b) => (timeOf(b.startedAt) || 0) - (timeOf(a.startedAt) || 0));

export type KafkaChange<T> = { run: WorkflowRun; created?: T; deleted?: string };

/**
 * The items of the latest list run with the create and delete runs that finished after the
 * list run started applied on top, so that a change shows without another list run. Applying a
 * change that the list already reflects leaves the items unchanged.
 */
export const mergeChanges = <T extends { name: string }>(
  listRun: WorkflowRun | undefined,
  listed: T[],
  changes: KafkaChange<T>[]
): T[] => {
  const since = timeOf(listRun?.startedAt);
  if (!listRun || Number.isNaN(since)) return listed;
  let items = [...listed];
  changes
    .filter(({ run }) => run.status === "SUCCEEDED" && timeOf(run.finishedAt || run.startedAt) >= since)
    .sort((a, b) => timeOf(a.run.finishedAt || a.run.startedAt) - timeOf(b.run.finishedAt || b.run.startedAt))
    .forEach(({ created, deleted }) => {
      if (created) items = [...items.filter((item) => item.name !== created.name), created];
      if (deleted) items = items.filter((item) => item.name !== deleted);
    });
  return items.sort((a, b) => a.name.localeCompare(b.name));
};

/** Renders a topic retention, for example "7 days", "12 hours" or "Unlimited" */
export const formatRetention = (retentionMs: number | null, brokerDefaultHours?: number) => {
  if (retentionMs === null) {
    return brokerDefaultHours ? `Default (${formatRetention(brokerDefaultHours * 3600000)})` : "Default";
  }
  if (retentionMs < 0) return "Unlimited";
  const hours = retentionMs / 3600000;
  if (hours >= 24 && Number.isInteger(hours / 24)) return `${hours / 24} ${hours / 24 === 1 ? "day" : "days"}`;
  if (Number.isInteger(hours)) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  return `${Math.round(retentionMs / 60000)} min`;
};

const ACCESS_BY_OPERATIONS: Record<string, string> = {
  "Describe,Read,Write": "Read and write",
  "Describe,Read": "Read",
  "Describe,Write": "Write",
};

/** Summarizes the topic ACLs of a user, for example "Read and write on topics starting with orders." */
export const describeTopicAccess = (user: KafkaUser) => {
  if (user.admin) return "Super user with access to every topic";
  const topicAcls = user.acls.filter((acl) => acl.resource === "topic");
  if (!topicAcls.length) return "No topic access";
  return topicAcls
    .map((acl) => {
      const operations = [...acl.operations].sort().join(",");
      const access = ACCESS_BY_OPERATIONS[operations] || acl.operations.join(", ");
      const target =
        acl.name === "*"
          ? "all topics"
          : acl.patternType === "prefix"
            ? `topics starting with ${acl.name}`
            : `topic ${acl.name}`;
      return `${access} on ${target}`;
    })
    .join("; ");
};
