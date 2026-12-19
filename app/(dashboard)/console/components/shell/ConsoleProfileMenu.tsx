"use client";

import { useState } from "react";
import Link from "next/link";
import { Box, Divider, IconButton, Stack } from "@mui/material";
import { useSelector } from "react-redux";

import { ConsoleThemePreference, useConsoleLayout } from "src/context/ConsoleLayoutContext";
import useLogout from "src/hooks/useLogout";
import { selectUserData } from "src/slices/userDataSlice";
import { consoleColors, consoleShape } from "src/themeConfig";
import { getSettingsRoute } from "src/utils/routes";
import Button from "components/Button/Button";
import MenuItem from "components/MenuItem/MenuItem";
import Popover from "components/Popover/Popover";
import { Text } from "components/Typography/Typography";

type UserData = { name?: string; email?: string };

const THEME_OPTIONS: { value: ConsoleThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

/** Avatar menu of the console top bar: the user, the theme choice, profile settings and sign out. */
const ConsoleProfileMenu = () => {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const { logout } = useLogout();
  const userData: unknown = useSelector(selectUserData);
  const user: UserData = (Object.values((userData as Record<string, UserData>) || {})[0] as UserData) || {};
  const { themePreference, setThemePreference } = useConsoleLayout();
  const initials = (user.name || user.email || "?")
    .split(" ")
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <IconButton
        aria-label="Open profile menu"
        aria-haspopup="menu"
        aria-expanded={!!anchorEl}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        data-testid="console-profile-button"
        sx={{ padding: { xs: "4px", md: "2px" } }}
      >
        <Box
          sx={{
            width: 32,
            height: 32,
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "primary.main",
            color: "primary.contrastText",
          }}
        >
          <Text component="span" size="xsmall" weight="semibold" color="inherit">
            {initials}
          </Text>
        </Box>
      </IconButton>

      <Popover
        open={!!anchorEl}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: { sx: { width: 280, maxWidth: "calc(100vw - 16px)", mt: "6px", borderRadius: consoleShape.radius } },
        }}
      >
        <Box sx={{ padding: "14px 16px" }}>
          <Text size="small" weight="semibold" color={consoleColors.textPrimary}>
            {user.name || "-"}
          </Text>
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ wordBreak: "break-all" }}>
            {user.email || ""}
          </Text>
        </Box>
        <Divider />
        <Box sx={{ padding: "12px 16px" }}>
          <Text size="xsmall" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "8px" }}>
            Theme
          </Text>
          <Stack
            direction="row"
            role="radiogroup"
            aria-label="Theme"
            sx={{
              border: `1px solid ${consoleColors.inputBorder}`,
              borderRadius: consoleShape.radius,
              overflow: "hidden",
            }}
            data-testid="console-theme-toggle"
          >
            {THEME_OPTIONS.map((option, index) => {
              const isSelected = themePreference === option.value;
              return (
                <Button
                  key={option.value}
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setThemePreference(option.value)}
                  sx={{
                    flex: 1,
                    height: { xs: "40px", md: "30px" },
                    borderRadius: 0,
                    fontWeight: 400,
                    borderLeft: index === 0 ? "none" : `1px solid ${consoleColors.inputBorder}`,
                    "&&": {
                      color: isSelected ? consoleColors.link : consoleColors.textPrimary,
                      backgroundColor: isSelected ? "var(--console-primary-tint)" : "transparent",
                    },
                  }}
                >
                  {option.label}
                </Button>
              );
            })}
          </Stack>
        </Box>
        <Divider />
        <Box sx={{ padding: "4px" }}>
          <Link href={getSettingsRoute()} onClick={() => setAnchorEl(null)}>
            <MenuItem sx={{ borderRadius: consoleShape.radius, minHeight: { xs: "44px", md: "auto" } }}>
              Profile settings
            </MenuItem>
          </Link>
          <MenuItem sx={{ borderRadius: consoleShape.radius, minHeight: { xs: "44px", md: "auto" } }} onClick={logout}>
            Sign out
          </MenuItem>
        </Box>
      </Popover>
    </>
  );
};

export default ConsoleProfileMenu;
