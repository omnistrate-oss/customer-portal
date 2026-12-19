"use client";

import { FC, useMemo, useState } from "react";
import { Box, Stack } from "@mui/material";

import SearchLens from "src/components/Icons/SearchLens/SearchLens";
import { consoleColors, consoleShape } from "src/themeConfig";
import Checkbox from "components/Checkbox/Checkbox";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { ConsoleCheckboxGroup } from "../../registry/types";
import { consoleInputSx } from "../ui/consoleInputStyles";

import { ConsoleCheckboxItem } from "./formModel";

type ConsoleCheckboxGroupFieldProps = {
  group: ConsoleCheckboxGroup;
  items: ConsoleCheckboxItem[];
  /** Current parameter values by key */
  values: Record<string, string>;
  disabled?: boolean;
  onToggle: (item: ConsoleCheckboxItem, checked: boolean) => void;
};

/**
 * One searchable checkbox list for a group of two-state parameters. Checked rows map to the
 * group's checkedValue and unchecked rows to its uncheckedValue.
 */
const ConsoleCheckboxGroupField: FC<ConsoleCheckboxGroupFieldProps> = ({
  group,
  items,
  values,
  disabled,
  onToggle,
}) => {
  const [search, setSearch] = useState("");
  const selectedCount = items.filter((item) => values[item.key] === group.checkedValue).length;

  const sections = useMemo(() => {
    const term = search.trim().toLowerCase();
    const visible = items.filter(
      (item) => !term || item.name.toLowerCase().includes(term) || item.summary.toLowerCase().includes(term)
    );
    const categories = group.categories || [];
    const assigned = new Set(categories.flatMap((category) => category.items));
    const result = categories
      .map((category) => ({
        title: category.title,
        items: visible.filter((item) => category.items.includes(item.name)),
      }))
      .filter((section) => section.items.length);
    const others = visible.filter((item) => !assigned.has(item.name));
    if (others.length) result.push({ title: categories.length ? "Other" : "", items: others });
    return result;
  }, [items, search, group.categories]);

  return (
    <Box data-testid={`console-checkbox-group-${group.id}`}>
      <Stack direction="row" alignItems="center" gap="12px" sx={{ mb: "12px" }}>
        <Box sx={{ flex: 1 }}>
          <TextField
            fullWidth
            size="small"
            placeholder={group.searchPlaceholder || "Search"}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            inputProps={{ "aria-label": group.searchPlaceholder || `Search ${group.title.toLowerCase()}` }}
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
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ whiteSpace: "nowrap" }}>
          {selectedCount} of {items.length} selected
        </Text>
      </Stack>

      <Box
        sx={{
          border: `1px solid ${consoleColors.line}`,
          borderRadius: consoleShape.radius,
          maxHeight: 440,
          overflowY: "auto",
        }}
        role="group"
        aria-label={group.title}
      >
        {sections.map((section, sectionIndex) => (
          <Box key={section.title || sectionIndex}>
            {!!section.title && (
              <Box
                sx={{
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                  padding: "8px 14px",
                  backgroundColor: consoleColors.surfaceMuted,
                  borderTop: sectionIndex === 0 ? "none" : `1px solid ${consoleColors.line}`,
                  borderBottom: `1px solid ${consoleColors.line}`,
                }}
              >
                <Text size="xsmall" weight="semibold" color={consoleColors.textSecondary}>
                  {section.title}
                </Text>
              </Box>
            )}
            {section.items.map((item) => {
              const checked = values[item.key] === group.checkedValue;
              const inputId = `console-checkbox-${group.id}-${item.key}`;
              return (
                <Stack
                  key={item.key}
                  component="label"
                  htmlFor={inputId}
                  direction="row"
                  alignItems="flex-start"
                  gap="10px"
                  sx={{
                    padding: "8px 14px",
                    cursor: disabled ? "default" : "pointer",
                    "&:hover": { backgroundColor: disabled ? "transparent" : consoleColors.surfaceMuted },
                  }}
                  data-testid={`console-checkbox-row-${item.key}`}
                >
                  <Checkbox
                    id={inputId}
                    checked={checked}
                    disabled={disabled || !item.modifiable}
                    onChange={(event) => onToggle(item, event.target.checked)}
                    sx={{ padding: "2px" }}
                  />
                  <Box sx={{ minWidth: 0 }}>
                    <Text
                      component="span"
                      size="small"
                      weight="semibold"
                      color={consoleColors.textPrimary}
                      sx={{ fontFamily: "monospace" }}
                    >
                      {item.name}
                    </Text>
                    <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                      {item.summary}
                    </Text>
                  </Box>
                </Stack>
              );
            })}
          </Box>
        ))}
        {!sections.length && (
          <Box sx={{ padding: "16px" }}>
            <Text size="small" weight="regular" color={consoleColors.textSecondary}>
              Nothing matches your search
            </Text>
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default ConsoleCheckboxGroupField;
