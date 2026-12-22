import {
  getPendingUpdateAccountConfigIds,
  isCloudAccountDeploymentEligible,
} from "app/(dashboard)/instances/cloudAccountEligibility";
import { expect, test } from "test-fixtures/har-test";

import type { AccountConfig } from "src/types/account-config";
import type { ResourceInstance } from "src/types/resourceInstance";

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

    // Decision CP-1: an account that is still loading, or failed to load, must stay hidden.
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
});
