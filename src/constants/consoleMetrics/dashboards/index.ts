import type { ServiceDashboard } from "../types";

import batchDashboard from "./batch";
import objectStorageDashboard from "./objectStorage";
import slurmDashboard from "./slurm";

/**
 * Metrics dashboards by console service slug. A service whose slug is listed here gets the
 * dashboard on its Monitoring tab; other services keep the placeholder. Add one import and one
 * entry per service.
 */
export const CONSOLE_DASHBOARDS: Record<string, ServiceDashboard> = {
  [objectStorageDashboard.slug]: objectStorageDashboard,
  [batchDashboard.slug]: batchDashboard,
  [slurmDashboard.slug]: slurmDashboard,
};

export const getConsoleDashboard = (slug: string | undefined): ServiceDashboard | undefined =>
  slug ? CONSOLE_DASHBOARDS[slug] : undefined;
