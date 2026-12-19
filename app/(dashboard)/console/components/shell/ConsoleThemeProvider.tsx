"use client";

import { ReactNode, useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { GlobalStyles, ThemeProvider } from "@mui/material";
import { createTheme, useTheme } from "@mui/material/styles";

import { ConsoleLayoutContext, ConsoleThemePreference } from "src/context/ConsoleLayoutContext";
import { nmc2BrandColors, nmc2FontFamily } from "src/themeConfig";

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
// variables in app/globals.css carry the same palette for everything else. The primary
// color is the NMC² brand blue: deep blue with white text on light surfaces, and the
// electric blue with black text on dark surfaces, so that both meet AA contrast.
const MUI_PALETTE = {
  light: {
    primary: { main: nmc2BrandColors.deepBlue, contrastText: nmc2BrandColors.white },
    background: { default: nmc2BrandColors.white, paper: nmc2BrandColors.white },
    text: { primary: nmc2BrandColors.black, secondary: nmc2BrandColors.neutral700 },
    divider: nmc2BrandColors.neutral200,
  },
  dark: {
    primary: { main: nmc2BrandColors.electricBlue, contrastText: nmc2BrandColors.black },
    background: { default: nmc2BrandColors.neutral950, paper: nmc2BrandColors.neutral950 },
    text: { primary: nmc2BrandColors.white, secondary: nmc2BrandColors.neutral300 },
    divider: nmc2BrandColors.neutral800,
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
        typography: { fontFamily: nmc2FontFamily },
        shape: { borderRadius: 0 },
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
        <GlobalStyles styles={getConsoleGlobalStyles(theme.palette.primary.main, theme.palette.primary.contrastText)} />
        {children}
      </ThemeProvider>
    </ConsoleLayoutContext.Provider>
  );
};

export default ConsoleThemeProvider;
