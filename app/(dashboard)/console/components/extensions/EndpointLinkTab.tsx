"use client";

import { FC } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { ResourceInstance } from "src/types/resourceInstance";
import getSafeExternalURL from "src/utils/getSafeExternalURL";
import { Text } from "components/Typography/Typography";

import { PropertyList, TabPlaceholder } from "../detail/ConsoleDetailParts";
import { ConsoleLinkButton } from "../ui/ConsoleUI";

import { getEndpointURL } from "./nmc2Resources";

type EndpointLinkTabProps = {
  instance: ResourceInstance;
  /** Key of the instance endpoint that serves the web UI, for example "console" */
  endpointKey: string;
  /** Path of the UI on that endpoint, for example "/rustfs/console/" */
  path?: string;
  title: string;
  description: string;
  buttonLabel: string;
  /** How to sign in, for example "Sign in as admin with the admin password." */
  signIn: string;
  testId: string;
};

/** A tab that opens a web UI that the instance serves, such as the RustFS console or Lookout */
const EndpointLinkTab: FC<EndpointLinkTabProps> = ({
  instance,
  endpointKey,
  path = "",
  title,
  description,
  buttonLabel,
  signIn,
  testId,
}) => {
  const base = getEndpointURL(instance, endpointKey);
  const url = base ? getSafeExternalURL(`${base}${path}`) : "";

  if (!url) {
    return (
      <TabPlaceholder
        title={`${title} is not available yet`}
        description="The address appears here when the instance is running and reports its endpoints."
      />
    );
  }

  return (
    <Box sx={{ maxWidth: 760 }} data-testid={testId}>
      <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
        {title}
      </Text>
      <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "20px" }}>
        {description}
      </Text>
      <PropertyList
        rows={[
          { label: "Address", value: url, copyText: url },
          { label: "Sign in", value: signIn },
        ]}
      />
      <Stack direction="row">
        <ConsoleLinkButton href={url} target="_blank" rel="noopener noreferrer" data-testid={`${testId}-open`}>
          {buttonLabel}
        </ConsoleLinkButton>
      </Stack>
    </Box>
  );
};

export default EndpointLinkTab;
