/**
 * Snapshot records from the backend carry `outputParams` and `snapshotMetadata` that include
 * the plain-text database password and object storage credentials of the source instance.
 * The /api/action proxy runs every snapshot response through this sanitizer so that no
 * browser receives them.
 *
 * - `outputParams` is removed entirely, because its values can embed credentials under keys
 *   that do not look secret (a connection string, for example).
 * - `snapshotMetadata` keeps only an allowlist of descriptive fields.
 * - Any remaining field whose name looks like a credential is removed, at any depth.
 */

const SNAPSHOT_PATH_PATTERN = /\/snapshot(\/|$)|\/copy-snapshot$/;

// The Postgres backup workflow writes backupId, backupName, backupStatus, sourceBucketName,
// sourceBucketRegion, sourceS3Endpoint, sourceAccessKeyId and sourceSecretAccessKey. The bucket
// coordinates and keys serve restores only, so only the three Barman backup fields are kept. The
// MySQL, ClickHouse and Cassandra backup workflows write the same source keys, which are dropped as
// well. The Cassandra workflow also writes backupFinishTime, backupTotalSize, backupTotalNodes and
// sourceInstanceId (omnistrate/nebius-poc#35), which the console does not read.
const METADATA_ALLOWLIST = new Set(["backupId", "backupName", "backupStatus"]);

const CREDENTIAL_KEY_PATTERN =
  /pass(word|wd)?$|password|secret|access[-_]?key|private[-_]?key|token|credential|api[-_]?key/i;

/** Whether a proxied endpoint path returns snapshot records */
export const isSnapshotEndpoint = (path: string): boolean => SNAPSHOT_PATH_PATTERN.test(path.split("?")[0]);

const sanitizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (!value || typeof value !== "object") return value;

  const result: Record<string, unknown> = {};
  Object.entries(value as Record<string, unknown>).forEach(([key, entry]) => {
    if (key === "outputParams" || CREDENTIAL_KEY_PATTERN.test(key)) return;
    if (key === "snapshotMetadata") {
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        result[key] = Object.fromEntries(
          Object.entries(entry as Record<string, unknown>).filter(
            ([metadataKey, metadataValue]) =>
              METADATA_ALLOWLIST.has(metadataKey) && (typeof metadataValue !== "object" || metadataValue === null)
          )
        );
      }
      return;
    }
    result[key] = sanitizeValue(entry);
  });
  return result;
};

/** Returns a copy of a snapshot response without credentials; other values pass through unchanged */
export const sanitizeSnapshotPayload = <T>(payload: T): T => sanitizeValue(payload) as T;
