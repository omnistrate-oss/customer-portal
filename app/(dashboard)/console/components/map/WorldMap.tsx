"use client";

import { FC, KeyboardEvent, MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { Box } from "@mui/material";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry, MultiLineString } from "geojson";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

import { consoleColors } from "src/themeConfig";

import type { ClusterLoad } from "./useClusterLoad";
import type { MapRegion } from "./useMapData";

const MAP_WIDTH = 960;
const MAP_HEIGHT = 440;
const PADDING = 8;
// Every region has the same marker, whatever its status, cluster count or load, and at every map
// width and zoom level. The sizes below are screen pixels: the SVG scales its viewBox to the
// container, so the drawing divides them by that scale. Status and load change only colors.
const MARKER_PX = 4.5;
const HIT_PX = 10;
const EDGE_PX = 1.5;
const GLOW_PX = 4;
const FOCUS_PX = 2;
const LABEL_PX = 11;

type LandShapes = { countries: Feature<Geometry>[]; borders: MultiLineString | null };

/** Loads the Natural Earth 110m countries once, on demand, so the geometry stays out of the main bundle */
let landPromise: Promise<LandShapes> | null = null;
const loadLand = () => {
  landPromise ||= import("world-atlas/countries-110m.json").then((module) => {
    const topology = (module.default || module) as unknown as Topology<{ countries: GeometryCollection }>;
    const countries = feature(topology, topology.objects.countries) as FeatureCollection<Geometry>;
    return {
      // Antarctica (ISO 3166 numeric 010) lies outside the map's latitude range
      countries: countries.features.filter((country) => String(country.id) !== "010"),
      borders: mesh(topology, topology.objects.countries, (a, b) => a !== b),
    };
  });
  return landPromise;
};

export type RegionLoadSummary = {
  /** Highest CPU use of the region's clusters, as a percentage of their presets */
  cpuPercent: number | null;
  hasData: boolean;
  isLoading: boolean;
  /** True while a running cluster's metrics have not arrived and have not failed */
  isPending: boolean;
};

export const summarizeRegionLoad = (
  region: MapRegion,
  loads: Map<string, { load?: ClusterLoad; isLoading: boolean; isError?: boolean }>
): RegionLoadSummary => {
  let cpuPercent: number | null = null;
  let isLoading = false;
  let isPending = false;
  region.clusters.forEach((cluster) => {
    const entry = loads.get(cluster.id);
    if (entry?.isLoading) isLoading = true;
    if (cluster.status === "RUNNING" && !entry?.load && !entry?.isError) isPending = true;
    const value = entry?.load?.cpu.percent;
    if (value !== null && value !== undefined) cpuPercent = Math.max(cpuPercent ?? 0, value);
  });
  return { cpuPercent, hasData: cpuPercent !== null, isLoading, isPending };
};

/** Severity color of a utilization percentage: the accent below 80 percent, then warning and critical */
export const loadColor = (percent: number) =>
  percent >= 90 ? consoleColors.mapCritical : percent >= 80 ? consoleColors.mapWarning : consoleColors.mapActiveEdge;

type MarkerGeometry = { region: MapRegion; x: number; y: number };

type WorldMapProps = {
  regions: MapRegion[];
  loads: Map<string, { load?: ClusterLoad; isLoading: boolean; isError?: boolean }>;
  /** "active" zooms to the regions that have clusters */
  fit: "world" | "active";
  selectedRegion: string | null;
  hoveredRegion: string | null;
  /** The point is in pixels from the map's top left corner; height is the map's rendered height */
  onHover: (region: string | null, point?: { x: number; y: number; height: number }) => void;
  onSelect: (region: string) => void;
};

/**
 * The world map: land from Natural Earth, one marker of the same size per Nebius region. Regions
 * with clusters are filled with the Nebius lime, and their edge shows the highest CPU use of
 * their clusters; regions without clusters are neutral. A region with clusters that need
 * attention glows in the critical color.
 */
const WorldMap: FC<WorldMapProps> = ({ regions, loads, fit, selectedRegion, hoveredRegion, onHover, onSelect }) => {
  const [land, setLand] = useState<LandShapes | null>(null);
  // Screen pixels per viewBox unit, from the SVG's rendered width
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pixelScale, setPixelScale] = useState(1);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setPixelScale(width / MAP_WIDTH);
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const px = (pixels: number) => pixels / pixelScale;

  useEffect(() => {
    let active = true;
    loadLand()
      .then((shapes) => active && setLand(shapes))
      .catch(() => active && setLand({ countries: [], borders: null }));
    return () => {
      active = false;
    };
  }, []);

  const projection = useMemo(
    () =>
      geoNaturalEarth1().fitExtent(
        [
          [PADDING, PADDING],
          [MAP_WIDTH - PADDING, MAP_HEIGHT - PADDING],
        ],
        // Latitudes 58 S to 84 N: every inhabited coast, without the Southern Ocean and Antarctica
        {
          type: "MultiPoint",
          coordinates: [
            [-180, 84],
            [180, 84],
            [-180, -58],
            [180, -58],
            [0, 84],
            [0, -58],
          ],
        }
      ),
    []
  );
  const path = useMemo(() => geoPath(projection), [projection]);

  // Regions that share a site, such as the two French regions, fan out around it
  const markers = useMemo<MarkerGeometry[]>(() => {
    const groups = new Map<string, MapRegion[]>();
    regions.forEach((region) => {
      const key = `${region.location.lat},${region.location.lon}`;
      groups.set(key, [...(groups.get(key) || []), region]);
    });
    return [...groups.values()].flatMap((group) =>
      group.map((region, index) => {
        const [x, y] = projection([region.location.lon, region.location.lat]) || [0, 0];
        const offset = group.length > 1 ? (index - (group.length - 1) / 2) * 16 : 0;
        return { region, x: x + offset, y };
      })
    );
  }, [regions, projection]);

  // Zoom: scale and translate the map so that the active regions fill the view
  const transform = useMemo(() => {
    const active = markers.filter((marker) => marker.region.clusters.length > 0);
    if (fit === "world" || !active.length) return { k: 1, tx: 0, ty: 0 };
    const xs = active.map((marker) => marker.x);
    const ys = active.map((marker) => marker.y);
    const minWidth = 220;
    const minHeight = 120;
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const width = Math.max(Math.max(...xs) - Math.min(...xs) + 120, minWidth);
    const height = Math.max(Math.max(...ys) - Math.min(...ys) + 120, minHeight);
    const k = Math.min(4, MAP_WIDTH / width, MAP_HEIGHT / height);
    return { k, tx: MAP_WIDTH / 2 - cx * k, ty: MAP_HEIGHT / 2 - cy * k };
  }, [markers, fit]);

  // Regions without clusters draw first, so that an active region's marker and hit target
  // stay on top where markers are close, as around London and Paris
  const drawOrder = useMemo(
    () => [...markers].sort((a, b) => Number(a.region.clusters.length > 0) - Number(b.region.clusters.length > 0)),
    [markers]
  );

  const place = (marker: MarkerGeometry) => ({
    x: marker.x * transform.k + transform.tx,
    y: marker.y * transform.k + transform.ty,
  });

  const pointerPoint = (event: MouseEvent<SVGElement>) => {
    const svg = event.currentTarget.ownerSVGElement || (event.currentTarget as unknown as SVGSVGElement);
    const rect = svg.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, height: rect.height };
  };

  const focusPoint = (marker: MarkerGeometry, svg: SVGSVGElement | null) => {
    if (!svg) return undefined;
    const rect = svg.getBoundingClientRect();
    const { x, y } = place(marker);
    return { x: (x / MAP_WIDTH) * rect.width, y: (y / MAP_HEIGHT) * rect.height, height: rect.height };
  };

  return (
    <Box
      sx={{
        position: "relative",
        width: "100%",
        // The glow fades in and out in place; it never changes the marker's size
        "@keyframes consoleMapPulse": {
          "0%": { opacity: 0.9 },
          "50%": { opacity: 0.15 },
          "100%": { opacity: 0.9 },
        },
        "& .console-map-pulse": {
          animation: "consoleMapPulse 1.8s ease-in-out infinite",
        },
        "@media (prefers-reduced-motion: reduce)": {
          "& .console-map-pulse": { animation: "none", opacity: 0.35 },
        },
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        role="img"
        aria-label="World map of Nebius regions and your clusters"
        style={{ display: "block", width: "100%", height: "auto" }}
      >
        <rect x={0} y={0} width={MAP_WIDTH} height={MAP_HEIGHT} fill={consoleColors.mapOcean} rx={10} />
        <g
          transform={`translate(${transform.tx} ${transform.ty}) scale(${transform.k})`}
          style={{ transition: "transform 0.4s ease", pointerEvents: "none" }}
        >
          {land?.countries.map((country, index) => (
            <path key={`${country.id ?? index}`} d={path(country) || undefined} fill={consoleColors.mapLand} />
          ))}
          {!!land?.borders && (
            <path
              d={path(land.borders) || undefined}
              fill="none"
              stroke={consoleColors.mapBorder}
              strokeWidth={0.6 / transform.k}
            />
          )}
        </g>

        {drawOrder.map((marker) => {
          const { region } = marker;
          const { x, y } = place(marker);
          const count = region.clusters.length;
          const isActive = count > 0;
          const isFocused = hoveredRegion === region.region || selectedRegion === region.region;
          const load = summarizeRegionLoad(region, loads);

          const cpu = Math.max(0, Math.min(100, load.cpuPercent ?? 0));
          // The fill stays the Nebius lime; the edge takes the severity color of the region's
          // highest CPU use. While metrics load the edge is the plain dark green, and only a
          // region whose metrics are known to be missing gets the dotted edge.
          let stroke: string = consoleColors.mapOcean;
          if (isActive) stroke = load.hasData ? loadColor(cpu) : consoleColors.mapActiveEdge;
          const noMetrics = isActive && !load.hasData && !load.isPending && !load.isLoading;
          if (noMetrics) stroke = consoleColors.mapIdle;
          // A region with clusters that need attention glows in the critical color
          const pulses = isActive && region.attention > 0;
          const label = `${region.region}, ${region.location.label}: ${
            count ? `${count} cluster${count === 1 ? "" : "s"}` : "no clusters"
          }`;

          return (
            <g
              key={region.region}
              role="button"
              tabIndex={0}
              aria-label={label}
              aria-pressed={selectedRegion === region.region}
              style={{ cursor: "pointer", outline: "none" }}
              onMouseEnter={(event) => onHover(region.region, pointerPoint(event))}
              onMouseMove={(event) => onHover(region.region, pointerPoint(event))}
              onMouseLeave={() => onHover(null)}
              onFocus={(event) => onHover(region.region, focusPoint(marker, event.currentTarget.ownerSVGElement))}
              onBlur={() => onHover(null)}
              onClick={() => onSelect(region.region)}
              onKeyDown={(event: KeyboardEvent<SVGGElement>) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(region.region);
                }
              }}
            >
              {/* The same transparent hit target for every region, larger than the mark */}
              <circle cx={x} cy={y} r={px(HIT_PX)} fill="transparent" />
              {!!pulses && (
                <circle
                  className="console-map-pulse"
                  cx={x}
                  cy={y}
                  r={px(MARKER_PX)}
                  fill="none"
                  stroke={consoleColors.mapCritical}
                  strokeWidth={GLOW_PX}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <circle
                cx={x}
                cy={y}
                r={px(MARKER_PX)}
                fill={isActive ? consoleColors.mapActive : consoleColors.mapIdle}
                stroke={stroke}
                strokeWidth={EDGE_PX}
                vectorEffect="non-scaling-stroke"
                // Eight evenly spaced round dots, so the edge stays round at this size
                pathLength={noMetrics ? 16 : undefined}
                strokeDasharray={noMetrics ? "1 1" : undefined}
                strokeLinecap={noMetrics ? "round" : undefined}
              />
              {!!isFocused && (
                <circle
                  cx={x}
                  cy={y}
                  r={px(MARKER_PX + 2)}
                  fill="none"
                  stroke={consoleColors.textPrimary}
                  strokeWidth={FOCUS_PX}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {!!isActive && (
                <text
                  x={x + px(MARKER_PX + 5)}
                  y={y + px(LABEL_PX * 0.35)}
                  fontSize={px(LABEL_PX)}
                  fontWeight={600}
                  fill={consoleColors.textPrimary}
                  stroke={consoleColors.mapOcean}
                  strokeWidth={px(3)}
                  paintOrder="stroke"
                  style={{ pointerEvents: "none" }}
                >
                  {region.region}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </Box>
  );
};

export default WorldMap;
