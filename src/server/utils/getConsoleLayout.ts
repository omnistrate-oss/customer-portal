/**
 * Reads the console layout that the deployment selects with PORTAL_CONSOLE_LAYOUT.
 * The value is read at request time on the server, so one image can serve both layouts.
 * "nebius" switches the signed-in pages to the Nebius-style console shell; any other
 * value, or no value, keeps the default portal layout.
 */
export type ConsoleLayout = "default" | "nebius";

export const getConsoleLayout = (): ConsoleLayout => {
  return process.env.PORTAL_CONSOLE_LAYOUT?.trim().toLowerCase() === "nebius" ? "nebius" : "default";
};
