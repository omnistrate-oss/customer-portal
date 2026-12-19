import { WorkflowRun } from "./workflowRuns";

/**
 * Helpers for the JSON documents that custom workflows return in their `result` output. A list
 * result can carry `truncated: true`, because a result holds at most 4000 bytes.
 */

export type JsonObject = Record<string, unknown>;

export const isObject = (value: unknown): value is JsonObject =>
  !!value && typeof value === "object" && !Array.isArray(value);
export const textOf = (value: unknown) => (typeof value === "string" && value ? value : undefined);
export const numberOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
export const flagOf = (value: unknown) => (typeof value === "boolean" ? value : undefined);

/** The items of a list in a run's result, parsed one by one; items that do not parse are left out */
export const listItems = <T>(
  run: WorkflowRun | undefined,
  key: string,
  parse: (raw: JsonObject) => T | undefined
): T[] => {
  const items = run?.result?.[key];
  return (Array.isArray(items) ? items : [])
    .filter(isObject)
    .map(parse)
    .filter((item): item is T => !!item);
};

export const isTruncated = (run: WorkflowRun | undefined) => run?.result?.truncated === true;

const timeOf = (isoDate?: string) => (isoDate ? new Date(isoDate).getTime() : Number.NaN);

/** Runs sorted from the newest start to the oldest */
export const newestFirst = (runs: WorkflowRun[]) =>
  [...runs].sort((a, b) => (timeOf(b.startedAt) || 0) - (timeOf(a.startedAt) || 0));

export type ListChange<T> = { run: WorkflowRun; created?: T; deleted?: string };

/**
 * The items of the latest list run with the create and delete runs that finished after the
 * list run started applied on top, so that a change shows without another list run. Applying a
 * change that the list already reflects leaves the items unchanged.
 */
export const mergeChanges = <T extends { name: string }>(
  listRun: WorkflowRun | undefined,
  listed: T[],
  changes: ListChange<T>[]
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
