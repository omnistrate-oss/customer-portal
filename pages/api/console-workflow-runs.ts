import type { NextApiRequest, NextApiResponse } from "next";
import createFetchClient from "openapi-fetch";

import { baseDomain } from "src/api/client";
import { isConsoleServiceName } from "src/constants/consoleServiceMatch";
import { CONSOLE_WORKFLOW_VERB_LIST, type ConsoleWorkflowRunResponse } from "src/constants/consoleWorkflows";
import { isConsoleLayout } from "src/server/utils/getConsoleLayout";
import { getEnvironmentType } from "src/server/utils/getEnvironmentType";
import { validateUserToken } from "src/server/utils/validateUserToken";
import type { paths } from "src/types/schema";

const { getProviderToken } = require("../../src/server/providerToken");
const ProviderAuthError = require("../../src/server/utils/ProviderAuthError");
const withProviderTokenExpirationHanding = require("../../src/server/utils/withProviderTokenExpirationHandling");

const customerClient = createFetchClient<paths>({ baseUrl: baseDomain });

// IDs go into backend URL paths, so only word characters and hyphens pass
const ID_PATTERN = /^[\w-]+$/;
const FLEET_TIMEOUT_MS = 10000;

const NOT_FOUND = { message: "Instance not found" };
const DEFAULT_ERROR = { message: "Something went wrong. Please retry" };

type FleetExecution = {
  executionId?: string;
  workflowId?: string;
  instanceId?: string;
  verb?: string;
  status?: string;
  outputs?: { phase?: string; result?: string } | null;
  startTime?: string;
  endTime?: string;
};

type InstanceScope = { serviceId: string; environmentId: string; verbs: string[] };

/**
 * Confirms with the customer's own token that the customer can see the instance, and returns
 * the service and environment of its plan and the console verbs the instance offers. Returns
 * null when the instance is not visible to the customer.
 */
async function resolveInstanceScope(instanceId: string, authToken: string): Promise<InstanceScope | null> {
  const headers = { Authorization: `Bearer ${authToken}` };

  const instances = await customerClient.GET("/2022-09-01-00/resource-instance", {
    params: { query: { environmentType: getEnvironmentType() } },
    headers,
  });
  if (!instances.response.ok)
    throw Object.assign(new Error("Instance lookup failed"), { status: instances.response.status });
  const instance = instances.data?.resourceInstances?.find((item) => item.id === instanceId);
  if (!instance?.subscriptionId) return null;

  const subscription = await customerClient.GET("/2022-09-01-00/subscription/{id}", {
    params: { path: { id: instance.subscriptionId } },
    headers,
  });
  if (!subscription.response.ok || !subscription.data) return null;
  const { serviceId, productTierId } = subscription.data;

  const service = await customerClient.GET("/2022-09-01-00/service-offering/{serviceId}", {
    params: { path: { serviceId }, query: { environmentType: getEnvironmentType() } },
    headers,
  });
  if (!service.response.ok) return null;
  // The console layout hides every service other than the NMC² services
  if (isConsoleLayout() && !isConsoleServiceName(service.data?.serviceName)) return null;
  const offering = service.data?.offerings?.find((item) => item.productTierID === productTierId);
  if (!offering?.serviceEnvironmentID) return null;

  const operations = (instance.supportedOperations || []) as { verb?: string; source?: string }[];
  const verbs = operations
    .filter((operation) => operation.source === "CUSTOM_WORKFLOW")
    .map((operation) => (operation.verb || "").toUpperCase())
    .filter((verb) => CONSOLE_WORKFLOW_VERB_LIST.includes(verb));

  return { serviceId, environmentId: offering.serviceEnvironmentID, verbs };
}

async function fetchFleetExecutions(scope: InstanceScope, instanceId: string, executionId?: string) {
  const base = `${baseDomain}/2022-09-01-00/fleet/service/${encodeURIComponent(scope.serviceId)}/environment/${encodeURIComponent(scope.environmentId)}`;
  const url = executionId
    ? `${base}/workflow-executions/${encodeURIComponent(executionId)}`
    : `${base}/resource-instance/${encodeURIComponent(instanceId)}/workflow-executions`;
  const response = await fetch(url, {
    headers: { Accept: "application/json", Authorization: `Bearer ${getProviderToken()}` },
    signal: AbortSignal.timeout(FLEET_TIMEOUT_MS),
  });
  if (response.status === 401) throw new ProviderAuthError();
  if (response.status === 404) return [];
  if (!response.ok) throw Object.assign(new Error("Workflow executions lookup failed"), { status: response.status });
  const body = (await response.json()) as { executions?: FleetExecution[]; execution?: FleetExecution };
  return executionId ? (body.execution ? [body.execution] : []) : body.executions || [];
}

const getFleetExecutions = withProviderTokenExpirationHanding(fetchFleetExecutions) as typeof fetchFleetExecutions;

/**
 * GET /api/console-workflow-runs?instanceId=...&executionId=...
 *
 * Returns the console's custom workflow runs for an instance. Run status and outputs are only
 * available from the provider fleet API, so the route first checks with the customer's own
 * token that the customer can see the instance, and only then calls the fleet API with the
 * provider's credentials. It returns only the fields the console needs.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<{ runs: ConsoleWorkflowRunResponse[] } | { message: string }>
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const authentication = await validateUserToken(req);
  if (!authentication.ok) {
    return res.status(authentication.status).json({ message: authentication.message });
  }

  const { instanceId, executionId } = req.query;
  if (typeof instanceId !== "string" || !ID_PATTERN.test(instanceId)) {
    return res.status(400).json({ message: "A valid instanceId is required" });
  }
  if (executionId !== undefined && (typeof executionId !== "string" || !ID_PATTERN.test(executionId))) {
    return res.status(400).json({ message: "executionId is invalid" });
  }

  try {
    const scope = await resolveInstanceScope(instanceId, authentication.authToken);
    if (!scope) return res.status(404).json(NOT_FOUND);
    if (!scope.verbs.length) {
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json({ runs: [] });
    }

    const executions = await getFleetExecutions(scope, instanceId, executionId as string | undefined);
    const runs: ConsoleWorkflowRunResponse[] = executions
      .filter((execution) => (!execution.instanceId || execution.instanceId === instanceId) && !!execution.executionId)
      .filter((execution) => scope.verbs.includes((execution.verb || "").toUpperCase()))
      .map((execution) => ({
        executionId: execution.executionId as string,
        verb: (execution.verb || "").toUpperCase(),
        status: execution.status || "UNKNOWN",
        outputs: execution.outputs ?? null,
        startTime: execution.startTime,
        endTime: execution.endTime,
      }));

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({ runs });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    console.error("Failed to get console workflow runs", {
      name: error instanceof Error ? error.name : undefined,
      status,
    });
    return res.status(status === 403 ? 403 : 500).json(DEFAULT_ERROR);
  }
}
