// Instance snapshots for the mock, in the shape of the customer snapshot API.
//
// Automated snapshots are hourly and expire after 7 days; they cannot be deleted. Manual
// snapshots never expire and can be deleted. Like the real API, every record carries
// snapshotMetadata and outputParams with secrets, so the console's server route can be checked
// for stripping them: the fake values below must never reach the browser.

const HOUR = 60 * 60 * 1000;

const SECRET_METADATA = {
  postgresqlPassword: "MOCK-SECRET-PASSWORD-DO-NOT-SHOW",
  s3AccessKeyId: "MOCKAKIA-DO-NOT-SHOW",
  s3SecretAccessKey: "MOCK-S3-SECRET-DO-NOT-SHOW",
};

const record = ({ instance, snapshotId, snapshotType, createdTime, status = "COMPLETE", sizeBytes }) => ({
  snapshotId,
  snapshotType,
  status,
  progress: status === "COMPLETE" ? 100 : 0,
  createdTime,
  completeTime: status === "COMPLETE" ? new Date(new Date(createdTime).getTime() + 20000).toISOString() : "",
  encrypted: true,
  region: instance.region,
  cloudProvider: "nebius",
  sourceInstanceId: instance.id,
  subscriptionId: instance.subscriptionId,
  serviceId: "s-ZPCyCzVQ2b",
  serviceName: "Postgres",
  productTierId: "pt-FIQLLlu67N",
  productTierName: "Postgres Karpenter",
  productTierVersion: "11.0",
  snapshotMetadata: { ...SECRET_METADATA, backupName: `${snapshotId}-base`, sizeBytes },
  outputParams: [
    { key: "postgresqlPassword", value: SECRET_METADATA.postgresqlPassword },
    { key: "backupBucket", value: `${instance.id}-pg-backup` },
  ],
});

/** Seeds hourly automated snapshots and one manual snapshot for instances with a backup policy */
export const seedSnapshots = (instances) => {
  const snapshots = [];
  const now = Date.now();
  instances
    .filter((instance) => instance.backupStatus)
    .forEach((instance) => {
      for (let hour = 1; hour <= 6; hour += 1) {
        const createdTime = new Date(Math.floor((now - hour * HOUR) / HOUR) * HOUR).toISOString();
        snapshots.push(
          record({
            instance,
            snapshotId: `instance-ss-auto${hour}${instance.id.slice(-4)}`,
            snapshotType: "AutomatedSnapshot",
            createdTime,
            sizeBytes: 148000000 + hour * 1200000,
          })
        );
      }
      snapshots.push(
        record({
          instance,
          snapshotId: `instance-ss-manual1${instance.id.slice(-4)}`,
          snapshotType: "ManualSnapshot",
          createdTime: new Date(now - 2 * 24 * HOUR).toISOString(),
          sizeBytes: 139500000,
        })
      );
    });
  return snapshots;
};

export const createManualSnapshot = (instance, id) =>
  record({
    instance,
    snapshotId: id,
    snapshotType: "ManualSnapshot",
    createdTime: new Date().toISOString(),
    status: "IN_PROGRESS",
    sizeBytes: 152000000,
  });

/** The list endpoint omits outputParams, as the real list result does */
export const toListItem = (snapshot) => {
  const { outputParams, ...item } = snapshot;
  void outputParams;
  return item;
};
