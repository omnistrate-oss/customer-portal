"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";

import { getConsoleServiceRoute } from "src/utils/routes";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";

import { CONSOLE_SERVICES } from "../registry/services";

const ConsoleRegionPage = ({ params }: { params: Promise<{ region: string }> }) => {
  const { region } = use(params);
  const router = useRouter();

  useEffect(() => {
    if (CONSOLE_SERVICES[0]) {
      router.replace(getConsoleServiceRoute(decodeURIComponent(region), CONSOLE_SERVICES[0].slug));
    }
  }, [region, router]);

  return <LoadingSpinner />;
};

export default ConsoleRegionPage;
