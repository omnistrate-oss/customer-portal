"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { Box } from "@mui/material";
import { useTheme } from "@mui/material/styles";

import NebiusWordmark from "src/components/Logos/NebiusWordmark";
import { useCookieConsentContext } from "src/context/cookieConsentContext";
import { useProviderOrgDetails } from "src/providers/ProviderOrgDetailsProvider";
import { getPolicyLink } from "src/utils/getPolicyLink";
import { getPrivacyPolicyRoute, getTermsOfUseRoute } from "src/utils/routes";

// Colors of the Nebius console sign-in page (auth.nebius.com) in its light theme.
export const authColors = {
  banner: "rgb(18, 38, 56)",
  bannerText: "rgba(255, 255, 255, 0.95)",
  card: "rgb(255, 255, 255)",
  textPrimary: "rgb(17, 28, 48)",
  textSecondary: "rgba(27, 45, 79, 0.7)",
  line: "rgba(27, 45, 79, 0.15)",
  inputBorder: "rgb(212, 216, 223)",
  // The four stops of the Nebius sign-in background, from lime at the top right to lavender at the bottom.
  background:
    "linear-gradient(197deg, rgb(208, 255, 196) 12%, rgb(193, 249, 231) 34%, rgb(173, 221, 255) 60%, rgb(181, 188, 255) 86%)",
};

const AuthFooter = () => {
  const theme = useTheme();
  const { setIsConsentModalOpen } = useCookieConsentContext();
  const { orgTermsOfUse, orgPrivacyPolicy } = useProviderOrgDetails();
  const linkStyle = { color: theme.palette.primary.main, textDecoration: "none" };

  return (
    <Box
      sx={{ mt: "24px", fontSize: "13px", lineHeight: "20px", color: authColors.textSecondary, textAlign: "center" }}
    >
      Nebius{" "}
      <Link
        href={getPolicyLink(orgTermsOfUse, getTermsOfUseRoute())}
        target="_blank"
        rel="noopener noreferrer"
        style={linkStyle}
      >
        Terms of use
      </Link>
      {" · "}
      <Link
        href={getPolicyLink(orgPrivacyPolicy, getPrivacyPolicyRoute())}
        target="_blank"
        rel="noopener noreferrer"
        style={linkStyle}
      >
        Privacy Policy
      </Link>
      {" · "}
      <Box
        component="button"
        type="button"
        onClick={() => setIsConsentModalOpen(true)}
        sx={{ ...linkStyle, background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" }}
      >
        Manage cookies
      </Box>
    </Box>
  );
};

type NebiusAuthLayoutProps = {
  children: ReactNode;
  // The password pages use a slightly wider card for their longer instructions.
  cardWidth?: number;
  // A banner above the page, such as the notice on non-production portals.
  topBanner?: ReactNode;
  topBannerHeight?: number;
};

/**
 * The frame of the sign-in, sign-up and password pages, modelled on the Nebius console
 * sign-in page: a dark banner with the wordmark and a headline on the left, and the form
 * in a rounded card on a gradient on the right.
 */
const NebiusAuthLayout = ({ children, cardWidth = 420, topBanner, topBannerHeight = 0 }: NebiusAuthLayoutProps) => {
  const theme = useTheme();
  const primary = theme.palette.primary.main;

  return (
    <Box height="100%" sx={{ fontFamily: "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif" }}>
      {topBanner}
      <Box
        display="grid"
        gridTemplateColumns={{ xs: "1fr", md: "minmax(360px, 473fr) 967fr" }}
        gridTemplateRows={{ xs: "auto 1fr", md: "1fr" }}
        minHeight={topBannerHeight ? `calc(100% - ${topBannerHeight}px)` : "100%"}
      >
        <Box
          component="aside"
          sx={{
            backgroundColor: authColors.banner,
            color: authColors.bannerText,
            display: "flex",
            flexDirection: "column",
            padding: { xs: "16px 20px", md: "19px 20px 40px" },
          }}
        >
          <NebiusWordmark />
          <Box
            sx={{
              display: { xs: "none", md: "flex" },
              flexDirection: "column",
              justifyContent: "center",
              flexGrow: 1,
              padding: "0 20px",
              maxWidth: "433px",
            }}
          >
            <Box component="p" sx={{ m: 0, fontSize: "40px", lineHeight: "48px", fontWeight: 600 }}>
              Managed databases on Nebius
            </Box>
            <Box component="p" sx={{ m: "24px 0 0", fontSize: "17px", lineHeight: "24px", fontWeight: 600 }}>
              Run PostgreSQL, MySQL, ClickHouse, Apache Kafka and Apache Cassandra with backups, high availability and
              monitoring included.
            </Box>
          </Box>
        </Box>

        <Box
          component="section"
          sx={{
            background: authColors.background,
            display: "grid",
            placeItems: "center",
            padding: { xs: "32px 16px", md: "48px 24px" },
          }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: `${cardWidth}px`,
              backgroundColor: authColors.card,
              borderRadius: "24px",
              padding: { xs: "28px 24px", sm: "36px" },
              color: authColors.textPrimary,

              // Headings follow the Nebius card title: left aligned, 28px, semibold.
              "& h1": {
                textAlign: "left",
                fontSize: "28px !important",
                lineHeight: "36px !important",
                fontWeight: 600,
                color: authColors.textPrimary,
                marginTop: 0,
              },

              // Buttons are 44px pills. Filled buttons take the portal's primary color, the same
              // color the console uses, and outlined buttons have a thin neutral border.
              "& .MuiButton-root:not(.MuiButton-text), & [data-auth-submit]": {
                minHeight: "44px",
                borderRadius: "999px",
                boxShadow: "none",
                fontSize: "15px",
                textTransform: "none",
              },
              "& .MuiButton-outlined": {
                borderColor: authColors.line,
                color: authColors.textPrimary,
                fontWeight: 400,
                backgroundColor: "transparent",
                "&:hover": { borderColor: authColors.inputBorder, backgroundColor: "rgba(27, 45, 79, 0.04)" },
              },
              "& [data-auth-submit]:not(.Mui-disabled)": {
                backgroundColor: primary,
                color: "rgb(255, 255, 255)",
                fontWeight: 500,
                "&:hover": { backgroundColor: theme.palette.primary.dark },
              },

              // Inputs are 44px tall with an 8px radius and take the primary color on focus.
              "& .MuiOutlinedInput-root": {
                borderRadius: "8px",
                fontSize: "15px",
                fontWeight: 400,
                boxShadow: "none",
                color: authColors.textPrimary,
              },
              "& .MuiOutlinedInput-input": { padding: "11px 12px" },
              "& .MuiOutlinedInput-notchedOutline": { borderColor: `${authColors.inputBorder} !important` },
              "& .Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: `${primary} !important` },
              "& .Mui-error .MuiOutlinedInput-notchedOutline": {
                borderColor: `${theme.palette.error.main} !important`,
              },
            }}
          >
            {children}
            <AuthFooter />
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default NebiusAuthLayout;
