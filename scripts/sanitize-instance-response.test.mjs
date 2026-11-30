import assert from "node:assert/strict";
import test from "node:test";

import { isInstanceEndpoint, sanitizeInstancePayload } from "../src/server/utils/sanitizeInstanceResponse.ts";

const instance = {
  id: "instance-1",
  result_params: {
    postgresqlUsername: "app",
    postgresqlPassword: "DO-NOT-SHOW",
    rootPassword: "DO-NOT-SHOW",
    memberCount: 1,
  },
  launch_input_params: { appPassword: "DO-NOT-SHOW", appDatabase: "app" },
  productTierFeatures: { METRICS: { enabled: true, instanceOrgPassword: "shown-to-customer" } },
};

test("matches the instance list and per-instance paths", () => {
  assert.ok(isInstanceEndpoint("/2022-09-01-00/resource-instance"));
  assert.ok(isInstanceEndpoint("/2022-09-01-00/resource-instance/sp/sk/v1/dev/hosted/tier/cnpg/instance-1"));
  assert.ok(isInstanceEndpoint("/2022-09-01-00/resource-instance/sp/sk/v1/dev/hosted/tier/cnpg"));
  assert.ok(!isInstanceEndpoint("/2022-09-01-00/resource-instance/instance-1/audit-events"));
  assert.ok(!isInstanceEndpoint("/2022-09-01-00/resource-instance/billing-status"));
});

test("removes credential parameters from list and describe responses", () => {
  const list = sanitizeInstancePayload({ resourceInstances: [instance] });
  assert.doesNotMatch(JSON.stringify(list), /DO-NOT-SHOW/);
  assert.equal(list.resourceInstances[0].result_params.postgresqlUsername, "app");
  assert.equal(list.resourceInstances[0].launch_input_params.appDatabase, "app");
  const describe = sanitizeInstancePayload(instance);
  assert.doesNotMatch(JSON.stringify(describe), /DO-NOT-SHOW/);
});

test("keeps the monitoring credentials that the Monitoring tab shows", () => {
  const describe = sanitizeInstancePayload(instance);
  assert.equal(describe.productTierFeatures.METRICS.instanceOrgPassword, "shown-to-customer");
});
