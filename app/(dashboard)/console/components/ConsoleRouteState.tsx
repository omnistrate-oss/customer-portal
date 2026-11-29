"use client";

import { FC } from "react";

import { getConsoleRoute } from "src/utils/routes";
import LoadingSpinner from "components/LoadingSpinner/LoadingSpinner";

import { ConsoleServiceDefinition } from "../registry/types";

import ConsoleEmptyState from "./list/ConsoleEmptyState";
import { ConsoleLinkButton, ConsolePage } from "./ui/ConsoleUI";

type ConsoleRouteStateProps = {
  service?: ConsoleServiceDefinition;
  isPending: boolean;
};

/** Renders loading and not-found states for a console route whose service or region does not resolve. */
const ConsoleRouteState: FC<ConsoleRouteStateProps> = ({ service, isPending }) => {
  if (isPending) return <LoadingSpinner />;

  return (
    <ConsolePage>
      <ConsoleEmptyState
        title={!service ? "Service not found" : "Region not available"}
        description={
          !service
            ? "The page you opened does not belong to any service in this console."
            : `${service.navLabel} is not offered in the region in the address. Open the console to pick an available region.`
        }
        action={
          <ConsoleLinkButton href={getConsoleRoute()} data-variant="outlined">
            Open console
          </ConsoleLinkButton>
        }
      />
    </ConsolePage>
  );
};

export default ConsoleRouteState;
