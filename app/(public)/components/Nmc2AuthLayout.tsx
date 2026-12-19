"use client";

import { ReactNode, useMemo } from "react";
import Link from "next/link";
import { Box, styled } from "@mui/material";
import { createTheme, ThemeProvider, useTheme } from "@mui/material/styles";

import { CONSOLE_BRAND } from "src/constants/consoleBrand";
import { useCookieConsentContext } from "src/context/cookieConsentContext";
import { useProviderOrgDetails } from "src/providers/ProviderOrgDetailsProvider";
import { nmc2BrandColors, nmc2FontFamily, nmc2Typography } from "src/themeConfig";
import { getPolicyLink } from "src/utils/getPolicyLink";
import { getPrivacyPolicyRoute, getTermsOfUseRoute } from "src/utils/routes";

// Colors of the NMC² sign-in pages: a black brand panel, and a white form card on a light grey
// field. Filled buttons use the deep blue, which keeps white text at AA contrast; focus and links
// use the electric blue.
export const authColors = {
  panel: nmc2BrandColors.black,
  panelText: nmc2BrandColors.white,
  panelMuted: nmc2BrandColors.neutral300,
  field: nmc2BrandColors.neutral50,
  card: nmc2BrandColors.white,
  textPrimary: nmc2BrandColors.black,
  textSecondary: nmc2BrandColors.neutral700,
  line: nmc2BrandColors.neutral200,
  inputBorder: nmc2BrandColors.neutral700,
  accent: nmc2BrandColors.electricBlue,
  accentGlow: nmc2BrandColors.electricBlueGlow,
  button: nmc2BrandColors.deepBlue,
  buttonHover: nmc2BrandColors.black,
  gold: nmc2BrandColors.gold,
};

const BrandLogo = styled("img")({ display: "block", height: "auto" });

const AuthFooter = () => {
  const { setIsConsentModalOpen } = useCookieConsentContext();
  const { orgTermsOfUse, orgPrivacyPolicy } = useProviderOrgDetails();
  const linkStyle = { color: authColors.button, textDecoration: "none" };

  return (
    <Box
      sx={{ mt: "24px", fontSize: "13px", lineHeight: "20px", color: authColors.textSecondary, textAlign: "center" }}
    >
      {CONSOLE_BRAND.name}{" "}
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

type Nmc2AuthLayoutProps = {
  children: ReactNode;
  // The password pages use a slightly wider card for their longer instructions.
  cardWidth?: number;
  // A banner above the page, such as the notice on non-production portals.
  topBanner?: ReactNode;
  topBannerHeight?: number;
};

/**
 * The frame of the sign-in, sign-up and password pages in the NMC² design language: a black
 * brand panel with the white logo and the brand line on the left, and the form in a square white
 * card on the right. Everything uses Roboto and square corners.
 */
const Nmc2AuthLayout = ({ children, cardWidth = 420, topBanner, topBannerHeight = 0 }: Nmc2AuthLayoutProps) => {
  const baseTheme = useTheme();
  // The sign-in pages carry the NMC² blue and Roboto, whatever brand color the provider set
  const theme = useMemo(
    () =>
      createTheme(baseTheme, {
        palette: { primary: { main: authColors.button, contrastText: nmc2BrandColors.white } },
        typography: nmc2Typography,
        shape: { borderRadius: 0 },
      }),
    [baseTheme]
  );

  return (
    <ThemeProvider theme={theme}>
      <Box height="100%" sx={{ fontFamily: nmc2FontFamily }}>
        {topBanner}
        <Box
          display="grid"
          gridTemplateColumns={{ xs: "1fr", md: "minmax(360px, 5fr) 7fr" }}
          gridTemplateRows={{ xs: "auto 1fr", md: "1fr" }}
          minHeight={topBannerHeight ? `calc(100% - ${topBannerHeight}px)` : "100%"}
        >
          <Box
            component="aside"
            sx={{
              backgroundColor: authColors.panel,
              color: authColors.panelText,
              display: "flex",
              flexDirection: "column",
              padding: { xs: "16px 20px", md: "40px 48px" },
            }}
          >
            <Box sx={{ display: { xs: "block", md: "none" } }}>
              <BrandLogo src={CONSOLE_BRAND.logos.markWhite} alt={CONSOLE_BRAND.name} sx={{ width: "72px" }} />
            </Box>
            <Box
              sx={{
                display: { xs: "none", md: "flex" },
                flexDirection: "column",
                justifyContent: "center",
                flexGrow: 1,
                maxWidth: "440px",
              }}
            >
              <BrandLogo
                src={CONSOLE_BRAND.logos.fullWhite}
                alt={`${CONSOLE_BRAND.name}, ${CONSOLE_BRAND.fullName}`}
                sx={{ width: "220px", mb: "48px" }}
              />
              <Box component="p" sx={{ m: 0, fontSize: "44px", lineHeight: "52px", fontWeight: 700 }}>
                {CONSOLE_BRAND.tagline}
              </Box>
              <Box sx={{ width: "48px", height: "2px", backgroundColor: authColors.gold, mt: "24px" }} />
              <Box component="p" sx={{ m: "24px 0 0", fontSize: "20px", lineHeight: "26px", fontWeight: 400 }}>
                {CONSOLE_BRAND.heroLine}
              </Box>
            </Box>
            <Box
              component="p"
              sx={{
                display: { xs: "none", md: "block" },
                m: 0,
                fontSize: "13px",
                lineHeight: "20px",
                color: authColors.panelMuted,
              }}
            >
              {CONSOLE_BRAND.name} is part of {CONSOLE_BRAND.parentCompany}. Contact{" "}
              <Box
                component="a"
                href={`mailto:${CONSOLE_BRAND.contactEmail}`}
                sx={{ color: authColors.accent, textDecoration: "none" }}
              >
                {CONSOLE_BRAND.contactEmail}
              </Box>
              .
            </Box>
          </Box>

          <Box
            component="section"
            sx={{
              backgroundColor: authColors.field,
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
                border: `1px solid ${authColors.line}`,
                borderRadius: 0,
                padding: { xs: "28px 24px", sm: "40px" },
                color: authColors.textPrimary,

                // Headings are short and confident: left aligned, 28px, bold.
                "& h1": {
                  textAlign: "left",
                  fontSize: "28px !important",
                  lineHeight: "36px !important",
                  fontWeight: 700,
                  color: authColors.textPrimary,
                  marginTop: 0,
                },

                // Buttons are 44px tall with square corners. Filled buttons take the deep blue
                // and turn black on hover; outlined buttons have a 1px dark border.
                "& .MuiButton-root:not(.MuiButton-text), & [data-auth-submit]": {
                  minHeight: "44px",
                  borderRadius: "0 !important",
                  boxShadow: "none",
                  fontSize: "15px",
                  textTransform: "none",
                },
                "& .MuiButton-outlined": {
                  borderColor: authColors.inputBorder,
                  color: authColors.textPrimary,
                  fontWeight: 400,
                  backgroundColor: "transparent",
                  "&:hover": { borderColor: authColors.textPrimary, backgroundColor: authColors.field },
                },
                "& [data-auth-submit]:not(.Mui-disabled)": {
                  backgroundColor: authColors.button,
                  color: nmc2BrandColors.white,
                  fontWeight: 500,
                  "&:hover": { backgroundColor: authColors.buttonHover },
                },
                "& .MuiButton-root:focus-visible, & a:focus-visible": {
                  outline: `2px solid ${authColors.accent}`,
                  outlineOffset: "1px",
                  boxShadow: `0 0 0 4px ${authColors.accentGlow}`,
                },

                // Checkboxes are square boxes that fill with the deep blue and a white tick when checked.
                // The shared Checkbox draws its checked state as an image, which is replaced here.
                "& .MuiCheckbox-root > span": {
                  borderRadius: 0,
                  borderColor: authColors.inputBorder,
                },
                "& .MuiCheckbox-root.Mui-checked > span": {
                  position: "relative",
                  backgroundImage: "none",
                  backgroundColor: authColors.button,
                  "&::after": {
                    content: '""',
                    position: "absolute",
                    left: "7px",
                    top: "3px",
                    width: "6px",
                    height: "11px",
                    border: `solid ${nmc2BrandColors.white}`,
                    borderWidth: "0 2px 2px 0",
                    transform: "rotate(45deg)",
                  },
                },

                // Inputs are 44px tall and square, with a 1px border that takes the electric blue
                // and its glow on focus.
                "& .MuiOutlinedInput-root": {
                  borderRadius: 0,
                  fontSize: "15px",
                  fontWeight: 400,
                  boxShadow: "none",
                  color: authColors.textPrimary,
                },
                "& .MuiOutlinedInput-input": { padding: "11px 12px" },
                "& .MuiOutlinedInput-notchedOutline": {
                  borderColor: `${authColors.inputBorder} !important`,
                  borderRadius: 0,
                },
                "& .Mui-focused .MuiOutlinedInput-notchedOutline": {
                  borderColor: `${authColors.accent} !important`,
                  boxShadow: `0 0 0 3px ${authColors.accentGlow}`,
                },
                "& .Mui-error .MuiOutlinedInput-notchedOutline": {
                  borderColor: `${baseTheme.palette.error.main} !important`,
                },
              }}
            >
              {children}
              <AuthFooter />
            </Box>
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
};

export default Nmc2AuthLayout;
