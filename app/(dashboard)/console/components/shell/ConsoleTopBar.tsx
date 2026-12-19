"use client";

import MenuIcon from "@mui/icons-material/Menu";
import { Box, IconButton, Stack } from "@mui/material";

import { ENVIRONMENT_TYPE_LABEL, ENVIRONMENT_TYPES } from "src/constants/environmentTypes";
import useEnvironmentType from "src/hooks/useEnvironmentType";
import useUserData from "src/hooks/usersData";
import { consoleColors, consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import ConsoleProfileMenu from "./ConsoleProfileMenu";
import RegionSelector from "./RegionSelector";

type ConsoleTopBarProps = {
  isNavOpen: boolean;
  onOpenNav: () => void;
};

/**
 * Top bar of the console layout. It carries the region selector and the profile menu.
 * The tenant is fixed for the deployment, so the bar has no tenant selector.
 * Below md it also carries the button that opens the navigation drawer.
 */
const ConsoleTopBar = ({ isNavOpen, onOpenNav }: ConsoleTopBarProps) => {
  const environmentType = useEnvironmentType();

  // Loads the signed-in user's details for the profile menu
  useUserData();

  return (
    <Box
      component="header"
      sx={{
        height: "48px",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: { xs: "0 8px", md: "0 16px" },
        backgroundColor: consoleColors.surface,
        borderBottom: `1px solid ${consoleColors.line}`,
      }}
      data-testid="console-top-bar"
    >
      <Stack direction="row" alignItems="center" gap={{ xs: "4px", md: "8px" }} sx={{ minWidth: 0 }}>
        <IconButton
          aria-label="Open navigation"
          aria-expanded={isNavOpen}
          onClick={onOpenNav}
          sx={{ display: { md: "none" }, width: 40, height: 40, color: consoleColors.textPrimary }}
          data-testid="console-nav-toggle"
        >
          <MenuIcon />
        </IconButton>
        <RegionSelector />
        {!!environmentType && environmentType !== ENVIRONMENT_TYPES.PROD && (
          <Box
            sx={{
              display: { xs: "none", tablet: "block" },
              padding: "2px 8px",
              borderRadius: consoleShape.radius,
              backgroundColor: consoleColors.warningBg,
              whiteSpace: "nowrap",
            }}
            data-testid="console-environment-badge"
          >
            <Text component="span" size="xsmall" weight="medium" color={consoleColors.warningText}>
              {ENVIRONMENT_TYPE_LABEL[environmentType] || environmentType} environment
            </Text>
          </Box>
        )}
      </Stack>
      <Stack direction="row" alignItems="center" gap="16px">
        <ConsoleProfileMenu />
      </Stack>
    </Box>
  );
};

export default ConsoleTopBar;
