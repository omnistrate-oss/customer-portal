"use client";

import { FC, ReactNode } from "react";
import { Box } from "@mui/material";

import { consoleColors, consoleShape } from "src/themeConfig";
import { Text } from "components/Typography/Typography";

import { CodeBlock, PropertyList, PropertyRow } from "../detail/ConsoleDetailParts";

export type ConnectSnippet = { title: string; description: string; code: string };

type ConnectGuideProps = {
  title: string;
  intro: string;
  rows: PropertyRow[];
  /** A statement shown above the snippets, for example that the endpoint needs path-style requests */
  note?: ReactNode;
  snippets: ConnectSnippet[];
  testId: string;
};

/** Connection details as label and value rows, followed by copyable client snippets */
const ConnectGuide: FC<ConnectGuideProps> = ({ title, intro, rows, note, snippets, testId }) => (
  <Box sx={{ maxWidth: 860 }} data-testid={testId}>
    <Text size="large" weight="semibold" color={consoleColors.textPrimary}>
      {title}
    </Text>
    <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "20px" }}>
      {intro}
    </Text>
    <PropertyList rows={rows} />
    {!!note && (
      <Box
        sx={{
          padding: "12px 16px",
          mb: "24px",
          borderLeft: `2px solid ${consoleColors.accent}`,
          borderRadius: consoleShape.radius,
          backgroundColor: consoleColors.infoBg,
        }}
      >
        <Text size="small" weight="regular" color={consoleColors.textPrimary}>
          {note}
        </Text>
      </Box>
    )}
    {snippets.map((snippet) => (
      <Box key={snippet.title} sx={{ mb: "24px" }}>
        <Text size="medium" weight="semibold" color={consoleColors.textPrimary}>
          {snippet.title}
        </Text>
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "4px", mb: "8px" }}>
          {snippet.description}
        </Text>
        <CodeBlock code={snippet.code} label={snippet.title} />
      </Box>
    ))}
  </Box>
);

export default ConnectGuide;
