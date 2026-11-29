"use client";

import { FC, ReactNode } from "react";
import { Box, Stack } from "@mui/material";
import { useTheme } from "@mui/material/styles";

import { consoleColors } from "src/themeConfig";
import { SVGIconProps } from "src/types/common/generalTypes";
import { Text } from "components/Typography/Typography";

import { primaryTint } from "../ui/ConsoleUI";

type ConsoleEmptyStateProps = {
  title: string;
  description: string;
  icon?: FC<SVGIconProps>;
  action?: ReactNode;
};

/** Empty state laid out like the Nebius console: an illustration on the left and the text on the right. */
const ConsoleEmptyState: FC<ConsoleEmptyStateProps> = ({ title, description, icon: Icon, action }) => {
  const theme = useTheme();

  return (
    <Stack
      direction="row"
      alignItems="center"
      justifyContent="center"
      gap="40px"
      sx={{ padding: "72px 24px" }}
      data-testid="console-empty-state"
    >
      {!!Icon && (
        <Box
          sx={{
            width: 132,
            height: 132,
            borderRadius: "36px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: primaryTint(theme.palette.primary.main, 0.07),
            color: theme.palette.primary.main,
            flexShrink: 0,
          }}
        >
          <Icon width={64} height={64} />
        </Box>
      )}
      <Box sx={{ maxWidth: 320 }}>
        <Text size="xlarge" weight="semibold" color={consoleColors.textPrimary}>
          {title}
        </Text>
        <Text size="small" weight="regular" color={consoleColors.textSecondary} sx={{ mt: "12px" }}>
          {description}
        </Text>
        {!!action && <Box sx={{ mt: "20px" }}>{action}</Box>}
      </Box>
    </Stack>
  );
};

export default ConsoleEmptyState;
