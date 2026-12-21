import type { Page, Route } from "@playwright/test";
import { InstanceDetailsPage } from "page-objects/instance-details-page";
import { expect, test } from "test-fixtures/har-test";

import type { ResourceInstance } from "src/types/resourceInstance";

import {
  addedRequiredResourceSchema,
  createFieldKindInstance,
  createModifyRequiredInstance,
  fieldKindResourceSchema,
  modifyRequiredResourceSchema,
  multiResourceServiceOfferingResponse,
  parameterFallbackIds,
  parameterFallbackOffering,
  parameterFallbackServiceOfferingResponse,
  parameterFallbackSubscription,
  redisInstanceIds,
} from "./resource-instance-parameter-fallback-fixtures";

const HINT = "The current value stays the same unless you change it.";
const HIDDEN_PLACEHOLDER = "Unchanged";
// Summary card: passwords and secrets show asterisks, every other hidden value shows "Not visible".
const SUMMARY_NOT_VISIBLE = "Not visible";
const SUMMARY_MASKED = "********";
// Masked rows: the hidden `dbPassword` plus each exported password with a stored value. They all render as asterisks;
// only the hidden one is a "hidden value". The base schema has `adminPassword`; the field-kind schema adds `exportedSecret`.
const MASKED_SUMMARY_ROWS = 2;
const FIELD_KIND_MASKED_SUMMARY_ROWS = 3;
const PASSWORD_PLACEHOLDER = "••••••••";
const HIDDEN_KEYS = [
  "dbPassword",
  "adminEmail",
  "instanceSize",
  "enableBackups",
  "cpuLimit",
  "allowedRegions",
  "advancedConfig",
];

test.describe.configure({ mode: "serial" });

test.describe("Modify instance with required fields", () => {
  let currentInstance: ResourceInstance;
  let resourceSchema: unknown;
  let offeringResponse: unknown;
  let updateBodies: Array<Record<string, unknown>>;

  const fulfillJson = (route: Route, body: unknown) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const rejectUnhandled = (route: Route, description: string) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ message: `Unhandled mocked request: ${description}` }),
    });

  const offering = parameterFallbackOffering;
  const instancesBasePath = `/2022-09-01-00/resource-instance/${offering.serviceProviderId}/${offering.serviceURLKey}/${offering.serviceAPIVersion}/${offering.serviceEnvironmentURLKey}/${offering.serviceModelURLKey}/${offering.productTierURLKey}/postgres`;
  const redisInstancesPath = instancesBasePath.replace(/postgres$/, "redis");
  const schemaPath = `/2022-09-01-00/service-offering/${parameterFallbackIds.service}/resource/${parameterFallbackIds.resource}/instance/${parameterFallbackIds.instance}`;

  const mockApi = async (page: Page): Promise<void> => {
    await page.route(/\/api\/resources(?:\?|$)/, (route) =>
      fulfillJson(route, {
        resources: [{ id: parameterFallbackIds.resource, key: "postgres", name: "Postgres", customDNS: false }],
      })
    );

    await page.route("**/2022-09-01-00/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === schemaPath) return fulfillJson(route, resourceSchema);
      if (pathname === instancesBasePath) return fulfillJson(route, { ids: [] });
      if (pathname === redisInstancesPath) return fulfillJson(route, { ids: redisInstanceIds });
      return rejectUnhandled(route, `${route.request().method()} ${pathname}`);
    });

    await page.route(/\/api\/action(?:\?|$)/, async (route) => {
      const requestBody = route.request().postDataJSON() as {
        endpoint?: string;
        method?: string;
        data?: Record<string, unknown>;
      };
      const endpoint = requestBody.endpoint ?? "";
      const method = requestBody.method ?? "GET";

      if (endpoint === "/2022-09-01-00/subscription") {
        return fulfillJson(route, { subscriptions: [parameterFallbackSubscription] });
      }
      if (endpoint === "/2022-09-01-00/subscription/request") return fulfillJson(route, { subscriptionRequests: [] });
      if (endpoint === "/2022-09-01-00/service-offering") {
        return fulfillJson(route, offeringResponse);
      }
      if (endpoint === "/2022-09-01-00/resource-instance") {
        return fulfillJson(route, { resourceInstances: [currentInstance] });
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
      if (endpoint === instancesBasePath || endpoint.endsWith(`/postgres`)) return fulfillJson(route, { ids: [] });
      if (endpoint === redisInstancesPath) return fulfillJson(route, { ids: redisInstanceIds });
      if (endpoint === schemaPath || endpoint.endsWith(`/instance/${parameterFallbackIds.instance}`)) {
        return fulfillJson(route, resourceSchema);
      }
      if (endpoint === `${instancesBasePath}/${parameterFallbackIds.instance}`) {
        if (method === "PATCH") {
          updateBodies.push(requestBody.data ?? {});
          const requestParams = (requestBody.data?.requestParams ?? {}) as Record<string, unknown>;
          currentInstance = {
            ...currentInstance,
            result_params: { ...(currentInstance.result_params as Record<string, unknown>), ...requestParams },
          };
          return fulfillJson(route, {});
        }
        return fulfillJson(route, currentInstance);
      }
      return rejectUnhandled(route, `${method} ${endpoint}`);
    });
  };

  const openModifyForm = async (page: Page): Promise<void> => {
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
    await page.getByTestId("actions-select").click();
    await page.getByTestId("modify-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveText("Modify Deployment Instance");
    await expect(page.getByTestId("notes-input")).toBeVisible();
  };

  const input = (page: Page, key: string) => page.getByTestId(`${key}-input`);
  const hint = (page: Page, key: string) => page.getByTestId(`hint-${key}`);
  const summaryCard = (page: Page) => page.getByText("Deployment Instance Summary").locator("xpath=ancestor::div[3]");

  const expectSaved = async (page: Page): Promise<Record<string, unknown>> => {
    await expect(page.getByTestId("drawer-title")).toHaveCount(0);
    expect(updateBodies).toHaveLength(1);
    return (updateBodies[0].requestParams ?? {}) as Record<string, unknown>;
  };

  test.beforeEach(async ({ context, page, baseURL }) => {
    updateBodies = [];
    resourceSchema = modifyRequiredResourceSchema;
    offeringResponse = parameterFallbackServiceOfferingResponse;
    currentInstance = createModifyRequiredInstance();
    await context.addCookies([
      { name: "omnistrate_refresh_token", value: "mock-refresh-token", url: baseURL!, httpOnly: true },
      { name: "omnistrate_logged_in", value: "true", url: baseURL! },
    ]);
    await mockApi(page);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("saves a change to one field without sending any hidden required field", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "notes").fill("Updated notes");
    await page.getByTestId("submit-button").click();

    const requestParams = await expectSaved(page);
    expect(requestParams).toEqual({ notes: "Updated notes" });
    for (const key of HIDDEN_KEYS) expect(requestParams).not.toHaveProperty(key);
  });

  test("blocks clearing a required field that has a value, inline and without a request", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "clusterName").fill("");
    await page.getByTestId("submit-button").click();

    await expect(page.getByText("Cluster name is required", { exact: true })).toBeVisible();
    await expect(page.getByTestId("drawer-title")).toBeVisible();
    expect(updateBodies).toHaveLength(0);

    await input(page, "clusterName").fill("orders-db-2");
    await expect(page.getByText("Cluster name is required", { exact: true })).toHaveCount(0);
    await page.getByTestId("submit-button").click();
    expect(await expectSaved(page)).toEqual({ clusterName: "orders-db-2" });
  });

  test("blocks clearing a required non-custom field that has a value", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "licenseKey").fill("");
    await page.getByTestId("submit-button").click();

    await expect(page.getByText("License key is required", { exact: true })).toBeVisible();
    expect(updateBodies).toHaveLength(0);
  });

  test("forgets a malformed number when the form is opened again", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "cpuLimit").pressSequentially("1e");
    await page.getByTestId("submit-button").click();
    await expect(page.getByText("Enter a valid number", { exact: true })).toBeVisible();
    await page.getByTestId("cancel-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveCount(0);

    await page.getByTestId("actions-select").click();
    await page.getByTestId("modify-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveText("Modify Deployment Instance");
    await input(page, "notes").fill("Updated notes");
    await page.getByTestId("submit-button").click();

    expect(await expectSaved(page)).toEqual({ notes: "Updated notes" });
  });

  test("does not send a hidden field the user typed in and deleted", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "adminEmail").fill("typed@example.com");
    await input(page, "adminEmail").fill("");
    await input(page, "notes").fill("Updated notes");
    await page.getByTestId("submit-button").click();

    const requestParams = await expectSaved(page);
    expect(requestParams).toEqual({ notes: "Updated notes" });
    expect(requestParams).not.toHaveProperty("adminEmail");
  });

  test("saves a decimal in a hidden number field", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "cpuLimit").fill("1.5");
    await page.getByTestId("submit-button").click();

    expect(await expectSaved(page)).toEqual({ cpuLimit: 1.5 });
  });

  test("shows an inline error for a malformed number and sends nothing", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "cpuLimit").pressSequentially("1e");
    await page.getByTestId("submit-button").click();

    await expect(page.getByText("Enter a valid number", { exact: true })).toBeVisible();
    await expect(page.getByTestId("drawer-title")).toBeVisible();
    expect(updateBodies).toHaveLength(0);

    await input(page, "cpuLimit").fill("2");
    await expect(page.getByText("Enter a valid number", { exact: true })).toHaveCount(0);
    await page.getByTestId("submit-button").click();
    expect(await expectSaved(page)).toEqual({ cpuLimit: 2 });
  });

  test("treats a stored 0 and a stored false as values", async ({ page }) => {
    await openModifyForm(page);
    await expect(input(page, "replicaCount")).toHaveValue("0");
    await expect(page.getByTestId("autoScale-false-radio").getByRole("radio")).toBeChecked();
    await expect(page.getByTestId("autoScale-true-radio").getByRole("radio")).not.toBeChecked();
    await expect(hint(page, "replicaCount")).toHaveCount(0);

    await input(page, "notes").fill("Updated notes");
    await page.getByTestId("submit-button").click();
    expect(await expectSaved(page)).toEqual({ notes: "Updated notes" });
  });

  test("blocks clearing a required number whose stored value is 0", async ({ page }) => {
    await openModifyForm(page);
    await input(page, "replicaCount").fill("");
    await page.getByTestId("submit-button").click();

    await expect(page.getByText("Replica count is required", { exact: true })).toBeVisible();
    expect(updateBodies).toHaveLength(0);
  });

  test("keeps an exported password prefilled, masked and revealable", async ({ page }) => {
    await openModifyForm(page);
    const password = input(page, "adminPassword");
    await expect(password).toHaveValue("•".repeat("S3cr3t-Passw0rd".length));
    await expect(password).not.toHaveAttribute("placeholder", PASSWORD_PLACEHOLDER);
    await expect(hint(page, "adminPassword")).toHaveCount(0);

    const toggle = page.getByTestId("requestParams.adminPassword-visibility-toggle");
    await expect(toggle).toHaveAttribute("aria-disabled", "false");
    await toggle.click();
    await expect(password).toHaveValue("S3cr3t-Passw0rd");
    await expect(toggle).toHaveText("Hide");
    await toggle.hover();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  });

  test("shows the placeholder, asterisk and hint on hidden required fields", async ({ page }) => {
    await openModifyForm(page);

    for (const key of ["dbPassword", "adminEmail", "cpuLimit", "instanceSize", "enableBackups"]) {
      await expect(hint(page, key)).toHaveText(HINT);
    }
    for (const key of ["allowedRegions", "advancedConfig"]) {
      await expect(hint(page, key)).toHaveText(HINT);
    }

    await expect(input(page, "dbPassword")).toHaveAttribute("placeholder", PASSWORD_PLACEHOLDER);
    await expect(input(page, "adminEmail")).toHaveAttribute("placeholder", HIDDEN_PLACEHOLDER);
    await expect(input(page, "cpuLimit")).toHaveAttribute("placeholder", HIDDEN_PLACEHOLDER);
    await expect(page.getByTestId("instanceSize-select").locator("input")).toHaveAttribute(
      "placeholder",
      HIDDEN_PLACEHOLDER
    );
    await expect(page.getByTestId("allowedRegions-select").locator("input")).not.toHaveAttribute("placeholder", /.+/);

    // The asterisk never depends on whether the value is visible.
    for (const label of ["Database password", "Admin email", "Cluster name", "Notes"]) {
      const asterisk = page.locator("label", { hasText: label }).first().locator("span", { hasText: "*" });
      await expect(asterisk).toHaveCount(label === "Notes" ? 0 : 1);
    }

    // No radio is selected for a hidden True/False value.
    await expect(page.getByTestId("enableBackups-true-radio").getByRole("radio")).not.toBeChecked();
    await expect(page.getByTestId("enableBackups-false-radio").getByRole("radio")).not.toBeChecked();

    // Exported required fields carry no hint or placeholder.
    await expect(hint(page, "clusterName")).toHaveCount(0);
    await expect(input(page, "clusterName")).not.toHaveAttribute("placeholder", /.+/);
  });

  test("disables Show until a hidden password has a typed value", async ({ page }) => {
    await openModifyForm(page);
    const toggle = page.getByTestId("requestParams.dbPassword-visibility-toggle");
    await expect(toggle).toHaveAttribute("aria-disabled", "true");

    // Hover first, on a pristine toggle, so the tooltip is raised by a single clean mouseenter.
    await toggle.hover();
    const tooltip = page.getByRole("tooltip", { name: "The current value can't be shown" });
    await expect(tooltip).toBeVisible();

    // Clicking the disabled toggle neither reveals anything nor changes its label.
    await toggle.click({ force: true });
    await expect(toggle).toHaveText("Show");
    await expect(input(page, "dbPassword")).toHaveValue("");

    await input(page, "dbPassword").pressSequentially("new-secret");
    await expect(toggle).toHaveAttribute("aria-disabled", "false");
    await toggle.click();
    await expect(input(page, "dbPassword")).toHaveValue("new-secret");

    await input(page, "dbPassword").fill("");
    await expect(toggle).toHaveAttribute("aria-disabled", "true");
    await expect(toggle).toHaveText("Show");
  });

  test("links the hint to its field for assistive technology", async ({ page }) => {
    await openModifyForm(page);
    for (const key of ["dbPassword", "adminEmail", "cpuLimit"]) {
      await expect(input(page, key)).toHaveAttribute("aria-describedby", `hint-${key}`);
    }
  });

  test("sends a hidden field only after the user picks a value", async ({ page }) => {
    await openModifyForm(page);
    await page.getByTestId("enableBackups-true-radio").click();
    await input(page, "dbPassword").pressSequentially("new-secret");
    await page.getByTestId("submit-button").click();

    expect(await expectSaved(page)).toEqual({ enableBackups: true, dbPassword: "new-secret" });
  });

  test("does not let a required parameter scoped to another cloud block the update", async ({ page }) => {
    await openModifyForm(page);
    await expect(input(page, "azureResourceGroup")).toHaveCount(0);
    await input(page, "notes").fill("Updated notes");
    await page.getByTestId("submit-button").click();

    expect(await expectSaved(page)).toEqual({ notes: "Updated notes" });
  });

  test("shows that hidden values are hidden in the summary card", async ({ page }) => {
    await openModifyForm(page);
    const summary = summaryCard(page);
    await expect(summary.getByText(SUMMARY_NOT_VISIBLE, { exact: true })).toHaveCount(6);
    await expect(summary.getByText(SUMMARY_MASKED, { exact: true })).toHaveCount(MASKED_SUMMARY_ROWS);
    await expect(summary.getByText("orders-db", { exact: true })).toBeVisible();

    await input(page, "adminEmail").fill("typed@example.com");
    await expect(summary.getByText("typed@example.com", { exact: true })).toBeVisible();
    await expect(summary.getByText(SUMMARY_NOT_VISIBLE, { exact: true })).toHaveCount(5);
    await expect(summary.getByText(SUMMARY_MASKED, { exact: true })).toHaveCount(MASKED_SUMMARY_ROWS);
  });

  test.describe("added required parameter", () => {
    test.beforeEach(() => {
      resourceSchema = addedRequiredResourceSchema;
    });

    test("added required parameter: shows the asterisk but no placeholder and no hint", async ({ page }) => {
      await openModifyForm(page);
      await expect(page.locator("label", { hasText: "GPU count" }).locator("span", { hasText: "*" })).toHaveCount(1);
      await expect(input(page, "gpuCount")).toHaveValue("");
      await expect(input(page, "gpuCount")).not.toHaveAttribute("placeholder", /.+/);
      await expect(hint(page, "gpuCount")).toHaveCount(0);

      // The rest of the form and the summary card render normally around the empty field.
      await expect(input(page, "clusterName")).toHaveValue("orders-db");
      const summary = summaryCard(page);
      await expect(summary.getByText("GPU count", { exact: true })).toHaveCount(0);
      await expect(summary.getByText("orders-db", { exact: true })).toBeVisible();
      await expect(summary.getByText(SUMMARY_NOT_VISIBLE, { exact: true })).toHaveCount(6);
      await expect(summary.getByText(SUMMARY_MASKED, { exact: true })).toHaveCount(MASKED_SUMMARY_ROWS);
    });

    test("added required parameter: saving another field works and sends no key for it", async ({ page }) => {
      await openModifyForm(page);
      await input(page, "notes").fill("Updated notes");
      await page.getByTestId("submit-button").click();

      await expect(page.getByText("GPU count is required")).toHaveCount(0);
      const requestParams = await expectSaved(page);
      expect(requestParams).toEqual({ notes: "Updated notes" });
      expect(requestParams).not.toHaveProperty("gpuCount");
    });

    test("added required parameter: a typed value is sent as a number", async ({ page }) => {
      await openModifyForm(page);
      await input(page, "gpuCount").fill("5");
      await page.getByTestId("submit-button").click();

      expect(await expectSaved(page)).toEqual({ gpuCount: 5 });
    });

    test("added required parameter: typing then clearing shows no error and sends nothing", async ({ page }) => {
      await openModifyForm(page);
      await input(page, "gpuCount").fill("5");
      await input(page, "gpuCount").fill("");
      await input(page, "notes").fill("Updated notes");
      await page.getByTestId("submit-button").click();

      await expect(page.getByText("GPU count is required")).toHaveCount(0);
      const requestParams = await expectSaved(page);
      expect(requestParams).toEqual({ notes: "Updated notes" });
      expect(requestParams).not.toHaveProperty("gpuCount");
    });
  });

  // One test per kind of field the form renders (see the field-kind table in the implementation report). Monaco loads
  // from a CDN, so the ANY code editor can only be checked around, not typed into, in a mocked test.
  test.describe("every kind of field", () => {
    // An unchanged list is sent again, as before this change: the form compares lists by reference, not by content.
    const UNCHANGED_LIST = { exportedRegions: ["us-east-1"] };
    const submit = (page: Page) => page.getByTestId("submit-button");
    const combobox = (page: Page, key: string) => page.getByTestId(`${key}-select`).getByRole("combobox");
    const clearSelect = async (page: Page, key: string) => {
      await page.getByTestId(`${key}-select`).hover();
      await page.getByTestId(`${key}-select`).getByRole("button", { name: "Clear" }).click();
    };
    const expectBlocked = async (page: Page, message: string) => {
      await submit(page).click();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(page.getByTestId("drawer-title")).toBeVisible();
      expect(updateBodies).toHaveLength(0);
    };

    test.beforeEach(() => {
      resourceSchema = fieldKindResourceSchema;
      offeringResponse = multiResourceServiceOfferingResponse;
      currentInstance = createFieldKindInstance();
    });

    test("hidden required dependent-resource select: asterisk and hint, sent only once an instance is picked", async ({
      page,
    }) => {
      await openModifyForm(page);
      await expect(page.getByText("Cache instance *", { exact: true })).toBeVisible();
      await expect(hint(page, "cacheInstance")).toHaveText(HINT);
      await expect(page.getByTestId("cacheInstance-select").locator("input")).toHaveValue("");

      await input(page, "notes").fill("Updated notes");
      await submit(page).click();
      expect(await expectSaved(page)).toEqual({ notes: "Updated notes", ...UNCHANGED_LIST });
    });

    test("hidden required dependent-resource select: lists the other resource's instances and sends the pick", async ({
      page,
    }) => {
      await openModifyForm(page);
      await combobox(page, "cacheInstance").click();
      for (const id of redisInstanceIds)
        await expect(page.getByRole("option", { name: id, exact: true })).toBeVisible();
      await page.getByRole("option", { name: redisInstanceIds[1], exact: true }).click();
      await submit(page).click();

      expect(await expectSaved(page)).toEqual({ cacheInstance: redisInstanceIds[1], ...UNCHANGED_LIST });
    });

    test("summary card: one hidden row per hidden kind, including the dependent-resource select", async ({ page }) => {
      await openModifyForm(page);
      const summary = summaryCard(page);
      // password (asterisks); text, single select, boolean, float64, multi-select, ANY and dependent-resource select (Not visible)
      await expect(summary.getByText(SUMMARY_NOT_VISIBLE, { exact: true })).toHaveCount(7);
      await expect(summary.getByText(SUMMARY_MASKED, { exact: true })).toHaveCount(FIELD_KIND_MASKED_SUMMARY_ROWS);

      await combobox(page, "cacheInstance").click();
      await page.getByRole("option", { name: redisInstanceIds[0], exact: true }).click();
      await expect(summary.getByText(redisInstanceIds[0], { exact: true })).toBeVisible();
      await expect(summary.getByText(SUMMARY_NOT_VISIBLE, { exact: true })).toHaveCount(6);
      await expect(summary.getByText(SUMMARY_MASKED, { exact: true })).toHaveCount(FIELD_KIND_MASKED_SUMMARY_ROWS);
    });

    test("exported required fields of every kind show their stored value, with no hint or placeholder", async ({
      page,
    }) => {
      await openModifyForm(page);
      await expect(page.getByTestId("exportedTier-select").locator("input")).toHaveValue("Medium");
      // The stored list arrives as plain strings, which the multi-select draws as one chip without a label (as before).
      await expect(page.getByTestId("exportedRegions-select").locator(".MuiChip-root")).toHaveCount(1);
      await expect(input(page, "exportedSecret")).toHaveValue("•".repeat("kept-secret".length));
      await expect(input(page, "clusterName")).toHaveValue("orders-db");

      for (const key of ["exportedTier", "exportedRegions", "exportedConfig", "exportedSecret", "unsetNote"]) {
        await expect(hint(page, key)).toHaveCount(0);
      }
      await expect(page.getByTestId("exportedTier-select").locator("input")).not.toHaveAttribute("placeholder", /.+/);

      const summary = summaryCard(page);
      await expect(summary.getByText("Medium", { exact: true })).toBeVisible();
      await expect(summary.getByText("us-east-1", { exact: true })).toBeVisible();
    });

    test("saving an unrelated change sends no stored value of any kind but the unchanged list", async ({ page }) => {
      await openModifyForm(page);
      await input(page, "notes").fill("Updated notes");
      await submit(page).click();

      const requestParams = await expectSaved(page);
      expect(requestParams).toEqual({ notes: "Updated notes", ...UNCHANGED_LIST });
      for (const key of [
        "exportedTier",
        "exportedConfig",
        "exportedSecret",
        "clusterName",
        "replicaCount",
        "autoScale",
      ]) {
        expect(requestParams).not.toHaveProperty(key);
      }
    });

    test("blocks clearing a required single select that has a value", async ({ page }) => {
      await openModifyForm(page);
      await clearSelect(page, "exportedTier");
      await expectBlocked(page, "Exported tier is required");

      await combobox(page, "exportedTier").click();
      await page.getByRole("option", { name: "Large", exact: true }).click();
      await expect(page.getByText("Exported tier is required", { exact: true })).toHaveCount(0);
      await submit(page).click();
      expect(await expectSaved(page)).toEqual({ exportedTier: "Large", ...UNCHANGED_LIST });
    });

    test("blocks clearing a required multi-select that has values", async ({ page }) => {
      await openModifyForm(page);
      await clearSelect(page, "exportedRegions");
      await expectBlocked(page, "Exported regions is required");
    });

    test("blocks clearing a required password that has a value", async ({ page }) => {
      await openModifyForm(page);
      await input(page, "exportedSecret").fill("");
      await expectBlocked(page, "Exported secret is required");

      await input(page, "exportedSecret").pressSequentially("rotated-secret");
      await expect(page.getByText("Exported secret is required", { exact: true })).toHaveCount(0);
      await submit(page).click();
      expect(await expectSaved(page)).toEqual({ exportedSecret: "rotated-secret", ...UNCHANGED_LIST });
    });

    test("exported required text and boolean with no stored value: no hint, no placeholder, no blocking", async ({
      page,
    }) => {
      await openModifyForm(page);
      for (const label of ["Unset note", "Unset flag"])
        await expect(page.getByText(`${label} *`, { exact: true })).toBeVisible();
      for (const key of ["unsetNote", "unsetFlag"]) await expect(hint(page, key)).toHaveCount(0);
      await expect(input(page, "unsetNote")).not.toHaveAttribute("placeholder", /.+/);
      await expect(page.getByTestId("unsetFlag-true-radio").getByRole("radio")).not.toBeChecked();
      await expect(page.getByTestId("unsetFlag-false-radio").getByRole("radio")).not.toBeChecked();

      await input(page, "notes").fill("Updated notes");
      await submit(page).click();
      expect(await expectSaved(page)).toEqual({ notes: "Updated notes", ...UNCHANGED_LIST });
    });

    test("exported required text and boolean with no stored value: a typed or picked value is sent", async ({
      page,
    }) => {
      await openModifyForm(page);
      await input(page, "unsetNote").fill("hello");
      await page.getByTestId("unsetFlag-true-radio").click();
      await submit(page).click();

      expect(await expectSaved(page)).toEqual({ unsetNote: "hello", unsetFlag: true, ...UNCHANGED_LIST });
    });
  });

  test("still asks for a change before submitting", async ({ page }) => {
    await openModifyForm(page);
    await page.getByTestId("submit-button").click();

    await expect(page.getByText("Please update at least one field before submitting")).toBeVisible();
    expect(updateBodies).toHaveLength(0);
  });
});
