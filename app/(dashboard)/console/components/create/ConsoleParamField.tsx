"use client";

import { FC, ReactNode } from "react";
import { Box, Stack } from "@mui/material";
import { useTheme } from "@mui/material/styles";

import { consoleColors, consoleShape } from "src/themeConfig";
import Button from "components/Button/Button";
import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import { PasswordField } from "components/FormElementsv2/PasswordField/PasswordField";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import { Text } from "components/Typography/Typography";

import { consoleInputSx, consoleSelectSx } from "../ui/consoleInputStyles";
import { primaryTint } from "../ui/ConsoleUI";

import { ConsoleFieldDescriptor } from "./formModel";
import SourceRangesField from "./SourceRangesField";

export const ConsoleFieldLabel: FC<{ htmlFor?: string; id?: string; required?: boolean; children: ReactNode }> = ({
  htmlFor,
  id,
  required,
  children,
}) => (
  <Box component="label" htmlFor={htmlFor} id={id} sx={{ display: "block", mb: "8px" }}>
    <Text component="span" size="small" weight="regular" color={consoleColors.textPrimary}>
      {children}
      {required ? (
        <Box component="span" aria-hidden>
          *
        </Box>
      ) : null}
    </Text>
  </Box>
);

export const ConsoleFieldHelp: FC<{ error?: string; children?: ReactNode }> = ({ error, children }) => {
  if (!error && !children) return null;
  return (
    <Text
      size="small"
      weight="regular"
      color={error ? consoleColors.dangerText : consoleColors.textSecondary}
      sx={{ mt: "8px" }}
      role={error ? "alert" : undefined}
    >
      {error || children}
    </Text>
  );
};

type SegmentedControlProps = {
  name: string;
  labelledBy: string;
  options: number[];
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

/** Row of joined buttons, used by the Nebius console for small numeric choices such as "Number of hosts". */
export const SegmentedControl: FC<SegmentedControlProps> = ({
  name,
  labelledBy,
  options,
  value,
  disabled,
  onChange,
}) => {
  const theme = useTheme();
  return (
    <Box
      role="radiogroup"
      aria-labelledby={labelledBy}
      sx={{
        display: "grid",
        gridTemplateColumns: `repeat(${options.length}, 1fr)`,
        border: `1px solid ${consoleColors.inputBorder}`,
        borderRadius: consoleShape.radius,
        overflow: "hidden",
      }}
      data-testid={`segmented-${name}`}
    >
      {options.map((option, index) => {
        const isSelected = String(option) === String(value);
        return (
          <Button
            key={option}
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => onChange(String(option))}
            sx={{
              height: { xs: "40px", md: "34px" },
              minWidth: 0,
              borderRadius: 0,
              fontWeight: 400,
              "&&": { color: isSelected ? consoleColors.link : consoleColors.textPrimary },
              backgroundColor: isSelected ? primaryTint(theme.palette.primary.main, 0.1) : consoleColors.surface,
              borderLeft: index === 0 ? "none" : `1px solid ${consoleColors.inputBorder}`,
              boxShadow: isSelected ? `inset 0 0 0 1px ${theme.palette.primary.main}` : "none",
              "&:hover": {
                backgroundColor: isSelected
                  ? primaryTint(theme.palette.primary.main, 0.14)
                  : consoleColors.surfaceMuted,
              },
            }}
          >
            {option}
          </Button>
        );
      })}
    </Box>
  );
};

type OptionCardsProps = {
  name: string;
  labelledBy: string;
  field: ConsoleFieldDescriptor;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

/** Selectable cards, one per option, each with a title and detail lines. */
export const OptionCards: FC<OptionCardsProps> = ({ name, labelledBy, field, value, disabled, onChange }) => (
  <Box
    role="radiogroup"
    aria-labelledby={labelledBy}
    sx={{
      display: "grid",
      // Cards stack on phones
      gridTemplateColumns: {
        xs: "minmax(0, 1fr)",
        tablet: `repeat(${Math.min(field.options.length, 3)}, minmax(0, 1fr))`,
      },
      gap: "8px",
    }}
    data-testid={`cards-${name}`}
  >
    {field.options.map((option) => {
      const card = field.optionCards?.[option];
      const isSelected = option === value;
      return (
        <Box
          key={option}
          component="label"
          sx={{
            // The hidden radio input is positioned inside the card. Without this, its containing
            // block is the page body, and focusing it on click scrolls the whole page.
            position: "relative",
            display: "block",
            padding: "10px 12px",
            borderRadius: consoleShape.radius,
            cursor: disabled ? "default" : "pointer",
            border: `1px solid ${consoleColors.inputBorder}`,
            backgroundColor: isSelected ? "var(--console-primary-tint)" : consoleColors.surface,
            boxShadow: isSelected ? "inset 0 0 0 1px var(--console-primary)" : "none",
            opacity: disabled && !isSelected ? 0.6 : 1,
          }}
          data-testid={`card-${name}-${option}`}
        >
          <Box
            component="input"
            type="radio"
            name={name}
            value={option}
            checked={isSelected}
            disabled={disabled}
            onChange={() => onChange(option)}
            sx={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "1px",
              height: "1px",
              margin: 0,
              opacity: 0,
              pointerEvents: "none",
            }}
          />
          <Text size="small" weight="semibold" color={isSelected ? consoleColors.link : consoleColors.textPrimary}>
            {card?.title || field.optionLabels[option] || option}
          </Text>
          {(card?.lines || []).map((line) => (
            <Text key={line} size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "2px" }}>
              {line}
            </Text>
          ))}
        </Box>
      );
    })}
  </Box>
);

type ConsoleParamFieldProps = {
  field: ConsoleFieldDescriptor;
  value: string;
  confirmValue?: string;
  error?: string;
  confirmError?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  onConfirmChange?: (value: string) => void;
  onBlur?: () => void;
};

/** Renders one API parameter with the widget its registry override or its API type selects. */
const ConsoleParamField: FC<ConsoleParamFieldProps> = ({
  field,
  value,
  confirmValue = "",
  error,
  confirmError,
  disabled,
  onChange,
  onConfirmChange,
  onBlur,
}) => {
  const inputId = `console-field-${field.key}`;
  const labelId = `${inputId}-label`;
  const helpText = field.description;

  let control: ReactNode;
  if (field.widget === "sourceRanges") {
    // confirmValue holds "true" once the viewer confirmed that 0.0.0.0/0 may connect
    control = (
      <SourceRangesField
        name={field.key}
        inputId={inputId}
        labelId={labelId}
        value={value}
        openToAllConfirmed={confirmValue === "true"}
        error={error || confirmError}
        disabled={disabled}
        onChange={onChange}
        onOpenToAllConfirmedChange={(confirmed) => onConfirmChange?.(confirmed ? "true" : "")}
        onBlur={onBlur}
      />
    );
  } else if (field.widget === "cards" && field.options.length) {
    control = (
      <OptionCards
        name={field.key}
        labelledBy={labelId}
        field={field}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    );
  } else if (field.widget === "segmented" && field.segmentOptions.length) {
    control = (
      <SegmentedControl
        name={field.key}
        labelledBy={labelId}
        options={field.segmentOptions}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    );
  } else if (field.widget === "select") {
    control = (
      <Select
        id={inputId}
        name={field.key}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(String(event.target.value))}
        onBlur={onBlur}
        error={!!error}
        inputProps={{ "aria-labelledby": labelId }}
        sx={consoleSelectSx}
      >
        {field.options.map((option) => (
          <MenuItem key={option} value={option}>
            {field.optionLabels[option] || option}
          </MenuItem>
        ))}
      </Select>
    );
  } else if (field.widget === "password") {
    control = (
      <PasswordField
        id={inputId}
        name={field.key}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        error={!!error}
        fullWidth
        autoComplete="new-password"
        inputProps={{ "aria-labelledby": labelId }}
        sx={consoleInputSx}
      />
    );
  } else {
    control = (
      <Stack direction="row" gap="8px" alignItems="stretch">
        <TextField
          id={inputId}
          name={field.key}
          type={field.widget === "number" ? "number" : "text"}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          error={!!error}
          fullWidth
          inputProps={{
            "aria-labelledby": labelId,
            ...(field.min !== undefined ? { min: field.min } : {}),
            ...(field.max !== undefined ? { max: field.max } : {}),
          }}
          sx={consoleInputSx}
        />
        {!!field.unit && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              padding: "0 12px",
              border: `1px solid ${consoleColors.inputBorder}`,
              borderRadius: consoleShape.radius,
              minWidth: 64,
              justifyContent: "center",
            }}
          >
            <Text component="span" size="small" weight="regular" color={consoleColors.textPrimary}>
              {field.unit}
            </Text>
          </Box>
        )}
      </Stack>
    );
  }

  return (
    <Box sx={{ mb: "24px" }} data-testid={`console-field-${field.key}`}>
      <ConsoleFieldLabel
        htmlFor={field.widget === "segmented" || field.widget === "cards" ? undefined : inputId}
        id={labelId}
        required={field.required}
      >
        {field.label}
      </ConsoleFieldLabel>
      {control}
      <ConsoleFieldHelp error={error}>{helpText}</ConsoleFieldHelp>
      {!!field.confirm && (
        <Box sx={{ mt: "24px" }}>
          <ConsoleFieldLabel htmlFor={`${inputId}-confirm`} id={`${labelId}-confirm`} required={field.required}>
            Repeat {field.label.toLowerCase()}
          </ConsoleFieldLabel>
          <PasswordField
            id={`${inputId}-confirm`}
            name={`${field.key}-confirm`}
            value={confirmValue}
            disabled={disabled}
            onChange={(event) => onConfirmChange?.(event.target.value)}
            onBlur={onBlur}
            error={!!confirmError}
            fullWidth
            autoComplete="new-password"
            inputProps={{ "aria-labelledby": `${labelId}-confirm` }}
            sx={consoleInputSx}
          />
          <ConsoleFieldHelp error={confirmError} />
        </Box>
      )}
    </Box>
  );
};

export default ConsoleParamField;
