// Local mock of the backend API for developing the console layout (PORTAL_CONSOLE_LAYOUT=nebius)
// without a live backend. It keeps instances in memory, so creating, modifying and deleting
// instances from the portal works until the process restarts. It also runs an SMTP sink so
// that the startup check in server.js passes.
//
// Usage, from the repository root:
//   1. node scripts/nebius-console-mock/server.mjs
//   2. In a second shell, export the variables below (server.js reads the backend URL before
//      Next.js loads .env.local, so they must be in the environment) and run `yarn dev:test`:
//        PROVIDER_EMAIL=provider@example.com PROVIDER_PASSWORD=mock
//        NEXT_PUBLIC_BACKEND_BASE_DOMAIN=http://127.0.0.1:4555 ENVIRONMENT_TYPE=DEV
//        YOUR_SAAS_DOMAIN_URL=http://localhost:3000 MAIL_SMTP_HOST=127.0.0.1 MAIL_SMTP_PORT=4556
//        MAIL_USER_EMAIL=mock@example.com MAIL_USER_PASSWORD=mock PORTAL_CONSOLE_LAYOUT=nebius
//   3. Sign in at http://localhost:3000/signin with any email and password.
//
// MOCK_PORT and MOCK_SMTP_PORT change the listening ports.
import http from "node:http";
import net from "node:net";

import {
  billingDetails,
  billingStatus,
  buildAuditEvents,
  buildCurrentUsage,
  buildInstance,
  buildSnapshots,
  buildUsagePerDay,
  customerUser,
  initialInstances,
  invoices,
  paymentMethods,
  providerUser,
  resourceSchema,
  serviceOfferings,
  subscriptions,
  subscriptionUsers,
} from "./fixtures.mjs";

const PORT = Number(process.env.MOCK_PORT || 4555);
const PREFIX = "/2022-09-01-00";

let instances = initialInstances();

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

// The portal only decodes the token to read its expiry, so an unsigned token is enough locally.
const makeToken = (subject) =>
  `${base64url({ alg: "none", typ: "JWT" })}.${base64url({
    sub: subject,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
  })}.mock`;

const tokenSubject = (req) => {
  const header = req.headers.authorization || "";
  const token = header.replace(/^Bearer\s+/i, "");
  try {
    return JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString()).sub;
  } catch {
    return undefined;
  }
};

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });

const randomId = () => Math.random().toString(36).slice(2, 11);

const INSTANCE_PATH = new RegExp(`^${PREFIX}/resource-instance(?:/[^/]+){7}(?:/([^/]+))?$`);

const routes = [
  ["POST", `${PREFIX}/signin`, () => ({ jwtToken: makeToken("provider") })],
  ["POST", `${PREFIX}/customer-user-signin`, () => ({ jwtToken: makeToken("customer"), refreshToken: "mock" })],
  ["POST", `${PREFIX}/refresh-token`, () => ({ jwtToken: makeToken("customer"), refreshToken: "mock" })],
  ["POST", `${PREFIX}/logout`, () => ({})],
  ["GET", `${PREFIX}/user`, (req) => (tokenSubject(req) === "provider" ? providerUser : customerUser)],
  [
    "GET",
    `${PREFIX}/auth/session`,
    () => ({ organizationID: providerUser.orgId, serviceProviderID: providerUser.orgId }),
  ],
  ["GET", `${PREFIX}/service-offering`, () => serviceOfferings],
  ["GET", `${PREFIX}/subscription`, () => subscriptions],
  ["GET", `${PREFIX}/subscription/request`, () => ({ subscriptionRequests: [] })],
  ["GET", `${PREFIX}/resource-instance`, () => ({ resourceInstances: instances })],
  ["GET", `${PREFIX}/resource-instance/billing-status`, () => billingStatus],
  ["GET", `${PREFIX}/resource-instance/billing-details`, () => billingDetails],
  ["GET", `${PREFIX}/resource-instance/usage`, () => buildCurrentUsage()],
  ["GET", `${PREFIX}/resource-instance/usage-per-day`, () => buildUsagePerDay(30)],
  ["GET", `${PREFIX}/resource-instance/invoice`, () => invoices],
  ["GET", `${PREFIX}/resource-instance/billing/stripe/payment-methods`, () => paymentMethods],
  ["GET", `${PREFIX}/resource-instance/billing/stripe/config`, () => ({ publishableKey: "" })],
  ["GET", `${PREFIX}/resource-instance/subscription-users`, () => subscriptionUsers],
  [
    "GET",
    `${PREFIX}/resource-instance/audit-events`,
    (req) => {
      const url = new URL(req.url, "http://mock");
      const pageSize = Number(url.searchParams.get("pageSize") || 10);
      const events = buildAuditEvents(instances).slice(0, pageSize);
      return { events, ids: events.map((event) => event.id) };
    },
  ],
];

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;
  const method = req.method;

  const route = routes.find(([m, p]) => m === method && p === path);
  if (route) {
    const body = await readBody(req);
    return send(res, 200, route[2](req, body));
  }

  if (method === "GET" && new RegExp(`^${PREFIX}/service-offering/[^/]+/resource/[^/]+/instance/[^/]+$`).test(path)) {
    return send(res, 200, resourceSchema);
  }

  const snapshotMatch = path.match(new RegExp(`^${PREFIX}/resource-instance(?:/[^/]+){7}/([^/]+)/snapshot$`));
  if (snapshotMatch && method === "GET") {
    const instance = instances.find((i) => i.id === snapshotMatch[1]);
    return send(res, 200, { snapshots: instance ? buildSnapshots(instance) : [] });
  }

  const instanceMatch = path.match(INSTANCE_PATH);
  if (instanceMatch) {
    const id = instanceMatch[1];
    if (method === "POST" && !id) {
      const body = await readBody(req);
      const newId = `instance-${randomId()}`;
      instances = [
        buildInstance({
          id: newId,
          region: body.region || "us-north1",
          status: "DEPLOYING",
          createdAt: new Date().toISOString(),
          params: body.requestParams || {},
          customTags: body.customTags,
        }),
        ...instances,
      ];
      return send(res, 200, { id: newId });
    }
    const instance = instances.find((i) => i.id === id);
    if (!instance) return send(res, 404, { message: "Instance not found" });
    if (method === "GET") return send(res, 200, instance);
    if (method === "DELETE") {
      instance.status = "DELETING";
      setTimeout(() => {
        instances = instances.filter((i) => i.id !== id);
      }, 15000);
      return send(res, 200, {});
    }
    if (method === "PATCH") {
      const body = await readBody(req);
      Object.assign(instance.result_params, body.requestParams || {});
      instance.status = "UPDATING";
      instance.last_modified_at = new Date().toISOString();
      setTimeout(() => {
        const updated = buildInstance({
          id: instance.id,
          region: instance.region,
          status: "RUNNING",
          createdAt: instance.created_at,
          params: instance.result_params,
          customTags: instance.customTags,
          backups: !!instance.backupStatus,
        });
        instances = instances.map((i) => (i.id === id ? updated : i));
      }, 15000);
      return send(res, 200, {});
    }
  }

  // Every other endpoint answers with an empty object so that unrelated pages still render.
  console.warn(`[mock] unhandled ${method} ${path}`);
  return send(res, 200, {});
});

// Promote DEPLOYING instances to RUNNING after a short delay to imitate provisioning.
setInterval(() => {
  const now = Date.now();
  instances = instances.map((i) =>
    i.status === "DEPLOYING" && now - new Date(i.created_at).getTime() > 60000 && i.id !== "instance-k7d2pq9xm"
      ? buildInstance({
          id: i.id,
          region: i.region,
          status: "RUNNING",
          createdAt: i.created_at,
          params: i.result_params,
          customTags: i.customTags,
        })
      : i
  );
}, 5000);

server.listen(PORT, "127.0.0.1", () => {
  console.warn(`[mock] backend listening on http://127.0.0.1:${PORT}`);
});

// server.js verifies the SMTP credentials at startup. This listener accepts any
// login and discards every message, so the verification passes without a mail account.
const SMTP_PORT = Number(process.env.MOCK_SMTP_PORT || 4556);
net
  .createServer((socket) => {
    socket.write("220 mock-smtp ready\r\n");
    let inData = false;
    socket.on("data", (chunk) => {
      for (const line of chunk.toString().split("\r\n").filter(Boolean)) {
        if (inData) {
          if (line === ".") {
            inData = false;
            socket.write("250 OK\r\n");
          }
          continue;
        }
        const command = line.slice(0, 4).toUpperCase();
        if (command === "EHLO" || command === "HELO") socket.write("250-mock-smtp\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (command === "AUTH") socket.write("235 Authentication successful\r\n");
        else if (command === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (command === "QUIT") socket.end("221 Bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
    socket.on("error", () => {});
  })
  .listen(SMTP_PORT, "127.0.0.1", () => {
    console.warn(`[mock] SMTP sink listening on 127.0.0.1:${SMTP_PORT}`);
  });
