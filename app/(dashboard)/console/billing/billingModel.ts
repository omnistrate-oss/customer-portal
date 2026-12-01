import type {
  ConsoleBillingPrice,
  ConsoleBillingSubscriptionUsage,
  ConsoleBillingUsageEntry,
} from "src/types/consoleBillingUsage";

/** Hours in the billing month that turns storage GiB-hours into GiB-months. */
export const HOURS_PER_MONTH = 730;

export type BillingDimensionKey = "cpu" | "memory" | "storage";

export type BillingDimension = {
  key: BillingDimensionKey;
  /** The dimension name in Omnistrate's usage API and in the plan's pricePerUnit. */
  usageDimension: string;
  label: string;
  /** Unit of the displayed quantity. */
  unit: string;
  /** Unit that the displayed rate is quoted per. */
  rateUnit: string;
  /** Converts the API's hourly quantity into the displayed unit, and the hourly price into the displayed rate. */
  hoursPerUnit: number;
};

/**
 * The three dimensions that the Nebius plans bill. Storage is metered in GiB-hours and shown in
 * GiB-months of 730 hours.
 */
export const BILLING_DIMENSIONS: BillingDimension[] = [
  {
    key: "cpu",
    usageDimension: "CPU core hours",
    label: "vCPU",
    unit: "vCPU-hours",
    rateUnit: "vCPU-hour",
    hoursPerUnit: 1,
  },
  {
    key: "memory",
    usageDimension: "Memory GiB hours",
    label: "Memory",
    unit: "GiB-hours",
    rateUnit: "GiB-hour",
    hoursPerUnit: 1,
  },
  {
    key: "storage",
    usageDimension: "Storage GiB hours",
    label: "Storage",
    unit: "GiB-months",
    rateUnit: "GiB-month",
    hoursPerUnit: HOURS_PER_MONTH,
  },
];

export type BillingLine = {
  dimension: BillingDimension;
  /** Quantity in the dimension's displayed unit. */
  quantity: number;
  /** Price per displayed unit, when the plan prices the dimension. */
  rate?: ConsoleBillingPrice;
  cost: number;
};

export type BillingSummary = {
  lines: BillingLine[];
  cost: number;
  currency: string;
  /** True when at least one billed dimension has a price on the plan. */
  isPriced: boolean;
};

const sumByDimension = (usage: readonly ConsoleBillingUsageEntry[]) =>
  usage.reduce<Record<string, number>>((totals, entry) => {
    totals[entry.dimension] = (totals[entry.dimension] || 0) + entry.total;
    return totals;
  }, {});

/** Quantities, rates and costs of the three billed dimensions for a list of usage totals. */
export const summarizeUsage = (
  usage: readonly ConsoleBillingUsageEntry[],
  prices: Record<string, ConsoleBillingPrice>
): BillingSummary => {
  const totals = sumByDimension(usage);
  const lines = BILLING_DIMENSIONS.map((dimension) => {
    const hours = totals[dimension.usageDimension] || 0;
    const price = prices[dimension.usageDimension];
    return {
      dimension,
      quantity: hours / dimension.hoursPerUnit,
      rate: price ? { amount: price.amount * dimension.hoursPerUnit, currency: price.currency } : undefined,
      cost: price ? hours * price.amount : 0,
    };
  });
  return {
    lines,
    cost: lines.reduce((total, line) => total + line.cost, 0),
    currency: lines.find((line) => line.rate)?.rate?.currency || "USD",
    isPriced: lines.some((line) => line.rate && line.rate.amount > 0),
  };
};

export const summarizeSubscriptionMonth = (subscription: ConsoleBillingSubscriptionUsage) =>
  summarizeUsage(subscription.month.usage, subscription.prices);

export type DailyPoint = { date: string } & Record<BillingDimensionKey, number>;

/**
 * Daily quantities of the three dimensions in their displayed units, summed over the given
 * subscriptions. Days without usage in the range are filled with zero.
 */
export const getDailySeries = (
  subscriptions: readonly ConsoleBillingSubscriptionUsage[],
  range: { startDate: string; endDate: string }
): DailyPoint[] => {
  const points = new Map<string, DailyPoint>();
  const end = new Date(range.endDate);
  for (let day = new Date(range.startDate); day <= end; day = new Date(day.getTime() + 24 * 3600 * 1000)) {
    const date = day.toISOString().slice(0, 10);
    points.set(date, { date, cpu: 0, memory: 0, storage: 0 });
  }
  subscriptions.forEach((subscription) =>
    subscription.daily.forEach((entry) => {
      const dimension = BILLING_DIMENSIONS.find((item) => item.usageDimension === entry.dimension);
      const date = entry.startTime?.slice(0, 10);
      if (!dimension || !date) return;
      const point = points.get(date) || { date, cpu: 0, memory: 0, storage: 0 };
      point[dimension.key] += entry.total / dimension.hoursPerUnit;
      points.set(date, point);
    })
  );
  return Array.from(points.values()).sort((left, right) => left.date.localeCompare(right.date));
};

export const formatMoney = (amount: number, currency = "USD", maximumFractionDigits = 2) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: Math.min(2, maximumFractionDigits),
    maximumFractionDigits,
  }).format(amount);

/** Rates are small, so they keep up to six significant digits after the point. */
export const formatRate = (rate: ConsoleBillingPrice | undefined, unit: string) =>
  rate ? `${formatMoney(rate.amount, rate.currency, 6)} per ${unit}` : "Not priced";

export const formatQuantity = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: value !== 0 && Math.abs(value) < 10 ? 3 : 1 }).format(
    value
  );
