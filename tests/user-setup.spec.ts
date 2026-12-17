import { PageURLs } from "page-objects/pages";
import { SigninPage } from "page-objects/signin-page";
import path from "path";
import { expect, test as setup } from "test-fixtures/har-test";
import { GlobalStateManager } from "test-utils/global-state-manager";

const authFile = path.join(__dirname, "../playwright/auth/user.json");

setup("Authenticate User", async ({ page }) => {
  console.log("Authenticating user");

  const signinPage = new SigninPage(page);

  await signinPage.navigate();
  await page.getByRole("button", { name: "Reject All" }).click();

  const [signinResponse] = await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/signin"
    ),
    signinPage.signInWithPassword(),
  ]);

  expect(signinResponse.status()).toBe(200);
  console.log("User signin successful!");

  // Read the httpOnly token from browser cookies (Playwright can access httpOnly cookies)
  const cookies = await page.context().cookies();
  const tokenCookie = cookies.find((c) => c.name === "omnistrate_token");
  expect(!!tokenCookie?.value).toBe(true);
  GlobalStateManager.setState({ userToken: tokenCookie!.value });

  await page.waitForURL(PageURLs.instances);
  await page.context().storageState({ path: authFile });

  console.log("User setup complete!");
});
