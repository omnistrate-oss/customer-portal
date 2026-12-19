import type { NextApiRequest, NextApiResponse } from "next";
import createFetchClient from "openapi-fetch";

import { baseDomain } from "src/api/client";
import type { ConsoleMetricEventsResponse, MetricEvent } from "src/constants/consoleMetrics/types";
import { CONSOLE_WORKFLOW_VERBS } from "src/constants/consoleWorkflows";
import {
  GRAFANA_TIMEOUT_MS,
  listLifecycleEvents,
  type MetricsTarget,
  resolveMetricsTarget,
  toUnixSeconds,
} from "src/server/api/consoleMetrics";
import { isHiddenConsoleSubscription } from "src/server/api/consoleVisibility";
import { getEnvironmentType } from "src/server/utils/getEnvironmentType";
import { validateUserToken } from "src/server/utils/validateUserToken";
import type { paths } from "src/types/schema";

const { getProviderToken } = require("../../src/server/providerToken");
const ProviderAuthError = require("../../src/server/utils/ProviderAuthError");
const withProviderTokenExpirationHanding = require("../../src/server/utils/withProviderTokenExpirationHandling");

const customerClient = createFetchClient<paths>({ baseUrl: baseDomain });

const ID_PATTERN = /^[\w-]+$/;
const MAX_RANGE_SECONDS = 8 * 24 * 60 * 60;
const DEFAULT_ERROR = { message: "Something went wrong. Please retry" };

type FleetExecution = { verb?: string; startTime?: string };

/**
 * Reads the instance's switchover runs from the fleet API. Run history is only available there,
 * so after the customer check it uses the provider's credentials, like /api/console-workflow-runs.
 */
async function fetchSwitchoverEvents(target: MetricsTarget, authToken: string): Promise<MetricEvent[]> {
  if (!target.subscriptionId) return [];
  const headers = { Authorization: `Bearer ${authToken}` };
  const subscription = await customerClient.GET("/2022-09-01-00/subscription/{id}", {
    params: { path: { id: target.subscriptionId } },
    headers,
  });
  if (!subscription.response.ok || !subscription.data) return [];
  const { serviceId, productTierId } = subscription.data;
  const service = await customerClient.GET("/2022-09-01-00/service-offering/{serviceId}", {
    params: { path: { serviceId }, query: { environmentType: getEnvironmentType() } },
    headers,
  });
  const environmentId = service.data?.offerings?.find(
    (item) => item.productTierID === productTierId
  )?.serviceEnvironmentID;
  if (!service.response.ok || !environmentId) return [];

  const url = `${baseDomain}/2022-09-01-00/fleet/service/${encodeURIComponent(serviceId)}/environment/${encodeURIComponent(environmentId)}/resource-instance/${encodeURIComponent(target.instanceId)}/workflow-executions`;
  const response = await fetch(url, {
    headers: { Accept: "application/json", Authorization: `Bearer ${getProviderToken()}` },
    signal: AbortSignal.timeout(GRAFANA_TIMEOUT_MS),
  });
  if (response.status === 401) throw new ProviderAuthError();
  if (!response.ok) return [];
  const body = (await response.json()) as { executions?: FleetExecution[] };
  return (body.executions || []).flatMap((execution) => {
    if ((execution.verb || "").toUpperCase() !== CONSOLE_WORKFLOW_VERBS.switchover) return [];
    const time = toUnixSeconds(execution.startTime);
    return time === undefined ? [] : [{ time, kind: "switchover" as const, label: "Switchover" }];
  });
}

const getSwitchoverEvents = withProviderTokenExpirationHanding(fetchSwitchoverEvents) as typeof fetchSwitchoverEvents;

/**
 * GET /api/console-metrics-events?instanceId=...&start=...&end=...
 *
 * Lists an instance's lifecycle events for the markers on its metrics charts
 * (omnistrate/nebius-poc#72): modify, version updates, stop, start, restore, switchover and
 * backups, and the latest completed snapshot for backup tiles. start and end are Unix seconds.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ConsoleMetricEventsResponse | { message: string }>
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const authentication = await validateUserToken(req);
  if (!authentication.ok) {
    return res.status(authentication.status).json({ message: authentication.message });
  }

  const { instanceId } = req.query;
  const start = Number(req.query.start);
  const end = Number(req.query.end);
  if (typeof instanceId !== "string" || !ID_PATTERN.test(instanceId)) {
    return res.status(400).json({ message: "A valid instanceId is required" });
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > MAX_RANGE_SECONDS) {
    return res.status(400).json({ message: "A valid range is required" });
  }

  try {
    const target = await resolveMetricsTarget(instanceId, authentication.authToken);
    if (!target || (await isHiddenConsoleSubscription(target.subscriptionId, authentication.authToken))) {
      return res.status(404).json({ message: "Instance not found" });
    }
    const result = await listLifecycleEvents(target, authentication.authToken, start, end, getSwitchoverEvents);
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json(result);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    console.error("Failed to get console metric events", {
      name: error instanceof Error ? error.name : undefined,
      status,
    });
    return res.status(status === 403 ? 403 : 500).json(DEFAULT_ERROR);
  }
}
