"use client";

import { FC, ReactNode } from "react";
import Link from "next/link";
import { Box, Stack, styled } from "@mui/material";
import { alpha } from "@mui/material/styles";

import { consoleColors, consoleShape } from "src/themeConfig";
import Button from "components/Button/Button";
import { Text } from "components/Typography/Typography";

import { getConsoleStatus, STATUS_TONE_COLORS } from "../../utils";

// Square buttons as on the NMC² site. The fill comes from the console theme's primary color.
const buttonStyles = {
  borderRadius: consoleShape.radius,
  height: "36px",
  // Touch screens below md get the 40 px tap height. A media query keeps a caller's own height,
  // such as the 28 px row buttons, in effect from md up.
  "@media (max-width: 899.95px)": { height: "40px" },
  padding: "0 16px",
  gap: "8px",
  boxShadow: "none",
  fontWeight: 500,
};

type ConsoleButtonProps = React.ComponentProps<typeof Button> & {
  tone?: "primary" | "secondary" | "danger";
};

export const ConsoleButton: FC<ConsoleButtonProps> = ({ tone = "primary", sx, ...props }) => {
  const toneStyles =
    tone === "primary"
      ? {
          "&.MuiButton-contained": {
            backgroundColor: "primary.main",
            color: "primary.contrastText",
            "&:hover": { backgroundColor: "primary.dark" },
          },
        }
      : tone === "danger"
        ? {
            "&.MuiButton-outlined:not(.Mui-disabled)": {
              color: consoleColors.dangerText,
              borderColor: consoleColors.dangerText,
              boxShadow: "none",
              backgroundColor: consoleColors.surface,
            },
          }
        : {
            "&.MuiButton-outlined": {
              color: consoleColors.textPrimary,
              borderColor: consoleColors.inputBorder,
              boxShadow: "none",
              backgroundColor: consoleColors.surface,
              "&:hover": { backgroundColor: consoleColors.surfaceMuted },
            },
          };

  return (
    <Button
      variant={tone === "primary" ? "contained" : "outlined"}
      data-console-tone={tone}
      sx={[buttonStyles, toneStyles, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      {...props}
    />
  );
};

/** A link styled as the primary button, used for navigation such as "Create cluster". */
export const ConsoleLinkButton = styled(Link)(({ theme }) => ({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "8px",
  height: "36px",
  [theme.breakpoints.down("md")]: { height: "40px" },
  padding: "0 16px",
  borderRadius: consoleShape.radius,
  backgroundColor: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  fontSize: "14px",
  lineHeight: "20px",
  fontWeight: 500,
  whiteSpace: "nowrap",
  transition: "background-color 0.15s",
  "&:hover": { backgroundColor: theme.palette.primary.dark },
  "&[data-variant='outlined']": {
    backgroundColor: consoleColors.surface,
    color: consoleColors.textPrimary,
    border: `1px solid ${consoleColors.inputBorder}`,
    "&:hover": { backgroundColor: consoleColors.surfaceMuted },
  },
}));

export const ConsoleStatusBadge: FC<{ status?: string }> = ({ status }) => {
  const { label, tone } = getConsoleStatus(status);
  const toneColors = STATUS_TONE_COLORS[tone];
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        height: "20px",
        padding: "0 6px",
        borderRadius: consoleShape.radius,
        backgroundColor: toneColors.bg,
        whiteSpace: "nowrap",
      }}
      data-testid="console-status-badge"
    >
      <Text component="span" size="small" weight="regular" color={toneColors.text}>
        {label}
      </Text>
    </Box>
  );
};

export type BreadcrumbItem = { label: string; href?: string };

export const ConsoleBreadcrumbs: FC<{ items: BreadcrumbItem[] }> = ({ items }) => (
  <Stack
    direction="row"
    alignItems="center"
    gap="6px"
    component="nav"
    aria-label="Breadcrumbs"
    sx={{ mb: "8px", flexWrap: { xs: "wrap", md: "nowrap" }, minWidth: 0 }}
  >
    {items.map((item, index) => (
      <Stack key={`${item.label}-${index}`} direction="row" alignItems="center" gap="6px" sx={{ minWidth: 0 }}>
        {index > 0 && (
          <Text component="span" size="small" weight="regular" color={consoleColors.textHint}>
            /
          </Text>
        )}
        {item.href ? (
          <Link href={item.href}>
            <Text
              component="span"
              size="small"
              weight="regular"
              color={consoleColors.textSecondary}
              sx={{ "&:hover": { color: consoleColors.textPrimary } }}
            >
              {item.label}
            </Text>
          </Link>
        ) : (
          <Text
            component="span"
            size="small"
            weight="regular"
            color={consoleColors.textPrimary}
            sx={{ minWidth: 0, overflowWrap: "anywhere" }}
          >
            {item.label}
          </Text>
        )}
      </Stack>
    ))}
  </Stack>
);

type ConsolePageHeaderProps = {
  title: ReactNode;
  count?: number;
  subtitle?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: BreadcrumbItem[];
};

export const ConsolePageHeader: FC<ConsolePageHeaderProps> = ({ title, count, subtitle, actions, breadcrumbs }) => (
  <Box sx={{ mb: "20px" }}>
    {!!breadcrumbs?.length && <ConsoleBreadcrumbs items={breadcrumbs} />}
    <Stack
      direction={{ xs: "column", md: "row" }}
      alignItems={{ xs: "stretch", md: "flex-start" }}
      justifyContent="space-between"
      gap={{ xs: "12px", md: "16px" }}
    >
      <Box sx={{ minWidth: 0, color: consoleColors.textPrimary }}>
        <Stack direction="row" alignItems="baseline" gap="10px">
          <Text
            component="h1"
            size="heading"
            weight="semibold"
            color={consoleColors.textPrimary}
            sx={{ py: "5px", minWidth: 0, overflowWrap: "anywhere" }}
          >
            {title}
          </Text>
          {count !== undefined && (
            <Text component="span" size="heading" weight="semibold" color={consoleColors.textHint}>
              {count}
            </Text>
          )}
        </Stack>
        {subtitle}
      </Box>
      {!!actions && (
        <Stack
          direction="row"
          alignItems="center"
          gap="8px"
          flexShrink={0}
          sx={{ flexWrap: { xs: "wrap", md: "nowrap" } }}
          data-testid="console-page-actions"
        >
          {actions}
        </Stack>
      )}
    </Stack>
  </Box>
);

export const ConsolePage: FC<{ children: ReactNode; maxWidth?: number | string }> = ({ children, maxWidth }) => (
  <Box sx={{ padding: { xs: "16px 16px 40px", md: "20px 24px 48px" }, maxWidth: maxWidth || "none" }}>{children}</Box>
);

export const ConsoleCard = styled(Box)({
  border: `1px solid ${consoleColors.line}`,
  borderRadius: consoleShape.radius,
  backgroundColor: consoleColors.surface,
});

export const ConsoleSectionTitle: FC<{ children: ReactNode; mt?: string }> = ({ children, mt = "32px" }) => (
  <Text size="large" weight="semibold" color={consoleColors.textPrimary} sx={{ mt, mb: "16px" }}>
    {children}
  </Text>
);

export const primaryTint = (color: string, amount = 0.08) => alpha(color, amount);
