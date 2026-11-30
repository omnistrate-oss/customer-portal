"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Box, Stack } from "@mui/material";
import ConsumptionUsageChart from "app/(dashboard)/billing/components/ConsumptionUsageChart";
import useBillingDetails from "app/(dashboard)/billing/hooks/useBillingDetails";
import useBillingStatus from "app/(dashboard)/billing/hooks/useBillingStatus";
import useConsumptionInvoices from "app/(dashboard)/billing/hooks/useConsumptionInvoices";
import useConsumptionUsage from "app/(dashboard)/billing/hooks/useConsumptionUsage";
import useConsumptionUsagePerDay from "app/(dashboard)/billing/hooks/useConsumptionUsagePerDay";
import { billingUsageDimensionFields } from "app/(dashboard)/billing/utils/usageDimensions";
import usePaymentMethods from "app/(dashboard)/payment-methods/hooks/usePaymentMethods";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

import CreditCardIcon from "src/components/Icons/CreditCard/CreditCardIcon";
import { Tab, Tabs } from "src/components/Tab/Tab";
import { consoleColors } from "src/themeConfig";
import getSafeExternalURL from "src/utils/getSafeExternalURL";
import {
  ConsoleBillingTab,
  getConsoleBillingRoute,
  getPaymentSettingsRoute,
  getSubscriptionsRoute,
} from "src/utils/routes";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import { Text } from "components/Typography/Typography";

import { CellValue, SimpleTable, TabPlaceholder } from "../components/detail/ConsoleDetailParts";
import ConsoleEmptyState from "../components/list/ConsoleEmptyState";
import { consoleSelectSx } from "../components/ui/consoleInputStyles";
import { consoleTabSx } from "../components/ui/consoleTabStyles";
import { ConsoleCard, ConsoleLinkButton, ConsolePage, ConsolePageHeader } from "../components/ui/ConsoleUI";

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

const formatAmount = (amount?: number, currency = "usd") =>
  amount === undefined || amount === null
    ? "-"
    : new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase() }).format(amount);

const formatQuantity = (value?: number) =>
  value === undefined || value === null
    ? "-"
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);

const formatDate = (value?: string) => (value ? dayjs.utc(value).format("MMM D, YYYY") : "-");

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
        borderRadius: "4px",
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

/**
 * Billing section of the console layout, modelled on the Nebius billing views. It reads the
 * same billing, consumption, invoice and payment method data as the default Billing page.
 */
const ConsoleBillingPage = () => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedTab = searchParams?.get("tab") as ConsoleBillingTab | null;
  const currentTab: ConsoleBillingTab = TABS.some((tab) => tab.id === requestedTab)
    ? (requestedTab as ConsoleBillingTab)
    : "overview";
  const [rangeDays, setRangeDays] = useState(30);

  const billingStatusQuery = useBillingStatus();
  const isBillingEnabled = Boolean(billingStatusQuery.data?.enabled);
  const billingDetailsQuery = useBillingDetails(isBillingEnabled);
  const provider = billingDetailsQuery.data?.billingProviders?.[0];
  const isStripe = isBillingEnabled && provider?.type === "STRIPE";
  const usageQuery = useConsumptionUsage();
  const usageRange = useMemo(
    () => ({
      startDate: dayjs()
        .subtract(rangeDays - 1, "day")
        .startOf("day")
        .toISOString(),
      endDate: dayjs().endOf("day").toISOString(),
    }),
    [rangeDays]
  );
  const usagePerDayQuery = useConsumptionUsagePerDay(usageRange);
  const invoicesQuery = useConsumptionInvoices(isStripe);
  const paymentMethodsQuery = usePaymentMethods(isStripe);

  const invoices: Invoice[] = useMemo(() => invoicesQuery.data?.invoices || [], [invoicesQuery.data]);
  const openInvoices = invoices.filter(
    (invoice) => invoice.invoiceStatus === "open" || invoice.invoiceStatus === "pastDue"
  );
  const balanceDue = openInvoices.reduce((total, invoice) => total + (invoice.totalAmount || 0), 0);
  const paymentMethods = paymentMethodsQuery.data || [];
  const defaultMethod = paymentMethods.find((method) => method.isDefault) || paymentMethods[0];

  const usageTotals = useMemo(() => {
    const totals = new Map<string, number>();
    (usageQuery.data?.usage || []).forEach((entry) => {
      if (entry.dimension) totals.set(entry.dimension, (totals.get(entry.dimension) || 0) + (entry.total || 0));
    });
    return totals;
  }, [usageQuery.data]);

  const rangeTotals = useMemo(() => {
    const totals = new Map<string, number>();
    (usagePerDayQuery.data?.usage || []).forEach((entry) => {
      if (entry.dimension) totals.set(entry.dimension, (totals.get(entry.dimension) || 0) + (entry.total || 0));
    });
    return totals;
  }, [usagePerDayQuery.data]);

  const selectTab = (tab: ConsoleBillingTab) => {
    router.replace(tab === "overview" ? pathname || getConsoleBillingRoute() : `${pathname}?tab=${tab}`, {
      scroll: false,
    });
  };

  if (billingStatusQuery.isPending) return <LoadingSpinner />;

  if (!isBillingEnabled) {
    return (
      <ConsolePage>
        <ConsolePageHeader title="Billing" />
        <ConsoleEmptyState
          icon={CreditCardIcon}
          title="Billing is not enabled"
          description="Your account is not billed through this portal. Contact support if you expected to see invoices and usage here."
          action={
            <ConsoleLinkButton href={getSubscriptionsRoute({})} data-variant="outlined">
              View subscriptions
            </ConsoleLinkButton>
          }
        />
      </ConsolePage>
    );
  }

  const usageDimensions = billingUsageDimensionFields.filter(
    (field) => usageTotals.has(field.dimension) || rangeTotals.has(field.dimension)
  );

  return (
    <ConsolePage>
      <ConsolePageHeader
        title="Billing"
        actions={
          <ConsoleLinkButton href={getPaymentSettingsRoute()} data-variant="outlined">
            Manage payment methods
          </ConsoleLinkButton>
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
              label="Balance due"
              value={formatAmount(balanceDue, openInvoices[0]?.currency)}
              hint={
                openInvoices.length
                  ? `${openInvoices.length} open ${openInvoices.length === 1 ? "invoice" : "invoices"}`
                  : "No open invoices"
              }
            />
            <SummaryTile
              label="Last invoice"
              value={formatAmount(invoices[0]?.totalAmount, invoices[0]?.currency)}
              hint={invoices[0] ? `Issued ${formatDate(invoices[0].invoiceDate)}` : "No invoices yet"}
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
            <SummaryTile
              label="Billing status"
              value={billingDetailsQuery.data?.paymentConfigured ? "Active" : "Payment required"}
              hint={provider?.name ? `Billed by ${provider.name}` : undefined}
            />
          </Box>

          <Stack direction="row" alignItems="baseline" justifyContent="space-between" sx={{ mt: "32px", mb: "12px" }}>
            <Text size="medium" weight="semibold" color={consoleColors.textSecondary}>
              Usage this month
            </Text>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {usageQuery.data?.startTime ? `Since ${formatDate(usageQuery.data.startTime)}` : ""}
            </Text>
          </Stack>
          {usageQuery.isPending ? (
            <LoadingSpinner />
          ) : (
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "16px" }}>
              {usageDimensions.map((field) => (
                <SummaryTile
                  key={field.dimension}
                  label={field.title}
                  value={formatQuantity(usageTotals.get(field.dimension))}
                  hint={field.unit}
                />
              ))}
            </Box>
          )}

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
        </Box>
      )}

      {currentTab === "usage" && (
        <Box data-testid="console-billing-usage">
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: "16px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              Daily consumption across all subscriptions
            </Text>
            <Select
              size="small"
              fullWidth={false}
              value={rangeDays}
              onChange={(event) => setRangeDays(Number(event.target.value))}
              inputProps={{ "aria-label": "Time range" }}
              sx={[consoleSelectSx, { minWidth: 160 }]}
            >
              {RANGES.map((range) => (
                <MenuItem key={range.days} value={range.days}>
                  {range.label}
                </MenuItem>
              ))}
            </Select>
          </Stack>
          <ConsoleCard sx={{ padding: "16px" }}>
            <ConsumptionUsageChart
              usagePerDayData={usagePerDayQuery.data}
              isFetchingUsagePerDay={usagePerDayQuery.isFetching}
              metricFields={usageDimensions.length ? usageDimensions : billingUsageDimensionFields}
            />
          </ConsoleCard>
          <Box sx={{ mt: "24px" }}>
            <SimpleTable<(typeof billingUsageDimensionFields)[number]>
              ariaLabel="Usage by dimension"
              rows={usageDimensions}
              getRowKey={(field) => field.dimension}
              emptyText="No usage in this period"
              columns={[
                {
                  header: "Dimension",
                  width: "minmax(0, 2fr)",
                  render: (field) => <CellValue>{field.title}</CellValue>,
                },
                { header: "Unit", render: (field) => <CellValue secondary>{field.unit}</CellValue> },
                {
                  header: RANGES.find((range) => range.days === rangeDays)?.label || "Period",
                  render: (field) => <CellValue>{formatQuantity(rangeTotals.get(field.dimension))}</CellValue>,
                },
                {
                  header: "This month",
                  render: (field) => <CellValue>{formatQuantity(usageTotals.get(field.dimension))}</CellValue>,
                },
              ]}
            />
          </Box>
        </Box>
      )}

      {currentTab === "invoices" &&
        (isStripe ? (
          invoicesQuery.isPending ? (
            <LoadingSpinner />
          ) : (
            <InvoiceTable invoices={invoices} />
          )
        ) : (
          <TabPlaceholder
            title="Invoices are issued by your billing provider"
            description={`Your account is billed through ${provider?.name || "an external provider"}. Its portal holds your invoices.`}
          />
        ))}

      {currentTab === "payment-methods" && (
        <Box data-testid="console-billing-payment-methods">
          {paymentMethodsQuery.isPending && isStripe ? (
            <LoadingSpinner />
          ) : paymentMethods.length ? (
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "16px" }}>
              {paymentMethods.map((method) => (
                <ConsoleCard key={method.id} sx={{ padding: "16px 20px" }}>
                  <Stack direction="row" alignItems="center" gap="12px">
                    <Box
                      sx={{
                        width: 40,
                        height: 28,
                        borderRadius: "6px",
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
                      <Box sx={{ px: "6px", borderRadius: "4px", bgcolor: consoleColors.positiveBg }}>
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
      )}
    </ConsolePage>
  );
};

export default ConsoleBillingPage;
