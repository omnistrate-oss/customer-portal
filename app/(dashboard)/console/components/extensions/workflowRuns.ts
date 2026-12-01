import { useQuery } from "@tanstack/react-query";

import { getConsoleWorkflowRuns } from "src/api/consoleWorkflowRuns";
import type { ConsoleWorkflowRunResponse } from "src/constants/consoleWorkflows";
import { ResourceInstance } from "src/types/resourceInstance";
import { InputParameter } from "src/types/serviceOffering";

/**
 * Custom workflow runs as the console shows them. Runs and their outputs come from the
 * portal's /api/console-workflow-runs route, which reads the provider fleet API after an
 * ownership check. Workflow outputs are { phase, result }, where result is a JSON string.
 */
export type WorkflowRunStatus = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED";

export type VectorIndexRow = {
  schema: string;
  table: string;
  column: string;
  type: string;
  indexName: string | null;
  indexMethod: string | null;
  indexSize: string | null;
};

export type CreatedVectorIndex = {
  indexName: string;
  schema?: string;
  table?: string;
  column?: string;
  method?: string;
  distance?: string;
  indexSize?: string;
  durationMs?: number;
};

export type WorkflowRun = {
  executionId: string;
  verb: string;
  status: WorkflowRunStatus;
  startedAt?: string;
  finishedAt?: string;
  rows?: VectorIndexRow[];
  createdIndex?: CreatedVectorIndex;
  error?: string;
  /** The parsed result JSON of a successful run, for consumers with their own result shape */
  result?: Record<string, unknown>;
};

export type WorkflowOperation = {
  id?: string;
  verb: string;
  name: string;
  description?: string;
  source: string;
  apiParameters?: InputParameter[];
};

export const getWorkflowOperation = (instance: ResourceInstance | undefined, verb?: string) =>
  verb
    ? ((instance?.supportedOperations as WorkflowOperation[] | undefined) || []).find(
        (operation) => operation.source === "CUSTOM_WORKFLOW" && operation.verb.toUpperCase() === verb.toUpperCase()
      )
    : undefined;

const FAILED_STATUSES = ["FAILED", "FAILURE", "ERROR", "CANCELLED", "CANCELED", "TIMEOUT", "TIMED_OUT", "ABORTED"];
const PENDING_STATUSES = ["PENDING", "QUEUED", "SCHEDULED", "CREATED"];

const parseResult = (outputs: ConsoleWorkflowRunResponse["outputs"]): Record<string, unknown> | undefined => {
  if (!outputs?.result) return undefined;
  try {
    const parsed: unknown = JSON.parse(outputs.result);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
};

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

/** Turns a run from the portal route into the console's shape, reading the JSON result. */
export const toWorkflowRun = (run: ConsoleWorkflowRunResponse): WorkflowRun => {
  const status = run.status.toUpperCase();
  const result = parseResult(run.outputs);
  const base = {
    executionId: run.executionId,
    verb: run.verb,
    startedAt: run.startTime,
    finishedAt: run.endTime,
  };

  if (PENDING_STATUSES.includes(status)) return { ...base, status: "PENDING" };
  if (FAILED_STATUSES.includes(status)) {
    return { ...base, status: "FAILED", error: text(result?.error) || "The workflow failed." };
  }
  if (status !== "SUCCESS" && status !== "SUCCEEDED" && status !== "COMPLETED") return { ...base, status: "RUNNING" };

  // The SQL can fail inside a run that the platform reports as successful
  if (text(result?.error)) return { ...base, status: "FAILED", error: text(result?.error) };
  if (!Array.isArray(result?.rows) && !text(result?.index)) return { ...base, status: "SUCCEEDED", result };

  if (Array.isArray(result?.rows)) {
    // Other workflows, such as the ClickHouse runQuery, return rows of their own shape in `result`
    const rows = (result.rows as unknown[])
      .map((row) => (row && typeof row === "object" ? (row as Record<string, unknown>) : {}))
      .map((row) => ({
        schema: text(row.schema) || "",
        table: text(row.table) || "",
        column: text(row.column) || "",
        type: text(row.type) || "",
        indexName: text(row.index) || null,
        indexMethod: text(row.method) || null,
        indexSize: text(row.index_size) || null,
      }));
    return { ...base, status: "SUCCEEDED", rows, result };
  }

  if (text(result?.index)) {
    return {
      ...base,
      status: "SUCCEEDED",
      result,
      createdIndex: {
        indexName: text(result?.index) as string,
        schema: text(result?.schema),
        table: text(result?.table),
        column: text(result?.column),
        method: text(result?.method),
        distance: text(result?.distance),
        indexSize: text(result?.index_size),
        durationMs: typeof result?.duration_ms === "number" ? result.duration_ms : undefined,
      },
    };
  }

  return { ...base, status: "SUCCEEDED", result };
};

export const isRunActive = (run: WorkflowRun) => run.status === "PENDING" || run.status === "RUNNING";

const POLL_INTERVAL_MS = 4000;

/**
 * Loads the console's workflow runs for an instance, newest first. It polls while a run is
 * active, or while `awaitingExecutionId` names a run that has not appeared yet.
 */
export const useWorkflowRuns = (instanceId: string | undefined, enabled: boolean, awaitingExecutionId?: string) =>
  useQuery({
    queryKey: ["console-workflow-runs", instanceId],
    queryFn: async () => (await getConsoleWorkflowRuns(instanceId as string)).map(toWorkflowRun),
    enabled: enabled && !!instanceId,
    refetchInterval: (query) => {
      const runs = query.state.data || [];
      const waiting = !!awaitingExecutionId && !runs.some((run) => run.executionId === awaitingExecutionId);
      return waiting || runs.some(isRunActive) ? POLL_INTERVAL_MS : false;
    },
  });
