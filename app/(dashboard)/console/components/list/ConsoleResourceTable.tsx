"use client";

import { FC, useState } from "react";
import Link from "next/link";
import { Box, IconButton, Stack } from "@mui/material";

import DotsVerticalIcon from "src/components/Icons/DotsVertical/DotsVerticalIcon";
import { useGlobalData } from "src/providers/GlobalDataProvider";
import { consoleColors, consoleShape } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import { getConsoleInstanceRoute } from "src/utils/routes";
import CopyButton from "components/Button/CopyButton";
import Menu from "components/Menu/Menu";
import MenuItem from "components/MenuItem/MenuItem";
import Tooltip from "components/Tooltip/Tooltip";
import { Text } from "components/Typography/Typography";

import { ConsoleListColumn, ConsoleServiceDefinition } from "../../registry/types";
import { formatDateTime, formatRelativeTime, getInstanceName, getResultParams } from "../../utils";
import { ConsoleStatusBadge } from "../ui/ConsoleUI";

type ConsoleResourceTableProps = {
  service: ConsoleServiceDefinition;
  region: string;
  instances: ResourceInstance[];
  onDelete: (instance: ResourceInstance) => void;
  getDeleteDisabledReason: (instance: ResourceInstance) => string;
};

const columnMinWidth = (column: ConsoleListColumn) =>
  column.kind === "name" ? 260 : column.kind === "status" ? 120 : 110;

const columnWidth = (column: ConsoleListColumn) => {
  if (column.kind === "name") return "minmax(260px, 2.4fr)";
  if (column.kind === "status") return "minmax(120px, 0.9fr)";
  return "minmax(110px, 1fr)";
};

// Width of the actions column and of the rows' horizontal padding
const ACTIONS_WIDTH = 48;
const ROW_PADDING = 32;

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

/**
 * Instance table in the Nebius console style: a header row followed by bordered rows in
 * one rounded container. The columns come from the service's registry entry. From the tablet
 * breakpoint up, a table wider than its container scrolls horizontally inside it. Below the
 * tablet breakpoint each row becomes a stacked card with the name on top.
 */
const ConsoleResourceTable: FC<ConsoleResourceTableProps> = ({
  service,
  region,
  instances,
  onDelete,
  getDeleteDisabledReason,
}) => {
  const { subscriptionsObj } = useGlobalData();
  const [menu, setMenu] = useState<{ anchor: HTMLElement; instance: ResourceInstance } | null>(null);
  const gridTemplateColumns = `${service.list.columns.map(columnWidth).join(" ")} ${ACTIONS_WIDTH}px`;
  const tableMinWidth =
    service.list.columns.reduce((total, column) => total + columnMinWidth(column), 0) + ACTIONS_WIDTH + ROW_PADDING;

  const renderCell = (column: ConsoleListColumn, instance: ResourceInstance) => {
    switch (column.kind) {
      case "name": {
        const name = getInstanceName(instance, service);
        return (
          <Box sx={{ minWidth: 0 }}>
            <Link href={getConsoleInstanceRoute(region, service.slug, instance.id as string)}>
              <Text
                component="span"
                size="small"
                weight="semibold"
                color={consoleColors.textPrimary}
                sx={{ "&:hover": { textDecoration: "underline" } }}
              >
                {name}
              </Text>
            </Link>
            <Stack direction="row" alignItems="center" gap="2px">
              <CellText secondary>{instance.id}</CellText>
              <CopyButton
                text={instance.id}
                iconButtonProps={{ padding: "2px" }}
                iconProps={{ color: consoleColors.textHint }}
                iconStyle={{ width: "13px", height: "13px" }}
              />
            </Stack>
          </Box>
        );
      }
      case "status":
        return <ConsoleStatusBadge status={instance.status} />;
      case "plan":
        return <CellText>{subscriptionsObj[instance.subscriptionId as string]?.productTierName || "-"}</CellText>;
      case "created":
        return (
          <Tooltip title={formatDateTime(instance.created_at)}>
            <span>
              <CellText secondary>{formatRelativeTime(instance.created_at)}</CellText>
            </span>
          </Tooltip>
        );
      case "param": {
        const params = getResultParams(instance);
        const value = column.getValue ? column.getValue(params) : params[column.paramKey];
        const display = column.format
          ? column.format(value)
          : value === undefined || value === null || value === ""
            ? "-"
            : String(value);
        return <CellText>{display}</CellText>;
      }
      default:
        return null;
    }
  };

  return (
    <Box
      role="table"
      aria-label={service.entity.plural}
      data-testid="console-resource-table"
      sx={{ overflowX: { xs: "visible", tablet: "auto" } }}
    >
      <Box sx={{ minWidth: { xs: 0, tablet: tableMinWidth } }}>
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
          {service.list.columns.map((column) => (
            <Box role="columnheader" key={`${column.kind}-${column.header}`}>
              <Text component="span" size="small" weight="regular" color={consoleColors.textSecondary}>
                {column.header}
              </Text>
            </Box>
          ))}
          <Box role="columnheader" aria-label="Actions" />
        </Box>
        <Box sx={{ border: `1px solid ${consoleColors.line}`, borderRadius: consoleShape.radius, overflow: "hidden" }}>
          {instances.map((instance, index) => (
            <Box
              role="row"
              key={instance.id}
              data-testid={`console-row-${instance.id}`}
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
              {service.list.columns.map((column) => {
                const isName = column.kind === "name";
                return (
                  <Box
                    role="cell"
                    key={`${column.kind}-${column.header}`}
                    sx={{
                      minWidth: 0,
                      // On phones the name leaves room for the actions button in the top right corner
                      pr: { xs: isName ? "44px" : 0, tablet: "12px" },
                      mb: { xs: isName ? "4px" : 0, tablet: 0 },
                      display: { xs: isName ? "block" : "grid", tablet: "block" },
                      gridTemplateColumns: "minmax(88px, 38%) minmax(0, 1fr)",
                      columnGap: "12px",
                      alignItems: "center",
                    }}
                  >
                    {!isName && (
                      <Box aria-hidden sx={{ display: { xs: "block", tablet: "none" } }}>
                        <Text component="span" size="small" weight="regular" color={consoleColors.textSecondary}>
                          {column.header}
                        </Text>
                      </Box>
                    )}
                    <Box sx={{ minWidth: 0 }}>{renderCell(column, instance)}</Box>
                  </Box>
                );
              })}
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
                <IconButton
                  aria-label={`Actions for ${getInstanceName(instance, service)}`}
                  size="small"
                  sx={{ width: { xs: 40, md: "auto" }, height: { xs: 40, md: "auto" } }}
                  onClick={(event) => setMenu({ anchor: event.currentTarget, instance })}
                >
                  <DotsVerticalIcon color={consoleColors.textSecondary} />
                </IconButton>
              </Box>
            </Box>
          ))}
        </Box>
      </Box>

      <Menu
        anchorEl={menu?.anchor}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {!!menu && (
          <Link href={getConsoleInstanceRoute(region, service.slug, menu.instance.id as string)}>
            <MenuItem onClick={() => setMenu(null)}>Open</MenuItem>
          </Link>
        )}
        {!!menu && (
          <Link href={getConsoleInstanceRoute(region, service.slug, menu.instance.id as string, "settings")}>
            <MenuItem onClick={() => setMenu(null)}>Edit settings</MenuItem>
          </Link>
        )}
        {!!menu && (
          <Tooltip title={getDeleteDisabledReason(menu.instance)} placement="left">
            <span>
              <MenuItem
                disabled={!!getDeleteDisabledReason(menu.instance)}
                onClick={() => {
                  const target = menu.instance;
                  setMenu(null);
                  onDelete(target);
                }}
                sx={{ color: consoleColors.dangerText }}
              >
                Delete
              </MenuItem>
            </span>
          </Tooltip>
        )}
      </Menu>
    </Box>
  );
};

export default ConsoleResourceTable;
