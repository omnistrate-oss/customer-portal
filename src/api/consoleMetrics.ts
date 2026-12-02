import type {
  ConsoleMetricEventsResponse,
  ConsoleMetricsRequest,
  ConsoleMetricsResponse,
} from "src/constants/consoleMetrics/types";

import { refreshAuth } from "./refreshAuth";

const send = async (url: string, init: Parameters<typeof fetch>[1]): Promise<Response> => {
  let response = await fetch(url, init);
  if (response.status === 401 && (await refreshAuth())) {
    response = await fetch(url, init);
  }
  return response;
};

/**
 * Runs console metrics dashboard queries through the portal's /api/console-metrics route
 * (omnistrate/nebius-poc#72). It refreshes an expired session once and retries.
 */
export async function getConsoleMetrics(
  request: ConsoleMetricsRequest,
  signal?: AbortSignal
): Promise<ConsoleMetricsResponse> {
  const response = await send("/api/console-metrics", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) {
    throw Object.assign(new Error("Unable to load metrics"), { status: response.status });
  }
  return (await response.json()) as ConsoleMetricsResponse;
}

/** Reads an instance's lifecycle events between start and end, in Unix seconds, and its latest completed snapshot */
export async function getConsoleMetricEvents(
  instanceId: string,
  start: number,
  end: number,
  signal?: AbortSignal
): Promise<ConsoleMetricEventsResponse> {
  const query = new URLSearchParams({ instanceId, start: String(start), end: String(end) });
  const response = await send(`/api/console-metrics-events?${query.toString()}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw Object.assign(new Error("Unable to load events"), { status: response.status });
  }
  const body = (await response.json()) as Partial<ConsoleMetricEventsResponse>;
  return { events: body.events || [], snapshots: body.snapshots || {} };
}
