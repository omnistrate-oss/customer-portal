/**
 * The service name patterns of the NMC² console services, by console slug. The console registry
 * matches offerings with them, and the server hides every other service from the portal while
 * the console layout is active (src/server/utils/consoleServiceFilter.ts). This module holds data
 * only, so that server code can import it without the registry's React components.
 */
// The patterns match the exact service names. A looser pattern let other services through in the
// Demo Org, which also has services named "SLURM" and "Slurm Cluster".
export const CONSOLE_SERVICE_NAME_PATTERNS = {
  "object-storage": /^rustfs$/i,
  batch: /^armada$/i,
  slurm: /^soperator$/i,
} as const satisfies Record<string, RegExp>;

/** Whether a service name belongs to one of the console services */
export const isConsoleServiceName = (name: unknown): boolean =>
  typeof name === "string" && Object.values(CONSOLE_SERVICE_NAME_PATTERNS).some((pattern) => pattern.test(name));
