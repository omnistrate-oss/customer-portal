"use client";

import { FC, Fragment, useMemo, useState } from "react";
import { Box, IconButton, Stack } from "@mui/material";
import { getServiceMenuItems } from "app/(dashboard)/instances/utils";

import { DateRange, DateTimePickerPopover } from "src/components/DateRangePicker/DateTimeRangePickerStatic";
import EventDetailsView from "src/components/EventsTable/EventDetailsView";
import ChevronDown from "src/components/Icons/ChevronDown/ChevronDownIcon";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { consoleColors, consoleShape } from "src/themeConfig";
import { AuditEvent } from "src/types/auditEvent";
import { EventType } from "src/types/event";
import CopyButton from "components/Button/CopyButton";
import { initialRangeState } from "components/DateRangePicker/DateTimeRangePickerStatic";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import Tooltip from "components/Tooltip/Tooltip";
import { Text } from "components/Typography/Typography";

import { consoleSelectSx } from "../../console/components/ui/consoleInputStyles";
import { ConsoleButton, ConsolePage, ConsolePageHeader } from "../../console/components/ui/ConsoleUI";
import { formatDateTime, formatRelativeTime, STATUS_TONE_COLORS } from "../../console/utils";
import useAuditLogs from "../hooks/useAuditLogs";

const PAGE_SIZE = 10;
const ALL = "all";
const EVENT_TYPES: { value: EventType; label: string; tone: keyof typeof STATUS_TONE_COLORS }[] = [
  { value: "Customer", label: "Customer", tone: "info" },
  { value: "Infra", label: "Infrastructure", tone: "neutral" },
  { value: "Maintenance", label: "Maintenance", tone: "warning" },
];

// Time, event, type, cluster, user, and a narrow column for the details toggle
const gridTemplateColumns =
  "minmax(170px, 1.1fr) minmax(240px, 2.4fr) minmax(120px, 0.8fr) minmax(200px, 1.4fr) minmax(110px, 0.9fr) 48px";

// Sum of the columns' minimum widths and the rows' horizontal padding. From the tablet
// breakpoint up, a narrower container scrolls the table horizontally.
const TABLE_MIN_WIDTH = 170 + 240 + 120 + 200 + 110 + 48 + 32;

// Below the tablet breakpoint each row is a stacked card, and each cell shows its column name.
const cellSx = {
  minWidth: 0,
  pr: { xs: 0, tablet: "12px" },
  display: { xs: "grid", tablet: "block" },
  gridTemplateColumns: "minmax(72px, 30%) minmax(0, 1fr)",
  columnGap: "12px",
  alignItems: "baseline",
};

const PhoneLabel: FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box aria-hidden sx={{ display: { xs: "block", tablet: "none" } }}>
    <Text component="span" size="small" weight="regular" color={consoleColors.textSecondary}>
      {children}
    </Text>
  </Box>
);

const CellText: FC<{ children: React.ReactNode; secondary?: boolean }> = ({ children, secondary }) => (
  <Text
    component="span"
    size="small"
    weight="regular"
    color={secondary ? consoleColors.textSecondary : consoleColors.textPrimary}
  >
    {children}
  </Text>
);

const EventTypeBadge: FC<{ eventType?: string }> = ({ eventType }) => {
  const type = EVENT_TYPES.find((entry) => entry.value === eventType);
  if (!type) return <CellText secondary>{eventType || "-"}</CellText>;
  const colors = STATUS_TONE_COLORS[type.tone];
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        height: "20px",
        padding: "0 6px",
        borderRadius: consoleShape.radius,
        backgroundColor: colors.bg,
        whiteSpace: "nowrap",
      }}
    >
      <Text component="span" size="small" weight="regular" color={colors.text}>
        {type.label}
      </Text>
    </Box>
  );
};

/**
 * The audit log in the Nebius console style: filters in one row above a header row and
 * bordered event rows in one rounded container, with pill buttons to page through the
 * events. Events with workflow failures open a details panel below their row.
 */
const ConsoleAuditLogsPage = () => {
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedDateRange, setSelectedDateRange] = useState<DateRange>(initialRangeState);
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [selectedEventType, setSelectedEventType] = useState<string>(ALL);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { serviceOfferings, subscriptionsObj, isSubscriptionsPending } = useGlobalData();
  const serviceOptions = useMemo(
    () =>
      getServiceMenuItems(serviceOfferings).map((option) => ({
        value: String(option.value),
        label: String(option.label),
      })),
    [serviceOfferings]
  );

  const { data, refetch, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage } = useAuditLogs({
    startDate: selectedDateRange.startDate ?? undefined,
    endDate: selectedDateRange.endDate ?? undefined,
    eventSourceTypes: selectedEventType === ALL ? ["Customer", "Infra", "Maintenance"] : [selectedEventType],
    serviceID: selectedServiceId,
    pageSize: PAGE_SIZE,
  });

  // A filter change starts again at the first page.
  const resetPaging = () => {
    setPageIndex(0);
    setExpandedId(null);
  };

  const rows: AuditEvent[] = useMemo(() => data?.pages.flatMap((page) => page.events || []) || [], [data]);
  const pageRows = rows.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE);
  const isLoading = (isFetching && !isFetchingNextPage) || isSubscriptionsPending;
  const isFilterApplied = Boolean(
    selectedDateRange?.startDate || selectedDateRange?.endDate || selectedServiceId || selectedEventType !== ALL
  );
  const canGoNext = (pageIndex + 1) * PAGE_SIZE < rows.length || Boolean(hasNextPage);

  const goToNextPage = async () => {
    const nextPageIndex = pageIndex + 1;
    if (nextPageIndex * PAGE_SIZE >= rows.length && hasNextPage && !isFetchingNextPage) {
      await fetchNextPage();
    }
    setExpandedId(null);
    setPageIndex(nextPageIndex);
  };

  return (
    <ConsolePage>
      <ConsolePageHeader
        title="Audit logs"
        subtitle={
          <Text size="small" weight="regular" color={consoleColors.textSecondary}>
            Changes made to your clusters, and the maintenance and health events on them. Times are in your local time
            zone.
          </Text>
        }
        actions={
          <ConsoleButton
            tone="secondary"
            disabled={isFetching}
            onClick={() => {
              resetPaging();
              refetch();
            }}
          >
            Refresh
          </ConsoleButton>
        }
      />

      <Stack direction="row" alignItems="center" gap="8px" flexWrap="wrap" sx={{ mb: "16px" }}>
        <Select
          size="small"
          fullWidth={false}
          value={selectedServiceId || ALL}
          onChange={(event) => {
            const value = event.target.value as string;
            setSelectedServiceId(value === ALL ? "" : value);
            resetPaging();
          }}
          inputProps={{ "aria-label": "Service" }}
          renderValue={(value) =>
            value === ALL
              ? "Service"
              : `Service: ${serviceOptions.find((option) => option.value === value)?.label ?? value}`
          }
          sx={[consoleSelectSx, { minWidth: 140 }]}
        >
          <MenuItem value={ALL}>All services</MenuItem>
          {serviceOptions.map((option) => (
            <MenuItem key={option.value} value={option.value}>
              {option.label}
            </MenuItem>
          ))}
        </Select>
        <Select
          size="small"
          fullWidth={false}
          value={selectedEventType}
          onChange={(event) => {
            setSelectedEventType(event.target.value as string);
            resetPaging();
          }}
          inputProps={{ "aria-label": "Type" }}
          renderValue={(value) =>
            value === ALL ? "Type" : `Type: ${EVENT_TYPES.find((type) => type.value === value)?.label ?? value}`
          }
          sx={[consoleSelectSx, { minWidth: 120 }]}
        >
          <MenuItem value={ALL}>All types</MenuItem>
          {EVENT_TYPES.map((type) => (
            <MenuItem key={type.value} value={type.value}>
              {type.label}
            </MenuItem>
          ))}
        </Select>
        <DateTimePickerPopover
          dateRange={selectedDateRange}
          setDateRange={(range) => {
            setSelectedDateRange(range);
            resetPaging();
          }}
        />
      </Stack>

      <Box
        role="table"
        aria-label="Audit logs"
        data-testid="console-audit-logs-table"
        sx={{ overflowX: { xs: "visible", tablet: "auto" } }}
      >
        <Box sx={{ minWidth: { xs: 0, tablet: TABLE_MIN_WIDTH } }}>
          <Box
            role="row"
            sx={{
              display: { xs: "none", tablet: "grid" },
              gridTemplateColumns,
              alignItems: "center",
              padding: "0 16px",
              height: "40px",
            }}
          >
            {["Time", "Event", "Type", "Cluster", "User"].map((header) => (
              <Box role="columnheader" key={header}>
                <Text component="span" size="small" weight="regular" color={consoleColors.textSecondary}>
                  {header}
                </Text>
              </Box>
            ))}
            <Box role="columnheader" aria-label="Details" />
          </Box>

          <Box
            sx={{ border: `1px solid ${consoleColors.line}`, borderRadius: consoleShape.radius, overflow: "hidden" }}
          >
            {isLoading ? (
              <Box sx={{ padding: "48px 0" }}>
                <LoadingSpinner />
              </Box>
            ) : pageRows.length === 0 ? (
              <Box sx={{ padding: "48px 0", textAlign: "center" }}>
                <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                  {isFilterApplied ? "No audit logs match the filters" : "No audit logs"}
                </Text>
              </Box>
            ) : (
              pageRows.map((event, index) => {
                const subscription = subscriptionsObj[event.subscriptionId as string];
                const canExpand = Number(event.workflowFailures?.length) > 0;
                const isExpanded = canExpand && expandedId === event.id;
                const isSystem = !event.userName || (event.userName === "System" && event.orgName === "System");
                return (
                  <Fragment key={event.id}>
                    <Box
                      role="row"
                      sx={{
                        display: { xs: "flex", tablet: "grid" },
                        flexDirection: "column",
                        gap: { xs: "6px", tablet: 0 },
                        position: "relative",
                        gridTemplateColumns,
                        alignItems: { xs: "stretch", tablet: "center" },
                        padding: "12px 16px",
                        minHeight: "64px",
                        borderTop: index === 0 ? "none" : `1px solid ${consoleColors.line}`,
                        backgroundColor: consoleColors.surface,
                        "&:hover": { backgroundColor: consoleColors.surfaceMuted },
                      }}
                    >
                      <Box role="cell" sx={[cellSx, { pr: { xs: canExpand ? "44px" : 0, tablet: "12px" } }]}>
                        <PhoneLabel>Time</PhoneLabel>
                        <Stack>
                          <CellText>{formatDateTime(event.time)}</CellText>
                          <CellText secondary>{formatRelativeTime(event.time)}</CellText>
                        </Stack>
                      </Box>
                      <Box role="cell" sx={[cellSx, { wordBreak: "break-word" }]}>
                        <PhoneLabel>Event</PhoneLabel>
                        <CellText>{event.message || "-"}</CellText>
                      </Box>
                      <Box role="cell" sx={cellSx}>
                        <PhoneLabel>Type</PhoneLabel>
                        <Box>
                          <EventTypeBadge eventType={event.eventSource} />
                        </Box>
                      </Box>
                      <Box role="cell" sx={cellSx}>
                        <PhoneLabel>Cluster</PhoneLabel>
                        <Box sx={{ minWidth: 0 }}>
                          <CellText>{subscription?.serviceName || event.resourceName || "-"}</CellText>
                          {!!event.resourceInstanceId && (
                            <Stack direction="row" alignItems="center" gap="2px" sx={{ minWidth: 0 }}>
                              <Box sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                <CellText secondary>{event.resourceInstanceId}</CellText>
                              </Box>
                              <CopyButton
                                text={event.resourceInstanceId}
                                iconButtonProps={{ padding: "2px" }}
                                iconProps={{ color: consoleColors.textHint }}
                                iconStyle={{ width: "13px", height: "13px" }}
                              />
                            </Stack>
                          )}
                        </Box>
                      </Box>
                      <Box role="cell" sx={cellSx}>
                        <PhoneLabel>User</PhoneLabel>
                        <CellText secondary={isSystem}>{isSystem ? "System" : event.userName}</CellText>
                      </Box>
                      <Box
                        role="cell"
                        sx={{
                          display: "flex",
                          justifyContent: "flex-end",
                          position: { xs: "absolute", tablet: "static" },
                          top: "8px",
                          right: "8px",
                        }}
                      >
                        {!!canExpand && (
                          <Tooltip
                            title={isExpanded ? "Hide failure details" : "Show failure details"}
                            placement="left"
                          >
                            <IconButton
                              size="small"
                              sx={{ width: { xs: 40, md: "auto" }, height: { xs: 40, md: "auto" } }}
                              aria-label={isExpanded ? "Hide failure details" : "Show failure details"}
                              aria-expanded={isExpanded}
                              onClick={() => setExpandedId(isExpanded ? null : (event.id as string))}
                            >
                              <Box
                                sx={{
                                  display: "flex",
                                  transform: isExpanded ? "rotate(180deg)" : "none",
                                  transition: "transform 0.15s",
                                }}
                              >
                                <ChevronDown color={consoleColors.textSecondary} />
                              </Box>
                            </IconButton>
                          </Tooltip>
                        )}
                      </Box>
                    </Box>
                    {!!isExpanded && (
                      <Box
                        sx={{
                          borderTop: `1px solid ${consoleColors.line}`,
                          backgroundColor: consoleColors.surfaceMuted,
                        }}
                      >
                        <EventDetailsView rowData={event} />
                      </Box>
                    )}
                  </Fragment>
                );
              })
            )}
          </Box>
        </Box>
      </Box>

      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: "16px" }}>
        <Text size="small" weight="regular" color={consoleColors.textSecondary}>
          Page {pageIndex + 1}
        </Text>
        <Stack direction="row" gap="8px">
          <ConsoleButton
            tone="secondary"
            disabled={pageIndex === 0 || isLoading}
            onClick={() => {
              setExpandedId(null);
              setPageIndex(Math.max(0, pageIndex - 1));
            }}
          >
            Previous
          </ConsoleButton>
          <ConsoleButton
            tone="secondary"
            disabled={!canGoNext || isLoading || isFetchingNextPage}
            onClick={goToNextPage}
          >
            Next
          </ConsoleButton>
        </Stack>
      </Stack>
    </ConsolePage>
  );
};

export default ConsoleAuditLogsPage;
