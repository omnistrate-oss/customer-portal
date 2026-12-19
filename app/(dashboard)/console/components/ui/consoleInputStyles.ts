import { SxProps, Theme } from "@mui/material";

import { consoleColors, consoleShape } from "src/themeConfig";

// Input styling of the console: 36px square controls, 14px text and a one-pixel outline
// that takes the electric blue with its glow on focus. These sx objects are applied
// to the shared FormElementsv2 wrappers.

const outline = {
  borderRadius: consoleShape.radius,
  boxShadow: "none",
  border: `1px solid ${consoleColors.inputBorder}`,
};

/** For TextField and PasswordField, whose root wraps an outlined input */
export const consoleInputSx: SxProps<Theme> = {
  marginTop: 0,
  "& .MuiOutlinedInput-root": {
    color: consoleColors.textPrimary,
    fontSize: "14px",
    backgroundColor: consoleColors.surface,
    borderRadius: consoleShape.radius,
    "& .MuiOutlinedInput-input": {
      padding: "8px 12px",
      height: "20px",
      background: "transparent",
    },
    "& .MuiOutlinedInput-notchedOutline": outline,
    "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: consoleColors.textHint },
  },
  "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
    border: `1px solid ${consoleColors.accent}`,
    boxShadow: `0 0 0 3px ${consoleColors.accentGlow}`,
  },
  "& .MuiOutlinedInput-root.Mui-error .MuiOutlinedInput-notchedOutline": {
    border: `1px solid ${consoleColors.dangerText}`,
  },
  "& .MuiOutlinedInput-root.Mui-disabled": {
    backgroundColor: consoleColors.inputDisabled,
    "& .MuiOutlinedInput-notchedOutline": { borderColor: "transparent" },
  },
};

/** For Select, whose root is the outlined input itself */
export const consoleSelectSx: SxProps<Theme> = {
  marginTop: 0,
  boxShadow: "none",
  borderRadius: consoleShape.radius,
  backgroundColor: consoleColors.surface,
  color: consoleColors.textPrimary,
  "& .MuiOutlinedInput-input": {
    padding: "8px 12px",
    fontSize: "14px",
    lineHeight: "20px",
  },
  "& .MuiOutlinedInput-notchedOutline": outline,
  "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: consoleColors.textHint },
  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
    border: `1px solid ${consoleColors.accent}`,
    boxShadow: `0 0 0 3px ${consoleColors.accentGlow}`,
  },
  "&.Mui-disabled": { backgroundColor: consoleColors.inputDisabled },
  "& .MuiSelect-icon": { color: consoleColors.textSecondary },
};
