import assert from "node:assert/strict";
import test from "node:test";

import { isSnapshotEndpoint, sanitizeSnapshotPayload } from "../src/server/utils/sanitizeSnapshotResponse.ts";

const record = {
  snapshotId: "instance-ss-1",
  snapshotType: "ManualSnapshot",
  status: "COMPLETE",
  snapshotMetadata: {
    backupId: "20261130T065604",
    backupName: "backup-20261130065604",
    backupStatus: "completed",
    sourceBucketName: "DO-NOT-SHOW",
    sourceBucketRegion: "DO-NOT-SHOW",
    sourceS3Endpoint: "DO-NOT-SHOW",
    sourceAccessKeyId: "DO-NOT-SHOW",
    sourceSecretAccessKey: "DO-NOT-SHOW",
    postgresqlPassword: "DO-NOT-SHOW",
    nested: { anything: "DO-NOT-SHOW" },
  },
  outputParams: [{ key: "connectionString", value: "postgres://app:DO-NOT-SHOW@host/app" }],
  credentials: { user: "DO-NOT-SHOW" },
};

test("matches the snapshot endpoints that return records", () => {
  assert.ok(isSnapshotEndpoint("/2022-09-01-00/resource-instance/snapshot"));
  assert.ok(isSnapshotEndpoint("/2022-09-01-00/resource-instance/snapshot/instance-ss-1"));
  assert.ok(isSnapshotEndpoint("/2022-09-01-00/resource-instance/a/b/c/d/e/f/g/instance-1/snapshot?subscriptionId=x"));
  assert.ok(!isSnapshotEndpoint("/2022-09-01-00/resource-instance"));
  assert.ok(!isSnapshotEndpoint("/2022-09-01-00/instance-snapshots"));
});

test("removes output parameters, metadata secrets and credential fields from list responses", () => {
  const sanitized = sanitizeSnapshotPayload({ snapshots: [record] });
  assert.doesNotMatch(JSON.stringify(sanitized), /DO-NOT-SHOW/);
  assert.deepEqual(sanitized.snapshots[0].snapshotMetadata, {
    backupId: "20261130T065604",
    backupName: "backup-20261130065604",
    backupStatus: "completed",
  });
  assert.equal(sanitized.snapshots[0].snapshotId, "instance-ss-1");
});

test("removes them from describe responses", () => {
  const sanitized = sanitizeSnapshotPayload(record);
  assert.doesNotMatch(JSON.stringify(sanitized), /DO-NOT-SHOW/);
  assert.equal(sanitized.status, "COMPLETE");
  assert.equal("outputParams" in sanitized, false);
});

test("removes the ClickHouse backup credentials and any access key, secret key or password field", () => {
  const clickhouse = {
    snapshotId: "instance-ss-2",
    status: "COMPLETE",
    snapshotMetadata: {
      backupName: "clickhouse-20261201T100000",
      sourceBucketName: "DO-NOT-SHOW",
      sourceAccessKeyId: "DO-NOT-SHOW",
      sourceSecretAccessKey: "DO-NOT-SHOW",
      backupS3SecretKey: "DO-NOT-SHOW",
      adminPassword: "DO-NOT-SHOW",
    },
    inputParams: { adminPassword: "DO-NOT-SHOW", deploymentMode: "ha" },
    restoreAccessKey: "DO-NOT-SHOW",
    restoreSecretKey: "DO-NOT-SHOW",
    nested: [{ clickhousePassword: "DO-NOT-SHOW", kept: "yes" }],
  };
  const sanitized = sanitizeSnapshotPayload({ snapshots: [clickhouse] });
  assert.doesNotMatch(JSON.stringify(sanitized), /DO-NOT-SHOW/);
  assert.deepEqual(sanitized.snapshots[0].snapshotMetadata, { backupName: "clickhouse-20261201T100000" });
  assert.equal(sanitized.snapshots[0].inputParams.deploymentMode, "ha");
  assert.equal(sanitized.snapshots[0].nested[0].kept, "yes");
});
