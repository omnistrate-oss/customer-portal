"use client";

import { ReactNode, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Box, Modal, Slide, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";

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

import ConsoleSidebar, { CONSOLE_DRAWER_WIDTH } from "./ConsoleSidebar";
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
  const searchParams = useSearchParams();
  const replacement = REPLACED_ROUTES[pathname || ""];
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));

  // Below md the sidebar is a drawer. It remembers the page it was opened on, so any navigation
  // closes it, including a change of the billing tab in the query string.
  const location = `${pathname || ""}?${searchParams?.toString() || ""}`;
  const [navOpenedAt, setNavOpenedAt] = useState<string | null>(null);
  const isNavOpen = !isDesktop && navOpenedAt === location;
  const closeNav = () => setNavOpenedAt(null);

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
          height: { xs: "100dvh", md: "100vh" },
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
        {/* The navigation drawer below md: a modal panel that slides in from the left */}
        <Modal open={isNavOpen} onClose={closeNav} sx={{ display: { md: "none" } }} data-testid="console-nav-drawer">
          <Slide direction="right" in={isNavOpen}>
            <Box
              role="dialog"
              aria-label="Navigation"
              sx={{
                position: "fixed",
                top: 0,
                bottom: 0,
                left: 0,
                width: CONSOLE_DRAWER_WIDTH,
                maxWidth: "85vw",
                overflowY: "auto",
                outline: "none",
                backgroundColor: consoleColors.sidebarBg,
              }}
            >
              <ConsoleSidebar inDrawer onNavigate={closeNav} />
            </Box>
          </Slide>
        </Modal>
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <ConsoleTopBar isNavOpen={isNavOpen} onOpenNav={() => setNavOpenedAt(location)} />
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
