"use client";

import { FC, ReactNode } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import CopyButton from "components/Button/CopyButton";
import { Text } from "components/Typography/Typography";

export type PropertyRow = { label: string; value: ReactNode; copyText?: string };

/** Label and value rows, the layout the Nebius console uses on resource overview pages. */
export const PropertyList: FC<{ title?: string; rows: PropertyRow[]; testId?: string }> = ({ title, rows, testId }) => (
  <Box sx={{ mb: "32px" }} data-testid={testId}>
    {!!title && (
      <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "12px" }}>
        {title}
      </Text>
    )}
    <Box component="dl" sx={{ margin: 0 }}>
      {rows.map((row) => (
        <Box
          key={row.label}
          sx={{
            display: "grid",
            gridTemplateColumns: "220px minmax(0, 1fr)",
            alignItems: "center",
            minHeight: "36px",
            gap: "16px",
          }}
        >
          <Box component="dt">
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {row.label}
            </Text>
          </Box>
          <Box component="dd" sx={{ margin: 0, minWidth: 0 }}>
            <Stack direction="row" alignItems="center" gap="2px" sx={{ minWidth: 0 }}>
              {typeof row.value === "string" || typeof row.value === "number" ? (
                <Text size="small" weight="regular" color={consoleColors.textPrimary} sx={{ wordBreak: "break-all" }}>
                  {row.value}
                </Text>
              ) : (
                row.value
              )}
              {!!row.copyText && (
                <CopyButton
                  text={row.copyText}
                  iconButtonProps={{ padding: "2px" }}
                  iconProps={{ color: consoleColors.textHint }}
                  iconStyle={{ width: "13px", height: "13px" }}
                />
              )}
            </Stack>
          </Box>
        </Box>
      ))}
    </Box>
  </Box>
);

type SimpleColumn<T> = { header: string; width?: string; render: (row: T) => ReactNode };

/** Small read-only grid table for hosts and endpoints, styled like the list page table. */
export const SimpleTable = <T,>({
  columns,
  rows,
  getRowKey,
  emptyText,
  ariaLabel,
}: {
  columns: SimpleColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  emptyText: string;
  ariaLabel: string;
}) => {
  const gridTemplateColumns = columns.map((column) => column.width || "minmax(0, 1fr)").join(" ");
  return (
    <Box role="table" aria-label={ariaLabel}>
      <Box
        role="row"
        sx={{ display: "grid", gridTemplateColumns, padding: "0 16px", height: "36px", alignItems: "center" }}
      >
        {columns.map((column, columnIndex) => (
          <Box role="columnheader" key={`${columnIndex}-${column.header}`}>
            <Text component="span" size="small" weight="regular" color={consoleColors.textSecondary}>
              {column.header}
            </Text>
          </Box>
        ))}
      </Box>
      <Box sx={{ border: `1px solid ${consoleColors.line}`, borderRadius: "10px", overflow: "hidden" }}>
        {rows.length ? (
          rows.map((row, index) => (
            <Box
              role="row"
              key={getRowKey(row)}
              sx={{
                display: "grid",
                gridTemplateColumns,
                alignItems: "center",
                padding: "10px 16px",
                minHeight: "48px",
                borderTop: index === 0 ? "none" : `1px solid ${consoleColors.line}`,
              }}
            >
              {columns.map((column, columnIndex) => (
                <Box role="cell" key={`${columnIndex}-${column.header}`} sx={{ minWidth: 0, pr: "12px" }}>
                  {column.render(row)}
                </Box>
              ))}
            </Box>
          ))
        ) : (
          <Box sx={{ padding: "16px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              {emptyText}
            </Text>
          </Box>
        )}
      </Box>
    </Box>
  );
};

export const CellValue: FC<{ children: ReactNode; secondary?: boolean; mono?: boolean }> = ({
  children,
  secondary,
  mono,
}) => (
  <Text
    component="span"
    size="small"
    weight="regular"
    color={secondary ? consoleColors.textSecondary : consoleColors.textPrimary}
    sx={{ wordBreak: "break-all", fontFamily: mono ? "monospace" : undefined }}
  >
    {children}
  </Text>
);

/** Shown in tabs whose data the offering does not provide yet, for example monitoring without metrics. */
export const TabPlaceholder: FC<{ title: string; description: string; action?: ReactNode }> = ({
  title,
  description,
  action,
}) => (
  <Box
    sx={{
      border: `1px dashed ${consoleColors.inputBorder}`,
      borderRadius: "10px",
      padding: "48px 24px",
      textAlign: "center",
    }}
    data-testid="console-tab-placeholder"
  >
    <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
      {title}
    </Text>
    <Text
      size="small"
      weight="regular"
      color={consoleColors.textSecondary}
      sx={{ mt: "8px", maxWidth: 520, mx: "auto" }}
    >
      {description}
    </Text>
    {!!action && <Box sx={{ mt: "16px" }}>{action}</Box>}
  </Box>
);

export const CodeBlock: FC<{ code: string; label: string }> = ({ code, label }) => (
  <Stack
    direction="row"
    alignItems="flex-start"
    gap="8px"
    sx={{
      backgroundColor: consoleColors.surfaceMuted,
      border: `1px solid ${consoleColors.line}`,
      borderRadius: "8px",
      padding: "10px 12px",
    }}
  >
    <Box component="code" aria-label={label} sx={{ flex: 1, minWidth: 0, wordBreak: "break-all" }}>
      <Text
        component="span"
        size="small"
        weight="regular"
        color={consoleColors.textPrimary}
        sx={{ fontFamily: "monospace", whiteSpace: "pre-wrap" }}
      >
        {code}
      </Text>
    </Box>
    <CopyButton text={code} iconButtonProps={{ padding: "2px" }} iconStyle={{ width: "14px", height: "14px" }} />
  </Stack>
);
