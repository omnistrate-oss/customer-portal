"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useGlobalData } from "src/providers/GlobalDataProvider";
import { getConsoleServiceRoute } from "src/utils/routes";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";

import ConsoleEmptyState from "./components/list/ConsoleEmptyState";
import { ConsolePage } from "./components/ui/ConsoleUI";
import { useConsoleRegions } from "./hooks/useConsoleOfferings";
import { useStoredRegion } from "./hooks/useConsoleRegion";
import { CONSOLE_SERVICES } from "./registry/services";

const ConsoleIndexPage = () => {
  const router = useRouter();
  const regions = useConsoleRegions();
  const storedRegion = useStoredRegion();
  const { isServiceOfferingsPending } = useGlobalData();

  const targetRegion = storedRegion && regions.includes(storedRegion) ? storedRegion : regions[0];
  const targetService = CONSOLE_SERVICES[0];

  useEffect(() => {
    if (targetRegion && targetService) {
      router.replace(getConsoleServiceRoute(targetRegion, targetService.slug));
    }
  }, [router, targetRegion, targetService]);

  if (isServiceOfferingsPending || targetRegion) {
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
