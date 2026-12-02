/**
 * Instance records from the backend echo the create parameters back in `result_params` and
 * `launch_input_params`, including database passwords such as `postgresqlPassword`. The
 * /api/action proxy runs every instance response through this sanitizer so that no browser
 * receives them. The console never reads those values.
 *
 * The monitoring credentials under `productTierFeatures.METRICS` stay in the default layout,
 * whose Monitoring tab shows them to the customer to sign in to Grafana. The console layout
 * draws its own charts through /api/console-metrics (omnistrate/nebius-poc#72), so with
 * `stripMetricsCredentials` the METRICS feature keeps only `enabled`, and the Grafana endpoint,
 * the dashboard links and both logins stay on the server.
 */

const PARAMETER_MAPS = ["result_params", "launch_input_params"];

const CREDENTIAL_KEY_PATTERN =
  /pass(word|wd)?$|password|secret|access[-_]?key|private[-_]?key|token|credential|api[-_]?key/i;

// GET /resource-instance and the per-instance describe, create and modify paths
const INSTANCE_PATH_PATTERN = /^\/2022-09-01-00\/resource-instance((\/[^/]+){7,8})?$/;

/** Whether a proxied endpoint path returns instance records */
export const isInstanceEndpoint = (path: string): boolean => INSTANCE_PATH_PATTERN.test(path.split("?")[0]);

const stripParameterMap = (value: unknown): unknown => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([key]) => !CREDENTIAL_KEY_PATTERN.test(key))
  );
};

const stripMetricsFeature = (value: unknown): unknown => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const metrics = (value as Record<string, unknown>).METRICS;
  if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) return value;
  return { ...(value as Record<string, unknown>), METRICS: { enabled: (metrics as { enabled?: unknown }).enabled } };
};

const sanitizeValue = (value: unknown, stripMetricsCredentials: boolean): unknown => {
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, stripMetricsCredentials));
  if (!value || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  Object.entries(value as Record<string, unknown>).forEach(([key, entry]) => {
    if (PARAMETER_MAPS.includes(key)) result[key] = stripParameterMap(entry);
    else if (stripMetricsCredentials && key === "productTierFeatures") result[key] = stripMetricsFeature(entry);
    else result[key] = sanitizeValue(entry, stripMetricsCredentials);
  });
  return result;
};

/**
 * Returns a copy of an instance response without credential parameters, and with
 * `stripMetricsCredentials` also without the METRICS feature's Grafana endpoint and logins
 */
export const sanitizeInstancePayload = <T>(payload: T, options: { stripMetricsCredentials?: boolean } = {}): T =>
  sanitizeValue(payload, !!options.stripMetricsCredentials) as T;
