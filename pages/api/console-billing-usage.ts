import type { NextApiRequest, NextApiResponse } from "next";

import { isConsoleServiceName } from "src/constants/consoleServiceMatch";
import { getConsoleBillingUsage, getUserSubscriptions } from "src/server/api/console-billing-usage";
import { isConsoleLayout } from "src/server/utils/getConsoleLayout";
import { getEnvironmentType } from "src/server/utils/getEnvironmentType";
import { validateUserToken } from "src/server/utils/validateUserToken";
import type { ConsoleBillingUsageResponse } from "src/types/consoleBillingUsage";

const MAX_RANGE_DAYS = 92;

const parseDate = (value: string | string[] | undefined) => {
  const text = Array.isArray(value) ? value[0] : value;
  if (!text) return undefined;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

/**
 * Usage and prices of every subscription of the signed-in user. The user's own token lists the
 * subscriptions, and the provider token then reads the fleet usage and the plan prices of exactly
 * those subscriptions. Omnistrate's customer usage endpoints serve only end customers, while this
 * route also serves members of the provider organization.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ConsoleBillingUsageResponse | { message: string }>
) {
  const defaultErrorMessage = "Something went wrong. Please retry";

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const authentication = await validateUserToken(req);
  if (!authentication.ok) {
    return res.status(authentication.status).json({ message: authentication.message });
  }

  const endDate = parseDate(req.query.endDate) || new Date();
  const startDate = parseDate(req.query.startDate) || new Date(endDate.getTime() - 29 * 24 * 3600 * 1000);
  if (startDate > endDate || endDate.getTime() - startDate.getTime() > MAX_RANGE_DAYS * 24 * 3600 * 1000) {
    return res.status(400).json({ message: `The range must be at most ${MAX_RANGE_DAYS} days` });
  }

  try {
    // The console layout shows only the NMC² services, so other subscriptions are not read
    const subscriptions = (await getUserSubscriptions(authentication.authToken)).filter(
      (subscription) => !isConsoleLayout() || isConsoleServiceName(subscription.serviceName)
    );
    const response = subscriptions.length
      ? await getConsoleBillingUsage(subscriptions, {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        })
      : { subscriptions: [], unavailableSubscriptionIds: [] };

    // The portal serves one environment type. Subscriptions of a user to plans of other
    // environments, such as a provider's Prod subscriptions in a Dev portal, are left out.
    const environmentType = String(getEnvironmentType()).toUpperCase();
    response.subscriptions = response.subscriptions.filter(
      (subscription) => !subscription.environmentType || subscription.environmentType.toUpperCase() === environmentType
    );

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json(response);
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    console.error("Failed to get console billing usage", {
      name: error instanceof Error ? error.name : undefined,
      status,
    });
    if (status === 401) {
      return res.status(401).json({ message: defaultErrorMessage });
    }
    return res.status(500).json({ message: defaultErrorMessage });
  }
}
