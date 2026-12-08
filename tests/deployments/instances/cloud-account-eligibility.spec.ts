import {
  getPendingUpdateAccountConfigIds,
  isCloudAccountDeploymentEligible,
  isCloudAccountInScope,
} from "app/(dashboard)/instances/utils/cloudAccountEligibility";
import { expect, test } from "test-fixtures/har-test";

import type { AccountConfig } from "src/types/account-config";
import type { ResourceInstance } from "src/types/resourceInstance";
import type { Subscription } from "src/types/subscription";

const createCloudAccountInstance = ({
  status,
  accountConfigId,
}: {
  status?: string;
  accountConfigId?: string;
}): ResourceInstance =>
  ({
    status,
    result_params: accountConfigId ? { cloud_provider_account_config_id: accountConfigId } : {},
  }) as ResourceInstance;

const createAccountConfig = (isDeploymentReady?: boolean): AccountConfig =>
  ({ status: "PENDING_UPDATE", isDeploymentReady }) as AccountConfig;

test.describe("Cloud account deployment eligibility", () => {
  test("shows READY without requesting the account configuration", () => {
    const instance = createCloudAccountInstance({ status: "READY", accountConfigId: "ac-1" });

    expect(getPendingUpdateAccountConfigIds([instance])).toEqual([]);
    expect(isCloudAccountDeploymentEligible(instance, {})).toBe(true);
  });

  test("requests the account configuration for PENDING_UPDATE", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-1" });

    expect(getPendingUpdateAccountConfigIds([instance])).toEqual(["ac-1"]);
  });

  test("shows PENDING_UPDATE when isDeploymentReady is true", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-1" });

    expect(isCloudAccountDeploymentEligible(instance, { "ac-1": createAccountConfig(true) })).toBe(true);
  });

  test("hides PENDING_UPDATE when isDeploymentReady is false", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-1" });

    expect(isCloudAccountDeploymentEligible(instance, { "ac-1": createAccountConfig(false) })).toBe(false);
  });

  test("hides PENDING_UPDATE when isDeploymentReady is missing", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-1" });

    expect(isCloudAccountDeploymentEligible(instance, { "ac-1": createAccountConfig() })).toBe(false);
  });

  test("hides PENDING_UPDATE until the account configuration loads or when the request fails", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-1" });

    expect(isCloudAccountDeploymentEligible(instance, {})).toBe(false);
  });

  test("hides PENDING_UPDATE without cloud_provider_account_config_id", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE" });

    expect(getPendingUpdateAccountConfigIds([instance])).toEqual([]);
    expect(isCloudAccountDeploymentEligible(instance, {})).toBe(false);
  });

  for (const status of ["RUNNING", "PENDING", "VERIFYING", "FAILED", "DELETING", "DELETED"]) {
    test(`hides ${status} without requesting the account configuration`, () => {
      const instance = createCloudAccountInstance({ status, accountConfigId: "ac-1" });

      expect(getPendingUpdateAccountConfigIds([instance])).toEqual([]);
      expect(isCloudAccountDeploymentEligible(instance, { "ac-1": createAccountConfig(true) })).toBe(false);
    });
  }

  test("hides an instance with a missing status", () => {
    const instance = createCloudAccountInstance({ accountConfigId: "ac-1" });

    expect(isCloudAccountDeploymentEligible(instance, { "ac-1": createAccountConfig(true) })).toBe(false);
  });

  test("requests each PENDING_UPDATE account configuration only once", () => {
    const instances = [
      createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-one" }),
      createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-one" }),
      createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-two" }),
      createCloudAccountInstance({ status: "PENDING_UPDATE" }),
      createCloudAccountInstance({ status: "READY", accountConfigId: "ac-ready" }),
      createCloudAccountInstance({ status: "RUNNING", accountConfigId: "ac-running" }),
    ];

    expect(getPendingUpdateAccountConfigIds(instances)).toEqual(["ac-one", "ac-two"]);
  });
  test.describe("selected Product, Plan and Subscription scope", () => {
    const scope = { serviceId: "s-1", servicePlanId: "pt-1", subscriptionId: "sub-1" };
    const subscriptionsObj = {
      "sub-1": { id: "sub-1", serviceId: "s-1", productTierId: "pt-1" } as Subscription,
      "sub-2": { id: "sub-2", serviceId: "s-1", productTierId: "pt-2" } as Subscription,
    };
    const withSubscription = (subscriptionId: string) =>
      ({
        ...createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-1" }),
        subscriptionId,
      }) as ResourceInstance;

    test("includes a cloud account of the selected subscription, product and plan", () => {
      expect(isCloudAccountInScope(withSubscription("sub-1"), scope, subscriptionsObj)).toBe(true);
    });

    test("excludes a cloud account of another subscription", () => {
      expect(isCloudAccountInScope(withSubscription("sub-2"), scope, subscriptionsObj)).toBe(false);
    });

    test("excludes when the subscription is for another plan or product", () => {
      expect(
        isCloudAccountInScope(withSubscription("sub-1"), { ...scope, servicePlanId: "pt-2" }, subscriptionsObj)
      ).toBe(false);
      expect(isCloudAccountInScope(withSubscription("sub-1"), { ...scope, serviceId: "s-2" }, subscriptionsObj)).toBe(
        false
      );
    });

    test("excludes everything until product, plan and subscription are selected", () => {
      expect(isCloudAccountInScope(withSubscription("sub-1"), { ...scope, subscriptionId: "" }, subscriptionsObj)).toBe(
        false
      );
      expect(isCloudAccountInScope(withSubscription("sub-1"), { ...scope, servicePlanId: "" }, subscriptionsObj)).toBe(
        false
      );
    });
  });
});
