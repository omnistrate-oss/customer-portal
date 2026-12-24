import type { Page } from "@playwright/test";
import { PageURLs } from "page-objects/pages";
import { expect, test } from "test-fixtures/har-test";

import { createMockPortalState, mockPortalApi } from "./mock-portal-api";
import { createParameterFallbackInstance } from "./resource-instance-parameter-fallback-fixtures";

test.describe.configure({ mode: "serial" });

test.describe("Set a password after signing in with an identity provider", () => {
  test.beforeEach(async ({ context, page, baseURL }) => {
    await context.addCookies([
      { name: "omnistrate_refresh_token", value: "mock-refresh-token", url: baseURL!, httpOnly: true },
      { name: "omnistrate_logged_in", value: "true", url: baseURL! },
    ]);
    await page.addInitScript(() => localStorage.setItem("loggedInUsingSSO", "true"));
    await mockPortalApi(page, createMockPortalState(createParameterFallbackInstance({}), {}));
  });

  const requestSetupLink = async (page: Page) => {
    await page.goto(PageURLs.settings);
    // The request sends this email, so wait until it has loaded
    await expect(page.getByText("modify-test@example.com")).toBeVisible();
    await page.getByRole("tab", { name: "Password" }).click();
    await page.getByRole("button", { name: "click here" }).click();
  };

  test("renews an expired session and sends the request again", async ({ page }) => {
    let isSessionRenewed = false;
    const requests: unknown[] = [];
    await page.route("/api/refresh-token", (route) => {
      isSessionRenewed = true;
      return route.fulfill({ json: {} });
    });
    // Without a leading "**", only a request to the portal itself matches, not one to the API's address
    await page.route("/api/reset-password", (route) => {
      requests.push(route.request().postDataJSON());
      return isSessionRenewed
        ? route.fulfill({ status: 200 })
        : route.fulfill({ status: 401, json: { message: "Not authenticated" } });
    });

    await requestSetupLink(page);

    await expect(page.getByText("We have emailed you a link to set your password.")).toBeVisible();
    expect(requests).toEqual([{ email: "modify-test@example.com" }, { email: "modify-test@example.com" }]);
    await expect(page).toHaveURL(PageURLs.settings);
  });

  test("shows an error when the request fails", async ({ page }) => {
    await page.route("/api/reset-password", (route) =>
      route.fulfill({ status: 500, json: { message: "Something went wrong. Please retry" } })
    );

    await requestSetupLink(page);

    await expect(page.getByText("Something went wrong. Please retry")).toBeVisible();
    await expect(page.getByRole("button", { name: "click here" })).toBeEnabled();
  });
});
