"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useGlobalData } from "src/providers/GlobalDataProvider";
import { getConsoleRegionRoute } from "src/utils/routes";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";

import ConsoleEmptyState from "./components/list/ConsoleEmptyState";
import { ConsolePage } from "./components/ui/ConsoleUI";
import { useConsoleRegions } from "./hooks/useConsoleOfferings";
import { useStoredRegion } from "./hooks/useConsoleRegion";
import useConsoleRegionCounts, { pickDefaultRegion } from "./hooks/useConsoleRegionCounts";

const ConsoleIndexPage = () => {
  const router = useRouter();
  const regions = useConsoleRegions();
  const storedRegion = useStoredRegion();
  const { isServiceOfferingsPending } = useGlobalData();

  const { total, isPending: isCountsPending } = useConsoleRegionCounts();
  // Without a usable stored region, wait for the instance counts so the console opens where the instances are
  const needsCounts = !(storedRegion && regions.includes(storedRegion));
  const targetRegion = needsCounts && isCountsPending ? undefined : pickDefaultRegion(regions, storedRegion, total);

  useEffect(() => {
    if (targetRegion) {
      router.replace(getConsoleRegionRoute(targetRegion));
    }
  }, [router, targetRegion]);

  if (isServiceOfferingsPending || targetRegion || (needsCounts && isCountsPending && regions.length > 0)) {
    return <LoadingSpinner />;
  }

  return (
    <ConsolePage>
      <ConsoleEmptyState
        title="No services available"
        description="None of the products available to your account run in a supported region yet. Contact support if you expected to see a service here."
      />
    </ConsolePage>
  );
};

export default ConsoleIndexPage;
