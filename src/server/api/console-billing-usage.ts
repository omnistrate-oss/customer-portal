import type {
  ConsoleBillingPrice,
  ConsoleBillingSubscriptionUsage,
  ConsoleBillingUsageEntry,
  ConsoleBillingUsageResponse,
} from "src/types/consoleBillingUsage";
import type { components } from "src/types/schema";

// The user's own token lists the subscriptions; the provider token reads their usage.
const userAxios = require("axios");
const providerAxios = require("../axios");
const { baseURL } = require("../../axios");
const ProviderAuthError = require("../utils/ProviderAuthError");
const withProviderTokenExpirationHanding = require("../utils/withProviderTokenExpirationHandling");

type Subscription = components["schemas"]["DescribeSubscriptionResult"];

type FleetUsageResult = {
  usage?: {
    environmentName?: string;
    environmentType?: string;
    startTime?: string;
    endTime?: string;
    usage?: { dimension?: string; total?: number; startTime?: string; endTime?: string }[];
  };
};

type ProductTierPricing = {
  pricePerUnit?: Record<string, { amount?: number; currency?: string }>;
};

export type UsageRange = { startDate: string; endDate: string };

/**
 * Lists the subscriptions that the signed-in user can see, with the user's own token. Only
 * these subscriptions are read with the provider token afterwards.
 */
export async function getUserSubscriptions(authToken: string): Promise<Subscription[]> {
  const response = await userAxios.get(`${baseURL}/subscription`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  const body = response.data as { subscriptions?: Subscription[] };
  return (body.subscriptions || []).filter((subscription) => subscription.status === "ACTIVE");
}

const toEntries = (usage: FleetUsageResult["usage"]): ConsoleBillingUsageEntry[] =>
  (usage?.usage || []).flatMap((entry) =>
    typeof entry.dimension === "string" && entry.dimension
      ? [
          {
            dimension: entry.dimension,
            total: typeof entry.total === "number" && Number.isFinite(entry.total) ? entry.total : 0,
            startTime: entry.startTime,
            endTime: entry.endTime,
          },
        ]
      : []
  );

const toPrices = (productTier: ProductTierPricing): Record<string, ConsoleBillingPrice> =>
  Object.fromEntries(
    Object.entries(productTier.pricePerUnit || {}).flatMap(([dimension, price]) =>
      typeof price?.amount === "number" && Number.isFinite(price.amount)
        ? [[dimension, { amount: price.amount, currency: price.currency || "USD" }]]
        : []
    )
  );

async function providerGet<T>(path: string, params?: Record<string, string>): Promise<T> {
  try {
    const response = await providerAxios.get(path, params ? { params } : undefined);
    return response.data as T;
  } catch (error) {
    if ((error as { response?: { status?: number } })?.response?.status === 401) {
      throw new ProviderAuthError();
    }
    throw error;
  }
}

/**
 * Reads the current month's usage, the daily usage in the range and the plan prices of each
 * subscription. Omnistrate serves usage per subscription only, so every figure is per service plan.
 */
async function fetchConsoleBillingUsage(
  subscriptions: Subscription[],
  range: UsageRange
): Promise<ConsoleBillingUsageResponse> {
  const pricesByTier = new Map<string, Promise<ProductTierPricing>>();
  const getPrices = (serviceId: string, productTierId: string) => {
    if (!pricesByTier.has(productTierId)) {
      pricesByTier.set(
        productTierId,
        providerGet<ProductTierPricing>(
          `/service/${encodeURIComponent(serviceId)}/product-tier/${encodeURIComponent(productTierId)}`
        )
      );
    }
    return pricesByTier.get(productTierId) as Promise<ProductTierPricing>;
  };

  const results = await Promise.allSettled(
    subscriptions.map(async (subscription): Promise<ConsoleBillingSubscriptionUsage> => {
      const subscriptionId = subscription.id;
      const [month, daily, productTier] = await Promise.all([
        providerGet<FleetUsageResult>(`/fleet/usage/${encodeURIComponent(subscriptionId)}`),
        providerGet<FleetUsageResult>(`/fleet/usage-per-day/${encodeURIComponent(subscriptionId)}`, {
          startDate: range.startDate,
          endDate: range.endDate,
        }),
        getPrices(subscription.serviceId, subscription.productTierId),
      ]);

      return {
        subscriptionId,
        serviceId: subscription.serviceId,
        serviceName: subscription.serviceName,
        productTierId: subscription.productTierId,
        productTierName: subscription.productTierName,
        environmentName: month.usage?.environmentName,
        environmentType: month.usage?.environmentType,
        prices: toPrices(productTier),
        month: {
          startTime: month.usage?.startTime,
          endTime: month.usage?.endTime,
          usage: toEntries(month.usage),
        },
        daily: toEntries(daily.usage),
      };
    })
  );

  const providerAuthFailure = results.find(
    (result): result is PromiseRejectedResult =>
      result.status === "rejected" && result.reason?.name === "ProviderAuthError"
  );
  // The provider-token wrapper refreshes the token once and retries the whole batch.
  if (providerAuthFailure) {
    throw providerAuthFailure.reason;
  }

  return results.reduce<ConsoleBillingUsageResponse>(
    (response, result, index) => {
      if (result.status === "fulfilled") {
        response.subscriptions.push(result.value);
      } else {
        console.error("Failed to read subscription usage", {
          subscriptionId: subscriptions[index].id,
          status: result.reason?.response?.status,
        });
        response.unavailableSubscriptionIds.push(subscriptions[index].id);
      }
      return response;
    },
    { subscriptions: [], unavailableSubscriptionIds: [] }
  );
}

export const getConsoleBillingUsage = withProviderTokenExpirationHanding(fetchConsoleBillingUsage) as (
  subscriptions: Subscription[],
  range: UsageRange
) => Promise<ConsoleBillingUsageResponse>;
