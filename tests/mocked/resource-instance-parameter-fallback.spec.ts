import type { Page, Route } from "@playwright/test";
import { getPrivateClusterSetupResultParams } from "app/(dashboard)/cloud-accounts/components/SetupPrivateClusterDialog";
import { InstanceDetailsPage } from "page-objects/instance-details-page";
import { expect, test } from "test-fixtures/har-test";
import {
  TestCloudAccountResultParamMerging,
  TestModifyInstanceResultParamMerging,
  TestResultParamMerging,
} from "test-fixtures/utils/instance-result-params";

import type { ResourceInstance } from "src/types/resourceInstance";

import {
  createParameterFallbackInstance,
  parameterFallbackIds,
  parameterFallbackOffering,
  parameterFallbackResourceSchema,
  parameterFallbackServiceOfferingResponse,
  parameterFallbackSubscription,
} from "./resource-instance-parameter-fallback-fixtures";

test.describe.configure({ mode: "serial" });

test.describe("Resource instance parameter fallback", () => {
  let currentInstance: ResourceInstance;
  let updateBodies: Array<Record<string, unknown>>;

  const fulfillJson = (route: Route, body: unknown) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const rejectUnhandled = (route: Route, description: string) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ message: `Unhandled mocked request: ${description}` }),
    });

  const mockApi = async (page: Page): Promise<void> => {
    await page.route(/\/api\/resources(?:\?|$)/, (route) =>
      fulfillJson(route, {
        resources: [
          {
            id: parameterFallbackIds.resource,
            key: "postgres",
            name: "Postgres",
            customDNS: false,
          },
        ],
      })
    );

    await page.route("**/2022-09-01-00/**", async (route) => {
      const url = new URL(route.request().url());
      const pathname = url.pathname;
      const resourceSchemaPath = `/2022-09-01-00/service-offering/${parameterFallbackIds.service}/resource/${parameterFallbackIds.resource}/instance/${parameterFallbackIds.instance}`;
      const resourceInstancesPath = `/2022-09-01-00/resource-instance/${parameterFallbackOffering.serviceProviderId}/${parameterFallbackOffering.serviceURLKey}/${parameterFallbackOffering.serviceAPIVersion}/${parameterFallbackOffering.serviceEnvironmentURLKey}/${parameterFallbackOffering.serviceModelURLKey}/${parameterFallbackOffering.productTierURLKey}/postgres`;

      if (pathname === resourceSchemaPath) {
        await fulfillJson(route, parameterFallbackResourceSchema);
        return;
      }
      if (pathname === resourceInstancesPath) {
        await fulfillJson(route, { ids: [] });
        return;
      }
      await rejectUnhandled(route, `${route.request().method()} ${pathname}`);
    });

    await page.route(/\/api\/action(?:\?|$)/, async (route) => {
      const requestBody = route.request().postDataJSON() as {
        endpoint?: string;
        method?: string;
        data?: Record<string, unknown>;
      };
      const endpoint = requestBody.endpoint ?? "";
      const method = requestBody.method ?? "GET";
      const describePath = `/2022-09-01-00/resource-instance/${parameterFallbackOffering.serviceProviderId}/${parameterFallbackOffering.serviceURLKey}/${parameterFallbackOffering.serviceAPIVersion}/${parameterFallbackOffering.serviceEnvironmentURLKey}/${parameterFallbackOffering.serviceModelURLKey}/${parameterFallbackOffering.productTierURLKey}/postgres/${parameterFallbackIds.instance}`;
      const legacyResourceSchemaPath = `/service-offering/${parameterFallbackIds.service}/resource/${parameterFallbackIds.resource}/instance/${parameterFallbackIds.instance}`;
      const legacyResourceInstancesPath = `/resource-instance/${parameterFallbackOffering.serviceProviderId}/${parameterFallbackOffering.serviceURLKey}/${parameterFallbackOffering.serviceAPIVersion}/${parameterFallbackOffering.serviceEnvironmentURLKey}/${parameterFallbackOffering.serviceModelURLKey}/${parameterFallbackOffering.productTierURLKey}/postgres`;

      if (endpoint === "/2022-09-01-00/subscription") {
        await fulfillJson(route, { subscriptions: [parameterFallbackSubscription] });
        return;
      }
      if (endpoint === "/2022-09-01-00/subscription/request") {
        await fulfillJson(route, { subscriptionRequests: [] });
        return;
      }
      if (endpoint === "/2022-09-01-00/service-offering") {
        await fulfillJson(route, parameterFallbackServiceOfferingResponse);
        return;
      }
      if (endpoint === "/2022-09-01-00/resource-instance") {
        await fulfillJson(route, { resourceInstances: [currentInstance] });
        return;
      }
      if (endpoint === "/2022-09-01-00/user" || endpoint === "/user") {
        await fulfillJson(route, {
          id: "user-parameter-fallback",
          name: "Parameter Test User",
          email: "parameter-test@example.com",
          orgId: "org-parameter-fallback",
          orgName: "Parameter Test Provider",
          roleType: "root",
        });
        return;
      }
      if (
        endpoint === "/2022-09-01-00/resource-instance/billing-status" ||
        endpoint === "/resource-instance/billing-status"
      ) {
        await fulfillJson(route, { enabled: false });
        return;
      }
      if (
        endpoint ===
          `/2022-09-01-00/resource-instance/${parameterFallbackOffering.serviceProviderId}/${parameterFallbackOffering.serviceURLKey}/${parameterFallbackOffering.serviceAPIVersion}/${parameterFallbackOffering.serviceEnvironmentURLKey}/${parameterFallbackOffering.serviceModelURLKey}/${parameterFallbackOffering.productTierURLKey}/postgres` ||
        endpoint === legacyResourceInstancesPath
      ) {
        await fulfillJson(route, { ids: [] });
        return;
      }
      if (
        endpoint ===
        `/2022-09-01-00/service-offering/${parameterFallbackIds.service}/resource/${parameterFallbackIds.resource}/instance/${parameterFallbackIds.instance}`
      ) {
        await fulfillJson(route, parameterFallbackResourceSchema);
        return;
      }
      if (endpoint === legacyResourceSchemaPath) {
        await fulfillJson(route, parameterFallbackResourceSchema);
        return;
      }
      if (endpoint === describePath) {
        if (method === "PATCH") {
          updateBodies.push(requestBody.data ?? {});
          const requestParams =
            requestBody.data?.requestParams &&
            typeof requestBody.data.requestParams === "object" &&
            !Array.isArray(requestBody.data.requestParams)
              ? requestBody.data.requestParams
              : {};
          currentInstance = {
            ...currentInstance,
            result_params: {
              ...(currentInstance.result_params as Record<string, unknown>),
              ...requestParams,
            },
          };
          await fulfillJson(route, {});
          return;
        }

        await fulfillJson(route, currentInstance);
        return;
      }

      await rejectUnhandled(route, `${method} ${endpoint}`);
    });
  };

  const openDetails = async (page: Page): Promise<void> => {
    const detailsPage = new InstanceDetailsPage(page);
    await detailsPage.navigate(
      parameterFallbackIds.service,
      parameterFallbackIds.plan,
      parameterFallbackIds.resource,
      parameterFallbackIds.instance,
      parameterFallbackIds.subscription
    );
    await expect(page.getByTestId(detailsPage.dataTestIds.instanceDetails.outputParametersTable)).toBeVisible({
      timeout: 30_000,
    });
  };

  const openModifyForm = async (page: Page): Promise<void> => {
    await page.getByTestId("actions-select").click();
    await page.getByTestId("modify-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveText("Modify Deployment Instance");
  };

  const parameterInput = (page: Page, key: string) => page.getByTestId(`${key}-input`);

  test.beforeEach(async ({ context, page, baseURL }) => {
    updateBodies = [];
    currentInstance = createParameterFallbackInstance({
      launchInputParams: {
        launchOnly: "launch-only-value",
        shared: "launch-shared-value",
      },
      resultParams: {
        resultOnly: "result-only-value",
        shared: "result-shared-value",
      },
    });

    await context.addCookies([
      { name: "omnistrate_refresh_token", value: "mock-refresh-token", url: baseURL!, httpOnly: true },
      { name: "omnistrate_logged_in", value: "true", url: baseURL! },
    ]);
    await mockApi(page);
  });

  test("covers the helper merge permutations", () => {
    TestResultParamMerging();
    TestModifyInstanceResultParamMerging();
    TestCloudAccountResultParamMerging();
  });

  test("shows one consistent merged parameter set in Details and Modify", async ({ page }) => {
    await openDetails(page);

    const parameterTable = page.getByTestId("output-parameters-table");
    await expect(parameterTable.getByText("Launch only parameter", { exact: true })).toHaveCount(1);
    await expect(parameterTable.getByText("Result only parameter", { exact: true })).toHaveCount(1);
    await expect(parameterTable.getByText("Shared parameter", { exact: true })).toHaveCount(1);
    await expect(parameterTable.getByText("launch-only-value", { exact: true })).toBeVisible();
    await expect(parameterTable.getByText("result-only-value", { exact: true })).toBeVisible();
    await expect(parameterTable.getByText("result-shared-value", { exact: true })).toBeVisible();
    await expect(parameterTable.getByText("launch-shared-value", { exact: true })).toHaveCount(0);

    await openModifyForm(page);
    await expect(parameterInput(page, "launchOnly")).toHaveValue("launch-only-value");
    await expect(parameterInput(page, "resultOnly")).toHaveValue("result-only-value");
    await expect(parameterInput(page, "shared")).toHaveValue("result-shared-value");
    expect(updateBodies).toHaveLength(0);
  });

  test("preserves result-only behavior when launch inputs are null", async ({ page }) => {
    currentInstance = createParameterFallbackInstance({
      launchInputParams: null,
      resultParams: {
        launchOnly: "existing-result-launch-field",
        resultOnly: "existing-result-only-field",
        shared: "existing-result-shared-field",
      },
    });

    await openDetails(page);
    await openModifyForm(page);
    await expect(parameterInput(page, "launchOnly")).toHaveValue("existing-result-launch-field");
    await expect(parameterInput(page, "resultOnly")).toHaveValue("existing-result-only-field");
    await expect(parameterInput(page, "shared")).toHaveValue("existing-result-shared-field");
  });

  for (const scenario of [
    { name: "null", resultParams: null },
    { name: "empty", resultParams: {} },
  ] as const) {
    test(`falls back to launch inputs when result parameters are ${scenario.name}`, async ({ page }) => {
      currentInstance = createParameterFallbackInstance({
        launchInputParams: {
          launchOnly: "fallback-launch-value",
          shared: "fallback-shared-value",
        },
        resultParams: scenario.resultParams,
      });

      await openDetails(page);
      await openModifyForm(page);
      await expect(parameterInput(page, "launchOnly")).toHaveValue("fallback-launch-value");
      await expect(parameterInput(page, "shared")).toHaveValue("fallback-shared-value");
      await expect(parameterInput(page, "resultOnly")).toHaveValue("");
    });
  }

  test("persists an edit to a launch-restored value and reads it back from results", async ({ page }) => {
    await openDetails(page);
    await openModifyForm(page);

    await parameterInput(page, "launchOnly").fill("updated-launch-value");
    await page.getByTestId("submit-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveCount(0);

    expect(updateBodies).toHaveLength(1);
    expect(updateBodies[0]).toMatchObject({ requestParams: { launchOnly: "updated-launch-value" } });

    await page.reload();
    const parameterTable = page.getByTestId("output-parameters-table");
    await expect(parameterTable.getByText("updated-launch-value", { exact: true })).toBeVisible();
    await expect(parameterTable.getByText("launch-only-value", { exact: true })).toHaveCount(0);
  });

  test("keeps polling until the generated cluster install command appears in results", () => {
    const deployingResponse = getPrivateClusterSetupResultParams({
      launch_input_params: { cluster_name: "launch-cluster" },
      result_params: {},
    });
    expect(deployingResponse).toBeNull();

    const runningResponse = getPrivateClusterSetupResultParams({
      launch_input_params: null,
      result_params: {
        cluster_name: "launch-cluster",
        byoc_onprem_install_command: "kubectl apply -f customer-agent.yaml",
      },
    });
    expect(runningResponse).toEqual({
      cluster_name: "launch-cluster",
      byoc_onprem_install_command: "kubectl apply -f customer-agent.yaml",
    });
  });
});
