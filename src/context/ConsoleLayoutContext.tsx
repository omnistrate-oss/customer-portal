"use client";

import { createContext, useContext } from "react";

export type ConsoleThemePreference = "light" | "dark" | "system";

export type ConsoleLayoutContextValue = {
  /** True when the page renders inside the console shell (PORTAL_CONSOLE_LAYOUT=nebius) */
  enabled: boolean;
  themePreference: ConsoleThemePreference;
  resolvedTheme: "light" | "dark";
  setThemePreference: (preference: ConsoleThemePreference) => void;
};

const defaultValue: ConsoleLayoutContextValue = {
  enabled: false,
  themePreference: "light",
  resolvedTheme: "light",
  setThemePreference: () => {},
};

export const ConsoleLayoutContext = createContext<ConsoleLayoutContextValue>(defaultValue);

/**
 * Tells shared components whether they render inside the console shell, and exposes the
 * console theme. Outside the shell it reports `enabled: false`, so the default layout keeps
 * its look.
 */
export const useConsoleLayout = (): ConsoleLayoutContextValue => useContext(ConsoleLayoutContext);
