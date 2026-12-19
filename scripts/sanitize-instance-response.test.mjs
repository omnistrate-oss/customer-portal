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

test("removes the monitoring credentials for the console layout", () => {
  const describe = sanitizeInstancePayload(instance, { stripMetricsCredentials: true });
  assert.deepEqual(describe.productTierFeatures.METRICS, { enabled: true });
  const list = sanitizeInstancePayload({ resourceInstances: [instance] }, { stripMetricsCredentials: true });
  assert.doesNotMatch(JSON.stringify(list), /shown-to-customer|DO-NOT-SHOW/);
});

test("removes the Kafka admin password and keeps the public CA certificate", () => {
  const kafka = {
    id: "instance-2",
    result_params: {
      adminUsername: "admin",
      bootstrapServers: "kafka.example:9094",
      clusterCaCert: "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----",
    },
    launch_input_params: { adminPassword: "DO-NOT-SHOW", deploymentMode: "ha", allowedSourceRanges: "" },
  };
  const describe = sanitizeInstancePayload(kafka);
  assert.doesNotMatch(JSON.stringify(describe), /DO-NOT-SHOW/);
  assert.equal(describe.result_params.clusterCaCert, kafka.result_params.clusterCaCert);
  assert.equal(describe.result_params.adminUsername, "admin");
  assert.equal(describe.launch_input_params.deploymentMode, "ha");
  assert.ok(isInstanceEndpoint("/2022-09-01-00/resource-instance/sp/kafka/v1/dev/hosted/tier/kafka/instance-2"));
});

test("removes the ClickHouse admin password and keeps the endpoints", () => {
  const clickhouse = {
    id: "instance-3",
    result_params: {
      adminUsername: "admin",
      httpsEndpoint: "https://clickhouse.example:8443",
      nativeEndpoint: "clickhouse.example:9440",
      adminPassword: "DO-NOT-SHOW",
    },
    launch_input_params: {
      adminPassword: "DO-NOT-SHOW",
      backupSecretKey: "DO-NOT-SHOW",
      backupAccessKeyId: "DO-NOT-SHOW",
      deploymentMode: "ha",
      networkAccess: "public",
    },
  };
  const describe = sanitizeInstancePayload(clickhouse);
  assert.doesNotMatch(JSON.stringify(describe), /DO-NOT-SHOW/);
  assert.equal(describe.result_params.httpsEndpoint, clickhouse.result_params.httpsEndpoint);
  assert.equal(describe.result_params.nativeEndpoint, clickhouse.result_params.nativeEndpoint);
  assert.equal(describe.launch_input_params.networkAccess, "public");
});

test("keeps only the named result parameters when asked, and never launch input credentials", () => {
  const record = {
    id: "instance-2",
    result_params: { rootUser: "admin", rootPassword: "exported-secret", postgresqlPassword: "DO-NOT-SHOW" },
    launch_input_params: { rootPassword: "DO-NOT-SHOW" },
  };
  const kept = sanitizeInstancePayload(record, { keepResultParams: ["rootPassword", "adminPassword"] });
  assert.equal(kept.result_params.rootPassword, "exported-secret");
  assert.equal(kept.result_params.rootUser, "admin");
  assert.equal(kept.result_params.postgresqlPassword, undefined);
  assert.equal(kept.launch_input_params.rootPassword, undefined);
  const stripped = sanitizeInstancePayload(record);
  assert.doesNotMatch(JSON.stringify(stripped), /exported-secret|DO-NOT-SHOW/);
});
