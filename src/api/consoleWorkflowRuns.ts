import type { ConsoleWorkflowRunResponse } from "src/constants/consoleWorkflows";

import { refreshAuth } from "./refreshAuth";

/**
 * Reads the console's custom workflow runs for an instance from the portal's own
 * /api/console-workflow-runs route. $api cannot call portal routes, so this uses fetch and,
 * like the shared client, refreshes an expired session once and retries.
 */
export async function getConsoleWorkflowRuns(instanceId: string): Promise<ConsoleWorkflowRunResponse[]> {
  const url = `/api/console-workflow-runs?instanceId=${encodeURIComponent(instanceId)}`;
  let response = await fetch(url, { headers: { Accept: "application/json" } });
  if (response.status === 401 && (await refreshAuth())) {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  }
  if (!response.ok) {
    throw Object.assign(new Error("Unable to load workflow runs"), { status: response.status });
  }
  const body = (await response.json()) as { runs?: ConsoleWorkflowRunResponse[] };
  return body.runs || [];
}
