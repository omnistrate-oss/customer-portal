"use client";

import { FC } from "react";
import { Box } from "@mui/material";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { consoleColors, consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { ConsoleCard } from "../components/ui/ConsoleUI";

import { BILLING_DIMENSIONS, BillingDimension, DailyPoint, formatQuantity } from "./billingModel";

dayjs.extend(utc);

const formatDay = (date: string) => dayjs.utc(date).format("MMM D");

const ChartTooltip = ({
  active,
  payload,
  label,
  dimension,
}: {
  active?: boolean;
  payload?: { value?: number; payload?: DailyPoint }[];
  label?: string;
  dimension: BillingDimension;
}) => {
  if (!active || !payload?.length || !label) return null;
  return (
    <Box
      sx={{
        padding: "8px 10px",
        borderRadius: consoleShape.radius,
        border: `1px solid ${consoleColors.line}`,
        backgroundColor: consoleColors.surfaceRaised,
        boxShadow: consoleColors.overlayShadow,
      }}
    >
      <Text size="xsmall" weight="regular" color={consoleColors.textSecondary}>
        {formatDay(label)}
      </Text>
      <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
        {formatQuantity(payload[0].value || 0)} {dimension.averageUnit} on average ·{" "}
        {formatQuantity(payload[0].payload?.hours[dimension.key] || 0)} {dimension.unit}
      </Text>
    </Box>
  );
};

/**
 * One bar chart per billed dimension. Each bar is the average amount provisioned that day, which
 * is the day's metered hours divided by 24. Each dimension has its own unit, so the charts are
 * small multiples with their own y-axis instead of one chart with mixed units.
 */
const DailyUsageCharts: FC<{ points: DailyPoint[] }> = ({ points }) => (
  <Box
    sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))", gap: "16px" }}
    data-testid="console-billing-daily-charts"
  >
    {BILLING_DIMENSIONS.map((dimension) => (
      <ConsoleCard key={dimension.key} sx={{ padding: "16px" }}>
        <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
          {dimension.label}
        </Text>
        <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
          {dimension.dailyAverageLabel}
        </Text>
        <Box sx={{ height: 180 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke={consoleColors.line} strokeDasharray="2 4" />
              <XAxis
                dataKey="date"
                tickFormatter={formatDay}
                tick={{ fontSize: 11, fill: consoleColors.textSecondary }}
                tickLine={false}
                axisLine={{ stroke: consoleColors.line }}
                minTickGap={24}
              />
              <YAxis
                width={48}
                tick={{ fontSize: 11, fill: consoleColors.textSecondary }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value: number) => formatQuantity(value)}
                allowDecimals
              />
              <Tooltip
                cursor={{ fill: consoleColors.surfaceMuted }}
                content={<ChartTooltip dimension={dimension} />}
                isAnimationActive={false}
              />
              <Bar
                dataKey={dimension.key}
                name={dimension.label}
                fill={consoleColors.link}
                radius={[4, 4, 0, 0]}
                maxBarSize={16}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </Box>
      </ConsoleCard>
    ))}
  </Box>
);

export default DailyUsageCharts;
