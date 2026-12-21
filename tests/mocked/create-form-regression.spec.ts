import type { Page } from "@playwright/test";
import { InstanceDetailsPage } from "page-objects/instance-details-page";
import { expect, test } from "test-fixtures/har-test";

import { createMockPortalState, mockPortalApi, type MockPortalState } from "./mock-portal-api";
import {
  createFormResourceSchema,
  createModifyRequiredInstance,
  createParameterFallbackInstance,
  modifyRequiredResourceSchema,
  multiResourceServiceOfferingResponse,
  parameterFallbackIds,
  parameterFallbackServiceOfferingResponse,
  redisInstanceIds,
} from "./resource-instance-parameter-fallback-fixtures";

const HINT = "The current value stays the same unless you change it.";
const HIDDEN_PLACEHOLDER = "Unchanged";
const PASSWORD_PLACEHOLDER = "••••••••";
const SUMMARY_NOT_VISIBLE = "Not visible";
const CREATE_KEYS = ["dbPassword", "tier", "zones", "cacheInstance", "replicas", "enableBackups", "notes"];

test.describe.configure({ mode: "serial" });

// The create form shares its field components with the modify form. These tests pin the behaviour it had before the
// modify form learned to hide the values of required fields, so that sharing the components cannot change it.
test.describe("Create instance form regression", () => {
  let state: MockPortalState;

  test.beforeEach(async ({ context, page, baseURL }) => {
    state = createMockPortalState(createParameterFallbackInstance({}), createFormResourceSchema);
    state.offering = multiResourceServiceOfferingResponse;
    state.includeRedis = true;
    await context.addCookies([
      { name: "omnistrate_refresh_token", value: "mock-refresh-token", url: baseURL!, httpOnly: true },
      { name: "omnistrate_logged_in", value: "true", url: baseURL! },
    ]);
    await mockPortalApi(page, state);
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  const openCreateForm = async (page: Page) => {
    await page.goto("/instances");
    await page.getByTestId("create-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveText("Create Deployment Instance");
    await expect(page.getByTestId("dbPassword-input")).toBeVisible({ timeout: 30_000 });
  };

  const input = (page: Page, key: string) => page.getByTestId(`${key}-input`);
  const select = (page: Page, key: string) => page.getByTestId(`${key}-select`);
  const summaryCard = (page: Page) => page.getByText("Deployment Instance Summary").locator("xpath=ancestor::div[3]");

  const pickOption = async (page: Page, key: string, option: string) => {
    await select(page, key).getByRole("combobox").click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };

  const fillRequiredFields = async (page: Page) => {
    await input(page, "dbPassword").pressSequentially("Passw0rd!");
    await pickOption(page, "tier", "Medium");
    await pickOption(page, "zones", "zone-a");
    await pickOption(page, "zones", "zone-b");
    await pickOption(page, "cacheInstance", redisInstanceIds[0]);
    await input(page, "replicas").fill("3");
    await page.getByTestId("enableBackups-true-radio").click();
  };

  const toggle = (page: Page) => page.getByText(/^(Show|Hide)$/);

  test("masks the password, reveals it on Show and masks it again on Hide", async ({ page }) => {
    await openCreateForm(page);
    const password = input(page, "dbPassword");
    await expect(password).not.toHaveAttribute("placeholder", /.+/);
    await expect(password).not.toHaveAttribute("aria-describedby", /.+/);

    await password.pressSequentially("Passw0rd!");
    await expect(password).toHaveValue("•".repeat("Passw0rd!".length));
    await expect(toggle(page)).toHaveText("Show");
    await toggle(page).click();
    await expect(password).toHaveValue("Passw0rd!");
    await expect(toggle(page)).toHaveText("Hide");
    await toggle(page).click();
    await expect(password).toHaveValue("•".repeat("Passw0rd!".length));
  });

  test("keeps the Show toggle enabled, with no tooltip, even when the password is empty", async ({ page }) => {
    await openCreateForm(page);
    await expect(input(page, "dbPassword")).toHaveValue("");
    await expect(toggle(page)).not.toHaveAttribute("aria-disabled", "true");
    await toggle(page).hover();
    await expect(toggle(page)).not.toHaveAttribute("title", /.+/);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(page.getByText("The current value can't be shown")).toHaveCount(0);

    await toggle(page).click();
    await expect(toggle(page)).toHaveText("Hide");
  });

  test("fills the password from the generator", async ({ page }) => {
    await openCreateForm(page);
    await toggle(page).locator("xpath=following::*[1]").click();
    await toggle(page).click();
    await expect(input(page, "dbPassword")).toHaveValue(/.{8,}/);
    await expect(input(page, "dbPassword")).not.toHaveValue(/•/);
  });

  test("shows no hidden-value placeholder, hint or description on any field", async ({ page }) => {
    await openCreateForm(page);

    for (const key of CREATE_KEYS) {
      await expect(page.getByTestId(`hint-${key}`)).toHaveCount(0);
      await expect(page.locator(`[id="hint-${key}"]`)).toHaveCount(0);
    }
    await expect(page.getByText(HINT)).toHaveCount(0);
    await expect(page.getByText(HIDDEN_PLACEHOLDER)).toHaveCount(0);
    await expect(
      page.locator(`[placeholder="${HIDDEN_PLACEHOLDER}"], [placeholder="${PASSWORD_PLACEHOLDER}"]`)
    ).toHaveCount(0);
    await expect(page.locator("[aria-describedby^='hint-']")).toHaveCount(0);

    // The fields never had a placeholder here.
    for (const key of ["tier", "zones", "cacheInstance"]) {
      await expect(select(page, key).locator("input")).not.toHaveAttribute("placeholder", /.+/);
    }
    await expect(input(page, "replicas")).not.toHaveAttribute("placeholder", /.+/);
    await expect(input(page, "notes")).not.toHaveAttribute("placeholder", /.+/);
  });

  test("marks the required fields with an asterisk and the optional one without", async ({ page }) => {
    await openCreateForm(page);
    for (const label of ["Database password", "Tier", "Zones", "Cache instance", "Replicas", "Enable backups"]) {
      await expect(page.getByText(`${label} *`, { exact: true })).toBeVisible();
    }
    await expect(page.getByText("Notes", { exact: true })).toBeVisible();
    await expect(page.getByText("Notes *", { exact: true })).toHaveCount(0);
  });

  test("does not turn off the browser's own validation", async ({ page }) => {
    await openCreateForm(page);
    expect(
      await page.locator("form").evaluateAll((forms) => forms.map((form) => (form as HTMLFormElement).noValidate))
    ).toEqual([false]);
  });

  test("shows the summary card values as typed, with nothing hidden", async ({ page }) => {
    await openCreateForm(page);
    await expect(summaryCard(page).getByText(SUMMARY_NOT_VISIBLE)).toHaveCount(0);
    await input(page, "replicas").fill("3");
    await input(page, "notes").fill("Orders cluster");
    await pickOption(page, "tier", "Medium");
    await expect(summaryCard(page).getByText("3", { exact: true })).toBeVisible();
    await expect(summaryCard(page).getByText("Orders cluster", { exact: true })).toBeVisible();
    await expect(summaryCard(page).getByText("Medium", { exact: true })).toBeVisible();
    await expect(summaryCard(page).getByText(SUMMARY_NOT_VISIBLE)).toHaveCount(0);
  });

  test("asks for each missing required field with the existing message and sends nothing until all are filled", async ({
    page,
  }) => {
    await openCreateForm(page);
    const submit = page.getByTestId("submit-button");

    await submit.click();
    await expect(page.getByText("Database password is required", { exact: true })).toBeVisible();

    await input(page, "dbPassword").pressSequentially("Passw0rd!");
    await submit.click();
    await expect(page.getByText("Tier is required", { exact: true })).toBeVisible();

    await pickOption(page, "tier", "Medium");
    await submit.click();
    await expect(page.getByText("Zones is required", { exact: true })).toBeVisible();

    await pickOption(page, "zones", "zone-a");
    await submit.click();
    await expect(page.getByText("Cache instance is required", { exact: true })).toBeVisible();
    expect(state.createBodies).toHaveLength(0);
    await expect(page.getByTestId("drawer-title")).toBeVisible();

    await pickOption(page, "cacheInstance", redisInstanceIds[0]);
    await submit.click();
    await expect(page.getByText("Replicas is required", { exact: true })).toBeVisible();
    expect(state.createBodies).toHaveLength(0);

    // A required number must be filled (0 counts), and a required boolean must be chosen.
    await input(page, "replicas").fill("0");
    await submit.click();
    await expect(page.getByText("Enable backups is required", { exact: true })).toBeVisible();
    expect(state.createBodies).toHaveLength(0);

    await page.getByTestId("enableBackups-false-radio").click();
    await submit.click();
    await expect(page.getByTestId("drawer-title")).toHaveCount(0);
    expect(state.createBodies).toHaveLength(1);
    expect(state.createBodies[0].requestParams).toEqual({
      dbPassword: "Passw0rd!",
      tier: "Medium",
      zones: [{ label: "zone-a", value: "zone-a" }],
      cacheInstance: redisInstanceIds[0],
      replicas: 0,
      enableBackups: false,
      notes: "",
    });
  });

  test("sends every filled value with its type converted, as before", async ({ page }) => {
    await openCreateForm(page);
    await fillRequiredFields(page);
    await input(page, "notes").fill("Orders cluster");
    await page.getByTestId("submit-button").click();

    await expect(page.getByTestId("drawer-title")).toHaveCount(0);
    expect(state.createBodies).toHaveLength(1);
    expect(state.createBodies[0]).toMatchObject({
      serviceId: "service-parameter-fallback",
      servicePlanId: "plan-parameter-fallback",
      subscriptionId: "subscription-parameter-fallback",
      resourceId: "resource-parameter-fallback",
      cloudProvider: "aws",
      requestParams: {
        dbPassword: "Passw0rd!",
        tier: "Medium",
        zones: [
          { label: "zone-a", value: "zone-a" },
          { label: "zone-b", value: "zone-b" },
        ],
        cacheInstance: redisInstanceIds[0],
        replicas: 3,
        enableBackups: true,
        notes: "Orders cluster",
      },
    });
  });

  test("opens the modify form clean after the create form was used and closed", async ({ page }) => {
    state.instance = createModifyRequiredInstance();
    state.schema = modifyRequiredResourceSchema;
    state.includeRedis = false;
    state.offering = parameterFallbackServiceOfferingResponse;

    // Use the create form: type a password, reveal it, pick a select value, then cancel.
    await openCreateForm(page);
    await input(page, "dbPassword").pressSequentially("create-secret");
    await toggle(page).first().click();
    await expect(input(page, "dbPassword")).toHaveValue("create-secret");
    await pickOption(page, "instanceSize", "Large");
    await input(page, "adminEmail").fill("create@example.com");
    await page.getByTestId("cancel-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveCount(0);

    // Open the modify form of the instance without reloading the page.
    await page.getByRole("link", { name: parameterFallbackIds.instance }).click();
    await expect(
      page.getByTestId(new InstanceDetailsPage(page).dataTestIds.instanceDetails.outputParametersTable)
    ).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId("actions-select").click();
    await page.getByTestId("modify-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveText("Modify Deployment Instance");
    await expect(input(page, "notes")).toBeVisible();

    // Hidden required fields start empty, with the modify-only placeholder, hint and disabled Show toggle.
    const password = input(page, "dbPassword");
    await expect(password).toHaveValue("");
    await expect(password).toHaveAttribute("placeholder", PASSWORD_PLACEHOLDER);
    await expect(page.getByTestId("hint-dbPassword")).toHaveText(HINT);
    const modifyToggle = page.getByTestId("requestParams.dbPassword-visibility-toggle");
    await expect(modifyToggle).toHaveAttribute("aria-disabled", "true");
    await modifyToggle.hover();
    await expect(page.getByRole("tooltip", { name: "The current value can't be shown" })).toBeVisible();

    await expect(input(page, "adminEmail")).toHaveValue("");
    await expect(input(page, "adminEmail")).toHaveAttribute("placeholder", HIDDEN_PLACEHOLDER);
    await expect(page.getByTestId("instanceSize-select").locator("input")).toHaveValue("");
    await expect(page.getByText("create-secret")).toHaveCount(0);
    await expect(page.getByText("create@example.com")).toHaveCount(0);
    await expect(summaryCard(page).getByText("Large", { exact: true })).toHaveCount(0);

    // An unrelated change saves, and nothing from the create form is sent.
    await input(page, "notes").fill("Updated notes");
    await page.getByTestId("submit-button").click();
    await expect(page.getByTestId("drawer-title")).toHaveCount(0);
    expect(state.updateBodies).toHaveLength(1);
    expect(state.updateBodies[0].requestParams).toEqual({ notes: "Updated notes" });
    expect(state.createBodies).toHaveLength(0);
  });
});
