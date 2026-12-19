"use client";

import { FC, ReactNode, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import CloseIcon from "@mui/icons-material/Close";
import { Box, Collapse, IconButton, Stack, styled } from "@mui/material";
import useBillingStatus from "app/(dashboard)/billing/hooks/useBillingStatus";

import AdminShieldIcon from "src/components/Icons/AdminShield/AdminShieldIcon";
import ChevronDownIcon from "src/components/Icons/ChevronDown/ChevronDownIcon";
import CreditCardIcon from "src/components/Icons/CreditCard/CreditCardIcon";
import GlobeIcon from "src/components/Icons/Globe/GlobeIcon";
import HomeIcon from "src/components/Icons/Home/HomeIcon";
import { CONSOLE_BRAND } from "src/constants/consoleBrand";
import { consoleColors, consoleShape } from "src/themeConfig";
import {
  ConsoleBillingTab,
  getAccessControlRoute,
  getConsoleBillingRoute,
  getConsoleMapRoute,
  getConsoleRegionRoute,
  getConsoleRoute,
  getConsoleServiceRoute,
  getEventsRoute,
  getNotificationsRoute,
  getSettingsRoute,
  getSubscriptionsRoute,
} from "src/utils/routes";
import { Text } from "components/Typography/Typography";

import useConsoleRegion, { useStoredRegion } from "../../hooks/useConsoleRegion";
import useConsoleRegionCounts, { pickDefaultRegion } from "../../hooks/useConsoleRegionCounts";
import { CONSOLE_NAV_SECTIONS, CONSOLE_SERVICES } from "../../registry/services";

export const CONSOLE_SIDEBAR_WIDTH = 236;

/** Width of the navigation drawer below md, where the rows are taller for touch. */
export const CONSOLE_DRAWER_WIDTH = 280;

const BILLING_TABS: { id: ConsoleBillingTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "usage", label: "Usage" },
  { id: "invoices", label: "Invoices" },
  { id: "payment-methods", label: "Payment methods" },
];

const LogoImage = styled("img")({ height: 30, width: "auto", display: "block" });

const NavLink = styled(Link)({
  display: "flex",
  alignItems: "center",
  gap: "10px",
  height: "32px",
  padding: "0 12px",
  borderRadius: consoleShape.radius,
  color: consoleColors.sidebarText,
  transition: "background-color 0.1s",
  "&:hover": { backgroundColor: consoleColors.sidebarItemHover },
  // The active item carries the electric blue: a tinted row, a bar on the left and blue text
  "&[data-active='true']": {
    backgroundColor: consoleColors.sidebarItemActive,
    boxShadow: `inset 2px 0 0 ${consoleColors.sidebarActiveText}`,
    color: consoleColors.sidebarActiveText,
  },
  "&[data-active='true'] *": { color: `${consoleColors.sidebarActiveText} !important` },
});

const NavGroupToggle = styled("div")({
  display: "flex",
  alignItems: "center",
  gap: "10px",
  height: "32px",
  padding: "0 12px",
  borderRadius: consoleShape.radius,
  color: consoleColors.sidebarText,
  cursor: "pointer",
  userSelect: "none",
  "&:hover": { backgroundColor: consoleColors.sidebarItemHover },
});

const NavText: FC<{ children: ReactNode }> = ({ children }) => (
  <Text component="span" size="small" weight="regular" color={consoleColors.sidebarText}>
    {children}
  </Text>
);

const SectionLabel: FC<{ children: ReactNode }> = ({ children }) => (
  <Box sx={{ padding: "20px 14px 8px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
    <Text size="xsmall" weight="medium" color={consoleColors.sidebarMuted}>
      {children}
    </Text>
  </Box>
);

type GroupItem = { name: string; href: string; isActive: boolean; isHidden?: boolean };

const NavGroup: FC<{ name: string; icon: ReactNode; items: GroupItem[] }> = ({ name, icon, items }) => {
  const visibleItems = items.filter((item) => !item.isHidden);
  const containsCurrent = visibleItems.some((item) => item.isActive);
  const [isOpen, setIsOpen] = useState(containsCurrent);

  if (!visibleItems.length) return null;

  return (
    <Box>
      <NavGroupToggle
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setIsOpen((open) => !open);
          }
        }}
      >
        {icon}
        <NavText>{name}</NavText>
        <Box sx={{ ml: "auto", display: "flex", transform: isOpen ? "rotate(180deg)" : "none", transition: "0.15s" }}>
          <ChevronDownIcon color={consoleColors.sidebarMuted} />
        </Box>
      </NavGroupToggle>
      <Collapse in={isOpen}>
        <Stack gap="2px" sx={{ mt: "2px" }}>
          {visibleItems.map((item) => (
            <NavLink key={item.href} href={item.href} data-active={item.isActive} sx={{ paddingLeft: "38px" }}>
              <NavText>{item.name}</NavText>
            </NavLink>
          ))}
        </Stack>
      </Collapse>
    </Box>
  );
};

type ConsoleSidebarProps = {
  /** Renders the sidebar inside the navigation drawer below md, with a close button and taller rows. */
  inDrawer?: boolean;
  /** Called when a link in the drawer is followed, so the drawer can close. */
  onNavigate?: () => void;
};

const ConsoleSidebar = ({ inDrawer = false, onNavigate }: ConsoleSidebarProps) => {
  const currentPath = usePathname() || "";
  const searchParams = useSearchParams();
  const billingTab = (searchParams?.get("tab") as ConsoleBillingTab | null) || "overview";
  const { region, regions } = useConsoleRegion();
  const billingStatusQuery = useBillingStatus();
  const isBillingEnabled = Boolean(billingStatusQuery.data?.enabled);

  // Pages outside the console (Settings, Billing) keep the region the user picked last.
  const storedRegion = useStoredRegion();
  const { total } = useConsoleRegionCounts();
  const navRegion = region || pickDefaultRegion(regions, storedRegion, total);

  return (
    <Box
      component="aside"
      sx={
        inDrawer
          ? {
              width: "100%",
              minHeight: "100%",
              backgroundColor: consoleColors.sidebarBg,
              padding: "0 8px 24px",
              // Rows of at least 40 px are easier to tap
              "& a[data-active], & [role='button']": { height: "40px" },
            }
          : {
              display: { xs: "none", md: "block" },
              width: CONSOLE_SIDEBAR_WIDTH,
              flexShrink: 0,
              height: "100%",
              overflowY: "auto",
              backgroundColor: consoleColors.sidebarBg,
              padding: "0 6px 24px",
            }
      }
      onClick={(event) => {
        if (onNavigate && (event.target as HTMLElement).closest("a")) onNavigate();
      }}
      data-testid={inDrawer ? "console-sidebar-drawer" : "console-sidebar"}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Link href={getConsoleRoute()} aria-label={`${CONSOLE_BRAND.name} home`}>
          <Box sx={{ height: "64px", display: "flex", alignItems: "center", padding: "0 14px" }}>
            <LogoImage src={CONSOLE_BRAND.logos.markWhite} alt={CONSOLE_BRAND.name} />
          </Box>
        </Link>
        {inDrawer ? (
          <IconButton
            aria-label="Close navigation"
            onClick={onNavigate}
            sx={{ width: 40, height: 40, color: consoleColors.sidebarText }}
            data-testid="console-nav-close"
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        ) : null}
      </Stack>

      <Stack gap="2px" sx={{ mt: "4px" }}>
        {!!navRegion && (
          <NavLink
            href={getConsoleRegionRoute(navRegion)}
            data-active={currentPath === getConsoleRegionRoute(navRegion)}
          >
            <HomeIcon color={consoleColors.sidebarText} />
            <NavText>Home</NavText>
          </NavLink>
        )}
        <NavLink href={getConsoleMapRoute()} data-active={currentPath === getConsoleMapRoute()}>
          <GlobeIcon color={consoleColors.sidebarText} />
          <NavText>Global overview</NavText>
        </NavLink>
      </Stack>

      {CONSOLE_NAV_SECTIONS.map((section) => {
        const services = CONSOLE_SERVICES.filter((service) => service.navSection === section.id);
        if (!services.length) return null;
        return (
          <Box key={section.id} component="nav" aria-label={section.label}>
            <SectionLabel>{section.label}</SectionLabel>
            <Stack gap="2px">
              {services.map((service) => {
                const Icon = service.icon;
                const href = navRegion ? getConsoleServiceRoute(navRegion, service.slug) : getConsoleRoute();
                const isActive = new RegExp(`^/console/[^/]+/${service.slug}(/|$)`).test(currentPath);
                return (
                  <NavLink key={service.slug} href={href} data-active={isActive}>
                    <Icon color={consoleColors.sidebarText} />
                    <NavText>{service.navLabel}</NavText>
                  </NavLink>
                );
              })}
            </Stack>
          </Box>
        );
      })}

      <Box component="nav" aria-label="Manage">
        <SectionLabel>Manage</SectionLabel>
        <Stack gap="2px">
          <NavGroup
            name="Billing"
            icon={<CreditCardIcon color={consoleColors.sidebarText} />}
            items={[
              ...BILLING_TABS.map((tab) => ({
                name: tab.label,
                href: getConsoleBillingRoute(tab.id),
                isActive: currentPath === getConsoleBillingRoute() && billingTab === tab.id,
                isHidden: !isBillingEnabled,
              })),
              {
                name: "Subscriptions",
                href: getSubscriptionsRoute({}),
                isActive: currentPath.startsWith(getSubscriptionsRoute({})),
              },
            ]}
          />
          <NavGroup
            name="Administration"
            icon={<AdminShieldIcon color={consoleColors.sidebarText} />}
            items={[
              {
                name: "Access Control",
                href: getAccessControlRoute(),
                isActive: currentPath.startsWith(getAccessControlRoute()),
              },
              { name: "Audit Logs", href: getEventsRoute(), isActive: currentPath.startsWith(getEventsRoute()) },
              {
                name: "Alerts",
                href: getNotificationsRoute(),
                isActive: currentPath.startsWith(getNotificationsRoute()),
              },
              { name: "Settings", href: getSettingsRoute(), isActive: currentPath.startsWith(getSettingsRoute()) },
            ]}
          />
        </Stack>
      </Box>
    </Box>
  );
};

export default ConsoleSidebar;
