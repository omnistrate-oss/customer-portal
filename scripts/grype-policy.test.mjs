import assert from "node:assert/strict";
import { test } from "node:test";

import { evaluate } from "./grype-policy.mjs";

const TODAY = "2026-12-07";

const match = (severity, state, id = "GHSA-test", name = "tar") => ({
  vulnerability: { id, severity, fix: { state, versions: state === "fixed" ? ["9.9.9"] : [] } },
  artifact: { name, version: "1.0.0" },
});

const exception = (overrides = {}) => ({
  id: "GHSA-test",
  package: "tar",
  reason: "build-time only",
  expires: "2027-01-01",
  ...overrides,
});

test("a High or Critical finding with a fix fails the scan", () => {
  const result = evaluate({ matches: [match("High", "fixed"), match("Critical", "fixed")] }, [], TODAY);
  assert.equal(result.blocking.length, 2);
});

test("a finding without a fix is reported but does not fail the scan", () => {
  for (const state of ["not-fixed", "wont-fix", "unknown"]) {
    const result = evaluate({ matches: [match("Critical", state)] }, [], TODAY);
    assert.equal(result.blocking.length, 0);
    assert.equal(result.unfixable.length, 1);
  }
});

test("Medium and lower never fail the scan", () => {
  const result = evaluate({ matches: [match("Medium", "fixed"), match("Low", "fixed")] }, [], TODAY);
  assert.equal(result.blocking.length, 0);
});

test("an exception covers only its own vulnerability and package", () => {
  const report = {
    matches: [match("High", "fixed"), match("High", "fixed", "GHSA-other"), match("High", "fixed", "GHSA-test", "ws")],
  };
  const result = evaluate(report, [exception()], TODAY);
  assert.equal(result.excepted.length, 1);
  assert.equal(result.blocking.length, 2);
});

test("an exception applies through its expiry date and fails the scan after it", () => {
  const report = { matches: [match("High", "fixed")] };
  assert.equal(evaluate(report, [exception({ expires: TODAY })], TODAY).blocking.length, 0);

  const expired = evaluate(report, [exception({ expires: "2026-12-06" })], TODAY);
  assert.equal(expired.blocking.length, 1);
  assert.equal(expired.expiredExceptions.length, 1);
});

test("an exception missing a reason or a valid date is rejected and covers nothing", () => {
  const report = { matches: [match("High", "fixed")] };
  for (const bad of [
    exception({ reason: "" }),
    exception({ expires: "next month" }),
    exception({ expires: "2027-02-29" }),
    exception({ expires: "2027-99-99" }),
    exception({ expires: "2027-1-5" }),
    exception({ expires: undefined }),
  ]) {
    const result = evaluate(report, [bad], TODAY);
    assert.equal(result.invalidExceptions.length, 1);
    assert.equal(result.blocking.length, 1);
  }
});
