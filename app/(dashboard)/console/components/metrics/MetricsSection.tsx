"use client";

import { FC, useMemo, useRef } from "react";
import { Box, ButtonBase } from "@mui/material";

import { getSectionQueryIds, isShownInMode } from "src/constants/consoleMetrics/resolve";
import type { MetricSection } from "src/constants/consoleMetrics/types";
import { consoleColors, consoleShape } from "src/themeConfig";
import ChevronDownIcon from "components/Icons/ChevronDown/ChevronDownIcon";
import ChevronRightIcon from "components/Icons/ChevronRight/ChevronRightIcon";
import { Text } from "components/Typography/Typography";

import ChartCard from "./ChartCard";
import { useDashboard, useElementWidth, useMetricsQuery } from "./dashboardState";
import { buildTimestamps } from "./model";
import StatTile from "./StatTile";

/** Points per chart: one per two pixels of a half-width chart, rounded so small resizes do not refetch */
const pointsFor = (sectionWidth: number) => {
  const chartWidth = sectionWidth > 900 ? (sectionWidth - 16) / 2 : sectionWidth;
  return Math.max(50, Math.round(chartWidth / 2 / 25) * 25);
};

type MetricsSectionProps = {
  section: MetricSection;
  open: boolean;
  onToggle: () => void;
  params: Record<string, unknown>;
};

/** A collapsible section: stat tiles first, then its charts. It queries only while open. */
const MetricsSection: FC<MetricsSectionProps> = ({ section, open, onToggle, params }) => {
  const { mode } = useDashboard();
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const queries = useMemo(() => getSectionQueryIds(section, mode), [section, mode]);
  const query = useMetricsQuery({
    key: section.id,
    queries,
    points: pointsFor(width || 1000),
    enabled: open && width > 0 && queries.length > 0,
  });
  const window = query.data?.window;
  const step = query.data?.response.step;
  const timestamps = useMemo(
    () => (window && step ? buildTimestamps(window.start, window.end, step) : []),
    [window, step]
  );
  const results = query.data?.response.results;
  const tiles = (section.tiles || []).filter((tile) => isShownInMode(tile, mode));
  const charts = (section.charts || []).filter((chart) => isShownInMode(chart, mode));

  return (
    <Box ref={ref} component="section" aria-label={section.title} data-testid={`metrics-section-${section.id}`}>
      <ButtonBase
        onClick={onToggle}
        aria-expanded={open}
        sx={{
          width: "100%",
          justifyContent: "flex-start",
          gap: "8px",
          padding: "8px 0",
          borderRadius: consoleShape.radius,
        }}
      >
        {open ? (
          <ChevronDownIcon color={consoleColors.textSecondary} />
        ) : (
          <ChevronRightIcon stroke={consoleColors.textSecondary} />
        )}
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
          {section.title}
        </Text>
        {!!query.isFetching && !!open && (
          <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
            Updating
          </Text>
        )}
      </ButtonBase>
      {!!open && (
        <Box sx={{ pb: "16px" }}>
          {!!section.description && (
            <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "10px", maxWidth: 900 }}>
              {section.description}
            </Text>
          )}
          {!!tiles.length && (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
                gap: "12px",
                mb: "12px",
              }}
            >
              {tiles.map((tile) => (
                <StatTile
                  key={tile.id}
                  tile={tile}
                  results={results}
                  timestamps={timestamps}
                  params={params}
                  isLoading={query.isLoading}
                  now={window?.end}
                />
              ))}
            </Box>
          )}
          {!!charts.length && (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: width > 900 ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)",
                gap: "12px",
              }}
            >
              {charts.map((chart) => (
                <ChartCard
                  key={chart.id}
                  chart={chart}
                  results={results}
                  timestamps={timestamps}
                  window={window}
                  isLoading={query.isLoading || (query.isFetching && !query.data)}
                  isRefetching={query.isPlaceholderData}
                  failed={!!query.isError && !query.data}
                  onRetry={() => query.refetch()}
                />
              ))}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
};

export default MetricsSection;
