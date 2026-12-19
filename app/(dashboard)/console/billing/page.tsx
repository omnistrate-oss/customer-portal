"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Box, Stack } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import useBillingDetails from "app/(dashboard)/billing/hooks/useBillingDetails";
import useBillingStatus from "app/(dashboard)/billing/hooks/useBillingStatus";
import useConsumptionInvoices from "app/(dashboard)/billing/hooks/useConsumptionInvoices";
import usePaymentMethods from "app/(dashboard)/payment-methods/hooks/usePaymentMethods";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

import { getConsoleBillingUsage } from "src/api/consoleBillingUsage";
import CreditCardIcon from "src/components/Icons/CreditCard/CreditCardIcon";
import { Tab, Tabs } from "src/components/Tab/Tab";
import { consoleColors, consoleShape } from "src/themeConfig";
import type { ConsoleBillingSubscriptionUsage } from "src/types/consoleBillingUsage";
import getSafeExternalURL from "src/utils/getSafeExternalURL";
import { ConsoleBillingTab, getConsoleBillingRoute, getPaymentSettingsRoute } from "src/utils/routes";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import { Text } from "components/Typography/Typography";

import { CellValue, SimpleTable, TabPlaceholder } from "../components/detail/ConsoleDetailParts";
import ConsoleEmptyState from "../components/list/ConsoleEmptyState";
import { consoleSelectSx } from "../components/ui/consoleInputStyles";
import { consoleTabSx } from "../components/ui/consoleTabStyles";
import { ConsoleCard, ConsoleLinkButton, ConsolePage, ConsolePageHeader } from "../components/ui/ConsoleUI";

import {
  BILLING_DIMENSIONS,
  BillingLine,
  BillingTotal,
  formatMoney,
  formatQuantity,
  formatRate,
  formatRateAmount,
  getDailySeries,
  HOURS_PER_MONTH,
  summarizeSubscriptionMonth,
  summarizeUsage,
  totalSummaries,
} from "./billingModel";
import DailyUsageCharts from "./DailyUsageCharts";

type Invoice = {
  invoiceId?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  dueDate?: string;
  invoiceStatus?: string;
  currency?: string;
  totalAmount?: number;
  invoiceUrl?: string;
  invoicePdf?: string;
};

dayjs.extend(utc);

const TABS: { id: ConsoleBillingTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "usage", label: "Usage" },
  { id: "invoices", label: "Invoices" },
  { id: "payment-methods", label: "Payment methods" },
];

const RANGES = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
];

const ALL_SERVICES = "all";

const formatAmount = (amount?: number, currency = "usd") =>
  amount === undefined || amount === null ? "-" : formatMoney(amount, currency);

const formatDate = (value?: string) => (value ? dayjs.utc(value).format("MMM D, YYYY") : "-");

const formatDateTime = (value?: string) => (value ? dayjs.utc(value).format("MMM D, YYYY HH:mm [UTC]") : "-");

const INVOICE_STATUS: Record<string, { label: string; bg: string; text: string }> = {
  paid: { label: "Paid", bg: consoleColors.positiveBg, text: consoleColors.positiveText },
  open: { label: "Open", bg: consoleColors.infoBg, text: consoleColors.infoText },
  pastDue: { label: "Past due", bg: consoleColors.dangerBg, text: consoleColors.dangerText },
  void: { label: "Void", bg: consoleColors.neutralBg, text: consoleColors.neutralText },
  uncollectible: { label: "Uncollectible", bg: consoleColors.warningBg, text: consoleColors.warningText },
  draft: { label: "Draft", bg: consoleColors.neutralBg, text: consoleColors.neutralText },
};

const InvoiceStatus = ({ status }: { status?: string }) => {
  const style = INVOICE_STATUS[status || ""] || {
    label: status || "Unknown",
    bg: consoleColors.neutralBg,
    text: consoleColors.neutralText,
  };
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        height: "20px",
        alignItems: "center",
        px: "6px",
        borderRadius: consoleShape.radius,
        bgcolor: style.bg,
      }}
    >
      <Text component="span" size="small" weight="regular" color={style.text}>
        {style.label}
      </Text>
    </Box>
  );
};

const SummaryTile = ({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) => (
  <ConsoleCard sx={{ padding: "16px 20px" }}>
    <Text size="small" weight="regular" color={consoleColors.textSecondary}>
      {label}
    </Text>
    <Box sx={{ mt: "6px" }}>
      {typeof value === "string" ? (
        <Text size="xlarge" weight="semibold" color={consoleColors.textPrimary}>
          {value}
        </Text>
      ) : (
        value
      )}
    </Box>
    {!!hint && (
      <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px" }}>
        {hint}
      </Text>
    )}
  </ConsoleCard>
);

const InvoiceTable = ({ invoices }: { invoices: Invoice[] }) => (
  <SimpleTable<Invoice>
    ariaLabel="Invoices"
    rows={invoices}
    getRowKey={(invoice) => invoice.invoiceId || invoice.invoiceNumber || ""}
    emptyText="No invoices yet"
    columns={[
      {
        header: "Invoice",
        width: "minmax(0, 1.4fr)",
        render: (invoice) => <CellValue>{invoice.invoiceNumber || invoice.invoiceId}</CellValue>,
      },
      { header: "Issued", render: (invoice) => <CellValue secondary>{formatDate(invoice.invoiceDate)}</CellValue> },
      { header: "Due", render: (invoice) => <CellValue secondary>{formatDate(invoice.dueDate)}</CellValue> },
      {
        header: "Amount",
        render: (invoice) => <CellValue>{formatAmount(invoice.totalAmount, invoice.currency)}</CellValue>,
      },
      { header: "Status", render: (invoice) => <InvoiceStatus status={invoice.invoiceStatus} /> },
      {
        header: "Document",
        width: "120px",
        render: (invoice) => {
          const url = getSafeExternalURL(invoice.invoicePdf || invoice.invoiceUrl);
          return url ? (
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Text component="span" size="small" weight="regular" color={consoleColors.link}>
                Download
              </Text>
            </a>
          ) : (
            <CellValue secondary>-</CellValue>
          );
        },
      },
    ]}
  />
);

const serviceTitle = (subscription: ConsoleBillingSubscriptionUsage) =>
  `${subscription.serviceName} · ${subscription.productTierName}`;

/** The three billed dimensions of one usage summary, with their units, rates and estimated costs. */
const UsageLinesTable = ({ lines, ariaLabel }: { lines: BillingLine[]; ariaLabel: string }) => (
  <SimpleTable<BillingLine>
    ariaLabel={ariaLabel}
    rows={lines}
    getRowKey={(line) => line.dimension.key}
    emptyText="No usage"
    columns={[
      {
        header: "Dimension",
        width: "minmax(0, 1fr)",
        render: (line) => <CellValue>{line.dimension.label}</CellValue>,
      },
      {
        header: "Usage",
        width: "minmax(0, 1.2fr)",
        render: (line) => (
          <CellValue>
            {formatQuantity(line.quantity)} {line.dimension.unit}
          </CellValue>
        ),
      },
      {
        header: "Rate",
        width: "minmax(0, 1.4fr)",
        render: (line) => (
          <CellValue secondary>
            {formatRate(line.rate, line.dimension.rateUnit)}
            {line.dimension.showMonthlyRate && !!line.rate
              ? ` (${formatRateAmount(line.rate.amount * HOURS_PER_MONTH, line.rate.currency)} per GiB-month)`
              : ""}
          </CellValue>
        ),
      },
      {
        header: "Estimated cost",
        width: "minmax(0, 1fr)",
        render: (line) => <CellValue>{line.rate ? formatMoney(line.cost, line.rate.currency) : "-"}</CellValue>,
      },
    ]}
  />
);

/** Estimated cost and metered hours of all the services in view, above the per-service tables. */
const UsageTotalCard = ({ total, title }: { total: BillingTotal; title: string }) => (
  <ConsoleCard sx={{ padding: "16px 20px" }} data-testid="console-billing-usage-total">
    <Stack direction="row" alignItems="baseline" justifyContent="space-between" gap="16px" flexWrap="wrap">
      <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
        {title}
      </Text>
      <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
        {total.isPriced ? formatMoney(total.cost, total.currency) : "Not priced"}
      </Text>
    </Stack>
    <Box
      sx={{
        mt: "12px",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
        gap: "8px 24px",
      }}
    >
      {BILLING_DIMENSIONS.map((dimension) => (
        <Box key={dimension.key}>
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            {dimension.label}
          </Text>
          <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
            {formatQuantity(total.quantities[dimension.key])} {dimension.unit}
          </Text>
        </Box>
      ))}
    </Box>
  </ConsoleCard>
);

const ServiceUsageCard = ({ subscription }: { subscription: ConsoleBillingSubscriptionUsage }) => {
  const summary = summarizeSubscriptionMonth(subscription);
  return (
    <ConsoleCard
      sx={{ padding: "16px 20px" }}
      id={`subscription-${subscription.subscriptionId}`}
      data-testid="console-billing-service-usage"
    >
      <Stack direction="row" alignItems="baseline" justifyContent="space-between" gap="16px" flexWrap="wrap">
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
          {serviceTitle(subscription)}
        </Text>
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
          {summary.isPriced ? formatMoney(summary.cost, summary.currency) : "Not priced"}
        </Text>
      </Stack>
      <Text size="small" weight="regular" color={consoleColors.textSecondary}>
        Subscription {subscription.subscriptionId}
      </Text>
      <UsageLinesTable lines={summary.lines} ariaLabel={`Usage of ${serviceTitle(subscription)}`} />
    </ConsoleCard>
  );
};

/**
 * Billing section of the console layout. Usage, rates and estimated costs come from Omnistrate's
 * metering per subscription, which is one service plan, through /api/console-billing-usage.
 * Omnistrate does not report usage per instance. Invoices and payment methods come from the
 * customer billing endpoints, which serve end customers only.
 */
const ConsoleBillingPage = () => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedTab = searchParams?.get("tab") as ConsoleBillingTab | null;
  const currentTab: ConsoleBillingTab = TABS.some((tab) => tab.id === requestedTab)
    ? (requestedTab as ConsoleBillingTab)
    : "overview";
  const requestedSubscription = searchParams?.get("subscription") || ALL_SERVICES;
  const [rangeDays, setRangeDays] = useState(30);
  const [selectedSubscription, setSelectedSubscription] = useState<string>(requestedSubscription);

  const billingStatusQuery = useBillingStatus();
  const isBillingEnabled = Boolean(billingStatusQuery.data?.enabled);
  const billingDetailsQuery = useBillingDetails(isBillingEnabled);
  const provider = billingDetailsQuery.data?.billingProviders?.[0];
  const isStripe = isBillingEnabled && provider?.type === "STRIPE";
  const invoicesQuery = useConsumptionInvoices(isStripe);
  const paymentMethodsQuery = usePaymentMethods(isStripe);

  const usageRange = useMemo(
    () => ({
      startDate: dayjs
        .utc()
        .subtract(rangeDays - 1, "day")
        .startOf("day")
        .toISOString(),
      endDate: dayjs.utc().endOf("day").toISOString(),
    }),
    [rangeDays]
  );
  const usageQuery = useQuery({
    queryKey: ["console-billing-usage", usageRange.startDate, usageRange.endDate],
    queryFn: () => getConsoleBillingUsage(usageRange),
    placeholderData: (previous) => previous,
    refetchOnWindowFocus: false,
  });

  const subscriptions = useMemo(
    () =>
      [...(usageQuery.data?.subscriptions || [])].sort((left, right) =>
        serviceTitle(left).localeCompare(serviceTitle(right))
      ),
    [usageQuery.data]
  );
  const visibleSubscriptions = subscriptions.filter(
    (subscription) => selectedSubscription === ALL_SERVICES || subscription.subscriptionId === selectedSubscription
  );
  // The month total is the sum of the service cards' totals below it.
  const monthTotal = totalSummaries(subscriptions.map((subscription) => summarizeSubscriptionMonth(subscription)));
  const meteredThrough = subscriptions
    .map((subscription) => subscription.month.endTime)
    .filter((value): value is string => Boolean(value))
    .sort()[0];
  const monthStart = subscriptions.find((subscription) => subscription.month.startTime)?.month.startTime;
  const dailyPoints = useMemo(
    () => getDailySeries(visibleSubscriptions, usageRange),
    [visibleSubscriptions, usageRange]
  );
  const rangeSummaries = visibleSubscriptions.map((subscription) => ({
    subscription,
    summary: summarizeUsage(subscription.daily, subscription.prices),
  }));
  const rangeTotal = totalSummaries(rangeSummaries.map(({ summary }) => summary));

  const invoices: Invoice[] = useMemo(() => invoicesQuery.data?.invoices || [], [invoicesQuery.data]);
  const openInvoices = invoices.filter(
    (invoice) => invoice.invoiceStatus === "open" || invoice.invoiceStatus === "pastDue"
  );
  const balanceDue = openInvoices.reduce((total, invoice) => total + (invoice.totalAmount || 0), 0);
  const paymentMethods = paymentMethodsQuery.data || [];
  const defaultMethod = paymentMethods.find((method) => method.isDefault) || paymentMethods[0];

  // A link from an instance page names its subscription; the overview scrolls to that service.
  const hasSubscriptions = subscriptions.length > 0;
  useEffect(() => {
    if (currentTab !== "overview" || requestedSubscription === ALL_SERVICES || !hasSubscriptions) return;
    document.getElementById(`subscription-${requestedSubscription}`)?.scrollIntoView({ block: "start" });
  }, [currentTab, requestedSubscription, hasSubscriptions]);

  const selectTab = (tab: ConsoleBillingTab) => {
    router.replace(tab === "overview" ? pathname || getConsoleBillingRoute() : `${pathname}?tab=${tab}`, {
      scroll: false,
    });
  };

  const endCustomerOnly = (
    <TabPlaceholder
      title="Invoices are issued to customer accounts"
      description="Invoices and payment methods apply only to customer accounts outside the provider's organization. This account belongs to the provider's organization, so the usage and estimated costs above are not invoiced."
    />
  );

  if (billingStatusQuery.isPending || usageQuery.isPending) return <LoadingSpinner />;

  if (!subscriptions.length && !isBillingEnabled) {
    return (
      <ConsolePage>
        <ConsolePageHeader title="Billing" />
        <ConsoleEmptyState
          icon={CreditCardIcon}
          title={usageQuery.isError ? "Usage is unavailable" : "No billed services"}
          description={
            usageQuery.isError
              ? "The usage of your services could not be loaded. Retry in a few minutes."
              : "Your account has no subscriptions with metered usage."
          }
        />
      </ConsolePage>
    );
  }

  const rangeLabel = RANGES.find((range) => range.days === rangeDays)?.label || "Period";

  return (
    <ConsolePage>
      <ConsolePageHeader
        title="Billing"
        actions={
          isStripe ? (
            <ConsoleLinkButton href={getPaymentSettingsRoute()} data-variant="outlined">
              Manage payment methods
            </ConsoleLinkButton>
          ) : undefined
        }
      />

      <Tabs value={currentTab} variant="scrollable" scrollButtons="auto" sx={{ mb: "24px" }}>
        {TABS.map((tab) => (
          <Tab
            key={tab.id}
            value={tab.id}
            label={tab.label}
            onClick={() => selectTab(tab.id)}
            disableRipple
            data-testid={`console-billing-tab-${tab.id}`}
            sx={consoleTabSx}
          />
        ))}
      </Tabs>

      {currentTab === "overview" && (
        <Box data-testid="console-billing-overview">
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "16px" }}>
            <SummaryTile
              label="Estimated cost this month"
              value={formatMoney(monthTotal.cost, monthTotal.currency)}
              hint={meteredThrough ? `Metered through ${formatDateTime(meteredThrough)}` : "No usage metered yet"}
            />
            {isStripe ? (
              <>
                <SummaryTile
                  label="Balance due"
                  value={formatAmount(balanceDue, openInvoices[0]?.currency)}
                  hint={
                    openInvoices.length
                      ? `${openInvoices.length} open ${openInvoices.length === 1 ? "invoice" : "invoices"}`
                      : "No open invoices"
                  }
                />
                <SummaryTile
                  label="Payment method"
                  value={defaultMethod ? defaultMethod.displayName : "Not configured"}
                  hint={
                    defaultMethod?.expMonth
                      ? `Expires ${String(defaultMethod.expMonth).padStart(2, "0")}/${defaultMethod.expYear}`
                      : provider?.name
                  }
                />
              </>
            ) : (
              <SummaryTile
                label="Invoicing"
                value="Not invoiced"
                hint="Invoices are issued to customer accounts only"
              />
            )}
            <SummaryTile
              label="Billed services"
              value={String(subscriptions.length)}
              hint="Each service plan is metered separately"
            />
          </Box>

          <Stack direction="row" alignItems="baseline" justifyContent="space-between" sx={{ mt: "32px", mb: "12px" }}>
            <Text size="medium" weight="semibold" color={consoleColors.textSecondary}>
              Usage this month by service
            </Text>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {monthStart ? `Since ${formatDate(monthStart)}` : ""}
            </Text>
          </Stack>
          <Stack gap="16px">
            {subscriptions.map((subscription) => (
              <ServiceUsageCard key={subscription.subscriptionId} subscription={subscription} />
            ))}
          </Stack>
          {!!usageQuery.data?.unavailableSubscriptionIds.length && (
            <Text size="small" weight="regular" color={consoleColors.warningText} sx={{ mt: "12px" }}>
              The usage of {usageQuery.data.unavailableSubscriptionIds.length} subscription(s) could not be loaded.
            </Text>
          )}
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "12px" }}>
            Costs are estimates from metered usage at the plan&apos;s rates. vCPU and memory are those of the VMs that
            run your database nodes; storage is the provisioned volumes. A stopped instance accrues storage only.
          </Text>

          {isStripe ? (
            <>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: "32px", mb: "4px" }}>
                <Text size="medium" weight="semibold" color={consoleColors.textSecondary}>
                  Recent invoices
                </Text>
                <Link href={getConsoleBillingRoute("invoices")}>
                  <Text size="small" weight="regular" color={consoleColors.link}>
                    View all invoices
                  </Text>
                </Link>
              </Stack>
              <InvoiceTable invoices={invoices.slice(0, 3)} />
            </>
          ) : null}
        </Box>
      )}

      {currentTab === "usage" && (
        <Box data-testid="console-billing-usage">
          <Stack
            direction={{ xs: "column", tablet: "row" }}
            alignItems={{ xs: "stretch", tablet: "center" }}
            justifyContent="space-between"
            gap="12px"
            sx={{ mb: "16px" }}
          >
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              Daily usage, in UTC days
            </Text>
            <Stack direction="row" gap="12px" sx={{ "& > *": { flex: { xs: 1, tablet: "none" }, minWidth: 0 } }}>
              <Select
                size="small"
                fullWidth={false}
                value={
                  subscriptions.some((subscription) => subscription.subscriptionId === selectedSubscription)
                    ? selectedSubscription
                    : ALL_SERVICES
                }
                onChange={(event) => setSelectedSubscription(String(event.target.value))}
                inputProps={{ "aria-label": "Service" }}
                sx={[consoleSelectSx, { minWidth: { xs: 0, tablet: 200 } }]}
              >
                <MenuItem value={ALL_SERVICES}>All services</MenuItem>
                {subscriptions.map((subscription) => (
                  <MenuItem key={subscription.subscriptionId} value={subscription.subscriptionId}>
                    {serviceTitle(subscription)}
                  </MenuItem>
                ))}
              </Select>
              <Select
                size="small"
                fullWidth={false}
                value={rangeDays}
                onChange={(event) => setRangeDays(Number(event.target.value))}
                inputProps={{ "aria-label": "Time range" }}
                sx={[consoleSelectSx, { minWidth: { xs: 0, tablet: 160 } }]}
              >
                {RANGES.map((range) => (
                  <MenuItem key={range.days} value={range.days}>
                    {range.label}
                  </MenuItem>
                ))}
              </Select>
            </Stack>
          </Stack>
          <DailyUsageCharts points={dailyPoints} />
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "12px" }}>
            Storage is billed on provisioned disk size, including the disks of stopped clusters.
          </Text>
          <Text size="medium" weight="semibold" color={consoleColors.textSecondary} sx={{ mt: "32px", mb: "12px" }}>
            {rangeLabel} by service
          </Text>
          <Stack gap="16px">
            <UsageTotalCard
              total={rangeTotal}
              title={
                selectedSubscription === ALL_SERVICES || rangeSummaries.length !== 1
                  ? "Total of all services"
                  : `Total of ${serviceTitle(rangeSummaries[0].subscription)}`
              }
            />
            {rangeSummaries.map(({ subscription, summary }) => (
              <ConsoleCard key={subscription.subscriptionId} sx={{ padding: "16px 20px" }}>
                <Stack direction="row" alignItems="baseline" justifyContent="space-between" gap="16px" flexWrap="wrap">
                  <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
                    {serviceTitle(subscription)}
                  </Text>
                  <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
                    {summary.isPriced ? formatMoney(summary.cost, summary.currency) : "Not priced"}
                  </Text>
                </Stack>
                <UsageLinesTable lines={summary.lines} ariaLabel={`${rangeLabel} of ${serviceTitle(subscription)}`} />
              </ConsoleCard>
            ))}
          </Stack>
        </Box>
      )}

      {currentTab === "invoices" &&
        (isStripe ? (
          invoicesQuery.isPending ? (
            <LoadingSpinner />
          ) : (
            <InvoiceTable invoices={invoices} />
          )
        ) : isBillingEnabled ? (
          <TabPlaceholder
            title="Invoices are issued by your billing provider"
            description={`Your account is billed through ${provider?.name || "an external provider"}. Its portal holds your invoices.`}
          />
        ) : (
          endCustomerOnly
        ))}

      {currentTab === "payment-methods" &&
        (!isStripe ? (
          endCustomerOnly
        ) : (
          <Box data-testid="console-billing-payment-methods">
            {paymentMethodsQuery.isPending ? (
              <LoadingSpinner />
            ) : paymentMethods.length ? (
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))",
                  gap: "16px",
                }}
              >
                {paymentMethods.map((method) => (
                  <ConsoleCard key={method.id} sx={{ padding: "16px 20px" }}>
                    <Stack direction="row" alignItems="center" gap="12px">
                      <Box
                        sx={{
                          width: 40,
                          height: 28,
                          borderRadius: consoleShape.radius,
                          border: `1px solid ${consoleColors.line}`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: consoleColors.textSecondary,
                        }}
                      >
                        <CreditCardIcon />
                      </Box>
                      <Box sx={{ flex: 1 }}>
                        <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
                          {method.displayName}
                        </Text>
                        <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                          {method.expMonth
                            ? `Expires ${String(method.expMonth).padStart(2, "0")}/${method.expYear}`
                            : method.type}
                        </Text>
                      </Box>
                      {!!method.isDefault && (
                        <Box sx={{ px: "6px", borderRadius: consoleShape.radius, bgcolor: consoleColors.positiveBg }}>
                          <Text component="span" size="small" weight="regular" color={consoleColors.positiveText}>
                            Default
                          </Text>
                        </Box>
                      )}
                    </Stack>
                  </ConsoleCard>
                ))}
              </Box>
            ) : (
              <TabPlaceholder
                title="No payment methods"
                description="Add a card to pay invoices automatically."
                action={
                  <ConsoleLinkButton href={getPaymentSettingsRoute()} data-variant="outlined">
                    Add payment method
                  </ConsoleLinkButton>
                }
              />
            )}
            <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "16px" }}>
              {billingDetailsQuery.data?.paymentConfigured
                ? "The default payment method pays new invoices automatically."
                : "Add a payment method to keep your instances running."}
            </Text>
          </Box>
        ))}
    </ConsolePage>
  );
};

export default ConsoleBillingPage;
