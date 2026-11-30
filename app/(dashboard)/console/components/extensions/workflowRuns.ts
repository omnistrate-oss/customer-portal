import { ResourceInstance } from "src/types/resourceInstance";
import { InputParameter } from "src/types/serviceOffering";

/**
 * Custom workflow runs as the console reads them.
 *
 * PROVISIONAL: the live workflows and their output format are still being verified. Until
 * then the console reads runs from a `workflowExecutions` array on the described instance,
 * which the local mock provides. When the live contract is known, change only this file.
 */
export type WorkflowRunStatus = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED";

export type VectorIndexRow = {
  schema: string;
  table: string;
  column: string;
  dimensions: number;
  indexName: string | null;
  indexMethod: string | null;
  indexSize: string | null;
};

export type WorkflowRun = {
  workflowExecutionId: string;
  workflowId: string;
  verb: string;
  status: WorkflowRunStatus;
  requestParams: Record<string, unknown>;
  startedAt: string;
  finishedAt?: string;
  output?: { rows?: VectorIndexRow[]; indexName?: string; buildTime?: string; error?: string };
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

export const getWorkflowRuns = (instance: ResourceInstance | undefined, workflowIds: string[]): WorkflowRun[] => {
  const runs = ((instance as { workflowExecutions?: WorkflowRun[] } | undefined)?.workflowExecutions || []).filter(
    (run) => workflowIds.includes(run.workflowId)
  );
  return [...runs].sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
};

export const isRunActive = (run: WorkflowRun) => run.status === "PENDING" || run.status === "RUNNING";

/** Whether the backend reports runs on the instance. The live API does not do this yet. */
export const supportsRunTracking = (instance: ResourceInstance | undefined) =>
  Array.isArray((instance as { workflowExecutions?: unknown } | undefined)?.workflowExecutions);
