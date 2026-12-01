/** One dimension total as Omnistrate's usage API reports it, for example "CPU core hours". */
export type ConsoleBillingUsageEntry = {
  dimension: string;
  total: number;
  startTime?: string;
  endTime?: string;
};

export type ConsoleBillingPrice = {
  amount: number;
  currency: string;
};

/** Usage and prices of one subscription, which is one service plan of the customer. */
export type ConsoleBillingSubscriptionUsage = {
  subscriptionId: string;
  serviceId: string;
  serviceName: string;
  productTierId: string;
  productTierName: string;
  /** The service environment of the plan, for example "Dev" of type DEV. */
  environmentName?: string;
  environmentType?: string;
  /** Price per unit of each usage dimension, keyed by the usage API's dimension name. */
  prices: Record<string, ConsoleBillingPrice>;
  /** The current calendar month, as far as Omnistrate has processed it. */
  month: {
    startTime?: string;
    endTime?: string;
    usage: ConsoleBillingUsageEntry[];
  };
  /** One entry per day and dimension within the requested range. */
  daily: ConsoleBillingUsageEntry[];
};

export type ConsoleBillingUsageResponse = {
  subscriptions: ConsoleBillingSubscriptionUsage[];
  unavailableSubscriptionIds: string[];
};
