import { createHash } from "crypto";
import createFetchClient from "openapi-fetch";

import { baseDomain } from "src/api/client";
import {
  buildConsoleVisibility,
  type ConsoleVisibility,
  emptyConsoleVisibility,
} from "src/server/utils/consoleServiceFilter";
import { errorSummary } from "src/server/utils/errorSummary";
import { isConsoleLayout } from "src/server/utils/getConsoleLayout";
import { getEnvironmentType } from "src/server/utils/getEnvironmentType";
import type { paths } from "src/types/schema";

const customerClient = createFetchClient<paths>({ baseUrl: baseDomain });

const CACHE_MS = 60 * 1000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { value: ConsoleVisibility; expires: number }>();

/**
 * The hidden services of the signed-in user, from the user's own offerings and subscriptions,
 * cached for a minute per token. When the backend cannot be read, the visibility is empty and
 * records are still filtered by their service name.
 */
export async function getConsoleVisibility(authorization: string): Promise<ConsoleVisibility> {
  const key = createHash("sha256").update(authorization).digest("hex");
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;

  const headers = { Authorization: authorization };
  const query = { environmentType: getEnvironmentType() };
  try {
    const [offerings, subscriptions] = await Promise.all([
      customerClient.GET("/2022-09-01-00/service-offering", { params: { query }, headers }),
      customerClient.GET("/2022-09-01-00/subscription", { params: { query }, headers }),
    ]);
    if (!offerings.response.ok || !subscriptions.response.ok) return emptyConsoleVisibility();
    const value = buildConsoleVisibility(
      (offerings.data?.services || []) as Parameters<typeof buildConsoleVisibility>[0],
      (subscriptions.data?.subscriptions || []) as Parameters<typeof buildConsoleVisibility>[1]
    );
    if (cache.size >= MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, { value, expires: Date.now() + CACHE_MS });
    return value;
  } catch (error) {
    console.error("Failed to read the console visibility", errorSummary(error));
    return emptyConsoleVisibility();
  }
}

/** Whether the console layout hides the service of this subscription */
export async function isHiddenConsoleSubscription(subscriptionId: string | undefined, authToken: string) {
  if (!isConsoleLayout() || !subscriptionId) return false;
  const visibility = await getConsoleVisibility(`Bearer ${authToken}`);
  return visibility.hiddenSubscriptionIds.has(subscriptionId);
}
