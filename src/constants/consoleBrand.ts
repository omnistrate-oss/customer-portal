/**
 * The brand that the console layout and the sign-in pages show on this branch. The values
 * come from the NMC² site (nmc2.com). The logo files live in public/nmc2/.
 */
export const CONSOLE_BRAND = {
  /** Short name, with the superscript two */
  name: "NMC²",
  fullName: "NorthMark Compute & Cloud",
  tagline: "Intelligence, Squared",
  heroLine: "Compute. Talent. Your Edge²",
  parentCompany: "NorthMark Strategies",
  contactEmail: "info@nmc2.ai",
  logos: {
    /** The NMC² mark in white, for the black sidebar */
    markWhite: "/nmc2/nmc2-logo-white.svg",
    /** The NMC² mark in black, for light surfaces */
    markBlack: "/nmc2/nmc2-logo-black.svg",
    /** The mark with "NorthMark Compute & Cloud" in white, for dark panels */
    fullWhite: "/nmc2/nmc2-logo-full-white.svg",
    /** The mark with "NorthMark Compute & Cloud" in black, for light surfaces */
    fullBlack: "/nmc2/nmc2-logo-full-black.svg",
    favicon: "/nmc2/favicon-192.png",
  },
} as const;
