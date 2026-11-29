import { useEffect, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";

import { CONSOLE_REGION_STORAGE_KEY } from "../utils";

import { useConsoleRegions } from "./useConsoleOfferings";

export const readStoredRegion = (): string | null => {
  try {
    return window.localStorage.getItem(CONSOLE_REGION_STORAGE_KEY);
  } catch {
    return null;
  }
};

const subscribeToStorage = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

/** The region the user picked last, or null during server rendering and when nothing is stored. */
export const useStoredRegion = (): string | null =>
  useSyncExternalStore(subscribeToStorage, readStoredRegion, () => null);

const storeRegion = (region: string) => {
  try {
    window.localStorage.setItem(CONSOLE_REGION_STORAGE_KEY, region);
  } catch {
    // Storage can be unavailable, for example in a private window. The URL still carries the region.
  }
};

/**
 * Returns the region that scopes the console. The region comes from the URL
 * (`/console/[region]/...`), which keeps links shareable; the last region the user
 * visited is also kept in local storage so that `/console` reopens it.
 */
const useConsoleRegion = () => {
  const params = useParams<{ region?: string }>();
  const regions = useConsoleRegions();
  const regionFromURL = params?.region ? decodeURIComponent(params.region) : undefined;

  useEffect(() => {
    if (regionFromURL && regions.includes(regionFromURL)) {
      storeRegion(regionFromURL);
    }
  }, [regionFromURL, regions]);

  return {
    region: regionFromURL,
    regions,
    isKnownRegion: regionFromURL ? regions.includes(regionFromURL) : false,
  };
};

export default useConsoleRegion;
