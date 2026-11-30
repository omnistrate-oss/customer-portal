import type { ConsoleSnapshot } from "src/constants/consoleSnapshots";

import { refreshAuth } from "./refreshAuth";

/**
 * Reads an instance's snapshots from the portal's /api/console-snapshots route, which strips
 * the secret fields. It refreshes an expired session once and retries, like the shared client.
 */
export async function getConsoleSnapshots(instanceId: string): Promise<ConsoleSnapshot[]> {
  const url = `/api/console-snapshots?instanceId=${encodeURIComponent(instanceId)}`;
  let response = await fetch(url, { headers: { Accept: "application/json" } });
  if (response.status === 401 && (await refreshAuth())) {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  }
  if (!response.ok) {
    throw Object.assign(new Error("Unable to load snapshots"), { status: response.status });
  }
  const body = (await response.json()) as { snapshots?: ConsoleSnapshot[] };
  return body.snapshots || [];
}
