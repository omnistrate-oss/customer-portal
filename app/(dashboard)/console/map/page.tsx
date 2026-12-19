"use client";

import { FC, ReactNode, useEffect, useMemo, useState } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors, consoleShape } from "src/themeConfig";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import { Text } from "components/Typography/Typography";

import { ClusterLoadRows, LoadBar, NoMetrics, ServiceStatusList } from "../components/map/MapParts";
import RegionPanel from "../components/map/RegionPanel";
import useClusterLoads from "../components/map/useClusterLoad";
import useMapData, { isChanging, MapCluster, MapRegion, needsAttention } from "../components/map/useMapData";
import WorldMap, { summarizeRegionLoad } from "../components/map/WorldMap";
import { consoleSelectSx } from "../components/ui/consoleInputStyles";
import { ConsoleButton, ConsolePage, ConsolePageHeader } from "../components/ui/ConsoleUI";
import { CONSOLE_SERVICES } from "../registry/services";

const ALL = "all";
const STATUS_FILTERS: { value: string; label: string; matches: (cluster: MapCluster) => boolean }[] = [
  { value: "running", label: "Running", matches: (cluster) => cluster.status === "RUNNING" },
  { value: "attention", label: "Needs attention", matches: needsAttention },
  { value: "changing", label: "Changing", matches: isChanging },
  { value: "stopped", label: "Stopped", matches: (cluster) => cluster.status === "STOPPED" },
];

const MAP_DESCRIPTION =
  "Lime marks regions with clusters, and the marker's edge shows the highest CPU use of the region's clusters against their presets over the last 30 minutes. A red glow marks clusters that need attention. Hover or select a region for each cluster's status, CPU, memory, disk and throughput, and its recent activity.";

/** A stat tile: sentence-case label and a semibold value, with an optional caption */
const SummaryTile: FC<{ label: string; value: ReactNode; caption?: ReactNode; testId: string }> = ({
  label,
  value,
  caption,
  testId,
}) => (
  <Box
    data-testid={testId}
    sx={{
      border: `1px solid ${consoleColors.line}`,
      borderRadius: consoleShape.radius,
      padding: "12px 16px",
      backgroundColor: consoleColors.surface,
      minWidth: 0,
    }}
  >
    <Text size="small" weight="regular" color={consoleColors.textSecondary}>
      {label}
    </Text>
    <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mt: "2px" }}>
      {value}
    </Text>
    {!!caption && (
      <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
        {caption}
      </Text>
    )}
  </Box>
);

const filterRegion = (region: MapRegion, matches: (cluster: MapCluster) => boolean): MapRegion => {
  const clusters = region.clusters.filter(matches);
  return {
    ...region,
    clusters,
    attention: clusters.filter(needsAttention).length,
    changing: clusters.filter(isChanging).length,
  };
};

const LegendItem: FC<{ swatch: ReactNode; label: string }> = ({ swatch, label }) => (
  <Stack direction="row" alignItems="center" gap="6px">
    {swatch}
    <Text component="span" size="xsmall" weight="regular" color={consoleColors.textSecondary}>
      {label}
    </Text>
  </Stack>
);

/** A legend swatch drawn exactly like a map marker: 4.5 px radius and a 1.5 px edge */
const Dot: FC<{ fill: string; stroke: string; dotted?: boolean; glow?: string }> = ({ fill, stroke, dotted, glow }) => (
  <svg width={16} height={16} aria-hidden>
    {!!glow && <circle cx={8} cy={8} r={4.5} fill="none" stroke={glow} strokeOpacity={0.5} strokeWidth={4} />}
    <circle
      cx={8}
      cy={8}
      r={4.5}
      fill={fill}
      stroke={stroke}
      strokeWidth={1.5}
      pathLength={dotted ? 16 : undefined}
      strokeDasharray={dotted ? "1 1" : undefined}
      strokeLinecap={dotted ? "round" : undefined}
    />
  </svg>
);

const MapLegend = () => (
  <Stack direction="row" gap="16px" flexWrap="wrap" sx={{ mt: "8px" }} aria-label="Map legend">
    <LegendItem
      swatch={<Dot fill={consoleColors.mapActive} stroke={consoleColors.mapActiveEdge} />}
      label="Clusters, CPU under 80%"
    />
    <LegendItem
      swatch={<Dot fill={consoleColors.mapActive} stroke={consoleColors.mapWarning} />}
      label="CPU 80% to 90%"
    />
    <LegendItem
      swatch={<Dot fill={consoleColors.mapActive} stroke={consoleColors.mapCritical} />}
      label="CPU 90% and above"
    />
    <LegendItem
      swatch={<Dot fill={consoleColors.mapActive} stroke={consoleColors.mapIdle} dotted />}
      label="Clusters without metrics"
    />
    <LegendItem
      swatch={
        <Dot fill={consoleColors.mapActive} stroke={consoleColors.mapActiveEdge} glow={consoleColors.mapCritical} />
      }
      label="Needs attention"
    />
    <LegendItem swatch={<Dot fill={consoleColors.mapIdle} stroke={consoleColors.mapOcean} />} label="No clusters" />
  </Stack>
);

type RegionTooltipProps = {
  region: MapRegion;
  loads: ReturnType<typeof useClusterLoads>;
  x: number;
  y: number;
  /** Opens the card above the pointer, for regions in the lower half of the map */
  above: boolean;
};

/** The hover card of a region: location, clusters by service and status, and the busiest cluster's load */
const RegionTooltip: FC<RegionTooltipProps> = ({ region, loads, x, y, above }) => {
  const width = 340;
  const summary = summarizeRegionLoad(region, loads);
  const busiest = region.clusters
    .map((cluster) => ({ cluster, entry: loads.get(cluster.id) }))
    .filter(({ entry }) => entry?.load?.hasData)
    .sort((a, b) => (b.entry?.load?.cpu.percent ?? 0) - (a.entry?.load?.cpu.percent ?? 0))[0];

  return (
    <Box
      role="tooltip"
      data-testid="console-map-tooltip"
      sx={{
        position: "absolute",
        // Stays inside the map: at the pointer, or against the right edge
        left: `max(8px, min(${x + 16}px, calc(100% - ${width + 8}px)))`,
        top: above ? y - 16 : y + 16,
        transform: above ? "translateY(-100%)" : "none",
        width: `min(${width}px, calc(100% - 16px))`,
        pointerEvents: "none",
        backgroundColor: consoleColors.surfaceRaised,
        border: `1px solid ${consoleColors.line}`,
        borderRadius: consoleShape.radius,
        boxShadow: `0 8px 24px ${consoleColors.overlayShadow}`,
        padding: "12px",
        zIndex: 2,
      }}
    >
      <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
        {region.region}
      </Text>
      <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
        {region.location.label}
        {region.location.approximate ? " (approximate location)" : ""}
      </Text>
      {region.clusters.length ? (
        <ServiceStatusList region={region} />
      ) : (
        <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
          {region.offered ? "No clusters in this region" : "No service offered here yet"}
        </Text>
      )}
      {!!region.clusters.length && (
        <Box sx={{ mt: "10px", pt: "8px", borderTop: `1px solid ${consoleColors.line}` }}>
          {busiest?.entry?.load ? (
            <>
              <Stack direction="row" alignItems="center" justifyContent="space-between" gap="8px" sx={{ mb: "6px" }}>
                <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
                  Highest CPU: {busiest.cluster.name}
                </Text>
                <LoadBar percent={summary.cpuPercent} width={60} />
              </Stack>
              <ClusterLoadRows load={busiest.entry.load} />
            </>
          ) : (
            <NoMetrics
              cluster={region.clusters[0]}
              isLoading={summary.isLoading}
              isError={region.clusters.every((cluster) => loads.get(cluster.id)?.isError)}
            />
          )}
        </Box>
      )}
    </Box>
  );
};

/**
 * Global overview: every region on a world map, with the customer's clusters, their
 * status, their recent load from the Monitoring tab's metrics and the recent audit events.
 */
const ConsoleMapPage = () => {
  const { clusters, regions, isPending, refetch } = useMapData();
  const [serviceFilter, setServiceFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [fit, setFit] = useState<"world" | "active">("world");
  const [hover, setHover] = useState<{ region: string; x: number; y: number; height: number } | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);

  const filteredRegions = useMemo(() => {
    const status = STATUS_FILTERS.find((filter) => filter.value === statusFilter);
    return regions.map((region) =>
      filterRegion(
        region,
        (cluster) =>
          (serviceFilter === ALL || cluster.service.slug === serviceFilter) && (!status || status.matches(cluster))
      )
    );
  }, [regions, serviceFilter, statusFilter]);

  const visibleClusters = useMemo(() => filteredRegions.flatMap((region) => region.clusters), [filteredRegions]);

  // Metrics load lazily, after the map, the counts and the statuses have rendered: first for the
  // hovered and the selected region, then for the other regions on the map. Only running
  // clusters are queried, the hook runs at most three requests at once, and results are cached.
  const [metricsStarted, setMetricsStarted] = useState(false);
  useEffect(() => {
    if (isPending || metricsStarted) return undefined;
    const timer = window.setTimeout(() => setMetricsStarted(true), 500);
    return () => window.clearTimeout(timer);
  }, [isPending, metricsStarted]);
  const enabledIds = useMemo(() => {
    const ids = new Set<string>();
    filteredRegions.forEach((region) => {
      if (metricsStarted || region.region === hover?.region || region.region === selectedRegion) {
        region.clusters.forEach((cluster) => ids.add(cluster.id));
      }
    });
    return ids;
  }, [filteredRegions, metricsStarted, hover?.region, selectedRegion]);
  const loads = useClusterLoads(clusters, enabledIds);

  const totals = useMemo(() => {
    const services = new Set(clusters.map((cluster) => cluster.service.slug));
    return {
      total: clusters.length,
      running: clusters.filter((cluster) => cluster.status === "RUNNING").length,
      attention: clusters.filter(needsAttention).length,
      changing: clusters.filter(isChanging).length,
      regionsInUse: regions.filter((region) => region.clusters.length > 0).length,
      regionsOffered: regions.filter((region) => region.offered).length,
      servicesInUse: services.size,
    };
  }, [clusters, regions]);

  const hoveredRegion = filteredRegions.find((region) => region.region === hover?.region);
  const panelRegion = filteredRegions.find((region) => region.region === selectedRegion);
  const hasApproximate = filteredRegions.some((region) => region.location.approximate);

  if (isPending) return <LoadingSpinner />;

  return (
    <ConsolePage>
      <ConsolePageHeader
        title="Global overview"
        subtitle={
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            Your clusters in every region and their load. Hover a region for a summary, and select it for its clusters,
            their load and recent activity.
          </Text>
        }
        actions={
          <ConsoleButton tone="secondary" onClick={refetch}>
            Refresh
          </ConsoleButton>
        }
      />

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "12px",
          mb: "20px",
        }}
      >
        <SummaryTile testId="console-map-total" label="Clusters" value={totals.total} />
        <SummaryTile testId="console-map-running" label="Running" value={totals.running} />
        <SummaryTile
          testId="console-map-attention"
          label="Needs attention"
          value={
            <Stack direction="row" alignItems="center" gap="8px" component="span">
              {totals.attention > 0 && (
                <Box
                  component="span"
                  sx={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: consoleColors.mapCritical }}
                />
              )}
              {totals.attention}
            </Stack>
          }
          caption={totals.changing ? `${totals.changing} changing` : undefined}
        />
        <SummaryTile
          testId="console-map-regions"
          label="Regions in use"
          value={totals.regionsInUse}
          caption={`of ${totals.regionsOffered} regions offered`}
        />
        <SummaryTile
          testId="console-map-services"
          label="Services in use"
          value={totals.servicesInUse}
          caption={`of ${CONSOLE_SERVICES.length} services`}
        />
      </Box>

      <Stack direction="row" alignItems="center" gap="8px" flexWrap="wrap" sx={{ mb: "12px" }}>
        <Select
          size="small"
          fullWidth={false}
          value={serviceFilter}
          onChange={(event) => setServiceFilter(event.target.value as string)}
          inputProps={{ "aria-label": "Service" }}
          renderValue={(value) =>
            value === ALL
              ? "Service"
              : `Service: ${CONSOLE_SERVICES.find((service) => service.slug === value)?.navLabel ?? value}`
          }
          sx={[consoleSelectSx, { minWidth: 130 }]}
        >
          <MenuItem value={ALL}>All services</MenuItem>
          {CONSOLE_SERVICES.map((service) => (
            <MenuItem key={service.slug} value={service.slug}>
              {service.navLabel}
            </MenuItem>
          ))}
        </Select>
        <Select
          size="small"
          fullWidth={false}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as string)}
          inputProps={{ "aria-label": "Status" }}
          renderValue={(value) =>
            value === ALL ? "Status" : `Status: ${STATUS_FILTERS.find((item) => item.value === value)?.label ?? value}`
          }
          sx={[consoleSelectSx, { minWidth: 120 }]}
        >
          <MenuItem value={ALL}>All statuses</MenuItem>
          {STATUS_FILTERS.map((item) => (
            <MenuItem key={item.value} value={item.value}>
              {item.label}
            </MenuItem>
          ))}
        </Select>
        <ConsoleButton
          tone="secondary"
          onClick={() => setFit(fit === "world" ? "active" : "world")}
          disabled={!visibleClusters.length && fit === "world"}
          data-testid="console-map-fit"
        >
          {fit === "world" ? "Zoom to my regions" : "Show the world"}
        </ConsoleButton>
      </Stack>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "1fr",
          // The theme's desktop width: from here the region panel sits beside the map
          "@media (min-width: 1136px)": {
            gridTemplateColumns: panelRegion ? "minmax(0, 1fr) 380px" : "1fr",
          },
          gap: "16px",
          alignItems: "start",
        }}
      >
        <Box>
          <Box
            sx={{
              position: "relative",
              border: `1px solid ${consoleColors.line}`,
              borderRadius: consoleShape.radius,
            }}
            data-testid="console-map"
          >
            <WorldMap
              regions={filteredRegions}
              loads={loads}
              fit={fit}
              selectedRegion={selectedRegion}
              hoveredRegion={hover?.region ?? null}
              onHover={(region, point) => setHover(region && point ? { region, ...point } : region ? hover : null)}
              onSelect={(region) => {
                const next = region === selectedRegion ? null : region;
                setSelectedRegion(next);
                // Below the desktop width the panel sits under the map, so it is scrolled into view
                if (next && window.matchMedia("(max-width: 1135.95px)").matches) {
                  window.requestAnimationFrame(() =>
                    document
                      .querySelector('[data-testid="console-map-region-panel"]')
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  );
                }
              }}
            />
            {!!hoveredRegion && !!hover && (
              <RegionTooltip
                region={hoveredRegion}
                loads={loads}
                x={hover.x}
                y={hover.y}
                above={hover.y > hover.height / 2}
              />
            )}
          </Box>
          <Stack direction="row" gap="16px" flexWrap="wrap" sx={{ mt: "8px" }}>
            <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
              {MAP_DESCRIPTION}
            </Text>
            {!!hasApproximate && (
              <Text size="xsmall" weight="regular" color={consoleColors.textHint}>
                Some markers show an approximate site, because the cloud provider publishes only the country of their
                region.
              </Text>
            )}
          </Stack>
          <MapLegend />
        </Box>
        {!!panelRegion && <RegionPanel region={panelRegion} loads={loads} onClose={() => setSelectedRegion(null)} />}
      </Box>
    </ConsolePage>
  );
};

export default ConsoleMapPage;
