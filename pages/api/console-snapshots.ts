import type { NextApiRequest, NextApiResponse } from "next";
import createFetchClient from "openapi-fetch";

import { baseDomain } from "src/api/client";
import type { ConsoleSnapshot } from "src/constants/consoleSnapshots";
import { getEnvironmentType } from "src/server/utils/getEnvironmentType";
import { validateUserToken } from "src/server/utils/validateUserToken";
import type { paths } from "src/types/schema";

const customerClient = createFetchClient<paths>({ baseUrl: baseDomain });

const ID_PATTERN = /^[\w-]+$/;
const DEFAULT_ERROR = { message: "Something went wrong. Please retry" };

// Numeric size fields that may appear in snapshot metadata. Nothing else is read from it.
const SIZE_KEYS = ["sizeBytes", "size_bytes", "backupSizeBytes", "backup_size_bytes"];

const readSize = (metadata: Record<string, unknown> | undefined): number | undefined => {
  if (!metadata) return undefined;
  for (const key of SIZE_KEYS) {
    const value = metadata[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  }
  return undefined;
};

/**
 * GET /api/console-snapshots?instanceId=...
 *
 * Lists the snapshots of one instance with the customer's own token and returns only
 * allowlisted fields. Snapshot records carry snapshotMetadata and outputParams with the
 * plain-text database password and read-only bucket credentials, so this route exists to keep
 * them on the server; it never logs them either.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<{ snapshots: ConsoleSnapshot[] } | { message: string }>
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const authentication = await validateUserToken(req);
  if (!authentication.ok) {
    return res.status(authentication.status).json({ message: authentication.message });
  }

  const { instanceId } = req.query;
  if (typeof instanceId !== "string" || !ID_PATTERN.test(instanceId)) {
    return res.status(400).json({ message: "A valid instanceId is required" });
  }

  try {
    const { data, response } = await customerClient.GET("/2022-09-01-00/resource-instance/snapshot", {
      params: { query: { environmentType: getEnvironmentType() } },
      headers: { Authorization: `Bearer ${authentication.authToken}` },
    });
    if (!response.ok) {
      console.error("Failed to list console snapshots", { status: response.status });
      return res.status(response.status === 403 ? 403 : 500).json(DEFAULT_ERROR);
    }

    const snapshots: ConsoleSnapshot[] = (data?.snapshots || [])
      .filter((snapshot) => snapshot.sourceInstanceId === instanceId && !!snapshot.snapshotId)
      .map((snapshot) => ({
        snapshotId: snapshot.snapshotId as string,
        snapshotType: snapshot.snapshotType || "",
        status: snapshot.status || "",
        progress: snapshot.progress,
        createdTime: snapshot.createdTime,
        completeTime: snapshot.completeTime,
        region: snapshot.region,
        encrypted: snapshot.encrypted,
        sizeBytes: readSize(snapshot.snapshotMetadata as Record<string, unknown> | undefined),
      }))
      .sort((a, b) => new Date(b.createdTime || 0).getTime() - new Date(a.createdTime || 0).getTime());

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({ snapshots });
  } catch (error) {
    console.error("Failed to list console snapshots", { name: error instanceof Error ? error.name : undefined });
    return res.status(500).json(DEFAULT_ERROR);
  }
}
