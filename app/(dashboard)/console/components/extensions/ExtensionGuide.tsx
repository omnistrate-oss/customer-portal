"use client";

import { FC, ReactNode } from "react";
import { Box, Stack } from "@mui/material";

import { consoleColors } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { ConsoleConnectionDetails, ConsoleServiceDefinition } from "../../registry/types";
import { CodeBlock } from "../detail/ConsoleDetailParts";

export type GuideSnippet = { label: string; code: string; note?: string };
export type GuideSection = { title: string; description?: string; snippets: GuideSnippet[] };

type ExtensionGuideProps = {
  service: ConsoleServiceDefinition;
  title: string;
  intro: string;
  /** Extension names the guide covers; shown as chips under the title */
  extensions: string[];
  connection?: ConsoleConnectionDetails;
  sections: GuideSection[];
  /** Content shown before the snippets, for example live actions */
  children?: ReactNode;
  testId?: string;
};

/** Builds the psql command for an instance; the password is never included. */
export const getPsqlCommand = (service: ConsoleServiceDefinition, connection: ConsoleConnectionDetails) =>
  (service.detail.connection?.cliTemplate || 'psql "host={host} port={port} dbname={database} user={username}"')
    .replace("{host}", connection.host)
    .replace("{port}", String(connection.port))
    .replace("{username}", connection.username || "<username>")
    .replace("{database}", connection.database || "<database>");

/**
 * Guided view for an extension tab: an explanation, a note that the database is private,
 * a psql command for this instance and ready-to-run SQL snippets with copy buttons.
 */
const ExtensionGuide: FC<ExtensionGuideProps> = ({
  service,
  title,
  intro,
  extensions,
  connection,
  sections,
  children,
  testId,
}) => (
  <Box sx={{ maxWidth: 960 }} data-testid={testId}>
    <Stack direction="row" alignItems="center" gap="10px" flexWrap="wrap">
      <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
        {title}
      </Text>
      {extensions.map((name) => (
        <Box key={name} sx={{ px: "6px", borderRadius: "4px", bgcolor: consoleColors.neutralBg }}>
          <Text
            component="span"
            size="small"
            weight="regular"
            color={consoleColors.neutralText}
            sx={{ fontFamily: "monospace" }}
          >
            {name}
          </Text>
        </Box>
      ))}
    </Stack>
    <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "8px", maxWidth: 760 }}>
      {intro}
    </Text>

    <Box sx={{ mt: "16px", padding: "12px 16px", borderRadius: "8px", backgroundColor: consoleColors.infoBg }}>
      <Text size="small" weight="regular" color={consoleColors.infoText}>
        The database endpoints are private. Run these snippets from a workload inside your network in this region, for
        example a pod or virtual machine that can reach the writer endpoint.
      </Text>
    </Box>

    {!!connection && (
      <Box sx={{ mt: "24px" }}>
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary} sx={{ mb: "8px" }}>
          Connect with psql
        </Text>
        <CodeBlock code={getPsqlCommand(service, connection)} label="Connect with psql" />
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "6px" }}>
          psql asks for the password you set when you created the {service.entity.singular}.
        </Text>
      </Box>
    )}

    {children}

    {sections.map((section) => (
      <Box key={section.title} sx={{ mt: "28px" }}>
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
          {section.title}
        </Text>
        {!!section.description && (
          <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px" }}>
            {section.description}
          </Text>
        )}
        <Stack gap="12px" sx={{ mt: "10px" }}>
          {section.snippets.map((snippet) => (
            <Box key={snippet.label}>
              <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mb: "6px" }}>
                {snippet.label}
              </Text>
              <CodeBlock code={snippet.code} label={snippet.label} />
              {!!snippet.note && (
                <Text size="xsmall" weight="regular" color={consoleColors.textHint} sx={{ mt: "4px" }}>
                  {snippet.note}
                </Text>
              )}
            </Box>
          ))}
        </Stack>
      </Box>
    ))}
  </Box>
);

export default ExtensionGuide;
