"use client";

import { FC } from "react";
import Link from "next/link";
import { Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { RegionCounts } from "../../hooks/useConsoleRegionCounts";
import { REGION_METADATA } from "../../utils";

type OtherRegionsLinksProps = {
  counts: RegionCounts;
  currentRegion: string;
  /** Singular and plural nouns, for example cluster and clusters */
  noun: { singular: string; plural: string };
  getHref: (region: string) => string;
  intro?: string;
};

/** Returns the regions other than the current one that have instances, busiest first. */
export const getOtherRegions = (counts: RegionCounts, currentRegion: string) =>
  Object.entries(counts)
    .filter(([region, count]) => region !== currentRegion && count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** Links to the regions where instances exist, such as "1 cluster in us-north1". */
const OtherRegionsLinks: FC<OtherRegionsLinksProps> = ({ counts, currentRegion, noun, getHref, intro }) => {
  const others = getOtherRegions(counts, currentRegion);
  if (!others.length) return null;

  return (
    <Stack gap="4px" data-testid="console-other-regions">
      {!!intro && (
        <Text size="small" weight="regular" color={consoleColors.textSecondary}>
          {intro}
        </Text>
      )}
      {others.map(([region, count]) => (
        <Link key={region} href={getHref(region)}>
          <Text size="small" weight="regular" color={consoleColors.link}>
            {REGION_METADATA[region]?.flag ? `${REGION_METADATA[region].flag} ` : ""}
            {count} {count === 1 ? noun.singular : noun.plural} in {region}
          </Text>
        </Link>
      ))}
    </Stack>
  );
};

export default OtherRegionsLinks;
