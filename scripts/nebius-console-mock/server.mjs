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
import { buildMysqlInstance, MYSQL_RESOURCE_ID, mysqlResourceSchema } from "./mysqlFixtures.mjs";

const PORT = Number(process.env.MOCK_PORT || 4555);
const PREFIX = "/2022-09-01-00";

let instances = initialInstances();

// Rebuilds an instance with the builder of its service, keeping its tags and backup policy
const rebuild = (instance, overrides) =>
  instance.resourceID === MYSQL_RESOURCE_ID
    ? buildMysqlInstance({
        id: instance.id,
        region: instance.region,
        createdAt: instance.created_at,
        params: instance.result_params,
        customTags: instance.customTags,
        status: instance.status,
        ...overrides,
      })
    : buildInstance({
        id: instance.id,
        region: instance.region,
        createdAt: instance.created_at,
        params: instance.result_params,
        customTags: instance.customTags,
        backups: !!instance.backupStatus,
        status: instance.status,
        ...overrides,
      });

const randomId = () => Math.random().toString(36).slice(2, 11);

// Custom workflow runs and the vector columns they report, per instance. Runs are attached to
// the instance in describe and list responses as `workflowExecutions`, which is the provisional
// shape the console reads until the live workflow contract is confirmed.
const workflowRuns = new Map();
const vectorColumns = new Map([
  [
    "instance-2gn6cbyor",
    [
      {
        schema: "public",
        table: "documents",
        column: "embedding",
        dimensions: 1536,
        indexes: [{ indexName: "documents_embedding_hnsw_idx", indexMethod: "hnsw", indexSize: "48 MB" }],
      },
      { schema: "public", table: "products", column: "image_embedding", dimensions: 512, indexes: [] },
    ],
  ],
]);

const decorate = (instance) => ({ ...instance, workflowExecutions: workflowRuns.get(instance.id) || [] });

const vectorRows = (instanceId) =>
  (vectorColumns.get(instanceId) || []).flatMap((column) =>
    column.indexes.length
      ? column.indexes.map((index) => ({
          schema: column.schema,
          table: column.table,
          column: column.column,
          dimensions: column.dimensions,
          ...index,
        }))
      : [
          {
            schema: column.schema,
            table: column.table,
            column: column.column,
            dimensions: column.dimensions,
            indexName: null,
            indexMethod: null,
            indexSize: null,
          },
        ]
  );

const runWorkflow = (instance, workflow, requestParams) => {
  const run = {
    workflowExecutionId: `wfe-${randomId()}`,
    workflowId: workflow.id,
    verb: workflow.verb,
    status: "PENDING",
    requestParams,
    startedAt: new Date().toISOString(),
  };
  workflowRuns.set(instance.id, [run, ...(workflowRuns.get(instance.id) || [])]);
  const durationMs = workflow.verb === "LISTVECTORINDEXES" ? 20000 : 30000 + Math.floor(Math.random() * 15000);
  setTimeout(() => {
    run.status = "RUNNING";
  }, 3000);
  setTimeout(() => {
    run.finishedAt = new Date().toISOString();
    if (workflow.verb === "LISTVECTORINDEXES") {
      run.status = "SUCCEEDED";
      run.output = { rows: vectorRows(instance.id) };
      return;
    }
    const columns = vectorColumns.get(instance.id) || [];
    const target = columns.find(
      (column) => column.table === requestParams.table && column.column === requestParams.column
    );
    if (!target) {
      run.status = "FAILED";
      run.output = {
        error: `column "${requestParams.column}" of relation "${requestParams.table}" is not a vector column`,
      };
      return;
    }
    const method = requestParams.method === "ivfflat" ? "ivfflat" : "hnsw";
    const indexName = `${target.table}_${target.column}_${method}_${requestParams.distance || "l2"}_idx`;
    const buildSeconds = Math.round((durationMs / 1000 - 4) * 10) / 10;
    target.indexes.push({ indexName, indexMethod: method, indexSize: method === "hnsw" ? "21 MB" : "9 MB" });
    run.status = "SUCCEEDED";
    run.output = { indexName, buildTime: `${buildSeconds} s` };
  }, durationMs);
  return run;
};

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
  ["GET", `${PREFIX}/resource-instance`, () => ({ resourceInstances: instances.map(decorate) })],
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
    return send(res, 200, path.includes(`/resource/${MYSQL_RESOURCE_ID}/`) ? mysqlResourceSchema : resourceSchema);
  }

  const snapshotMatch = path.match(new RegExp(`^${PREFIX}/resource-instance(?:/[^/]+){7}/([^/]+)/snapshot$`));
  if (snapshotMatch && method === "GET") {
    const instance = instances.find((i) => i.id === snapshotMatch[1]);
    return send(res, 200, { snapshots: instance ? buildSnapshots(instance) : [] });
  }

  const workflowMatch = path.match(
    new RegExp(`^${PREFIX}/resource-instance(?:/[^/]+){7}/([^/]+)/custom-workflow/([^/]+)/execute$`)
  );
  if (workflowMatch && method === "POST") {
    const instance = instances.find((i) => i.id === workflowMatch[1]);
    const workflow = instance?.supportedOperations?.find((operation) => operation.id === workflowMatch[2]);
    if (!instance || !workflow) return send(res, 404, { message: "Workflow not found" });
    const body = await readBody(req);
    const run = runWorkflow(instance, workflow, body.requestParams || {});
    return send(res, 200, {
      workflowExecutionId: run.workflowExecutionId,
      workflowId: workflow.id,
      status: run.status,
    });
  }

  // Stop and start: STOPPING or STARTING for 15 seconds, then STOPPED or RUNNING
  const lifecycleMatch = path.match(new RegExp(`^${PREFIX}/resource-instance(?:/[^/]+){7}/([^/]+)/(stop|start)$`));
  if (lifecycleMatch && method === "POST") {
    const instance = instances.find((i) => i.id === lifecycleMatch[1]);
    if (!instance) return send(res, 404, { message: "Instance not found" });
    const stopping = lifecycleMatch[2] === "stop";
    instance.status = stopping ? "STOPPING" : "STARTING";
    setTimeout(() => {
      const updated = rebuild(instance, { status: stopping ? "STOPPED" : "RUNNING" });
      instances = instances.map((i) => (i.id === instance.id ? updated : i));
    }, 15000);
    return send(res, 200, {});
  }

  const instanceMatch = path.match(INSTANCE_PATH);
  if (instanceMatch) {
    const id = instanceMatch[1];
    if (method === "POST" && !id) {
      const body = await readBody(req);
      const newId = `instance-${randomId()}`;
      const builder = path.split("/").pop() === "pxc" ? buildMysqlInstance : buildInstance;
      instances = [
        builder({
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
    if (method === "GET") return send(res, 200, decorate(instance));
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
        const updated = rebuild(instance, { status: "RUNNING" });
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
      ? rebuild(i, { status: "RUNNING" })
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
