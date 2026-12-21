import { randomBytes } from "crypto";
import { InstancesPage } from "page-objects/instances-page";
import { ApiFixture } from "test-fixtures/api-fixture";
import { test } from "test-fixtures/har-test";
import { BackendSetupGuard, skipOnBackendError } from "test-utils/backend-error";
import { registerSoftFailureRecorder } from "test-utils/soft-failure-tracker";

registerSoftFailureRecorder();

import { ResourceInstance } from "src/types/resourceInstance";

const logPrefix = "Instances -> Operational Tests";
const guard = new BackendSetupGuard("deployments/instances/operational-tests.spec.ts");
// createInstance is a direct HTTP call, so cache it in a fixture — replay mode
// reuses the recorded instance ID which the HAR already references in list/describe responses.
const instanceFixture = new ApiFixture("operational-tests");

test.describe.configure({ mode: "serial" });

test.describe("Instances Page - Operational Tests", () => {
  let instancesPage: InstancesPage, instance: ResourceInstance;

  test.beforeEach(async ({ page }) => {
    test.skip(guard.setupFailed, `Skipping: ${guard.failureMessage}`);
    instancesPage = new InstancesPage(page);
    await skipOnBackendError(test, () => instancesPage.navigate());

    if (!instance) {
      try {
        instance = await instanceFixture.getOrCreate("postgres-instance", async () => {
          const apiClient = instancesPage.apiClient;
          const serviceOffering = (await apiClient.listServiceOffering()).find((offering) =>
            offering.serviceName.startsWith("SaaSBuilder Postgres DT - ")
          );
          if (!serviceOffering) {
            throw new Error("Service Offering not found");
          }

          // Resolve the subscription live and subscribe if it's missing: an empty subscriptionId
          // makes create return 428.
          const subscriptions = await apiClient.listSubscriptions();
          const subscriptionId =
            subscriptions.find(
              (sub) =>
                sub.serviceId === serviceOffering.serviceId && sub.productTierId === serviceOffering.productTierID
            )?.id ?? (await apiClient.createSubscription(serviceOffering.serviceId, serviceOffering.productTierID));

          const {
            serviceProviderId,
            serviceURLKey,
            serviceAPIVersion,
            serviceEnvironmentURLKey,
            serviceModelURLKey,
            productTierURLKey,
            resourceParameters,
          } = serviceOffering;

          return apiClient.createInstance(
            serviceProviderId,
            serviceURLKey,
            serviceAPIVersion,
            serviceEnvironmentURLKey,
            serviceModelURLKey,
            productTierURLKey,
            resourceParameters?.[0].urlKey,
            subscriptionId,
            {
              cloud_provider: "aws",
              network_type: "INTERNAL",
              region: "ap-south-1",
              requestParams: {
                password: randomBytes(16).toString("hex"),
                username: "username",
              },
            }
          );
        });

        console.log("Instance created:", instance?.id);
      } catch (e) {
        // Only BackendErrors (429s, 5xx, the offerings list's "service not found") skip; anything else fails.
        guard.handleError(e, "beforeEach");
        test.skip(true, `Skipping: ${guard.failureMessage}`);
      }
    }
  });

  test("Wait for Running Instance -> Reboot an Instance", async () => {
    if (!instance?.id) {
      test.skip(true, `${logPrefix} Instance ID is not present`);
      return;
    }

    await skipOnBackendError(test, async () => {
      await instancesPage.waitForStatus(instance.id!, "Running", logPrefix);
    });
    await skipOnBackendError(test, async () => {
      await instancesPage.rebootInstance(instance.id!);
      await instancesPage.waitForStatus(instance.id!, "Restarting", logPrefix);
    });
  });

  test("Wait for Running Instance -> Modify an Instance", async ({ page }) => {
    // The modify form fetches a resource-parameters schema whose URL includes a
    // service-offering id. The UI picks that id from a list of 100+ offerings and
    // the selection isn't stable between record and replay, so the schema URL in
    // the HAR often doesn't match what the app requests on replay. Record mode
    // still validates the full flow against a real backend.
    test.skip(process.env.HAR_MODE?.toLowerCase() === "replay", "Modify flow is non-deterministic in HAR replay");

    if (!instance?.id) {
      test.skip(true, `${logPrefix} Instance ID is not present`);
      return;
    }

    await skipOnBackendError(test, async () => {
      await instancesPage.waitForStatus(instance.id!, "Running", logPrefix);
    });

    // The plan's password is required but the API never returns it, so the form can't show it. Changing only the
    // username, without typing the password, must be accepted.
    await instancesPage.selectInstance(instance.id!);
    await page.getByTestId("modify-button").click();
    await page.waitForLoadState("networkidle");
    await page.getByTestId("username-input").fill("username_only_update");

    await skipOnBackendError(test, async () => {
      await instancesPage.submitModifyForm(instance.id!);
      await instancesPage.waitForStatus(instance.id!, "Deploying", logPrefix);
      await instancesPage.waitForStatus(instance.id!, "Running", logPrefix);
    });

    await instancesPage.selectInstance(instance.id!);

    await page.getByTestId("modify-button").click();
    await page.waitForLoadState("networkidle");

    await page.getByTestId("password-input").fill(randomBytes(18).toString("base64url"));
    await page.getByTestId("username-input").fill("new_username");

    await page.waitForTimeout(5000);

    await skipOnBackendError(test, async () => {
      await instancesPage.submitModifyForm(instance.id!);
      await instancesPage.waitForStatus(instance.id!, "Deploying", logPrefix);
    });
  });
});
