// Checks that no snapshot secret reaches the browser through the portal. It signs in to the
// local portal as the mock customer and calls the /api/action proxy and /api/console-snapshots
// directly, then fails if any response contains the mock's "DO-NOT-SHOW" secret values.
//
// Usage, with the mock and the portal running (see server.mjs):
//   node scripts/nebius-console-mock/check-snapshot-redaction.mjs [http://localhost:3000]
const BASE = process.argv[2] || "http://localhost:3000";
const PREFIX = "/2022-09-01-00";
const KEYS = "/org-t4jxdhqmcq/postgres/v1/dev/hosted/postgres-karpenter/postgres";
const INSTANCE_ID = "instance-2gn6cbyor";
const SUBSCRIPTION_ID = "sub-nebiusMock1";

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = `${base64url({ alg: "none", typ: "JWT" })}.${base64url({
  sub: "customer",
  exp: Math.floor(Date.now() / 1000) + 3600,
})}.mock`;
const headers = {
  Cookie: `omnistrate_token=${token}; omnistrate_logged_in=true`,
  "Content-Type": "application/json",
};

const proxy = (endpoint, queryParams = {}) =>
  fetch(`${BASE}/api/action?endpoint=${encodeURIComponent(endpoint)}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ endpoint, method: "GET", queryParams }),
  });

const list = await (await proxy(`${PREFIX}/resource-instance/snapshot`, { environmentType: "DEV" })).text();
const snapshotId = JSON.parse(list).snapshots?.[0]?.snapshotId;

const checks = [
  ["proxy: list all snapshots", list],
  [
    "proxy: describe snapshot",
    await (
      await proxy(`${PREFIX}/resource-instance/snapshot/${snapshotId}`, { subscriptionId: SUBSCRIPTION_ID })
    ).text(),
  ],
  [
    "proxy: list instance snapshots",
    await (
      await proxy(`${PREFIX}/resource-instance${KEYS}/${INSTANCE_ID}/snapshot`, { subscriptionId: SUBSCRIPTION_ID })
    ).text(),
  ],
  [
    "route: /api/console-snapshots",
    await (await fetch(`${BASE}/api/console-snapshots?instanceId=${INSTANCE_ID}`, { headers })).text(),
  ],
];

let failed = false;
for (const [name, body] of checks) {
  const hasRecords = /snapshotId/.test(body);
  const leaks = body.includes("DO-NOT-SHOW");
  if (leaks || !hasRecords) failed = true;
  console.warn(`${leaks ? "LEAK" : hasRecords ? "ok  " : "EMPTY"} ${name}`);
}
if (!snapshotId) failed = true;
process.exit(failed ? 1 : 0);
