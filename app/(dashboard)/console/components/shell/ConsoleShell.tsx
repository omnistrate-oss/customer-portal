"use client";

import { ReactNode, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Box } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { getConsoleRoute, getDashboardRoute, getInstancesRoute } from "src/utils/routes";

import PaymentConfigWarningBanner from "../../../components/PaymentConfigWarningBanner/PaymentConfigWarningBanner";

import ConsoleSidebar from "./ConsoleSidebar";
import ConsoleTopBar from "./ConsoleTopBar";

// The default layout lands on these pages after sign-in. The console layout opens the console instead.
const LANDING_ROUTES = [getInstancesRoute(), getDashboardRoute()];

const ConsoleShell = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const router = useRouter();
  const isLandingRoute = LANDING_ROUTES.includes(pathname || "");

  useEffect(() => {
    if (isLandingRoute) {
      router.replace(getConsoleRoute());
    }
  }, [isLandingRoute, router]);

  return (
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
          {isLandingRoute ? null : children}
        </Box>
      </Box>
    </Box>
  );
};

export default ConsoleShell;
