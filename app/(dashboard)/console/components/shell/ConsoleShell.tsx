"use client";

import { ReactNode, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import {
  getBillingRoute,
  getConsoleBillingRoute,
  getConsoleRoute,
  getCostExplorerRoute,
  getDashboardRoute,
  getInstancesRoute,
} from "src/utils/routes";

import PaymentConfigWarningBanner from "../../../components/PaymentConfigWarningBanner/PaymentConfigWarningBanner";

import ConsoleSidebar from "./ConsoleSidebar";
import ConsoleThemeProvider from "./ConsoleThemeProvider";
import ConsoleTopBar from "./ConsoleTopBar";

// Pages of the default layout that the console layout replaces with its own views
const REPLACED_ROUTES: Record<string, string> = {
  [getInstancesRoute()]: getConsoleRoute(),
  [getDashboardRoute()]: getConsoleRoute(),
  [getBillingRoute()]: getConsoleBillingRoute(),
  [getCostExplorerRoute()]: getConsoleBillingRoute("usage"),
};

const ConsoleShell = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const router = useRouter();
  const replacement = REPLACED_ROUTES[pathname || ""];

  useEffect(() => {
    if (replacement) {
      router.replace(replacement);
    }
  }, [replacement, router]);

  return (
    <ConsoleThemeProvider>
      <Box
        sx={{
          display: "flex",
          height: "100vh",
          width: "100vw",
          overflow: "hidden",
          backgroundColor: consoleColors.surface,
          color: consoleColors.textPrimary,
          WebkitFontSmoothing: "antialiased",
          MozOsxFontSmoothing: "grayscale",
        }}
        data-testid="console-shell"
      >
        <ConsoleSidebar />
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <ConsoleTopBar />
          <PaymentConfigWarningBanner />
          <Box component="main" sx={{ flex: 1, overflow: "auto" }}>
            {replacement ? null : children}
          </Box>
        </Box>
      </Box>
    </ConsoleThemeProvider>
  );
};

export default ConsoleShell;
