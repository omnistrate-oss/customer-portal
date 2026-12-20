"use client";

import { Box, InputAdornment, Stack } from "@mui/material";
import { getJsonValue } from "app/(dashboard)/instances/utils";
import { useRef, useState } from "react";

import MenuItem from "components/FormElementsv2/MenuItem/MenuItem";
import Select from "components/FormElementsv2/Select/Select";
import TextField from "components/FormElementsv2/TextField/TextField";
import KeyIcon from "components/Icons/Key/KeyIcon";
import { Text } from "components/Typography/Typography";
import { generateRandomPassword } from "src/utils/generateRandomPassword";

import LoadingSpinnerSmall from "../CircularProgress/CircularProgress";
import CodeEditor from "../CodeEditor/CodeEditor";
import Autocomplete from "../FormElementsv2/AutoComplete/AutoComplete";
import FormControlLabel from "../FormElementsv2/FormControlLabel/FormControlLabel";
import Radio, { RadioGroup } from "../FormElementsv2/Radio/Radio";
import Tooltip from "../Tooltip/Tooltip";

import { Field } from "./types";

const insertTextAtCursor = (text, start, end, currentValue) => {
  return currentValue.substring(0, start) + text + currentValue.substring(end);
};

const updateCursorPosition = (element, position) => {
  requestAnimationFrame(() => {
    element?.setSelectionRange(position, position);
  });
};

// Tooltip on the disabled Show control of a hidden password that has no typed value yet.
const SHOW_TOGGLE_DISABLED_MESSAGE = "The current value can't be shown";

export const MultilinePasswordInput = ({ field, formData }) => {
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const textAreaRef = useRef(null);
  const compositionRef = useRef(false);

  const currentValue = field.value ?? formData.values[field.name] ?? "";
  // A hidden value has nothing to reveal until the user types a replacement.
  const isToggleDisabled = Boolean(field.disabled || field.disableShowToggle);
  const showPlainText = isPasswordVisible && !field.disableShowToggle;
  const displayValue = showPlainText ? currentValue : currentValue.replace(/[^\n]/g, "•");

  // Create synthetic event helper
  const createChangeEvent = (newValue) => ({
    target: {
      name: field.name,
      value: newValue,
    },
  });

  // Handle composition events (for IME input)
  const handleCompositionStart = () => {
    compositionRef.current = true;
  };

  const handleCompositionEnd = () => {
    compositionRef.current = false;
  };

  // Capture the actual input before it's displayed
  const handleBeforeInput = (event) => {
    if (event.data && !compositionRef.current) {
      event.preventDefault();

      const input: HTMLTextAreaElement = textAreaRef.current!;
      if (!input) return;
      const start = input.selectionStart;
      const end = input.selectionEnd;

      const newValue = insertTextAtCursor(event.data, start, end, currentValue);
      const syntheticEvent = createChangeEvent(newValue);
      field.onChange?.(syntheticEvent);
      formData.handleChange(syntheticEvent);

      updateCursorPosition(input, start + event.data.length);
    }
  };

  // Handle keyboard events for delete/backspace/enter
  const handleKeyDown = (event) => {
    if (compositionRef.current) return;

    const input: HTMLTextAreaElement = textAreaRef.current!;
    if (!input) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    let newValue = currentValue;
    let newCursorPos = start;
    let shouldPrevent = false;

    switch (event.key) {
      case "Backspace":
        shouldPrevent = true;
        if (start === end && start > 0) {
          newValue = currentValue.substring(0, start - 1) + currentValue.substring(start);
          newCursorPos = start - 1;
        } else if (start !== end) {
          newValue = insertTextAtCursor("", start, end, currentValue);
        }
        break;

      case "Delete":
        shouldPrevent = true;
        if (start === end && start < currentValue.length) {
          newValue = currentValue.substring(0, start) + currentValue.substring(start + 1);
        } else if (start !== end) {
          newValue = insertTextAtCursor("", start, end, currentValue);
        }
        break;

      case "Enter":
        shouldPrevent = true;
        newValue = insertTextAtCursor("\n", start, end, currentValue);
        newCursorPos = start + 1;
        break;
    }

    if (shouldPrevent) {
      event.preventDefault();
      const syntheticEvent = createChangeEvent(newValue);
      field.onChange?.(syntheticEvent);
      formData.handleChange(syntheticEvent);
      updateCursorPosition(input, newCursorPos);
    }
  };

  // Handle paste
  const handlePaste = (event) => {
    event.preventDefault();
    const pastedText = event.clipboardData.getData("text");
    const input: HTMLTextAreaElement = textAreaRef.current!;
    if (!input) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;

    const newValue = insertTextAtCursor(pastedText, start, end, currentValue);
    const syntheticEvent = createChangeEvent(newValue);
    field.onChange?.(syntheticEvent);
    formData.handleChange(syntheticEvent);
    updateCursorPosition(input, start + pastedText.length);
  };

  // Prevent copy/cut when hidden
  const preventDefaultHandler = (event) => {
    event.preventDefault();
  };

  // Regular onChange for when password is visible
  const handleChange = (event) => {
    field.onChange?.(event);
    formData.handleChange(event);
  };

  // Conditionally apply masked input handlers
  const maskedInputHandlers = !showPlainText
    ? {
        onCopy: preventDefaultHandler,
        onCut: preventDefaultHandler,
        onPaste: handlePaste,
        onBeforeInput: handleBeforeInput,
        onKeyDown: handleKeyDown,
        onCompositionStart: handleCompositionStart,
        onCompositionEnd: handleCompositionEnd,
      }
    : {};

  const toggleVisibility = () => {
    if (!isToggleDisabled) {
      setIsPasswordVisible(!isPasswordVisible);
    }
  };

  return (
    <TextField
      autoComplete="new-password"
      multiline
      minRows={1}
      maxRows={3}
      id={field.name}
      name={field.name}
      inputRef={textAreaRef}
      value={displayValue}
      disabled={field.disabled}
      placeholder={field.placeholder}
      onBlur={() => formData.setFieldTouched(field.name, true)}
      onChange={showPlainText ? handleChange : undefined}
      sx={{
        "& .MuiInputAdornment-root": {
          border: "none",
          paddingRight: 0,
        },
        mt: 0,
      }}
      inputProps={{
        "data-testid": field.dataTestId || "multi-line-password-field",
        "aria-describedby": field.hintId,
        ...maskedInputHandlers,
      }}
      InputProps={{
        endAdornment: (
          <InputAdornment position="end">
            <Tooltip
              title={field.disableShowToggle ? SHOW_TOGGLE_DISABLED_MESSAGE : ""}
              placement="top-end"
              describeChild
            >
              <Text
                as="span"
                size="xsmall"
                weight="medium"
                role="button"
                aria-disabled={isToggleDisabled}
                data-testid={`${field.name}-visibility-toggle`}
                style={{
                  color: "#7F56D9",
                  cursor: isToggleDisabled ? "not-allowed" : "pointer",
                  userSelect: "none",
                  paddingRight: "14px",
                  width: "46px",
                  textAlign: "center",
                  opacity: isToggleDisabled ? 0.6 : 1,
                }}
                onClick={toggleVisibility}
                tabIndex={isToggleDisabled ? -1 : 0}
              >
                {showPlainText ? "Hide" : "Show"}
              </Text>
            </Tooltip>
            {field.showPasswordGenerator && !field.disabled && (
              <Tooltip title="Password Generator" placement="top-end">
                <Box
                  sx={{
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    px: "15px",
                    backgroundColor: "#F9F5FF",
                    height: "100%",
                    borderRadius: "0 8px 8px 0",
                    borderLeft: "1px solid #D0D5DD",
                  }}
                  onClick={() => {
                    if (field.disabled) return;

                    const password = generateRandomPassword();

                    const syntheticEvent = {
                      target: {
                        name: field.name,
                        value: password,
                      },
                    };

                    formData.setFieldValue(field.name, password);
                    field.onChange?.(syntheticEvent);
                    formData.handleChange(syntheticEvent);
                  }}
                >
                  <KeyIcon />
                </Box>
              </Tooltip>
            )}
          </InputAdornment>
        ),
      }}
    />
  );
};

export const TextInput = ({ field, formData }: { field: Field; formData: any }) => {
  const { values, touched, errors, handleChange, handleBlur } = formData;
  return (
    <TextField
      inputProps={{
        "data-testid": field.dataTestId ?? "",
        "aria-describedby": field.hintId,
        // A malformed number ("1e") reads as "" in the DOM; report it so the form can show an inline error.
        ...(field.onBadNumberInput && {
          onInput: (e: React.FormEvent<HTMLInputElement>) =>
            field.onBadNumberInput?.(e.currentTarget.validity.badInput),
        }),
      }}
      type={field.type === "number" ? "number" : "text"}
      id={field.name}
      name={field.name}
      value={field.value ?? values[field.name] ?? ""}
      onChange={(e) => {
        field.onChange?.(e);
        if (!field.skipFormikHandleChange) {
          handleChange(e);
        }
      }}
      error={Boolean(touched[field.name] && errors[field.name])}
      onBlur={(e) => {
        field.onBlur?.(e);
        handleBlur(e);
      }}
      disabled={field.disabled}
      {...(field.type === "description" && {
        multiline: true,
        minRows: 3,
        maxRows: 6,
      })}
      {...(field.type === "text-multiline" && {
        multiline: true,
        minRows: 1,
        maxRows: 3,
      })}
      placeholder={field.placeholder ?? ""}
      sx={{ mt: 0 }}
    />
  );
};

const SelectLoadingUI = () => {
  return (
    <Stack alignItems="center" padding={1}>
      <LoadingSpinnerSmall />
    </Stack>
  );
};

export const SelectField = ({ field, formData }) => {
  const { values, touched, errors, handleChange, handleBlur } = formData;
  const select = (
    <Select
      data-testid={field.dataTestId ?? ""}
      isLoading={field.isLoading}
      id={field.name}
      name={field.name}
      value={field.value ?? values[field.name] ?? ""}
      onBlur={(e) => {
        field.onBlur?.(e);
        handleBlur(e);
      }}
      onChange={(e) => {
        field.onChange?.(e);
        handleChange(e);
      }}
      error={Boolean(touched[field.name] && errors[field.name])}
      disabled={field.disabled}
      sx={{ mt: 0 }}
      maxWidth="590px"
    >
      {field.isLoading ? (
        <SelectLoadingUI />
      ) : field.menuItems?.length > 0 ? (
        field.menuItems.map((option) => {
          const menuItem = (
            <MenuItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </MenuItem>
          );

          if (option.disabled && option.disabledMessage) {
            return (
              <Tooltip title={option.disabledMessage} key={option.value}>
                <span>{menuItem}</span>
              </Tooltip>
            );
          }

          return menuItem;
        })
      ) : (
        <MenuItem value="" disabled>
          <i>{field.emptyMenuText || "No Options"}</i>
        </MenuItem>
      )}
    </Select>
  );

  if (field.disabled && field.disabledMessage) {
    return (
      <Tooltip title={field.disabledMessage}>
        <Box component="span" sx={{ display: "block" }}>
          {select}
        </Box>
      </Tooltip>
    );
  }

  return select;
};

export const RadioField = ({ field, formData }) => {
  const { values, handleChange } = formData;
  return (
    <RadioGroup
      row={field.radioLayout !== "column"}
      name={field.name}
      aria-describedby={field.hintId}
      value={field.value !== undefined ? field.value : values[field.name]} // For the case when value might be 'false'
      onChange={(e) => {
        field.onChange?.(e);
        handleChange(e);
      }}
    >
      {field.options.map((option) => {
        const radioOption = (
          <FormControlLabel
            data-testid={option.dataTestId ?? ""}
            control={<Radio />}
            value={option.value}
            sx={field.radioLayout === "column" ? { alignItems: "flex-start" } : undefined}
            label={
              <Stack
                direction="column"
                alignItems="flex-start"
                gap="2px"
                sx={field.radioLayout === "column" ? { marginTop: "7px" } : undefined}
              >
                <Stack direction="row" alignItems="center" justifyContent="flex-start" gap="2px">
                  {option.label}
                  {option.labelChips?.map((item) => item)}
                </Stack>
                {option.description && (
                  <Text size="small" weight="regular" color="#535862">
                    {option.description}
                  </Text>
                )}
              </Stack>
            }
            disabled={option.disabled}
          />
        );

        if (option.disabled && option.disabledMessage) {
          return (
            <Tooltip title={option.disabledMessage} key={option.value}>
              <span>{radioOption}</span>
            </Tooltip>
          );
        }

        return <Box key={option.value}>{radioOption}</Box>;
      })}
    </RadioGroup>
  );
};

// The theme's custom gray scale is not in MUI's palette types.
const placeholderColor = (theme: unknown) =>
  (theme as { palette: { gray: Record<string, string> } }).palette.gray["500"];

export const SingleSelectAutocomplete = ({ field, formData }) => {
  return (
    <Autocomplete
      data-testid={field.dataTestId ?? ""}
      options={field.menuItems || []}
      name={field.name}
      value={field.value ?? ""}
      onChange={(e, newValue) => {
        field.onChange?.(e);
        formData.setFieldValue(field.name, newValue);
      }}
      onBlur={(e) => {
        field.onBlur?.(e);
        formData.setFieldTouched(field.name, true);
      }}
      disabled={field.disabled}
      getOptionLabel={(option) => option}
      placeholder={field.placeholder}
      // Match the placeholder color of the text fields next to it.
      sx={field.placeholder ? { "& .MuiAutocomplete-input::placeholder": { color: placeholderColor } } : undefined}
      inputProps={{ "aria-describedby": field.hintId }}
      error={Boolean(formData.touched[field.name] && formData.errors[field.name])}
    />
  );
};

export const MultiSelectAutocomplete = ({ field, formData }) => {
  return (
    <Autocomplete
      data-testid={field.dataTestId}
      multiple
      options={field.menuItems || []}
      name={field.name}
      // MUI needs an array here; a required value the API does not return arrives as "" or undefined.
      value={Array.isArray(field.value) ? field.value : []}
      inputProps={{ "aria-describedby": field.hintId }}
      onChange={(e, newValue) => {
        field.onChange?.(e);
        formData.setFieldValue(field.name, newValue);
      }}
      onBlur={() => {
        formData.setFieldTouched(field.name, true);
      }}
      disabled={field.disabled}
      getOptionLabel={(option) => option.label}
      isOptionEqualToValue={(option, value) => option.value === value.value}
      error={Boolean(formData.touched[field.name] && formData.errors[field.name])}
    />
  );
};

export const CodeEditorField = ({ field, formData }: { field: Field; formData: any }) => {
  const value = field.value ?? formData.values[field.name] ?? "";
  return (
    <CodeEditor
      language={field.language || "json"}
      value={typeof value === "string" ? value : getJsonValue(value)}
      onChange={(val) => {
        formData.setFieldValue(field.name, val);
      }}
      onBlur={() => {
        formData.setFieldTouched(field.name, true);
      }}
      isReadOnly={field.disabled}
      height="200px"
    />
  );
};
