import type { Response } from "@playwright/test";
import { InstanceDetailsPage } from "page-objects/instance-details-page";
import { InstancesPage } from "page-objects/instances-page";
import { readRecordedServiceOffering } from "test-fixtures/har-replay";
import { expect, test } from "test-fixtures/har-test";
import {
  TestConnectivityTab,
  TestEventsTab,
  TestInstanceDetailsTab,
  TestInstanceOverview,
  // TestLiveLogsTab,
  // TestMetricsTab,
  TestNodesTab,
} from "test-fixtures/utils/instance-details-tabs";
import { skipOnBackendError } from "test-utils/backend-error";
import { GlobalStateManager } from "test-utils/global-state-manager";
import { registerSoftFailureRecorder } from "test-utils/soft-failure-tracker";

registerSoftFailureRecorder();

import { ResourceInstance } from "src/types/resourceInstance";

const logPrefix = "Instances -> Basic Tests ->";

// The details page fetches the describe and `/service-offering/.../instance/<id>` together; match only the describe
const isInstanceDescribe = (instanceId: string) => (response: Response) => {
  const endpoint = new URL(response.url()).searchParams.get("endpoint") ?? "";
  return (
    endpoint.startsWith("/2022-09-01-00/resource-instance/") && endpoint.endsWith(`/${instanceId}`) && response.ok()
  );
};

test.describe.configure({ mode: "serial" });

test.describe("Instances Page - Basic Lifecycle Tests", () => {
  let instancesPage: InstancesPage,
    instanceDetailsPage: InstanceDetailsPage,
    instance: ResourceInstance,
    instanceId: string;

  test.beforeEach(async ({ page }) => {
    instancesPage = new InstancesPage(page);
    instanceDetailsPage = new InstanceDetailsPage(page);
    await skipOnBackendError(test, () => instancesPage.navigate());
    await page.waitForLoadState("networkidle");
  });

  test("Overall Structure and Elements + Create a Postgres DT Instance", async ({ page, harMode, harFilePath }) => {
    const dataTestIds = instancesPage.dataTestIds;

    // Expect the Refresh, Stop, Start, Modify, Delete, Create, and Actions Menu to be Visible
    await expect(page.getByTestId(dataTestIds.refreshButton)).toBeVisible();
    await expect(page.getByTestId(dataTestIds.stopButton)).toBeVisible();
    await expect(page.getByTestId(dataTestIds.startButton)).toBeVisible();
    await expect(page.getByTestId(dataTestIds.modifyButton)).toBeVisible();
    await expect(page.getByTestId(dataTestIds.deleteButton)).toBeVisible();
    await expect(page.getByTestId(dataTestIds.createButton)).toBeVisible();
    await expect(page.getByTestId(dataTestIds.actionsMenu)).toBeVisible();

    const date = GlobalStateManager.getDate() || "";
    const recordedOffering =
      harMode === "replay" ? readRecordedServiceOffering(harFilePath, "SaaSBuilder Postgres DT - ") : undefined;
    const productName = recordedOffering?.serviceName || `SaaSBuilder Postgres DT - ${date}`;
    await page.getByTestId(dataTestIds.createButton).click();

    // Wait for the Form to Load and Click the Service Name Dropdown
    await page.getByTestId(dataTestIds.serviceNameSelect).click();
    if (recordedOffering) {
      await page.locator(`[role="option"][data-value="${recordedOffering.serviceId}"]`).click();
    } else {
      await page.getByRole("option", { name: productName }).click();
    }

    // If the Subscribe Button is Visible, Click it
    const subscribeButton = page.getByTestId("subscribe-button");
    if (await subscribeButton.isVisible()) {
      await subscribeButton.click();
    }

    await page.getByTestId(dataTestIds.gcpCard).click();
    await page.getByTestId(dataTestIds.regionSelect).click();
    await page.getByRole("option", { name: "us-central1" }).click();
    await page.getByTestId("private-radio").click();

    await page.waitForTimeout(5000);
    await skipOnBackendError(test, async () => {
      instanceId = await instancesPage.submitCreateForm();
    });
    console.log(logPrefix, "Instance ID:", instanceId);

    await page.getByTestId(dataTestIds.closeInstructionsButton).click();
    await instancesPage.search(instanceId);
    await expect(page.getByTestId(instanceId)).toBeVisible();

    await instancesPage.search("no-matching-instance");
    await expect(page.getByTestId(instanceId)).toHaveCount(0);

    await instancesPage.search("");
    await instancesPage.applyMultiSelectFilter("product-name", [productName]);
    await expect(instancesPage.filterChip(`Product Name: ${productName}`)).toBeVisible();

    await page.getByTestId("search-in-filter-input").press("Backspace");
    await expect(instancesPage.filterChip(`Product Name: ${productName}`)).toHaveCount(0);
  });

  test("Wait for Running Instance -> Test Running State", async ({ page }) => {
    await skipOnBackendError(test, async () => {
      await instancesPage.waitForStatus(instanceId, "Running", logPrefix);
    });

    const [instanceDetails] = await Promise.all([
      page.waitForResponse(isInstanceDescribe(instanceId)),
      instancesPage.navigateToInstanceDetails(instanceId),
    ]);

    instance = await instanceDetails.json();
    console.info(logPrefix, "Instance details received");

    await TestInstanceOverview(instanceDetailsPage, instance);
    await TestInstanceDetailsTab(instanceDetailsPage, instance, "postgres");
    await TestConnectivityTab(instanceDetailsPage, instance, "postgres");
    await TestNodesTab(instanceDetailsPage, instance);
    // await TestMetricsTab(instanceDetailsPage, instance); Legacy Metrics are Not Working, we're moving to Grafana Dashboards
    // await TestLiveLogsTab(instanceDetailsPage, instance); Live Logs are Not Working for Postgres DT, need to Investigate Further
    await TestEventsTab(instanceDetailsPage, instance);
  });

  test("Stop Instance -> Test Stopped State", async ({ page }) => {
    await skipOnBackendError(test, async () => {
      await instancesPage.stopInstance(instanceId);
      await instancesPage.waitForStatus(instanceId, "Stopped", logPrefix);
    });

    const [instanceDetails] = await Promise.all([
      page.waitForResponse(isInstanceDescribe(instanceId)),
      instancesPage.navigateToInstanceDetails(instanceId),
    ]);

    instance = await instanceDetails.json();
    console.info(logPrefix, "Instance details received");

    await TestInstanceOverview(instanceDetailsPage, instance);
    await TestInstanceDetailsTab(instanceDetailsPage, instance, "postgres");
    await TestConnectivityTab(instanceDetailsPage, instance, "postgres");
    await TestNodesTab(instanceDetailsPage, instance);
    // await TestMetricsTab(instanceDetailsPage, instance); Legacy Metrics are Not Working, we're moving to Grafana Dashboards
    // await TestLiveLogsTab(instanceDetailsPage, instance); Live Logs are Not Working for Postgres DT, need to Investigate Further
    await TestEventsTab(instanceDetailsPage, instance);
  });

  test("Delete Instance", async () => {
    await skipOnBackendError(test, async () => {
      await instancesPage.deleteInstance(instanceId);
      await instancesPage.waitForStatus(instanceId, "Deleting", logPrefix);
    });
  });
});
