"use client";

import { Box, Stack } from "@mui/material";

import { ENVIRONMENT_TYPE_LABEL, ENVIRONMENT_TYPES } from "src/constants/environmentTypes";
import useEnvironmentType from "src/hooks/useEnvironmentType";
import useUserData from "src/hooks/usersData";
import { consoleColors } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import ConsoleProfileMenu from "./ConsoleProfileMenu";
import RegionSelector from "./RegionSelector";

/**
 * Top bar of the console layout. It carries the region selector and the profile menu.
 * The Nebius tenant is fixed for the deployment, so the bar has no tenant selector.
 */
const ConsoleTopBar = () => {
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
        padding: "0 16px",
        backgroundColor: consoleColors.surface,
      }}
      data-testid="console-top-bar"
    >
      <Stack direction="row" alignItems="center" gap="8px">
        <RegionSelector />
        {!!environmentType && environmentType !== ENVIRONMENT_TYPES.PROD && (
          <Box
            sx={{ padding: "2px 8px", borderRadius: "999px", backgroundColor: consoleColors.warningBg }}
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
