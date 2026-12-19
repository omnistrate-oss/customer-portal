import assert from "node:assert/strict";
import test from "node:test";

import {
  buildConsoleVisibility,
  emptyConsoleVisibility,
  filterConsolePayload,
  isHiddenRecord,
  isHiddenRequest,
} from "../src/server/utils/consoleServiceFilter.ts";

const services = [
  {
    serviceId: "s-rustfs",
    serviceName: "RustFS",
    offerings: [
      { productTierID: "pt-rustfs", serviceURLKey: "rustfs", resourceParameters: [{ resourceId: "r-rustfs" }] },
    ],
  },
  {
    serviceId: "s-postgres",
    serviceName: "Postgres",
    serviceURLKey: "postgres",
    offerings: [{ productTierID: "pt-postgres", resourceParameters: [{ resourceId: "r-postgres" }] }],
  },
  { serviceId: "s-armada", serviceName: "Armada", offerings: [{ productTierID: "pt-armada" }] },
  { serviceId: "s-slurm", serviceName: "Soperator", offerings: [{ productTierID: "pt-slurm" }] },
];
const subscriptions = [
  { id: "sub-rustfs", serviceId: "s-rustfs", serviceName: "RustFS" },
  { id: "sub-postgres", serviceId: "s-postgres", serviceName: "Postgres" },
  { id: "sub-supabase", serviceId: "s-supabase", serviceName: "Supabase" },
];
const visibility = buildConsoleVisibility(services, subscriptions);

test("hides the services, plans, resources and subscriptions that match no console service", () => {
  assert.deepEqual([...visibility.hiddenServiceIds].sort(), ["s-postgres", "s-supabase"]);
  assert.deepEqual([...visibility.hiddenProductTierIds], ["pt-postgres"]);
  assert.deepEqual([...visibility.hiddenResourceIds], ["r-postgres"]);
  assert.deepEqual([...visibility.hiddenSubscriptionIds].sort(), ["sub-postgres", "sub-supabase"]);
  assert.ok(visibility.hiddenServiceKeys.has("postgres"));
  assert.ok(!visibility.hiddenServiceKeys.has("rustfs"));
});

test("removes hidden offerings, subscriptions and instances from list responses", () => {
  const offerings = filterConsolePayload({ services }, visibility);
  assert.deepEqual(
    offerings.services.map((service) => service.serviceName),
    ["RustFS", "Armada", "Soperator"]
  );
  const instances = filterConsolePayload(
    {
      resourceInstances: [
        { id: "instance-a", subscriptionId: "sub-rustfs" },
        { id: "instance-b", subscriptionId: "sub-postgres" },
        { id: "instance-c", subscriptionId: "sub-unknown", resourceID: "r-postgres" },
      ],
    },
    visibility
  );
  assert.deepEqual(
    instances.resourceInstances.map((instance) => instance.id),
    ["instance-a"]
  );
  const nested = filterConsolePayload(
    { page: { events: [{ serviceName: "Supabase" }, { serviceName: "Armada" }] } },
    visibility
  );
  assert.deepEqual(nested.page.events, [{ serviceName: "Armada" }]);
});

test("treats a hidden record as hidden and a console record as visible", () => {
  assert.equal(isHiddenRecord({ id: "instance-b", subscriptionId: "sub-postgres" }, visibility), true);
  assert.equal(isHiddenRecord({ serviceId: "s-postgres", offerings: [] }, visibility), true);
  assert.equal(isHiddenRecord({ id: "instance-a", subscriptionId: "sub-rustfs" }, visibility), false);
  assert.equal(isHiddenRecord({ resourceInstances: [] }, visibility), false);
  assert.equal(isHiddenRecord("text", visibility), false);
});

test("filters by service name when the visibility sets are empty", () => {
  const empty = emptyConsoleVisibility();
  const result = filterConsolePayload({ subscriptions }, empty);
  assert.deepEqual(
    result.subscriptions.map((subscription) => subscription.id),
    ["sub-rustfs"]
  );
});

test("rejects requests that name a hidden service, plan or subscription", () => {
  assert.equal(isHiddenRequest("/2022-09-01-00/service-offering/s-postgres", {}, visibility), true);
  assert.equal(isHiddenRequest("/2022-09-01-00/subscription/sub-supabase", {}, visibility), true);
  assert.equal(
    isHiddenRequest("/2022-09-01-00/resource-instance", { subscriptionId: "sub-postgres" }, visibility),
    true
  );
  assert.equal(isHiddenRequest("/2022-09-01-00/resource-instance?productTierId=pt-postgres", {}, visibility), true);
  assert.equal(
    isHiddenRequest(
      "/2022-09-01-00/resource-instance/sp-1/postgres/v1/dev/hosted/basic/postgres/instance-b",
      {},
      visibility
    ),
    true
  );
  assert.equal(
    isHiddenRequest(
      "/2022-09-01-00/resource-instance/sp-1/rustfs/v1/dev/hosted/basic/rustfs/instance-a",
      {},
      visibility
    ),
    false
  );
  assert.equal(isHiddenRequest("/2022-09-01-00/service-offering", { environmentType: "DEV" }, visibility), false);
  assert.equal(isHiddenRequest("/2022-09-01-00/user", {}, visibility), false);
});

test("matches only the exact console service names", async () => {
  const { isConsoleServiceName } = await import("../src/constants/consoleServiceMatch.ts");
  for (const name of ["RustFS", "Armada", "Soperator", "rustfs"]) assert.equal(isConsoleServiceName(name), true, name);
  // The Demo Org also has these services; they must stay hidden.
  for (const name of ["SLURM", "Slurm Cluster", "Armada Batch", "RustFS Legacy", "Postgres"])
    assert.equal(isConsoleServiceName(name), false, name);
});
