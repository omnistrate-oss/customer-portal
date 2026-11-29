"use client";

import { Box, Stack } from "@mui/material";

import { ENVIRONMENT_TYPES } from "src/constants/environmentTypes";
import useEnvironmentType from "src/hooks/useEnvironmentType";
import useUserData from "src/hooks/usersData";
import { consoleColors } from "src/themeConfig";
import EnvironmentTypeChip from "components/EnvironmentTypeChip/EnvironmentTypeChip";

import ProfileDropdown from "../../../components/Layout/ProfileDropdown";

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
        {!!environmentType && environmentType !== ENVIRONMENT_TYPES.PROD && <EnvironmentTypeChip />}
      </Stack>
      <Stack direction="row" alignItems="center" gap="16px">
        <ProfileDropdown />
      </Stack>
    </Box>
  );
};

export default ConsoleTopBar;
