"use client";

import { FC, ReactNode } from "react";
import { Box, Stack } from "@mui/material";
import { useTheme } from "@mui/material/styles";

import { consoleColors, consoleShape } from "src/themeConfig";
import { SVGIconProps } from "src/types/common/generalTypes";
import { Text } from "components/Typography/Typography";

import { primaryTint } from "../ui/ConsoleUI";

type ConsoleEmptyStateProps = {
  title: string;
  description: string;
  icon?: FC<SVGIconProps>;
  action?: ReactNode;
};

/**
 * Empty state laid out like the Nebius console: an illustration on the left and the text on the
 * right. Phones stack a smaller illustration above the text.
 */
const ConsoleEmptyState: FC<ConsoleEmptyStateProps> = ({ title, description, icon: Icon, action }) => {
  const theme = useTheme();

  return (
    <Stack
      direction={{ xs: "column", tablet: "row" }}
      alignItems={{ xs: "flex-start", tablet: "center" }}
      justifyContent="center"
      gap={{ xs: "20px", tablet: "40px" }}
      sx={{ padding: { xs: "32px 0", tablet: "72px 24px" } }}
      data-testid="console-empty-state"
    >
      {!!Icon && (
        <Box
          sx={{
            width: { xs: 88, tablet: 132 },
            height: { xs: 88, tablet: 132 },
            borderRadius: consoleShape.radius,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: primaryTint(theme.palette.primary.main, 0.07),
            color: theme.palette.primary.main,
            flexShrink: 0,
          }}
        >
          <Box
            component="span"
            sx={{ display: "flex", "& svg": { width: { xs: 44, tablet: 64 }, height: { xs: 44, tablet: 64 } } }}
          >
            <Icon width={64} height={64} />
          </Box>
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
