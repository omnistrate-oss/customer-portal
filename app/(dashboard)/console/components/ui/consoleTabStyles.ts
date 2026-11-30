import { consoleColors } from "src/themeConfig";

// Text tabs with a primary underline, as in the Nebius console. The doubled selectors
// outrank the shared Tab styles, which the wrapper applies after sx.
export const consoleTabSx = {
  "&&": {
    padding: "0",
    marginRight: "28px",
    fontSize: "16px",
    fontWeight: 500,
    color: consoleColors.textSecondary,
  },
  "&& > *": { padding: "10px 0" },
  "&&::after": { display: "none" },
  "&&::before": { left: 0, right: 0 },
  "&&.Mui-selected": { color: consoleColors.textPrimary },
  "&&.Mui-selected::before": { backgroundColor: "primary.main" },
  "&&:hover": { color: consoleColors.textPrimary },
};
