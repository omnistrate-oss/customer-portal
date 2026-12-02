import type { ServiceDashboard } from "../types";

import cassandraDashboard from "./cassandra";
import clickhouseDashboard from "./clickhouse";
import kafkaDashboard from "./kafka";
import mysqlDashboard from "./mysql";
import postgresqlDashboard from "./postgresql";

/**
 * Metrics dashboards by console service slug (omnistrate/nebius-poc#72). A service whose slug
 * is listed here gets the dashboard on its Monitoring tab; other services keep the placeholder.
 * Add one import and one entry per service.
 */
export const CONSOLE_DASHBOARDS: Record<string, ServiceDashboard> = {
  [postgresqlDashboard.slug]: postgresqlDashboard,
  [kafkaDashboard.slug]: kafkaDashboard,
  [cassandraDashboard.slug]: cassandraDashboard,
  [mysqlDashboard.slug]: mysqlDashboard,
  [clickhouseDashboard.slug]: clickhouseDashboard,
};

export const getConsoleDashboard = (slug: string | undefined): ServiceDashboard | undefined =>
  slug ? CONSOLE_DASHBOARDS[slug] : undefined;
