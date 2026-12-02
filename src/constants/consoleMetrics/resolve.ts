import type { MetricChart, MetricSection, MetricTile, ServiceDashboard } from "./types";

/** API IDs of a chart's queries and of its limit series */
export const chartQueryId = (chart: MetricChart, queryId: string) => `${chart.id}.${queryId}`;
export const chartLimitId = (chart: MetricChart) => `${chart.id}.limit`;
export const tileQueryId = (tile: MetricTile) => tile.id;
export const tileLimitId = (tile: MetricTile) => `${tile.id}.limit`;

/** The API IDs that one chart needs */
export const getChartQueryIds = (chart: MetricChart): string[] => [
  ...chart.queries.map((query) => chartQueryId(chart, query.id)),
  ...(chart.limit ? [chartLimitId(chart)] : []),
];

/** The API IDs that one tile needs */
export const getTileQueryIds = (tile: MetricTile): string[] =>
  tile.expr ? [tileQueryId(tile), ...(tile.limit ? [tileLimitId(tile)] : [])] : [];

/** Whether a section, tile or chart shows in the instance's deployment mode */
export const isShownInMode = (item: { modes?: string[] }, mode: string | undefined): boolean =>
  !item.modes || !mode || item.modes.includes(mode);

export const getSectionQueryIds = (section: MetricSection, mode: string | undefined): string[] => [
  ...(section.tiles || []).filter((tile) => isShownInMode(tile, mode)).flatMap(getTileQueryIds),
  ...(section.charts || []).filter((chart) => isShownInMode(chart, mode)).flatMap(getChartQueryIds),
];

/** Maps every API query ID of a dashboard to its PromQL expression, before placeholders are filled in */
export const getDashboardExpressions = (dashboard: ServiceDashboard): Map<string, string> => {
  const expressions = new Map<string, string>();
  dashboard.sections.forEach((section) => {
    (section.tiles || []).forEach((tile) => {
      if (tile.expr) expressions.set(tileQueryId(tile), tile.expr);
      if (tile.limit) expressions.set(tileLimitId(tile), tile.limit.expr);
    });
    (section.charts || []).forEach((chart) => {
      chart.queries.forEach((query) => expressions.set(chartQueryId(chart, query.id), query.expr));
      if (chart.limit) expressions.set(chartLimitId(chart), chart.limit.expr);
    });
  });
  return expressions;
};
