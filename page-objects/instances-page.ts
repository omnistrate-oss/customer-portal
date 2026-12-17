import { expect, Locator, Page, Request, Response } from "@playwright/test";
import { BackendError } from "test-utils/backend-error";
import { isReplayMode } from "test-utils/har-mode";
import { retryOnRateLimit } from "test-utils/retry-on-rate-limit";
import { testTimeLeft } from "test-utils/test-time-left";
import { isOfferingsListBackendFault, UserAPIClient } from "test-utils/user-api-client";

import { dataTestIds } from "src/constants/testIds/instances-page";

import { PageURLs } from "./pages";

// Replay serves HAR responses instantly, so poll aggressively to consume state
// transitions as fast as React can re-render. In live/record mode, wait 15s
// between polls to match the real backend reconciliation cadence.
const defaultPollingInterval = () => (isReplayMode() ? 300 : 15000);

const OFFERINGS_LIST_ENDPOINT = "/2022-09-01-00/service-offering";
// Create posts to the resource's path (7 segments after resource-instance); no other request on the page has one.
const CREATE_ENDPOINT = /^\/2022-09-01-00\/resource-instance(?:\/[^/]+){7}$/;

// The instance's path, plus the action's suffix (`/stop`, `/restart`, or nothing for Modify and Delete)
const isInstanceEndpoint = (endpoint: string, instanceId: string, suffix: string) =>
  endpoint.startsWith("/2022-09-01-00/resource-instance/") && endpoint.endsWith(`/${instanceId}${suffix}`);

// 429s and 5xx are the backend's problem.
const statusError = (message: string, status: number) =>
  status === 429 || status >= 500 ? new BackendError(message) : new Error(message);

// Outside replay, a poll also stops a minute (a poll round with room to spare) before the test would time out, so a
// slow backend ends in a [backend] skip rather than a test timeout. Replay has no backend, so its polls run on.
const pollBudget = (timeout: number) => {
  const startTime = Date.now();
  const budget = isReplayMode() ? timeout : Math.min(timeout, testTimeLeft() - 60_000);
  return {
    isOpen: () => Date.now() - startTime < budget,
    // Added to the poll's timeout error
    stopNote: () =>
      budget < timeout
        ? `: stopped polling after ${Math.round((Date.now() - startTime) / 1000)} s to fit the test's time budget`
        : "",
  };
};

export class InstancesPage {
  page: Page;
  apiClient = new UserAPIClient();

  dataTestIds = dataTestIds;

  pageElements = {
    launchingInstanceDialogTitle: "Launching Your Instance",
  };

  constructor(page: Page) {
    this.page = page;
  }

  /**
   * Dismisses any blocking overlays (Next.js dev overlay, MUI dialogs, etc.)
   * that might intercept pointer events and cause click failures.
   */
  async dismissBlockingOverlays() {
    // Remove Next.js dev overlay portals that intercept pointer events
    await this.page.evaluate(() => {
      document.querySelectorAll("nextjs-portal").forEach((el) => el.remove());
    });

    // Press Escape to close any open MUI dialogs, menus, or popovers
    await this.page.keyboard.press("Escape");

    // Small wait to let any closing animations finish
    await this.page.waitForTimeout(300);
  }

  // Until the offerings, subscriptions and instances load, the table shows a spinner instead of rows,
  // and the create form, which waits on the same data, a spinner instead of fields. The app tries the
  // offerings list up to 4 times, and on Dev each try takes 30-40 s. A page that never loads, or the API
  // error page, is a backend failure only with evidence: offerings list responses other than 401s arrived and
  // every one was a backend fault. Anything else, including a row missing after the data loaded, is a UI failure.
  async navigate() {
    const offeringsResponses: Promise<{ status: number; isBackendFault: boolean }>[] = [];
    const recordOfferingsResponse = (response: Response) => {
      if (new URL(response.url()).searchParams.get("endpoint") !== OFFERINGS_LIST_ENDPOINT) return;
      const status = response.status();
      offeringsResponses.push(
        isOfferingsListBackendFault(response).then(
          (isBackendFault) => ({ status, isBackendFault }),
          () => ({ status, isBackendFault: false })
        )
      );
    };
    this.page.on("response", recordOfferingsResponse);
    await this.page.goto(PageURLs.instances);

    // The error page a failed dashboard request shows; a render crash shows the same heading but a Reload button.
    const apiErrorPage = this.page.getByRole("button", { name: "Go to Home Page" });
    await expect(this.page.getByTestId(this.dataTestIds.refreshButton).or(apiErrorPage)).toBeVisible({
      timeout: 30_000,
    });
    const loadError = await expect(this.page.locator("table + div").getByRole("progressbar"))
      .toBeHidden({ timeout: 3 * 60_000 })
      .then(
        () => undefined,
        (error: Error) => error
      );
    this.page.off("response", recordOfferingsResponse);

    // Replay has no backend, so its failures stay test failures.
    if (isReplayMode()) {
      if (loadError) throw loadError;
      return;
    }
    const failure = (await apiErrorPage.isVisible())
      ? 'The instances page showed "Something went wrong!"'
      : loadError && "The instances page was still loading after 3 minutes";
    if (!failure) return;

    const responses = await Promise.all(offeringsResponses);
    const labels = responses.map(({ status, isBackendFault }) =>
      isBackendFault && status === 400 ? "400 service not found" : status
    );
    const message = `${failure} (offerings list responses: ${labels.join(", ") || "none"})`;
    // A 401 is an expired session, which the app refreshes before it retries, so it is no evidence either way.
    const evidence = responses.filter(({ status }) => status !== 401);
    throw evidence.length > 0 && evidence.every(({ isBackendFault }) => isBackendFault)
      ? new BackendError(message)
      : new Error(message);
  }

  async search(text: string) {
    await this.page.getByTestId("search-in-filter-input").fill(text);
  }

  async applyMultiSelectFilter(filterKey: string, values: string[]) {
    await this.page.getByTestId("filter-button").click();
    const filterPopover = this.page.locator(".MuiPopover-paper");
    await expect(filterPopover).toBeVisible();
    await filterPopover.getByTestId(`filter-menu-${filterKey}`).click();

    for (const value of values) {
      await filterPopover.getByTestId(`filter-option-${value}`).click();
    }

    await filterPopover.getByRole("button", { name: "Apply" }).click();
    await expect(filterPopover).toHaveCount(0);
  }

  filterChip(label: string): Locator {
    return this.page.getByTestId("filter-button").getByTestId(`filter-chip-${label}`);
  }

  async waitForStatus(
    instanceId: string,
    targetStatus: string,
    logPrefix: string,
    options = {
      timeout: 10 * 60 * 1000, // 10 Minutes Max Timeout
      pollingInterval: defaultPollingInterval(),
    }
  ) {
    const poll = pollBudget(options.timeout);

    while (poll.isOpen()) {
      await this.dismissBlockingOverlays();
      await this.page.getByTestId(this.dataTestIds.refreshButton).click();
      await this.page.waitForLoadState("networkidle");

      // The Status is Inside Row Element with Test ID of the Instance ID
      const row = await this.page.getByTestId(instanceId);
      const status = await row.getByTestId("status").textContent();
      console.log(logPrefix, `Instance ${instanceId} Status: ${status}`);

      if (status === targetStatus) {
        return true;
      }

      if (status === "Failed" && targetStatus !== "Failed") {
        throw new BackendError(`Instance ${instanceId} failed to reach status ${targetStatus}`);
      }

      await this.page.waitForTimeout(options.pollingInterval);
    }

    throw new BackendError(
      `Timeout waiting for instance ${instanceId} to reach status ${targetStatus}${poll.stopNote()}`
    );
  }

  async waitForDelete(
    instanceId: string,
    logPrefix: string,
    options = {
      timeout: 10 * 60 * 1000, // 10 Minutes Max Timeout
      pollingInterval: defaultPollingInterval(),
    }
  ) {
    const poll = pollBudget(options.timeout);

    while (poll.isOpen()) {
      await this.dismissBlockingOverlays();
      await this.page.getByTestId(this.dataTestIds.refreshButton).click();
      await this.page.waitForLoadState("networkidle");

      const row = await this.page.getByTestId(instanceId);

      // Check if the Row is Visible
      const isVisible = await row.isVisible();
      console.log(logPrefix, `Instance ${instanceId} Visibility: ${isVisible}`);

      if (!isVisible) {
        return true;
      }

      await this.page.waitForTimeout(options.pollingInterval);
    }

    throw new BackendError(`Timeout waiting for instance ${instanceId} to be deleted${poll.stopNote()}`);
  }

  async navigateToInstanceDetails(instanceId: string) {
    const row = this.page.getByTestId(instanceId);
    await row.getByText(instanceId).click();
  }

  async selectInstance(instanceId: string) {
    const row = this.page.getByTestId(instanceId);
    await row.getByRole("checkbox").check();
  }

  // Submits the create form and returns the new instance's ID. A 429 is submitted again, because the backend rejected
  // it unprocessed; a 5xx never is, because a create that failed with a 5xx may still have created an instance.
  async submitCreateForm() {
    const response = await this.clickForResponse(
      (endpoint) => CREATE_ENDPOINT.test(endpoint),
      () => this.page.getByTestId(this.dataTestIds.submitButton).click(),
      90_000
    );
    if (!response.ok()) {
      throw statusError(`Create instance failed with ${response.status()}`, response.status());
    }

    // The ID shows once the app has also reloaded the instance list
    const instanceIdInput = this.page.getByTestId(this.dataTestIds.instanceId).locator("input");
    await expect(instanceIdInput).not.toHaveValue("", { timeout: 90_000 });
    return instanceIdInput.inputValue();
  }

  async submitModifyForm(instanceId: string) {
    const response = await this.clickForResponse(
      (endpoint) => isInstanceEndpoint(endpoint, instanceId, ""),
      () => this.page.getByTestId(this.dataTestIds.submitButton).click()
    );
    if (!response.ok()) {
      throw statusError(`Modify instance ${instanceId} failed with ${response.status()}`, response.status());
    }
  }

  async deleteInstance(instanceId: string) {
    await this.selectInstance(instanceId);
    await this.page.getByTestId(this.dataTestIds.deleteButton).click();
    await this.page.locator("#confirmationText").fill("deleteme");
    await this.confirmAction(instanceId, "Delete", "");
  }

  async stopInstance(instanceId: string) {
    await this.selectInstance(instanceId);
    await this.page.getByTestId(this.dataTestIds.stopButton).click();
    await this.page.locator("#confirmationText").fill("stop");
    await this.confirmAction(instanceId, "Stop", "/stop");
  }

  async startInstance(instanceId: string) {
    await this.selectInstance(instanceId);
    await this.page.getByTestId(this.dataTestIds.startButton).click();
  }

  async rebootInstance(instanceId: string) {
    await this.selectInstance(instanceId);
    await this.page.getByTestId(this.dataTestIds.actionsMenu).click();
    await this.page.getByTestId(this.dataTestIds.rebootButton).click();

    await this.page.locator("#confirmationText").fill("reboot");
    await this.confirmAction(instanceId, "Reboot", "/restart");
  }

  // Clicks the dialog's confirm button and waits for the dialog to close.
  private async confirmAction(instanceId: string, buttonName: string, endpointSuffix: string) {
    const response = await this.clickForResponse(
      (endpoint) => isInstanceEndpoint(endpoint, instanceId, endpointSuffix),
      () => this.page.getByRole("dialog").getByRole("button", { name: buttonName, exact: true }).click()
    );
    if (!response.ok()) {
      throw statusError(`${buttonName} instance ${instanceId} failed with ${response.status()}`, response.status());
    }
    await expect(this.page.getByRole("dialog")).toHaveCount(0, { timeout: 2 * 60_000 });
  }

  // Clicks, retrying 429s, and returns the response to the first request for a matching endpoint sent after the click
  // began: opening a form or selecting a row may already have sent a describe GET to the same endpoint. A 401 is
  // skipped, because the API client refreshes the session and retries. Don't match on the method: it is only in the
  // /api/action body, which record mode can read only through a route, and a route makes the HAR keep every body
  // sent meanwhile, which reorders replay.
  private async clickForResponse(
    isEndpoint: (endpoint: string) => boolean,
    click: () => Promise<void>,
    timeout?: number
  ) {
    const requests = new Set<Request>();
    const trackRequest = (request: Request) => {
      if (isEndpoint(new URL(request.url()).searchParams.get("endpoint") ?? "")) requests.add(request);
    };
    this.page.on("request", trackRequest);
    return retryOnRateLimit(
      async () => {
        const [response] = await Promise.all([
          this.page.waitForResponse((response) => requests.has(response.request()) && response.status() !== 401, {
            timeout,
          }),
          click(),
        ]);
        return response;
      },
      4,
      isReplayMode() ? 0 : undefined
    ).finally(() => this.page.off("request", trackRequest));
  }

  async changeCapacity(type: "add" | "remove", instanceId: string, newCapacity: number) {
    await this.selectInstance(instanceId);
    await this.page.getByTestId(this.dataTestIds.actionsMenu).click();
    if (type === "add") {
      await this.page.getByTestId(this.dataTestIds.addCapacityButton).click();
    } else {
      await this.page.getByTestId(this.dataTestIds.removeCapacityButton).click();
    }
    await this.page.getByTestId(this.dataTestIds.capacityInput).fill(newCapacity.toString());
    await this.page.getByTestId(this.dataTestIds.capacitySubmitButton).click();
  }
}
