// Returns the address that the browser's requests leave from, as the internet sees it. The
// request goes to a public lookup service and carries no cookies or credentials.
const PUBLIC_ADDRESS_URL = "https://api.ipify.org?format=json";

const IPV4_PATTERN = /^(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])(\.(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])){3}$/;

/**
 * The viewer's public IPv4 address, which the console suggests as an allowed source range. It
 * resolves to "" when the lookup fails or returns no IPv4 address, so callers simply offer no
 * suggestion.
 */
export async function getPublicIpv4Address(): Promise<string> {
  try {
    const response = await fetch(PUBLIC_ADDRESS_URL, { credentials: "omit", cache: "no-store" });
    if (!response.ok) return "";
    const body = (await response.json()) as { ip?: unknown };
    return typeof body.ip === "string" && IPV4_PATTERN.test(body.ip) ? body.ip : "";
  } catch {
    return "";
  }
}
