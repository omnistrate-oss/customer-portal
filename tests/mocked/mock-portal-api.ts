import type { Page, Route } from "@playwright/test";

import type { ResourceInstance } from "src/types/resourceInstance";

import {
  parameterFallbackIds,
  parameterFallbackOffering,
  parameterFallbackServiceOfferingResponse,
  parameterFallbackSubscription,
  redisInstanceIds,
  redisResourceId,
} from "./resource-instance-parameter-fallback-fixtures";

/** What a mocked-portal spec can change per test, and what the portal sent. */
export type MockPortalState = {
  instance: ResourceInstance;
  /** Resource schema returned for any instance of the Postgres resource, including the create form's `none`. */
  schema: unknown;
  offering: unknown;
  /** Registers the second (Redis) resource, so dependent-resource selects have instances to offer. */
  includeRedis: boolean;
  updateBodies: Array<Record<string, unknown>>;
  createBodies: Array<Record<string, unknown>>;
};

export const createMockPortalState = (
  instance: ResourceInstance,
  schema: unknown,
  offering: unknown = parameterFallbackServiceOfferingResponse
): MockPortalState => ({
  instance,
  schema,
  offering,
  includeRedis: false,
  updateBodies: [],
  createBodies: [],
});

const fulfillJson = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

const rejectUnhandled = (route: Route, description: string) =>
  route.fulfill({
    status: 500,
    contentType: "application/json",
    body: JSON.stringify({ message: `Unhandled mocked request: ${description}` }),
  });

const offering = parameterFallbackOffering;
const resourcePath = (urlKey: string) =>
  `/2022-09-01-00/resource-instance/${offering.serviceProviderId}/${offering.serviceURLKey}/${offering.serviceAPIVersion}/${offering.serviceEnvironmentURLKey}/${offering.serviceModelURLKey}/${offering.productTierURLKey}/${urlKey}`;

/** Mocks every request the instance details page, the instances list and their forms make. */
export const mockPortalApi = async (page: Page, state: MockPortalState): Promise<void> => {
  const postgresPath = resourcePath("postgres");
  const redisPath = resourcePath("redis");
  const schemaBase = `/2022-09-01-00/service-offering/${parameterFallbackIds.service}/resource/${parameterFallbackIds.resource}/instance/`;
  const idsFor = (path: string) => {
    if (path === redisPath) return redisInstanceIds;
    if (path === postgresPath) return [];
    return undefined;
  };

  await page.route(/\/api\/resources(?:\?|$)/, (route) =>
    fulfillJson(route, {
      resources: [
        { id: parameterFallbackIds.resource, key: "postgres", name: "Postgres", customDNS: false },
        ...(state.includeRedis ? [{ id: redisResourceId, key: "redis", name: "Redis", customDNS: false }] : []),
      ],
    })
  );

  await page.route("**/2022-09-01-00/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith(schemaBase)) return fulfillJson(route, state.schema);
    const ids = idsFor(pathname);
    if (ids) return fulfillJson(route, { ids });
    return rejectUnhandled(route, `${route.request().method()} ${pathname}`);
  });

  await page.route(/\/api\/action(?:\?|$)/, async (route) => {
    const requestBody = route.request().postDataJSON() as {
      endpoint?: string;
      method?: string;
      data?: Record<string, unknown>;
    };
    const endpoint = (requestBody.endpoint ?? "").split("?")[0];
    const method = requestBody.method ?? "GET";

    if (endpoint === "/2022-09-01-00/subscription") {
      return fulfillJson(route, { subscriptions: [parameterFallbackSubscription] });
    }
    if (endpoint === "/2022-09-01-00/subscription/request") return fulfillJson(route, { subscriptionRequests: [] });
    if (endpoint === "/2022-09-01-00/service-offering") return fulfillJson(route, state.offering);
    if (endpoint === "/2022-09-01-00/resource-instance") {
      return fulfillJson(route, { resourceInstances: [state.instance] });
    }
    if (endpoint === "/2022-09-01-00/user" || endpoint === "/user") {
      return fulfillJson(route, {
        id: "user-modify-required",
        name: "Modify Test User",
        email: "modify-test@example.com",
        orgId: "org-modify-required",
        orgName: "Modify Test Provider",
        roleType: "root",
      });
    }
    if (endpoint.endsWith("/resource-instance/billing-status")) return fulfillJson(route, { enabled: false });
    if (endpoint.startsWith(schemaBase) || endpoint.includes(`/instance/${parameterFallbackIds.instance}`)) {
      return fulfillJson(route, state.schema);
    }
    if (endpoint === postgresPath && method === "POST") {
      state.createBodies.push(requestBody.data ?? {});
      return fulfillJson(route, { id: "instance-created" });
    }
    const ids = idsFor(endpoint);
    if (ids && method === "GET") return fulfillJson(route, { ids });
    if (endpoint === `${postgresPath}/${parameterFallbackIds.instance}`) {
      if (method === "PATCH") {
        state.updateBodies.push(requestBody.data ?? {});
        const requestParams = (requestBody.data?.requestParams ?? {}) as Record<string, unknown>;
        state.instance = {
          ...state.instance,
          result_params: { ...(state.instance.result_params as Record<string, unknown>), ...requestParams },
        };
        return fulfillJson(route, {});
      }
      return fulfillJson(route, state.instance);
    }
    return rejectUnhandled(route, `${method} ${endpoint}`);
  });
};
