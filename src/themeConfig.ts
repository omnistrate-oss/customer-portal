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

// Tokens for the console layout that PORTAL_CONSOLE_LAYOUT=nebius enables.
export const consoleColors = {
  sidebarBg: "var(--console-sidebar-bg)",
  sidebarItemHover: "var(--console-sidebar-item-hover)",
  sidebarItemActive: "var(--console-sidebar-item-active)",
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
  // World map on the console overview: land, the Nebius lime for regions with clusters and its
  // dark edge, which gives the lime marks contrast on light land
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
