"use client";

import { FC } from "react";
import Link from "next/link";
import { Box, IconButton, Stack } from "@mui/material";

import { consoleColors, consoleShape } from "src/themeConfig";
import { getConsoleInstanceRoute, getConsoleRegionRoute, getEventsRoute } from "src/utils/routes";
import { Text } from "components/Typography/Typography";

import { formatRelativeTime, REGION_METADATA } from "../../utils";
import { ConsoleStatusBadge } from "../ui/ConsoleUI";

import { ClusterLoadRows, NoMetrics } from "./MapParts";
import type { ClusterLoad } from "./useClusterLoad";
import type { MapRegion } from "./useMapData";

type RegionPanelProps = {
  region: MapRegion;
  loads: Map<string, { load?: ClusterLoad; isLoading: boolean; isError: boolean }>;
  onClose: () => void;
};

/**
 * The side panel of a selected region: its clusters grouped by service, each with its status,
 * a link to its console page and its recent CPU, memory, disk and throughput, followed by the
 * region's recent audit events.
 */
const RegionPanel: FC<RegionPanelProps> = ({ region, loads, onClose }) => {
  const services = [...new Set(region.clusters.map((cluster) => cluster.service.slug))];
  const metadata = REGION_METADATA[region.region];

  return (
    <Box
      component="section"
      aria-label={`Region ${region.region}`}
      data-testid="console-map-region-panel"
      sx={{
        border: `1px solid ${consoleColors.line}`,
        borderRadius: consoleShape.radius,
        backgroundColor: consoleColors.surface,
        padding: "16px",
        "@media (min-width: 1136px)": { maxHeight: "640px", overflowY: "auto" },
      }}
    >
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap="8px">
        <Box>
          <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
            {metadata?.flag ? `${metadata.flag} ` : ""}
            {region.region}
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            {region.location.label}
            {region.location.approximate ? " (approximate location)" : ""}
          </Text>
        </Box>
        <IconButton size="small" aria-label="Close region panel" onClick={onClose}>
          <Text component="span" size="medium" weight="regular" color={consoleColors.textSecondary}>
            ✕
          </Text>
        </IconButton>
      </Stack>

      <Stack direction="row" gap="16px" sx={{ mt: "12px" }}>
        <Link href={getConsoleRegionRoute(region.region)}>
          <Text component="span" size="small" weight="medium" color={consoleColors.link}>
            Open region home
          </Text>
        </Link>
        <Link href={getEventsRoute()}>
          <Text component="span" size="small" weight="medium" color={consoleColors.link}>
            Audit logs
          </Text>
        </Link>
      </Stack>

      {!region.clusters.length && (
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "16px" }}>
          {region.offered ? "You have no clusters in this region." : "No service is offered in this region yet."}
        </Text>
      )}

      {services.map((slug) => {
        const clusters = region.clusters.filter((cluster) => cluster.service.slug === slug);
        return (
          <Box key={slug} sx={{ mt: "20px" }}>
            <Text size="small" weight="semibold" color={consoleColors.textSecondary}>
              {clusters[0].service.navLabel} · {clusters.length}
            </Text>
            <Stack gap="8px" sx={{ mt: "8px" }}>
              {clusters.map((cluster) => {
                const entry = loads.get(cluster.id);
                return (
                  <Box
                    key={cluster.id}
                    sx={{
                      border: `1px solid ${consoleColors.line}`,
                      borderRadius: consoleShape.radius,
                      padding: "10px 12px",
                    }}
                    data-testid={`console-map-cluster-${cluster.id}`}
                  >
                    <Stack direction="row" alignItems="center" justifyContent="space-between" gap="8px">
                      <Link href={getConsoleInstanceRoute(region.region, slug, cluster.id)}>
                        <Text
                          component="span"
                          size="small"
                          weight="semibold"
                          color={consoleColors.textPrimary}
                          sx={{ "&:hover": { textDecoration: "underline" } }}
                        >
                          {cluster.name}
                        </Text>
                      </Link>
                      <ConsoleStatusBadge status={cluster.status} />
                    </Stack>
                    {cluster.name !== cluster.id && (
                      <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
                        {cluster.id}
                      </Text>
                    )}
                    <Box sx={{ mt: "8px" }}>
                      {entry?.load?.hasData ? (
                        <ClusterLoadRows load={entry.load} />
                      ) : (
                        <NoMetrics cluster={cluster} isLoading={!!entry?.isLoading} isError={!!entry?.isError} />
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          </Box>
        );
      })}

      <Text size="small" weight="semibold" color={consoleColors.textSecondary} sx={{ mt: "24px" }}>
        Recent activity
      </Text>
      <Text size="xsmall" weight="regular" color={consoleColors.textHint} sx={{ mb: "8px" }}>
        {region.recentEventCount} event{region.recentEventCount === 1 ? "" : "s"} in the last 24 hours
      </Text>
      {region.events.length ? (
        <Stack gap="8px">
          {region.events.slice(0, 8).map((event) => (
            <Stack key={event.id} direction="row" justifyContent="space-between" gap="12px">
              <Text size="xsmall" weight="regular" color={consoleColors.textPrimary}>
                {event.message || "-"}
                {event.resourceInstanceId ? ` · ${event.resourceInstanceId}` : ""}
              </Text>
              <Text size="xsmall" weight="regular" color={consoleColors.textHint} sx={{ flexShrink: 0 }}>
                {formatRelativeTime(event.time)}
              </Text>
            </Stack>
          ))}
        </Stack>
      ) : (
        <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
          No recent events in this region.
        </Text>
      )}
    </Box>
  );
};

export default RegionPanel;
