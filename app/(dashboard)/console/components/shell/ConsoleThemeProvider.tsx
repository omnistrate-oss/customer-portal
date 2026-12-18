"use client";

import { ReactNode, useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { GlobalStyles, ThemeProvider } from "@mui/material";
import { createTheme, useTheme } from "@mui/material/styles";

import { ConsoleLayoutContext, ConsoleThemePreference } from "src/context/ConsoleLayoutContext";

import { getConsoleGlobalStyles } from "./consoleGlobalStyles";

const THEME_STORAGE_KEY = "console-theme";
const THEME_CHANGE_EVENT = "console-theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const isPreference = (value: string | null): value is ConsoleThemePreference =>
  value === "light" || value === "dark" || value === "system";

const readPreference = (): ConsoleThemePreference => {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isPreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
};

const subscribePreference = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  };
};

const subscribeSystemTheme = (onChange: () => void) => {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

const readSystemDark = () => window.matchMedia(DARK_QUERY).matches;

// Concrete colors for MUI, which derives hover and focus shades from them. The CSS
// variables in app/globals.css carry the same palette for everything else.
const MUI_PALETTE = {
  light: {
    background: { default: "rgb(255, 255, 255)", paper: "rgb(255, 255, 255)" },
    text: { primary: "rgb(17, 28, 48)", secondary: "rgb(91, 101, 119)" },
    divider: "rgb(225, 228, 234)",
  },
  dark: {
    background: { default: "rgb(28, 28, 31)", paper: "rgb(38, 38, 43)" },
    text: { primary: "rgb(242, 242, 245)", secondary: "rgb(166, 166, 176)" },
    divider: "rgb(52, 52, 58)",
  },
};

/**
 * Owns the console theme: the light, dark or system preference (kept in local storage),
 * the data attributes on <html> that switch the CSS variables, a MUI theme for the chosen
 * mode, and global overrides that give shared portal components the console look.
 */
const ConsoleThemeProvider = ({ children }: { children: ReactNode }) => {
  const baseTheme = useTheme();
  const themePreference = useSyncExternalStore(subscribePreference, readPreference, () => "system" as const);
  const systemDark = useSyncExternalStore(subscribeSystemTheme, readSystemDark, () => false);
  const resolvedTheme: "light" | "dark" =
    themePreference === "system" ? (systemDark ? "dark" : "light") : themePreference;

  const setThemePreference = useCallback((preference: ConsoleThemePreference) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Without storage the choice lasts until the page reloads.
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }, []);

  // Dialogs and menus render in portals outside the shell, so the theme attributes go on <html>.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-console-layout", "console");
    root.setAttribute("data-console-theme", resolvedTheme);
    return () => {
      root.removeAttribute("data-console-layout");
      root.removeAttribute("data-console-theme");
    };
  }, [resolvedTheme]);

  const theme = useMemo(
    () =>
      createTheme(baseTheme, {
        palette: { mode: resolvedTheme, ...MUI_PALETTE[resolvedTheme] },
      }),
    [baseTheme, resolvedTheme]
  );

  const contextValue = useMemo(
    () => ({ enabled: true, themePreference, resolvedTheme, setThemePreference }),
    [themePreference, resolvedTheme, setThemePreference]
  );

  return (
    <ConsoleLayoutContext.Provider value={contextValue}>
      <ThemeProvider theme={theme}>
        <GlobalStyles styles={getConsoleGlobalStyles(theme.palette.primary.main)} />
        {children}
      </ThemeProvider>
    </ConsoleLayoutContext.Provider>
  );
};

export default ConsoleThemeProvider;
