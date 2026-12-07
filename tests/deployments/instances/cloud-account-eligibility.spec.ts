import {
  getDeploymentReadinessByAccountConfigId,
  getPendingUpdateAccountConfigIds,
  isCloudAccountDeploymentEligible,
} from "app/(dashboard)/instances/utils/cloudAccountEligibility";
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

test.describe("Cloud account deployment eligibility", () => {
  test("shows READY without requesting account configuration readiness", () => {
    const instance = createCloudAccountInstance({ status: "READY", accountConfigId: "ac-ready" });

    expect(getPendingUpdateAccountConfigIds([instance])).toEqual([]);
    expect(isCloudAccountDeploymentEligible(instance, {})).toBe(true);
  });

  test("shows PENDING_UPDATE only when isDeploymentReady is explicitly true", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-pending" });
    const readiness = getDeploymentReadinessByAccountConfigId(
      ["ac-pending"],
      [
        {
          data: { isDeploymentReady: true } as AccountConfig,
          isError: false,
          isFetching: false,
          isPending: false,
        },
      ]
    );

    expect(getPendingUpdateAccountConfigIds([instance])).toEqual(["ac-pending"]);
    expect(readiness).toEqual({ "ac-pending": true });
    expect(isCloudAccountDeploymentEligible(instance, readiness)).toBe(true);
  });

  test("hides PENDING_UPDATE when isDeploymentReady is false", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-pending" });
    const readiness = getDeploymentReadinessByAccountConfigId(
      ["ac-pending"],
      [
        {
          data: { isDeploymentReady: false } as AccountConfig,
          isError: false,
          isFetching: false,
          isPending: false,
        },
      ]
    );

    expect(readiness).toEqual({});
    expect(isCloudAccountDeploymentEligible(instance, readiness)).toBe(false);
  });

  test("hides PENDING_UPDATE while the readiness request is pending", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-pending" });
    const readiness = getDeploymentReadinessByAccountConfigId(
      ["ac-pending"],
      [
        {
          data: { isDeploymentReady: true } as AccountConfig,
          isError: false,
          isFetching: false,
          isPending: true,
        },
      ]
    );

    expect(readiness).toEqual({});
    expect(isCloudAccountDeploymentEligible(instance, readiness)).toBe(false);
  });

  test("hides PENDING_UPDATE while the readiness request is fetching", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-pending" });
    const readiness = getDeploymentReadinessByAccountConfigId(
      ["ac-pending"],
      [
        {
          data: { isDeploymentReady: true } as AccountConfig,
          isError: false,
          isFetching: true,
          isPending: false,
        },
      ]
    );

    expect(readiness).toEqual({});
    expect(isCloudAccountDeploymentEligible(instance, readiness)).toBe(false);
  });

  test("hides PENDING_UPDATE when the readiness response is missing", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-pending" });
    const readiness = getDeploymentReadinessByAccountConfigId(
      ["ac-pending"],
      [{ data: undefined, isError: false, isFetching: false, isPending: false }]
    );

    expect(readiness).toEqual({});
    expect(isCloudAccountDeploymentEligible(instance, readiness)).toBe(false);
  });

  test("hides PENDING_UPDATE when isDeploymentReady is missing from the response", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-pending" });
    const readiness = getDeploymentReadinessByAccountConfigId(
      ["ac-pending"],
      [
        {
          data: {} as AccountConfig,
          isError: false,
          isFetching: false,
          isPending: false,
        },
      ]
    );

    expect(readiness).toEqual({});
    expect(isCloudAccountDeploymentEligible(instance, readiness)).toBe(false);
  });

  test("hides PENDING_UPDATE when the readiness request fails", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-pending" });
    const readiness = getDeploymentReadinessByAccountConfigId(
      ["ac-pending"],
      [
        {
          data: { isDeploymentReady: true } as AccountConfig,
          isError: true,
          isFetching: false,
          isPending: false,
        },
      ]
    );

    expect(readiness).toEqual({});
    expect(isCloudAccountDeploymentEligible(instance, readiness)).toBe(false);
  });

  test("hides PENDING_UPDATE when cloud_provider_account_config_id is missing", () => {
    const instance = createCloudAccountInstance({ status: "PENDING_UPDATE" });

    expect(getPendingUpdateAccountConfigIds([instance])).toEqual([]);
    expect(isCloudAccountDeploymentEligible(instance, {})).toBe(false);
  });

  for (const status of ["RUNNING", "PENDING", "VERIFYING", "FAILED", "DELETING", "DELETED"]) {
    test(`hides ${status} regardless of deployment readiness`, () => {
      const instance = createCloudAccountInstance({ status, accountConfigId: `ac-${status.toLowerCase()}` });

      expect(isCloudAccountDeploymentEligible(instance, { [`ac-${status.toLowerCase()}`]: true })).toBe(false);
    });
  }

  test("hides an instance with a missing status", () => {
    const instance = createCloudAccountInstance({ accountConfigId: "ac-missing-status" });

    expect(isCloudAccountDeploymentEligible(instance, { "ac-missing-status": true })).toBe(false);
  });

  test("requests each valid PENDING_UPDATE account configuration only once", () => {
    const instances = [
      createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-one" }),
      createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-one" }),
      createCloudAccountInstance({ status: "PENDING_UPDATE", accountConfigId: "ac-two" }),
      createCloudAccountInstance({ status: "PENDING_UPDATE" }),
      createCloudAccountInstance({ status: "READY", accountConfigId: "ac-ready" }),
      createCloudAccountInstance({ status: "FAILED", accountConfigId: "ac-failed" }),
    ];

    expect(getPendingUpdateAccountConfigIds(instances)).toEqual(["ac-one", "ac-two"]);
  });
});
