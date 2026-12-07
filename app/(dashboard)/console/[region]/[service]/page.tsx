"use client";

import { use, useMemo, useState } from "react";
import { Box, Stack } from "@mui/material";

import PlusIcon from "src/components/Icons/Plus/PlusIcon";
import SearchLens from "src/components/Icons/SearchLens/SearchLens";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { getConsoleCreateRoute, getConsoleServiceRoute } from "src/utils/routes";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";
import { Text } from "components/Typography/Typography";

import ConsoleDeleteDialog from "../../components/ConsoleDeleteDialog";
import ConsoleRouteState from "../../components/ConsoleRouteState";
import ConsoleEmptyState from "../../components/list/ConsoleEmptyState";
import ConsoleResourceTable from "../../components/list/ConsoleResourceTable";
import OtherRegionsLinks, { getOtherRegions } from "../../components/list/OtherRegionsLinks";
import { consoleInputSx, consoleSelectSx } from "../../components/ui/consoleInputStyles";
import { ConsoleLinkButton, ConsolePage, ConsolePageHeader } from "../../components/ui/ConsoleUI";
import useConsoleInstances from "../../hooks/useConsoleInstances";
import useConsoleRegionCounts from "../../hooks/useConsoleRegionCounts";
import useConsoleService, { useInstancePermission } from "../../hooks/useConsoleService";
import { getConsoleStatus, getInstanceName } from "../../utils";

const ALL_STATUSES = "all";

const ConsoleServiceListPage = ({ params }: { params: Promise<{ region: string; service: string }> }) => {
  const { service: serviceSlug } = use(params);
  const { service, region, isKnownRegion, regionOfferings, isPending } = useConsoleService(serviceSlug);
  const { instances, isPending: isInstancesPending, refetch } = useConsoleInstances(service, region);
  const { subscriptionsObj } = useGlobalData();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(ALL_STATUSES);
  const [instanceToDelete, setInstanceToDelete] = useState<ResourceInstance | undefined>();

  const statusOptions = useMemo(
    () => [...new Set(instances.map((instance) => getConsoleStatus(instance.status).label))].sort(),
    [instances]
  );

  const filteredInstances = useMemo(() => {
    if (!service) return [];
    const term = search.trim().toLowerCase();
    return instances.filter((instance) => {
      const matchesSearch =
        !term ||
        getInstanceName(instance, service).toLowerCase().includes(term) ||
        (instance.id || "").toLowerCase().includes(term);
      const matchesStatus = statusFilter === ALL_STATUSES || getConsoleStatus(instance.status).label === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [instances, search, statusFilter, service]);

  const firstSubscription = useMemo(
    () =>
      Object.values(subscriptionsObj).find((subscription) =>
        regionOfferings.some(
          (offering) =>
            offering.serviceId === subscription.serviceId && offering.productTierID === subscription.productTierId
        )
      ),
    [subscriptionsObj, regionOfferings]
  );
  const deletePermission = useInstancePermission(firstSubscription, "Delete");
  const { byService } = useConsoleRegionCounts();
  const regionCounts = (service && byService[service.slug]) || {};
  const otherRegions = getOtherRegions(regionCounts, region);

  if (!service || isPending || !isKnownRegion) {
    return <ConsoleRouteState service={service} isPending={isPending} />;
  }

  const createButton = (variant?: "outlined") => (
    <ConsoleLinkButton href={getConsoleCreateRoute(region, service.slug)} data-variant={variant}>
      <PlusIcon />
      Create {service.entity.singular}
    </ConsoleLinkButton>
  );

  return (
    <ConsolePage>
      <ConsolePageHeader
        title={service.title}
        count={instances.length ? instances.length : undefined}
        actions={regionOfferings.length ? createButton() : undefined}
      />

      {isInstancesPending ? (
        <LoadingSpinner />
      ) : instances.length === 0 ? (
        <ConsoleEmptyState
          icon={service.icon}
          title={`No ${service.entity.plural} in ${region}`}
          description={
            otherRegions.length
              ? `Your ${service.navLabel} ${service.entity.plural} run in other regions. Open a region to see them, or create one here.`
              : regionOfferings.length
                ? service.description
                : `${service.navLabel} is not available in ${region}. Select another region in the top bar.`
          }
          action={
            <Stack gap="16px" alignItems="flex-start">
              <OtherRegionsLinks
                counts={regionCounts}
                currentRegion={region}
                noun={service.entity}
                getHref={(target) => getConsoleServiceRoute(target, service.slug)}
              />
              {regionOfferings.length ? createButton("outlined") : null}
            </Stack>
          }
        />
      ) : (
        <>
          <Stack direction="row" alignItems="center" gap="8px" sx={{ mb: "16px" }}>
            <Box sx={{ width: { xs: "auto", tablet: 290 }, flex: { xs: 1, tablet: "none" }, minWidth: 0 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search by name or ID"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                inputProps={{ "aria-label": "Search by name or ID" }}
                InputProps={{
                  endAdornment: (
                    <Box sx={{ display: "flex", pr: "10px", color: consoleColors.textSecondary }}>
                      <SearchLens />
                    </Box>
                  ),
                }}
                sx={consoleInputSx}
              />
            </Box>
            <Select
              size="small"
              fullWidth={false}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as string)}
              inputProps={{ "aria-label": "Status" }}
              renderValue={(value) => (value === ALL_STATUSES ? "Status" : `Status: ${value}`)}
              sx={[consoleSelectSx, { minWidth: 120 }]}
            >
              <MenuItem value={ALL_STATUSES}>All statuses</MenuItem>
              {statusOptions.map((label) => (
                <MenuItem key={label} value={label}>
                  {label}
                </MenuItem>
              ))}
            </Select>
          </Stack>

          {filteredInstances.length ? (
            <ConsoleResourceTable
              service={service}
              region={region}
              instances={filteredInstances}
              onDelete={setInstanceToDelete}
              getDeleteDisabledReason={(instance) =>
                !deletePermission.allowed
                  ? deletePermission.reason
                  : instance.status === "DELETING"
                    ? `This ${service.entity.singular} is already being deleted`
                    : ""
              }
            />
          ) : (
            <Box sx={{ padding: "48px 0", textAlign: "center" }}>
              <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                No {service.entity.plural} match the filters
              </Text>
            </Box>
          )}
        </>
      )}

      <ConsoleDeleteDialog
        service={service}
        instance={instanceToDelete}
        open={!!instanceToDelete}
        onClose={() => setInstanceToDelete(undefined)}
        onDeleted={() => refetch()}
      />
    </ConsolePage>
  );
};

export default ConsoleServiceListPage;
