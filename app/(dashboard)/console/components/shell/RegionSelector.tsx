"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Box, Stack } from "@mui/material";
import { useTheme } from "@mui/material/styles";

import ChevronDownIcon from "src/components/Icons/ChevronDown/ChevronDownIcon";
import FolderIcon from "src/components/Icons/Folder/FolderIcon";
import { consoleColors, consoleShape } from "src/themeConfig";
import { getConsoleRegionRoute, getConsoleServiceRoute } from "src/utils/routes";
import Button from "components/Button/Button";
import TextField from "components/FormElementsv2/TextField/TextField";
import MenuItem from "components/MenuItem/MenuItem";
import Popover from "components/Popover/Popover";
import { Text } from "components/Typography/Typography";

import useConsoleRegion, { useStoredRegion } from "../../hooks/useConsoleRegion";
import useConsoleRegionCounts, { pickDefaultRegion } from "../../hooks/useConsoleRegionCounts";
import { CONSOLE_SERVICES } from "../../registry/services";
import { REGION_METADATA } from "../../utils";
import { consoleInputSx } from "../ui/consoleInputStyles";
import { primaryTint } from "../ui/ConsoleUI";

/**
 * The region selector plays the role of the Nebius project selector: the selected region
 * scopes the instance lists, the create form and the instance pages below it.
 */
const RegionSelector = () => {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname() || "";
  const { region, regions } = useConsoleRegion();
  const storedRegion = useStoredRegion();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState("");

  const { total } = useConsoleRegionCounts();
  const currentRegion = region || pickDefaultRegion(regions, storedRegion, total) || "";

  const filteredRegions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return regions;
    return regions.filter(
      (name) => name.includes(term) || REGION_METADATA[name]?.location.toLowerCase().includes(term)
    );
  }, [regions, search]);

  const selectRegion = (nextRegion: string) => {
    setAnchorEl(null);
    setSearch("");
    // Stay on the same service when switching regions. Instance and create pages fall back
    // to the service list, because the instance does not exist in the other region. Pages
    // outside a service open the region home.
    const match = pathname.match(/^\/console\/([^/]+)\/([^/]+)/);
    const serviceSlug = match && match[1] !== "billing" ? match[2] : undefined;
    if (serviceSlug && CONSOLE_SERVICES.some((service) => service.slug === serviceSlug)) {
      router.push(getConsoleServiceRoute(nextRegion, serviceSlug));
    } else {
      router.push(getConsoleRegionRoute(nextRegion));
    }
  };

  if (!regions.length) return null;

  return (
    <>
      <Button
        variant="text"
        onClick={(event) => setAnchorEl(event.currentTarget)}
        aria-haspopup="listbox"
        aria-expanded={!!anchorEl}
        aria-label="Select region"
        data-testid="console-region-selector"
        sx={{
          height: { xs: "40px", md: "32px" },
          minWidth: 0,
          padding: "0 8px",
          gap: "6px",
          borderRadius: consoleShape.radius,
          color: consoleColors.textPrimary,
          backgroundColor: anchorEl ? consoleColors.surfaceMuted : "transparent",
          "&:hover": { backgroundColor: consoleColors.surfaceMuted },
        }}
      >
        <FolderIcon color={consoleColors.textPrimary} />
        <Text component="span" size="small" weight="regular" color={consoleColors.textPrimary}>
          {currentRegion}
        </Text>
        {!!REGION_METADATA[currentRegion]?.flag && (
          <Box component="span" aria-hidden sx={{ lineHeight: 1 }}>
            {REGION_METADATA[currentRegion].flag}
          </Box>
        )}
        <ChevronDownIcon color={consoleColors.textSecondary} />
      </Button>

      <Popover
        open={!!anchorEl}
        anchorEl={anchorEl}
        onClose={() => {
          setAnchorEl(null);
          setSearch("");
        }}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: { sx: { width: 396, maxWidth: "calc(100vw - 16px)", mt: "4px", borderRadius: consoleShape.radius } },
        }}
      >
        <Box sx={{ padding: "8px", borderBottom: `1px solid ${consoleColors.line}` }}>
          <TextField
            autoFocus
            fullWidth
            size="small"
            placeholder="Search region"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            inputProps={{ "aria-label": "Search region" }}
            sx={consoleInputSx}
          />
        </Box>
        <Box
          role="listbox"
          aria-label="Regions"
          sx={{ maxHeight: { xs: "min(420px, calc(100dvh - 160px))", md: 420 }, overflowY: "auto", padding: "4px" }}
        >
          {filteredRegions.map((name) => {
            const metadata = REGION_METADATA[name];
            const isSelected = name === currentRegion;
            return (
              <MenuItem
                key={name}
                role="option"
                aria-selected={isSelected}
                onClick={() => selectRegion(name)}
                sx={{
                  borderRadius: consoleShape.radius,
                  padding: "8px 12px",
                  minHeight: { xs: "44px", md: "auto" },
                  backgroundColor: isSelected ? primaryTint(theme.palette.primary.main) : "transparent",
                }}
              >
                <Stack direction="row" alignItems="center" gap="10px" sx={{ width: "100%" }}>
                  <Box component="span" aria-hidden sx={{ width: 20, lineHeight: 1 }}>
                    {metadata?.flag || ""}
                  </Box>
                  <Text component="span" size="small" weight="semibold" color={consoleColors.textPrimary}>
                    {name}
                  </Text>
                  <Text
                    component="span"
                    size="small"
                    weight="regular"
                    color={consoleColors.textSecondary}
                    sx={{ ml: "auto" }}
                  >
                    {metadata?.location || ""}
                  </Text>
                  <Box
                    component="span"
                    aria-label={`${total[name] || 0} instances`}
                    sx={{
                      minWidth: 22,
                      textAlign: "center",
                      px: "6px",
                      borderRadius: consoleShape.radius,
                      bgcolor: total[name] ? "var(--console-primary-tint)" : "transparent",
                    }}
                    data-testid={`console-region-count-${name}`}
                  >
                    <Text
                      component="span"
                      size="xsmall"
                      weight={total[name] ? "semibold" : "regular"}
                      color={total[name] ? consoleColors.link : consoleColors.textHint}
                    >
                      {total[name] || 0}
                    </Text>
                  </Box>
                </Stack>
              </MenuItem>
            );
          })}
          {!filteredRegions.length && (
            <Box sx={{ padding: "12px" }}>
              <Text size="small" weight="regular" color={consoleColors.textSecondary}>
                No regions match your search
              </Text>
            </Box>
          )}
        </Box>
      </Popover>
    </>
  );
};

export default RegionSelector;
