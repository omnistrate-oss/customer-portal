import { WorkflowRun } from "./workflowRuns";

/**
 * Databases, tables and query results of a ClickHouse instance as the ClickHouse plan's custom
 * workflows return them (omnistrate/nebius-poc#43). The createDatabase and dropDatabase workflows
 * return { database, engine, replicas } and { dropped }. Every workflow returns a JSON document in
 * its `result` output, and a result holds at most about 4 KB, so lists and query results can
 * carry `truncated: true`.
 */

export type ClickHouseDatabase = { name: string; engine?: string };

export type ClickHouseTable = {
  database: string;
  name: string;
  engine?: string;
  /** Null for engines that do not count rows, such as views */
  rows: number | null;
  bytesOnDisk: number | null;
  parts: number | null;
};

export type ClickHouseQueryColumn = { name: string; type?: string };

export type ClickHouseQueryResult =
  | {
      kind: "table";
      columns: ClickHouseQueryColumn[];
      rows: unknown[][];
      rowCount?: number;
      elapsedSeconds?: number;
      rowsRead?: number;
      truncated: boolean;
    }
  | { kind: "text"; text: string; truncated: boolean };

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
// ClickHouse returns 64-bit counters as strings in JSON output, so numeric strings count too
const count = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^\d+(\.\d+)?$/.test(value)) return Number(value);
  return null;
};

const objects = (value: unknown) => (Array.isArray(value) ? value : []).filter(isObject);

export const getListedDatabases = (run: WorkflowRun | undefined): ClickHouseDatabase[] =>
  objects(run?.result?.databases)
    .map((raw) => ({ name: text(raw.name) || "", engine: text(raw.engine) }))
    .filter((database) => !!database.name);

export const getListedTables = (run: WorkflowRun | undefined): ClickHouseTable[] =>
  objects(run?.result?.tables)
    .map((raw) => ({
      database: text(raw.database) || "",
      name: text(raw.name) || "",
      engine: text(raw.engine),
      rows: count(raw.rows),
      bytesOnDisk: count(raw.bytesOnDisk),
      parts: count(raw.parts),
    }))
    .filter((table) => !!table.database && !!table.name);

export const isTruncated = (run: WorkflowRun | undefined) => run?.result?.truncated === true;

/** Database names that the createDatabase and dropDatabase workflows reject */
export const RESERVED_DATABASE_NAMES = ["default", "system", "information_schema", "INFORMATION_SCHEMA"];

/** Reads the result of a successful createDatabase run, which names the database and its engine */
export const getCreatedDatabase = (run: WorkflowRun): ClickHouseDatabase | undefined => {
  const name = text(run.result?.database);
  return name ? { name, engine: text(run.result?.engine) } : undefined;
};

/** Reads the name of the database that a successful dropDatabase run dropped */
export const getDroppedDatabase = (run: WorkflowRun) => text(run.result?.dropped) || undefined;

/** Reads the result of a successful runQuery run; undefined when the result has neither shape */
export const getQueryResult = (run: WorkflowRun | undefined): ClickHouseQueryResult | undefined => {
  const result = run?.result;
  if (!result) return undefined;
  const truncated = result.truncated === true;
  if (typeof result.text === "string") return { kind: "text", text: result.text, truncated };
  if (!Array.isArray(result.columns) || !Array.isArray(result.rows)) return undefined;
  return {
    kind: "table",
    columns: objects(result.columns).map((column) => ({ name: text(column.name) || "", type: text(column.type) })),
    rows: result.rows.map((row) => (Array.isArray(row) ? row : [row])),
    rowCount: count(result.rowCount) ?? undefined,
    elapsedSeconds: count(result.elapsedSeconds) ?? undefined,
    rowsRead: count(result.rowsRead) ?? undefined,
    truncated,
  };
};

/** Renders a cell of a query result. ClickHouse NULL arrives as JSON null. */
export const formatCell = (value: unknown) => {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

/** Renders a byte count with binary units, for example "1.5 MiB" */
export const formatBytes = (bytes: number | null) => {
  if (bytes === null) return "-";
  const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${value} B` : `${value.toFixed(value < 10 ? 2 : 1)} ${units[unit]}`;
};

export const formatCount = (value: number | null) => (value === null ? "-" : value.toLocaleString());

/** Encodes text as base64 with the standard alphabet, from its UTF-8 bytes */
export const encodeBase64Utf8 = (value: string) => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  // Converts in chunks, because one call with every byte as an argument can exceed the stack
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
};
