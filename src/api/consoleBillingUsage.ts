import type { ConsoleBillingUsageResponse } from "src/types/consoleBillingUsage";

import { refreshAuth } from "./refreshAuth";

/**
 * Reads the current month's usage, the daily usage in the range and the plan prices of every
 * subscription from the portal's /api/console-billing-usage route. It refreshes an expired
 * session once and retries, like the shared client.
 */
export async function getConsoleBillingUsage(range: {
  startDate: string;
  endDate: string;
}): Promise<ConsoleBillingUsageResponse> {
  const query = new URLSearchParams(range).toString();
  const url = `/api/console-billing-usage?${query}`;
  let response = await fetch(url, { headers: { Accept: "application/json" } });
  if (response.status === 401 && (await refreshAuth())) {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  }
  if (!response.ok) {
    throw Object.assign(new Error("Unable to load usage"), { status: response.status });
  }
  return (await response.json()) as ConsoleBillingUsageResponse;
}
