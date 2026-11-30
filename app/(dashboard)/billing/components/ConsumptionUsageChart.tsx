import React, { FC, useEffect, useMemo, useRef } from "react";
import { Box, Stack } from "@mui/material";
import dayjs from "dayjs";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import LoadingSpinner from "src/components/LoadingSpinner/LoadingSpinner";
import ReChartContainer from "src/components/ReChartContainer/ReChartContainer";
import { Text } from "src/components/Typography/Typography";
import { colors } from "src/themeConfig";
import { ConsumptionUsagePerDay } from "src/types/consumption";

import {
  billingUsageDimensionFields,
  getUsageChartData,
  getUsageChartMinimumWidth,
  getUsageDimensionChartLabel,
  getUsageDimensionChartOffset,
  type UsageMetricField,
} from "../utils/usageDimensions";

function formatDate(inputDate) {
  return dayjs.utc(inputDate).format("MMM DD");
}

const LegendItem = ({ title = "", bgColor }) => {
  return (
    <Box display="flex" alignItems="flex-start" gap="8px" maxWidth="240px" minWidth={0}>
      <Box sx={{ background: bgColor, width: "11px", height: "11px", flexShrink: 0, marginTop: "3px" }} />
      <Text size="xsmall" weight="medium" color="#7E8299" sx={{ overflowWrap: "anywhere" }}>
        {title}
      </Text>
    </Box>
  );
};

const Legend: FC<{ metricFields: readonly UsageMetricField[] }> = ({ metricFields }) => {
  return (
    <Box display={"flex"} justifyContent={"flex-end"} flexWrap="wrap" gap={"17px"} mt="16px">
      {metricFields.map((field) => (
        <LegendItem key={field.dimension} bgColor={field.chartColor} title={getUsageDimensionChartLabel(field)} />
      ))}
    </Box>
  );
};

function formatTooltipValue(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return String(value ?? "");
  }

  return value.toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
}

export function handleYAxisShift(chartElement: HTMLElement | null, scrollLeft: number) {
  if (!chartElement) return;

  const allAxis = chartElement.querySelectorAll<SVGGElement>(".recharts-yAxis");
  const xAxis = chartElement.querySelector<SVGGElement>(".recharts-xAxis");
  const xAxisHeight = xAxis?.getBoundingClientRect().height || 0;

  allAxis.forEach((axis) => {
    const orientation = axis.querySelector(`.recharts-cartesian-axis-tick-line`)?.getAttribute("orientation") || "hor";

    const rectClassName = `y-axis-rect-${orientation}`;
    const rectElement = axis.querySelector(`.${rectClassName}`);
    if (!rectElement) {
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      const yAxisheight = axis.getBoundingClientRect().height;
      const yAxisWidth = axis.getBoundingClientRect().width;

      rect.setAttribute("x", "0");
      rect.setAttribute("y", "0");
      rect.setAttribute("width", `${Math.max(yAxisWidth + 20, 53)}px`);
      rect.setAttribute("height", `${yAxisheight + xAxisHeight}px`);
      rect.setAttribute("fill", "white");
      // The white token follows the console dark theme; the attribute is the fallback
      rect.style.fill = colors.white;
      rect.setAttribute("class", rectClassName);
      rect.setAttribute("pointer-events", "none");

      axis.insertBefore(rect, axis.firstChild);
    }

    axis.style.transform = `translateX(${scrollLeft}px)`;
  });
}

const chartMargins = { bottom: 20, top: 5, left: 0, right: 0 };
const barCategoryGap = 20;
const barGap = 1;
const barWidth = 10;

const scrollbarStyles = {
  overflowX: "auto",
  scrollbarWidth: "thin",
  scrollbarColor: "#24273C",
  "&::-webkit-scrollbar": {
    width: "6px ",
    height: "12px",
  },
  "&::-webkit-scrollbar-thumb": {
    background: "#999a9f",
    borderRadius: "6px",
    border: "1px solid #999a9f",
  },
  "&::-webkit-scrollbar-track": {
    background: " #24273C",
    borderRadius: "6px",
  },
  "&::-webkit-scrollbar-thumb:hover": {
    background: "#eaecf0",
  },
  overscrollBehavior: "none",
};

type ConsumptionUsageChartProps = {
  usagePerDayData: ConsumptionUsagePerDay | undefined;
  isFetchingUsagePerDay: boolean;
  metricFields?: readonly UsageMetricField[];
};

const ConsumptionUsageChart: FC<ConsumptionUsageChartProps> = (props) => {
  const { usagePerDayData, isFetchingUsagePerDay, metricFields = billingUsageDimensionFields } = props;
  const chartRootRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const billingUsagePerDay = useMemo(
    () => getUsageChartData(usagePerDayData?.usage ?? [], metricFields),
    [metricFields, usagePerDayData]
  );

  const minChartWidth = getUsageChartMinimumWidth(billingUsagePerDay.length, metricFields.length, {
    barWidth,
    barGap,
    barCategoryGap,
    marginLeft: chartMargins.left,
    marginRight: chartMargins.right,
  });

  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    scrollContainer.scrollLeft = 0;
    const animationFrame = window.requestAnimationFrame(() => handleYAxisShift(chartRootRef.current, 0));

    return () => window.cancelAnimationFrame(animationFrame);
  }, [billingUsagePerDay, metricFields]);

  return isFetchingUsagePerDay ? (
    <LoadingSpinner />
  ) : (
    <Box ref={chartRootRef} position="relative" overflow={"hidden"}>
      <Stack direction="row" justifyContent="flex-end" mr="16px">
        <Legend metricFields={metricFields} />
      </Stack>
      <ReChartContainer mt={4} debounce={100} height={370}>
        <Box
          ref={scrollContainerRef}
          sx={{ overflowY: "hidden", ...scrollbarStyles }}
          onScroll={(e: React.UIEvent<HTMLDivElement>) => {
            handleYAxisShift(chartRootRef.current, e.currentTarget.scrollLeft);
          }}
        >
          <ResponsiveContainer width="100%" height={350} minWidth={minChartWidth}>
            <ComposedChart
              data={billingUsagePerDay}
              barCategoryGap={barCategoryGap}
              barGap={barGap}
              margin={chartMargins}
            >
              <CartesianGrid strokeDasharray="5 5" vertical={false} />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                interval={0}
                tick={({ x, y, payload }) => (
                  <text
                    x={x}
                    y={y}
                    dy={15}
                    dx={21}
                    textAnchor="end"
                    style={{
                      fontSize: 13,
                      lineHeight: 14,
                      fontWeight: 600,
                      fill: "#7E8299",
                    }}
                  >
                    {formatDate(payload.value)}
                  </text>
                )}
              />

              <Tooltip
                animationDuration={0}
                wrapperStyle={{ pointerEvents: "auto", zIndex: 10 }}
                content={({ payload, label }) => {
                  if (!payload || payload.length === 0) return null;

                  // Define keys for line chart data
                  const lineKeys = new Set(); // Use a Set for better performance

                  // Filter only line data
                  const filteredData = payload.filter((entry) => {
                    const dataKey = String(entry.dataKey);
                    if (!lineKeys.has(dataKey)) {
                      lineKeys.add(dataKey); // Add key to Set
                      return true; // Keep this entry
                    }
                    return false; // Ignore duplicates
                  });

                  if (filteredData.length === 0) return null; // Don't show tooltip if no line data

                  return (
                    <div
                      style={{
                        background: colors.white,
                        padding: "10px",
                        borderRadius: "4px",
                        boxShadow: "0px 0px 10px rgba(0,0,0,0.1)",
                        maxHeight: "284px",
                        maxWidth: "min(360px, calc(100vw - 32px))",
                        overflowY: "auto",
                        overscrollBehavior: "contain",
                        scrollbarWidth: "thin",
                        scrollbarColor: "#98A2B3 transparent",
                      }}
                    >
                      <p
                        style={{
                          margin: 0,
                          fontWeight: "bold",
                          fontSize: 14,
                          color: "#7E8299",
                          position: "sticky",
                          top: 0,
                          background: colors.white,
                          zIndex: 1,
                        }}
                      >
                        {formatDate(label)}
                      </p>
                      {filteredData.map((entry) => (
                        <p
                          key={entry.dataKey}
                          style={{
                            color: entry.color,
                            margin: 0,
                            fontSize: 13,
                            fontWeight: 400,
                          }}
                        >
                          {entry.name}: {formatTooltipValue(entry.value)}
                        </p>
                      ))}
                    </div>
                  );
                }}
              />

              {/* Dynamically Render Bars */}
              {metricFields.map((field) => (
                <Bar
                  key={`bar-${field.key}`}
                  dataKey={field.key}
                  name={getUsageDimensionChartLabel(field)}
                  barSize={barWidth}
                  fill={field.chartColor}
                  radius={[4, 4, 4, 4]}
                />
              ))}

              {/* Dynamically Render Lines with Active Dots */}
              {metricFields.map((field, index) => {
                const offset = getUsageDimensionChartOffset(index, metricFields.length);

                return (
                  <Line
                    id={`line-${field.key}`}
                    key={`line-${field.key}`}
                    type="monotone"
                    dataKey={field.key}
                    name={getUsageDimensionChartLabel(field)}
                    stroke={field.chartColor}
                    strokeDasharray="3 3"
                    dot={false}
                    activeDot={(props) => (
                      <circle {...props} transform={`translate(${offset}, 0)`} r={4} fill={field.chartColor} />
                    )}
                    transform={`translate(${offset}, 0)`}
                  />
                );
              })}
              <YAxis
                tickFormatter={(value) => `${value}`}
                domain={([, datamax]) => [0, datamax > 0 ? Math.round(datamax + 1) : 1]}
                interval={0}
                tick={({ x, y, payload }) => (
                  <text
                    x={x}
                    y={y}
                    dy={5}
                    textAnchor="end"
                    style={{
                      fontSize: 13,
                      lineHeight: 14,
                      fontWeight: 600,
                      fill: "#7E8299", // Apply color here
                    }}
                  >
                    {payload.value}
                  </text>
                )}
                tickLine={false}
                axisLine={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </Box>
      </ReChartContainer>
    </Box>
  );
};

export default ConsumptionUsageChart;
