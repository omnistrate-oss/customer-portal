import type {
  ConsoleBillingPrice,
  ConsoleBillingSubscriptionUsage,
  ConsoleBillingUsageEntry,
} from "src/types/consoleBillingUsage";

/**
 * Hours in an average month. The rate column uses it only to show the per-GiB-month equivalent
 * of the storage rate. Quantities and costs stay in the metered hours.
 */
export const HOURS_PER_MONTH = 730;

export const HOURS_PER_DAY = 24;

export type BillingDimensionKey = "cpu" | "memory" | "storage";

export type BillingDimension = {
  key: BillingDimensionKey;
  /** The dimension name in Omnistrate's usage API and in the plan's pricePerUnit. */
  usageDimension: string;
  label: string;
  /** Unit of the metered quantity, which is also the unit of the usage tables. */
  unit: string;
  /** Unit that the plan's rate is quoted per. */
  rateUnit: string;
  /** Subtitle of the daily chart, which shows the day's hours divided by 24. */
  dailyAverageLabel: string;
  /** Unit of the daily average in the chart tooltip. */
  averageUnit: string;
  /** True when the rate column also shows the rate per month, as for storage. */
  showMonthlyRate?: boolean;
};

/**
 * The three dimensions that the Nebius plans bill. Omnistrate meters each of them in hours and
 * the plans price them per hour. Storage GiB-hours measure the provisioned disk capacity, so a
 * day of a 100 GiB disk is 2,400 GiB-hours.
 */
export const BILLING_DIMENSIONS: BillingDimension[] = [
  {
    key: "cpu",
    usageDimension: "CPU core hours",
    label: "vCPU",
    unit: "vCPU-hours",
    rateUnit: "vCPU-hour",
    dailyAverageLabel: "vCPUs, daily average",
    averageUnit: "vCPUs",
  },
  {
    key: "memory",
    usageDimension: "Memory GiB hours",
    label: "Memory",
    unit: "GiB-hours",
    rateUnit: "GiB-hour",
    dailyAverageLabel: "Memory GiB, daily average",
    averageUnit: "GiB",
  },
  {
    key: "storage",
    usageDimension: "Storage GiB hours",
    label: "Storage",
    unit: "GiB-hours",
    rateUnit: "GiB-hour",
    dailyAverageLabel: "Storage GiB provisioned, daily average",
    averageUnit: "GiB",
    showMonthlyRate: true,
  },
];

export type BillingLine = {
  dimension: BillingDimension;
  /** Metered quantity in the dimension's unit. */
  quantity: number;
  /** Price per unit, when the plan prices the dimension. */
  rate?: ConsoleBillingPrice;
  /** Quantity times rate, rounded to cents so that the displayed costs add up exactly. */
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

const roundToCents = (amount: number) => Math.round(amount * 100) / 100;

/** Adds amounts in whole cents, so that the sum carries no floating-point remainder. */
const sumCents = (amounts: number[]) => amounts.reduce((total, amount) => total + Math.round(amount * 100), 0) / 100;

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
      quantity: hours,
      rate: price ? { amount: price.amount, currency: price.currency } : undefined,
      cost: price ? roundToCents(hours * price.amount) : 0,
    };
  });
  return {
    lines,
    cost: sumCents(lines.map((line) => line.cost)),
    currency: lines.find((line) => line.rate)?.rate?.currency || "USD",
    isPriced: lines.some((line) => line.rate && line.rate.amount > 0),
  };
};

export type BillingTotal = {
  /** Sum of the summaries' costs, which are the per-service totals on the page. */
  cost: number;
  currency: string;
  isPriced: boolean;
  /** Metered hours of each dimension across the summaries. */
  quantities: Record<BillingDimensionKey, number>;
};

/** Total of several services' summaries. Its cost equals the sum of the costs that the page shows. */
export const totalSummaries = (summaries: readonly BillingSummary[]): BillingTotal => {
  const quantities: Record<BillingDimensionKey, number> = { cpu: 0, memory: 0, storage: 0 };
  summaries.forEach((summary) =>
    summary.lines.forEach((line) => {
      quantities[line.dimension.key] += line.quantity;
    })
  );
  return {
    cost: sumCents(summaries.map((summary) => summary.cost)),
    currency: summaries.find((summary) => summary.isPriced)?.currency || "USD",
    isPriced: summaries.some((summary) => summary.isPriced),
    quantities,
  };
};

export const summarizeSubscriptionMonth = (subscription: ConsoleBillingSubscriptionUsage) =>
  summarizeUsage(subscription.month.usage, subscription.prices);

/**
 * One UTC day of usage. The dimension keys hold the day's metered hours divided by 24, which is
 * the average amount provisioned that day, for example 934 GiB of disks for 22,416 GiB-hours.
 * The current day is divided by the hours metered so far. The hours field keeps the metered
 * hours for the tooltip.
 */
export type DailyPoint = { date: string; hours: Record<BillingDimensionKey, number> } & Record<
  BillingDimensionKey,
  number
>;

const emptyPoint = (date: string): DailyPoint => ({
  date,
  cpu: 0,
  memory: 0,
  storage: 0,
  hours: { cpu: 0, memory: 0, storage: 0 },
});

/**
 * Hours of the given UTC day that Omnistrate has metered for a subscription: 24 for a past day,
 * and fewer for the current day, which is metered up to the month's end time. Dividing by them
 * keeps the current day's average comparable with the full days before it.
 */
const meteredHoursOfDay = (subscription: ConsoleBillingSubscriptionUsage, dayStart: string) => {
  const meteredThrough = subscription.month.endTime ? Date.parse(subscription.month.endTime) : NaN;
  const start = Date.parse(dayStart);
  if (Number.isNaN(meteredThrough) || Number.isNaN(start)) return HOURS_PER_DAY;
  const hours = (meteredThrough - start) / 3600000;
  return hours > 0 && hours < HOURS_PER_DAY ? hours : HOURS_PER_DAY;
};

/**
 * Daily averages of the three dimensions, summed over the given subscriptions. Days without
 * usage in the range are filled with zero.
 */
export const getDailySeries = (
  subscriptions: readonly ConsoleBillingSubscriptionUsage[],
  range: { startDate: string; endDate: string }
): DailyPoint[] => {
  const points = new Map<string, DailyPoint>();
  const end = new Date(range.endDate);
  for (let day = new Date(range.startDate); day <= end; day = new Date(day.getTime() + 24 * 3600 * 1000)) {
    const date = day.toISOString().slice(0, 10);
    points.set(date, emptyPoint(date));
  }
  subscriptions.forEach((subscription) =>
    subscription.daily.forEach((entry) => {
      const dimension = BILLING_DIMENSIONS.find((item) => item.usageDimension === entry.dimension);
      const date = entry.startTime?.slice(0, 10);
      if (!dimension || !entry.startTime || !date) return;
      const point = points.get(date) || emptyPoint(date);
      point.hours[dimension.key] += entry.total;
      point[dimension.key] += entry.total / meteredHoursOfDay(subscription, entry.startTime);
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

/**
 * Rates are small, so they keep up to six significant digits, for example $0.00017. Rates of a
 * dollar or more keep at least two decimals, for example $1.50.
 */
export const formatRateAmount = (amount: number, currency = "USD") =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
    ...(Math.abs(amount) >= 1 || amount === 0
      ? { minimumFractionDigits: 2, maximumFractionDigits: 6 }
      : { maximumSignificantDigits: 6 }),
  }).format(amount);

export const formatRate = (rate: ConsoleBillingPrice | undefined, unit: string) =>
  rate ? `${formatRateAmount(rate.amount, rate.currency)} per ${unit}` : "Not priced";

export const formatQuantity = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: value !== 0 && Math.abs(value) < 10 ? 3 : 1 }).format(
    value
  );
