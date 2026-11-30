/**
 * A snapshot as the portal server returns it to the console. The server builds it from an
 * allowlist of fields; snapshotMetadata and outputParams, which hold the database password
 * and bucket credentials, never leave the server.
 */
export type ConsoleSnapshot = {
  snapshotId: string;
  snapshotType: string;
  status: string;
  progress?: number;
  createdTime?: string;
  completeTime?: string;
  region?: string;
  encrypted?: boolean;
  sizeBytes?: number;
};
