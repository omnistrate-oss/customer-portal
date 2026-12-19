export const themeConfig = {
  colors: {
    white: "var(--white)",

    purple50: "var(--purple-50)",
    purple200: "var(--purple-200)",
    purple500: "var(--purple-500)",
    purple600: "var(--purple-600)",
    purple700: "var(--purple-700)",
    purple800: "var(--purple-800)",
    purple900: "var(--purple-900)",

    success50: "var(--success-50)",
    success200: "var(--success-200)",
    success500: "var(--success-500)",
    success600: "var(--success-600)",
    success700: "var(--success-700)",

    green50: "var(--green-50)",
    green300: "var(--green-300)",
    green600: "var(--green-600)",
    green700: "var(--green-700)",

    error50: "var(--error-50)",
    error200: "var(--error-200)",
    error300: "var(--error-300)",
    error700: "var(--error-700)",

    warning50: "var(--warning-50)",
    warning200: "var(--warning-200)",
    warning700: "var(--warning-700)",

    gray25: "var(--gray-25)",
    gray50: "var(--gray-50)",
    gray100: "var(--gray-100)",
    gray200: "var(--gray-200)",
    gray300: "var(--gray-300)",
    gray400: "var(--gray-400)",
    gray500: "var(--gray-500)",
    gray600: "var(--gray-600)",
    gray700: "var(--gray-700)",
    gray800: "var(--gray-800)",
    gray900: "var(--gray-900)",

    neutral50: "var(--neutral-50)",

    lightBlue50: "var(--light-blue-50)",
    lightBlue700: "var(--light-blue-700)",

    blue600: "var(--blue-600)",
    blue700: "var(--blue-700)",

    pink600: "var(--pink-600)",
    pink700: "var(--pink-700)",
  },
};

/**
 * NMC² brand colors as concrete values, for code that needs a color MUI can derive shades from,
 * such as the console's MUI theme and the sign-in pages. Everything else uses the CSS variables
 * through consoleColors, so that the light and dark themes switch in one place.
 */
export const nmc2BrandColors = {
  black: "#000000",
  logoBlack: "#010101",
  white: "#ffffff",
  /** Primary accent: active states, focus rings, links on dark surfaces */
  electricBlue: "#2b9cfc",
  electricBlueGlow: "rgba(43, 156, 252, 0.3)",
  /** Secondary: filled controls on light surfaces, where white text needs AA contrast */
  deepBlue: "#0066cc",
  /** Sparing tertiary accent */
  gold: "#ddb67c",
  neutral950: "#0a0a0a",
  neutral800: "#313131",
  neutral700: "#444444",
  neutral300: "#cccccc",
  neutral200: "#dddddd",
  neutral100: "#eeeeee",
  neutral50: "#f0f0f0",
};

/** Font stack of the NMC² brand. Roboto is loaded from Google Fonts in app/layout.tsx. */
export const nmc2FontFamily = "Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";

const TYPOGRAPHY_VARIANTS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "subtitle1",
  "subtitle2",
  "body1",
  "body2",
  "button",
  "caption",
  "overline",
] as const;

/**
 * MUI typography options that set Roboto. A theme derived from the portal theme keeps the
 * font of each variant, so every variant is set as well as the base font family.
 */
export const nmc2Typography = {
  fontFamily: nmc2FontFamily,
  ...Object.fromEntries(TYPOGRAPHY_VARIANTS.map((variant) => [variant, { fontFamily: nmc2FontFamily }])),
};

/** Corner radius of the console layout. The NMC² brand uses square corners everywhere. */
export const consoleShape = {
  radius: "var(--console-radius)",
};

// Tokens for the console layout that PORTAL_CONSOLE_LAYOUT=nmc2 enables.
export const consoleColors = {
  accent: "var(--console-accent)",
  accentGlow: "var(--console-accent-glow)",
  accentDeep: "var(--console-accent-deep)",
  gold: "var(--console-gold)",
  sidebarBg: "var(--console-sidebar-bg)",
  sidebarItemHover: "var(--console-sidebar-item-hover)",
  sidebarItemActive: "var(--console-sidebar-item-active)",
  sidebarActiveText: "var(--console-sidebar-active-text)",
  sidebarText: "var(--console-sidebar-text)",
  sidebarMuted: "var(--console-sidebar-muted)",
  surface: "var(--console-surface)",
  surfaceMuted: "var(--console-surface-muted)",
  surfaceRaised: "var(--console-surface-raised)",
  overlayShadow: "var(--console-overlay-shadow)",
  link: "var(--console-link)",
  textPrimary: "var(--console-text-primary)",
  textSecondary: "var(--console-text-secondary)",
  textHint: "var(--console-text-hint)",
  line: "var(--console-line)",
  inputBorder: "var(--console-input-border)",
  inputDisabled: "var(--console-input-disabled)",
  positiveBg: "var(--console-positive-bg)",
  positiveText: "var(--console-positive-text)",
  warningBg: "var(--console-warning-bg)",
  warningText: "var(--console-warning-text)",
  dangerBg: "var(--console-danger-bg)",
  dangerText: "var(--console-danger-text)",
  dangerSolid: "var(--console-danger-solid)",
  infoBg: "var(--console-info-bg)",
  infoText: "var(--console-info-text)",
  neutralBg: "var(--console-neutral-bg)",
  neutralText: "var(--console-neutral-text)",
  // World map on the console overview: land, the electric blue for regions with clusters and
  // its deep blue edge, which gives the marks contrast on light land
  mapOcean: "var(--console-map-ocean)",
  mapLand: "var(--console-map-land)",
  mapBorder: "var(--console-map-border)",
  mapIdle: "var(--console-map-idle)",
  mapActive: "var(--console-map-active)",
  mapActiveEdge: "var(--console-map-active-edge)",
  mapTrack: "var(--console-map-track)",
  mapWarning: "var(--console-chart-warning)",
  mapCritical: "var(--console-chart-critical)",
};

export const colors = themeConfig.colors;
