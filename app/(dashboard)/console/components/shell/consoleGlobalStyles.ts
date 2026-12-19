import { alpha } from "@mui/material/styles";

import { consoleColors, consoleShape, nmc2FontFamily } from "src/themeConfig";

const LAYOUT = 'html[data-console-layout="console"]';
const DARK = 'html[data-console-theme="dark"]';

/** Phones: below the theme's tablet breakpoint of 600 px. */
const PHONE = "@media (max-width: 599.95px)";

/**
 * Global overrides that give the shared portal components the console look while the
 * console shell is mounted. Every selector starts with an attribute that only the console
 * shell sets on <html>, so the default layout is not affected. Many shared components
 * hard-code light colors, which is why the dark rules use !important.
 */
export const getConsoleGlobalStyles = (primary: string, primaryContrast: string) => ({
  [LAYOUT]: {
    "--console-primary": primary,
    "--console-primary-contrast": primaryContrast,
    "--console-primary-tint": alpha(primary, 0.12),
    "--console-link": primary,
  },
  [DARK]: {
    "--console-link": consoleColors.accent,
    "--console-primary-tint": alpha(primary, 0.24),
  },
  [`${LAYOUT} body`]: {
    backgroundColor: consoleColors.surface,
    fontFamily: nmc2FontFamily,
    WebkitFontSmoothing: "antialiased",
    MozOsxFontSmoothing: "grayscale",
  },

  // Square corners on the shared components, as on the NMC² site (--nectar-border-radius: 0)
  [`${LAYOUT} .MuiButton-root, ${LAYOUT} .MuiOutlinedInput-root, ${LAYOUT} .MuiOutlinedInput-notchedOutline, ${LAYOUT} .MuiPaper-root, ${LAYOUT} .MuiChip-root, ${LAYOUT} .MuiAlert-root, ${LAYOUT} .MuiTooltip-tooltip, ${LAYOUT} .MuiToggleButton-root, ${LAYOUT} .MuiSkeleton-root`]:
    {
      borderRadius: `${consoleShape.radius} !important`,
    },

  // Checkboxes: square boxes that fill with the primary color and a tick when checked. The shared
  // Checkbox draws its checked state as an image, which is replaced here.
  [`${LAYOUT} .MuiCheckbox-root > span`]: {
    borderRadius: `${consoleShape.radius} !important`,
  },
  [`${LAYOUT} .MuiCheckbox-root.Mui-checked > span`]: {
    position: "relative",
    backgroundImage: "none !important",
    backgroundColor: "var(--console-primary) !important",
    "&::after": {
      content: '""',
      position: "absolute",
      left: "7px",
      top: "3px",
      width: "6px",
      height: "11px",
      border: "solid var(--console-primary-contrast)",
      borderWidth: "0 2px 2px 0",
      transform: "rotate(45deg)",
    },
  },

  // Keyboard focus: the electric blue ring with its glow
  [`${LAYOUT} :focus-visible`]: {
    outline: `2px solid ${consoleColors.accent}`,
    outlineOffset: "1px",
    boxShadow: `0 0 0 4px ${consoleColors.accentGlow}`,
  },

  // Buttons: square shapes, primary fill, flat outlines
  [`${LAYOUT} .MuiButton-root.MuiButton-contained, ${LAYOUT} .MuiButton-root.MuiButton-outlined`]: {
    boxShadow: "none !important",
    fontWeight: 500,
  },
  // Dialog buttons keep their own fill, because confirmation dialogs color them by action (red for delete)
  [`${LAYOUT} .MuiButton-root.MuiButton-contained:not(.Mui-disabled):not(.MuiDialog-root .MuiButton-root)`]: {
    backgroundColor: "var(--console-primary) !important",
    color: "var(--console-primary-contrast) !important",
  },
  [`${LAYOUT} .MuiButton-root.MuiButton-outlined:not(.Mui-disabled):not([data-console-tone="danger"])`]: {
    borderColor: `${consoleColors.inputBorder} !important`,
    backgroundColor: `${consoleColors.surface} !important`,
    color: `${consoleColors.textPrimary} !important`,
  },
  [`${LAYOUT} .MuiButton-root.Mui-disabled`]: {
    backgroundColor: `${consoleColors.inputDisabled} !important`,
    borderColor: "transparent !important",
    color: `${consoleColors.textHint} !important`,
  },

  // Inputs: one-pixel outlines that take the primary color on focus
  [`${LAYOUT} .MuiOutlinedInput-notchedOutline`]: {
    borderColor: `${consoleColors.inputBorder} !important`,
    borderWidth: "1px !important",
    boxShadow: "none !important",
  },
  [`${LAYOUT} .Mui-focused .MuiOutlinedInput-notchedOutline, ${LAYOUT} .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline`]:
    {
      borderColor: `${consoleColors.accent} !important`,
      boxShadow: `0 0 0 3px ${consoleColors.accentGlow} !important`,
    },
  [`${LAYOUT} .Mui-error .MuiOutlinedInput-notchedOutline`]: {
    borderColor: `${consoleColors.dangerText} !important`,
  },

  // Tabs: underline in the electric blue
  [`${LAYOUT} .MuiTab-root.Mui-selected`]: {
    color: `${consoleColors.textPrimary} !important`,
  },
  [`${LAYOUT} .MuiTab-root.Mui-selected::before, ${LAYOUT} .MuiTab-root:hover::before`]: {
    backgroundColor: `${consoleColors.accent} !important`,
  },
  [`${LAYOUT} .MuiTab-root::after`]: {
    display: "none",
  },

  // Tables: flat square frames and header rows without fill
  [`${LAYOUT} .MuiTableContainer-root`]: {
    boxShadow: "none !important",
    borderColor: `${consoleColors.line} !important`,
    borderRadius: `${consoleShape.radius} !important`,
  },
  [`${LAYOUT} .MuiTableHead-root .MuiTableCell-head`]: {
    backgroundColor: `${consoleColors.surface} !important`,
    color: `${consoleColors.textSecondary} !important`,
    fontWeight: "400 !important",
  },
  [`${LAYOUT} .MuiTableCell-root`]: {
    borderColor: `${consoleColors.line} !important`,
  },

  // Phones: dialogs fill the screen and scroll their content
  [PHONE]: {
    [`${LAYOUT} .MuiDialog-container > .MuiDialog-paper`]: {
      margin: "0 !important",
      width: "100% !important",
      maxWidth: "100% !important",
      height: "100%",
      maxHeight: "100% !important",
      borderRadius: "0 !important",
      overflowY: "auto",
    },
    // Tab rows that are not set to scroll, such as those of the shared Settings page, scroll sideways
    [`${LAYOUT} .MuiTabs-scroller.MuiTabs-fixed`]: {
      overflowX: "auto !important",
      scrollbarWidth: "none",
    },
  },

  // Dark theme surfaces for shared components that hard-code light colors
  [`${DARK} body`]: {
    color: consoleColors.textPrimary,
  },
  [`${DARK} .MuiPaper-root`]: {
    backgroundColor: `${consoleColors.surfaceRaised} !important`,
    color: consoleColors.textPrimary,
    borderColor: `${consoleColors.line} !important`,
    boxShadow: `0 8px 24px ${consoleColors.overlayShadow} !important`,
  },
  [`${DARK} .MuiDialog-paper`]: {
    backgroundImage: "none",
  },
  [`${DARK} .MuiBackdrop-root:not(.MuiBackdrop-invisible)`]: {
    backgroundColor: "rgba(0, 0, 0, 0.6) !important",
  },
  [`${DARK} .MuiOutlinedInput-root, ${DARK} .MuiInputBase-root`]: {
    backgroundColor: `${consoleColors.surface} !important`,
    color: `${consoleColors.textPrimary} !important`,
  },
  [`${DARK} .MuiOutlinedInput-input, ${DARK} .MuiInputBase-input, ${DARK} .MuiSelect-select`]: {
    backgroundColor: "transparent !important",
    color: `${consoleColors.textPrimary} !important`,
    WebkitTextFillColor: `${consoleColors.textPrimary} !important`,
  },
  [`${DARK} .MuiInputBase-input::placeholder`]: {
    color: `${consoleColors.textHint} !important`,
    WebkitTextFillColor: `${consoleColors.textHint} !important`,
    opacity: 1,
  },
  [`${DARK} .MuiInputBase-root.Mui-disabled, ${DARK} .MuiOutlinedInput-root.Mui-disabled`]: {
    backgroundColor: `${consoleColors.inputDisabled} !important`,
  },
  [`${DARK} .MuiInputBase-input.Mui-disabled`]: {
    color: `${consoleColors.textSecondary} !important`,
    WebkitTextFillColor: `${consoleColors.textSecondary} !important`,
  },
  [`${DARK} .MuiInputAdornment-root, ${DARK} .MuiSelect-icon`]: {
    color: `${consoleColors.textSecondary} !important`,
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} .MuiMenuItem-root`]: {
    color: `${consoleColors.textPrimary} !important`,
  },
  [`${DARK} .MuiMenuItem-root:hover, ${DARK} .MuiMenuItem-root.Mui-selected, ${DARK} .MuiMenuItem-root.Mui-focusVisible`]:
    {
      backgroundColor: `${consoleColors.surfaceMuted} !important`,
    },
  [`${DARK} .MuiMenu-paper, ${DARK} .MuiPopover-paper`]: {
    border: `1px solid ${consoleColors.line} !important`,
  },
  [`${DARK} .MuiTooltip-tooltip`]: {
    backgroundColor: `${consoleColors.surfaceMuted} !important`,
    color: `${consoleColors.textPrimary} !important`,
    border: `1px solid ${consoleColors.line}`,
  },
  [`${DARK} .MuiTooltip-arrow`]: {
    color: `${consoleColors.surfaceMuted} !important`,
  },
  [`${DARK} .MuiCheckbox-root:not(.Mui-checked) svg, ${DARK} .MuiRadio-root:not(.Mui-checked) svg`]: {
    color: `${consoleColors.textHint} !important`,
  },
  [`${DARK} .MuiCheckbox-root:not(.Mui-checked) span`]: {
    borderColor: `${consoleColors.inputBorder} !important`,
  },
  [`${DARK} .MuiTab-root`]: {
    color: `${consoleColors.textSecondary}`,
  },
  [`${DARK} .MuiTabs-root`]: {
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} .MuiDivider-root`]: {
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} .MuiTableCell-root`]: {
    color: `${consoleColors.textPrimary} !important`,
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} .MuiDataGrid-root`]: {
    backgroundColor: `${consoleColors.surface} !important`,
    color: `${consoleColors.textPrimary} !important`,
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} .MuiDataGrid-columnHeaders, ${DARK} .MuiDataGrid-columnHeader, ${DARK} .MuiDataGrid-footerContainer`]: {
    backgroundColor: `${consoleColors.surface} !important`,
    color: `${consoleColors.textSecondary} !important`,
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} .MuiDataGrid-cell, ${DARK} .MuiDataGrid-row`]: {
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} .MuiDataGrid-row:hover`]: {
    backgroundColor: `${consoleColors.surfaceMuted} !important`,
  },
  [`${DARK} .MuiSkeleton-root`]: {
    backgroundColor: `${consoleColors.surfaceMuted} !important`,
  },
  // Boxes in shared pages draw light borders with literal colors
  [`${DARK} main .MuiBox-root, ${DARK} main .MuiStack-root, ${DARK} .MuiPopover-paper .MuiBox-root`]: {
    borderColor: `${consoleColors.line} !important`,
  },

  // Tailwind classes with literal light colors in shared pages
  [`${DARK} [class*="border-[#"]`]: {
    borderColor: `${consoleColors.line} !important`,
  },
  [`${DARK} [class*="bg-[#F"], ${DARK} [class*="bg-[#f"], ${DARK} [class*="from-[#"]`]: {
    backgroundColor: `${consoleColors.surfaceMuted} !important`,
    backgroundImage: "none !important",
  },
  [`${DARK} [class*="shadow-[0"]`]: {
    boxShadow: "none !important",
  },
  [`${DARK} .bg-white`]: {
    backgroundColor: `${consoleColors.surface} !important`,
  },
  [`${DARK} .recharts-cartesian-grid line`]: {
    stroke: `${consoleColors.line} !important`,
  },
  [`${DARK} .recharts-text`]: {
    fill: `${consoleColors.textSecondary} !important`,
  },
  [`${DARK} .recharts-default-tooltip`]: {
    backgroundColor: `${consoleColors.surfaceRaised} !important`,
    borderColor: `${consoleColors.line} !important`,
  },
});
