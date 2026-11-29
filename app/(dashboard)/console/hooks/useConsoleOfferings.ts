import { useMemo } from "react";

import { useGlobalData } from "src/providers/GlobalDataProvider";
import { ServiceOffering } from "src/types/serviceOffering";

import { CONSOLE_SERVICES } from "../registry/services";
import { ConsoleServiceDefinition } from "../registry/types";
import { offeringMatchesService, sortRegions } from "../utils";

/** Returns the offerings that belong to one console service, for example every PostgreSQL plan. */
export const useConsoleServiceOfferings = (service?: ConsoleServiceDefinition): ServiceOffering[] => {
  const { serviceOfferings } = useGlobalData();

  return useMemo(
    () => (service ? serviceOfferings.filter((offering) => offeringMatchesService(offering, service)) : []),
    [serviceOfferings, service]
  );
};

/** Returns every region that at least one registered console service offers, in console order. */
export const useConsoleRegions = (): string[] => {
  const { serviceOfferings } = useGlobalData();

  return useMemo(() => {
    const regions = serviceOfferings
      .filter((offering) => CONSOLE_SERVICES.some((service) => offeringMatchesService(offering, service)))
      .flatMap((offering) => offering.nebiusRegions || []);
    return sortRegions(regions);
  }, [serviceOfferings]);
};
