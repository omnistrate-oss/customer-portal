/**
 * Reads the console layout that the deployment selects with PORTAL_CONSOLE_LAYOUT.
 * The value is read at request time on the server, so one image can serve both layouts.
 * "nmc2" switches the signed-in pages to the console shell with the NMC² brand. "nebius",
 * the value of the Nebius variant of this branch, is accepted as an alias so that an existing
 * deployment keeps the console shell. Any other value, or no value, keeps the default portal layout.
 */
export type ConsoleLayout = "default" | "console";

const CONSOLE_LAYOUT_VALUES = ["nmc2", "nebius"];

export const getConsoleLayout = (): ConsoleLayout => {
  const value = process.env.PORTAL_CONSOLE_LAYOUT?.trim().toLowerCase() || "";
  return CONSOLE_LAYOUT_VALUES.includes(value) ? "console" : "default";
};

export const isConsoleLayout = (): boolean => getConsoleLayout() === "console";
