import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { apiFailures, harStatus, nightlySummary, reportTests } from "./nightly-summary.mjs";

const BASIC = "deployments/instances/basic-tests.spec.ts";
const OPERATIONAL = "deployments/instances/operational-tests.spec.ts";
const HELM = "deployments/instances/helm-instance.spec.ts";
const SIGNIN = "auth/signin.spec.ts";
const RUN = "https://github.com/omnistrate-oss/customer-portal/actions/runs/42";
const TIMEOUT = "TimeoutError: locator.click: Timeout 30000ms exceeded.\nCall log:\n  - waiting for getByTestId('x')";

const attempt = (status, message, annotations = []) => ({
  status,
  annotations,
  ...(message ? { error: { message } } : {}),
});
const result = (status, attempts, extra = {}) => ({
  projectName: "deployment-tests",
  expectedStatus: "passed",
  status,
  annotations: [],
  results: attempts,
  ...extra,
});
const passed = () => result("expected", [attempt("passed")]);
const didNotRun = () => result("skipped", [attempt("skipped")]);
const skipped = (description) => {
  const note = { type: "skip", ...(description ? { description } : {}) };
  return result("skipped", [attempt("skipped", undefined, [note])], { expectedStatus: "skipped", annotations: [note] });
};
const report = (specs) => ({
  suites: specs.map(({ file, tests }) => ({
    title: file,
    file,
    suites: [{ title: "Suite", specs: tests.map((one, index) => ({ title: `test ${index}`, file, tests: [one] })) }],
  })),
  errors: [],
});
const summarize = (specs, options = {}) =>
  nightlySummary({
    tests: reportTests(report(specs)),
    errors: [],
    hars: "No HAR changes to commit",
    date: "2040-01-01",
    run: RUN,
    ...options,
  });

test("renders a header, a count line and one line per UI failure with its failed attempts", () => {
  const summary = summarize([
    {
      file: BASIC,
      tests: [
        result("unexpected", [attempt("failed", TIMEOUT), attempt("failed", TIMEOUT), attempt("failed", TIMEOUT)]),
        didNotRun(),
        didNotRun(),
      ],
    },
    { file: OPERATIONAL, tests: [passed()] },
  ]);
  assert.deepEqual(summary, {
    red: true,
    details: "",
    markdown: [
      "# :red_circle: Customer Portal nightly HARs 2040-01-01",
      "",
      `No HAR changes to commit · [View run](${RUN})`,
      "1 UI failure",
      "",
      "## UI failures",
      `- \`${BASIC}\` › test 0: TimeoutError: locator.click: Timeout 30000ms exceeded. · 3 of 3 attempts failed · 2 later tests did not run`,
      "",
    ].join("\n"),
  });
});

test("keeps a failed attempt a failure when a serial retry skipped the test, unless it hit the backend", () => {
  const backendSkip = {
    type: "skip",
    description: "[backend] Timeout waiting for instance instance-a1 to reach status Running",
  };
  const masked = (message) =>
    result("flaky", [attempt("failed", message), attempt("skipped", undefined, [backendSkip])], {
      expectedStatus: "skipped",
      annotations: [backendSkip],
    });
  const ui = summarize([
    {
      file: BASIC,
      tests: [result("unexpected", [attempt("failed", TIMEOUT), attempt("skipped"), attempt("skipped")])],
    },
    { file: OPERATIONAL, tests: [masked(TIMEOUT)] },
  ]);
  assert.equal(ui.red, true);
  assert.match(
    ui.markdown,
    /› test 0: TimeoutError: locator\.click: Timeout 30000ms exceeded\. · 1 of 1 attempt failed\n/
  );
  assert.match(ui.markdown, /operational-tests\.spec\.ts` › test 0: TimeoutError/);

  const backend = summarize([
    {
      file: BASIC,
      tests: [
        result("unexpected", [
          attempt("failed", "Error: Failed to create resource instance: 503 {}"),
          attempt("skipped"),
        ]),
      ],
    },
    { file: OPERATIONAL, tests: [masked("BackendError: Instance instance-b2 failed to reach status Running")] },
  ]);
  assert.equal(backend.red, false);
  assert.match(
    backend.markdown,
    /## Backend \(FYI\)\n- `[^`]+basic-tests\.spec\.ts` \(1 test\): Failed to create resource instance: 503 \{\}\n/
  );
  assert.match(
    backend.markdown,
    /operational-tests\.spec\.ts` \(1 test\): Instance instance-b2 failed to reach status Running\n/
  );
});

test("does not read a stack line number as an HTTP status", () => {
  const error = {
    message: "Error: expect(locator).toBeVisible() failed",
    stack: "    at ../page-objects/instances-page.ts:503:12",
  };
  const summary = summarize([
    { file: BASIC, tests: [result("unexpected", [{ status: "failed", error, annotations: [] }])] },
  ]);
  assert.equal(summary.red, true);
  assert.match(summary.markdown, /## UI failures\n/);
});

test("stays green when only the backend blocked tests, folding the rest of the spec into that line", () => {
  const summary = summarize([
    {
      file: OPERATIONAL,
      tests: [
        passed(),
        skipped("[backend] Timeout waiting for instance instance-a1b2c3d4e to reach status Running"),
        skipped("Skipping: an earlier test in this spec hit a backend failure"),
        skipped("Skipping: [backend] an earlier test in this spec hit a backend failure"),
      ],
    },
  ]);
  assert.equal(summary.red, false);
  assert.equal(
    summary.markdown,
    [
      "# :white_check_mark: Customer Portal nightly HARs 2040-01-01",
      "",
      `No HAR changes to commit · [View run](${RUN})`,
      "1 spec blocked by the backend",
      "",
      "## Backend (FYI)",
      `- \`${OPERATIONAL}\` (1 test): Timeout waiting for instance instance-a1b2c3d4e to reach status Running · 2 later tests did not run`,
      "",
    ].join("\n")
  );
});

test("reports tests that could not reach the app server as one red pipeline line, folding the rest of their specs", () => {
  const goto =
    'Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:8080/instances\nCall log:\n  - navigating to "http://localhost:8080/instances", waiting until "load"';
  const signIn =
    "Error: apiRequestContext.post: connect ECONNREFUSED 127.0.0.1:8080\nCall log:\n  - → POST http://127.0.0.1:8080/api/signin";
  const summary = summarize([
    { file: BASIC, tests: [passed(), result("unexpected", [attempt("failed", goto)]), didNotRun(), didNotRun()] },
    {
      file: OPERATIONAL,
      tests: [result("unexpected", [attempt("failed", signIn), attempt("failed", signIn)]), didNotRun()],
    },
    {
      file: SIGNIN,
      tests: [1, 2].map(() =>
        result("unexpected", [
          attempt("failed", "Error: page.goto: net::ERR_EMPTY_RESPONSE at http://localhost:8080/signin"),
        ])
      ),
    },
    // A connection error to the backend stays the backend's.
    {
      file: HELM,
      tests: [
        result("unexpected", [
          attempt(
            "failed",
            "Error: apiRequestContext.get: read ECONNRESET\nCall log:\n  - → GET https://api.example.test/2022-09-01-00/resource-instance"
          ),
        ]),
      ],
    },
  ]);
  assert.equal(summary.red, true);
  assert.equal(
    summary.markdown,
    [
      "# :red_circle: Customer Portal nightly HARs 2040-01-01",
      "",
      `No HAR changes to commit · [View run](${RUN})`,
      "1 pipeline error · 1 spec blocked by the backend",
      "",
      "## Pipeline",
      `- The app server stopped answering: 4 tests in 3 specs could not reach it (first: ${BASIC})`,
      "",
      "## Backend (FYI)",
      `- \`${HELM}\` (1 test): apiRequestContext.get: read ECONNRESET`,
      "",
    ].join("\n")
  );

  // An assertion that names the app's URL is still a UI failure.
  const ui = summarize([
    {
      file: SIGNIN,
      tests: [
        result("unexpected", [
          attempt(
            "failed",
            'Error: expect(page).toHaveURL(expected) failed\n\nExpected: "http://localhost:8080/instances"'
          ),
        ]),
      ],
    },
  ]);
  assert.ok(
    ui.markdown.includes(
      `\n1 UI failure\n\n## UI failures\n- \`${SIGNIN}\` › test 0: expect(page).toHaveURL(expected) failed · 1 of 1 attempt failed\n`
    )
  );
});

test("does not blame the backend for a connection error that names the app server's local host", () => {
  const backendOf = (message) =>
    reportTests(report([{ file: BASIC, tests: [result("unexpected", [attempt("failed", message)])] }]))[0].backend;
  for (const message of [
    "Error: page.goto: net::ERR_CONNECTION_RESET at http://localhost:8080/instances",
    "Error: page.reload: net::ERR_EMPTY_RESPONSE at http://127.0.0.1:3000/instances",
    "Error: apiRequestContext.post: read ECONNRESET\nCall log:\n  - → POST http://localhost:8080/api/signin",
    "Error: apiRequestContext.post: socket hang up\nCall log:\n  - → POST http://localhost:8080/api/signin",
    // The API clients' fetch errors (test-utils/api-request.ts)
    "Error: fetch failed: connect ECONNREFUSED ::1:8080, connect ECONNREFUSED 127.0.0.1:8080 (POST http://localhost:8080)",
    "Error: fetch failed: other side closed (POST http://localhost:8080)",
  ])
    assert.equal(backendOf(message), false, message);
  for (const message of [
    "Error: page.goto: net::ERR_CONNECTION_REFUSED at https://api.example.test/2022-09-01-00/user",
    "Error: apiRequestContext.get: connect ECONNREFUSED 10.0.0.1:443",
    "Error: fetch failed: connect ECONNREFUSED 10.0.0.1:443 (GET https://api.example.test)",
    "Error: fetch failed: other side closed (GET https://api.example.test)",
    // A timeout names no server, so a slow sign-in stays the backend's.
    "Error: fetch failed: timed out after 30000 ms",
    // The app server answered: /api/action passes on a backend connection failure as a 500.
    'Error: expect(response).toBeOK() failed\n\nCall log:\n→ POST http://localhost:8080/api/action\n← 500 Internal Server Error\n\nResponse text:\n{"message":"fetch failed"}',
  ])
    assert.equal(backendOf(message), true, message);
});

test("tags flaky tests whose failed attempt hit the backend and counts their failed attempts", () => {
  const summary = summarize([
    {
      file: BASIC,
      tests: [
        result("flaky", [attempt("failed", "Error: Failed to list service offerings: 503 {}"), attempt("passed")]),
        result("flaky", [
          attempt("failed", "Error: apiRequestContext.get: Timeout 60000ms exceeded."),
          attempt("passed"),
        ]),
        result("flaky", [attempt("passed"), attempt("failed", TIMEOUT), attempt("failed", TIMEOUT)]),
      ],
    },
  ]);
  assert.equal(summary.red, false);
  assert.match(
    summary.markdown,
    new RegExp(
      [
        "## Flaky",
        `- \`${BASIC}\` › test 0 \\(backend: HTTP 503\\) · 1 of 2 attempts failed`,
        `- \`${BASIC}\` › test 1 \\(backend\\) · 1 of 2 attempts failed`,
        `- \`${BASIC}\` › test 2 · 2 of 3 attempts failed`,
      ].join("\n")
    )
  );
  assert.match(summary.markdown, /\n3 flaky\n/);
});

test("warns when user-setup failed every attempt, because no deployment test ran", () => {
  const setup = (message) => ({
    file: "user-setup.spec.ts",
    tests: [
      { ...result("unexpected", [attempt("failed", message), attempt("failed", message)]), projectName: "user-setup" },
    ],
  });
  const deployments = { file: BASIC, tests: [result("skipped", []), result("skipped", [])] };
  const warning = ":warning: user-setup failed on every attempt, so no deployment test ran.";

  const backend = summarize([setup("Error: Failed to list service offerings: 502 Bad Gateway"), deployments]);
  assert.equal(backend.red, false);
  assert.match(backend.markdown, /^# :warning: Customer Portal nightly HARs/);
  assert.ok(backend.markdown.includes(`\n${warning}\n`));
  assert.ok(
    backend.markdown.includes(`## Did not run, no failure recorded in the spec\n- \`${BASIC}\`: test 0; test 1\n`)
  );

  const ui = summarize([setup("Error: Failed to login — omnistrate_token cookie not found in response"), deployments]);
  assert.equal(ui.red, true);
  assert.match(ui.markdown, /^# :red_circle: /);
  assert.ok(ui.markdown.includes(`\n${warning}\n`));
});

test("lists design skips by spec and reason without changing the verdict", () => {
  const noInstance = "Instances -> Operational Tests Instance ID is not present";
  const summary = summarize([
    { file: OPERATIONAL, tests: [skipped(noInstance), skipped(noInstance)] },
    { file: HELM, tests: [skipped()] },
  ]);
  assert.equal(summary.red, false);
  assert.ok(
    summary.markdown.includes(
      [
        "## Skipped by design",
        `- \`${OPERATIONAL}\` (2 tests): ${noInstance}`,
        `- \`${HELM}\` (1 test): no reason given`,
        "",
      ].join("\n")
    )
  );
});

test("lists pipeline errors in their own section and turns the night red", () => {
  const summary = summarize([{ file: BASIC, tests: [passed()] }], {
    errors: ["HAR push failed"],
    hars: "HARs not committed",
  });
  assert.equal(summary.red, true);
  assert.ok(
    summary.markdown.includes(
      `HARs not committed · [View run](${RUN})\n1 pipeline error\n\n## Pipeline\n- HAR push failed\n`
    )
  );
});

test("says whether the HARs were committed", () => {
  assert.equal(harStatus("success", "340cc619f0e1"), "Committed HARs → customer-portal-har-files@340cc61");
  assert.equal(harStatus("success", ""), "No HAR changes to commit");
  for (const outcome of ["skipped", "failure", "", undefined])
    assert.equal(harStatus(outcome, ""), "HARs not committed");
});

test("caps Mattermost sections at 15 clipped lines and keeps each trimmed section whole in the details", () => {
  const summary = summarize([
    {
      file: BASIC,
      tests: Array.from({ length: 20 }, () => result("flaky", [attempt("failed", TIMEOUT), attempt("passed")])),
    },
    { file: OPERATIONAL, tests: [result("unexpected", [attempt("failed", `Error: ${"x".repeat(200)}`)])] },
  ]);
  assert.ok(summary.markdown.includes(`- \`${BASIC}\` › test 14 · 1 of 2 attempts failed\n…and 5 more\n`));
  assert.ok(!summary.markdown.includes("test 15"));
  assert.ok(summary.markdown.includes(`› test 0: ${"x".repeat(139)}… · 1 of 1 attempt failed\n`));
  assert.ok(
    summary.details.includes(
      `## UI failures (full)\n- \`${OPERATIONAL}\` › test 0: ${"x".repeat(200)} · 1 of 1 attempt failed\n`
    )
  );
  assert.equal(summary.details.match(/› test \d+ · 1 of 2 attempts failed\n/g).length, 20);
});

test("counts failed backend calls by method, API and status without IDs, queries or bodies", () => {
  const backend = "https://api.example.test";
  const log = [
    "> Ready on http://localhost:8080",
    `FETCH 7: sending request to GET ${backend}/2022-09-01-00/service-offering?environmentType=DEV`,
    `FETCH 7: received response to GET ${backend}/2022-09-01-00/service-offering?environmentType=DEV - HTTP 400`,
    `FETCH 7: received response to GET ${backend}/2022-09-01-00/service-offering?environmentType=DEV - HTTP 400`,
    `FETCH 7: received response to GET ${backend}/2022-09-01-00/service-offering?environmentType=DEV - HTTP 200`,
    `FETCH 7: received response to POST ${backend}//2022-09-01-00/refresh-token - HTTP 401`,
    `FETCH 7: received response to GET ${backend}/2022-09-01-00/resource-instance/sp-1/key/v1/dev/model/tier/r1/instance-ab1?subscriptionId=sub-1 - HTTP 404`,
    `FETCH 7: request to GET ${backend}/2022-09-01-00/subscription?environmentType=DEV errored - other side closed`,
    "FETCH 7: received response to GET https://fonts.example.test/css - HTTP 500",
    "Action Route error { type: 'object' }",
  ].join("\n");
  assert.equal(
    apiFailures(log),
    [
      "Failed backend calls in the portal server log, out of 5 responses:",
      "  GET service-offering 400 ×2",
      "  GET resource-instance 404 ×1",
      "  GET subscription error ×1",
      "  POST refresh-token 401 ×1",
    ].join("\n")
  );
  assert.equal(
    apiFailures(`FETCH 7: received response to GET ${backend}/2022-09-01-00/user - HTTP 200`),
    "No failed backend calls among 1 response in the portal server log."
  );
  assert.match(apiFailures("> Ready on http://localhost:8080"), /^No backend calls in the portal server log/);
});

test("the command writes the post, the job summary and the verdict, and reports pipeline errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightly-summary-"));
  try {
    const script = fileURLToPath(new URL("./nightly-summary.mjs", import.meta.url));
    const files = { out: join(dir, "post.md"), summary: join(dir, "summary.md"), output: join(dir, "output") };
    const env = {
      ...process.env,
      GITHUB_STEP_SUMMARY: files.summary,
      GITHUB_OUTPUT: files.output,
      GITHUB_RUN_ID: "42",
      PUSH_OUTCOME: "success",
      HAR_SHA: "340cc619f0e1",
      VALIDATE_OUTCOME: "success",
    };
    const reportFile = join(dir, "report.json");
    writeFileSync(reportFile, JSON.stringify(report([{ file: BASIC, tests: [passed()] }])));
    const green = spawnSync(process.execPath, [script, "--report", reportFile, "--out", files.out], {
      env,
      encoding: "utf8",
    });
    assert.equal(green.status, 0, green.stderr);
    const post = readFileSync(files.out, "utf8");
    assert.match(post, /^# :white_check_mark: Customer Portal nightly HARs \d{4}-\d{2}-\d{2}\n/);
    assert.ok(post.includes("Committed HARs → customer-portal-har-files@340cc61 · [View run]("));
    assert.equal(readFileSync(files.summary, "utf8"), post);
    assert.equal(readFileSync(files.output, "utf8"), "red=false\n");

    // A run that failed before Playwright started has no test-results folder yet.
    const unstarted = join(dir, "test-results", "post.md");
    const missing = spawnSync(process.execPath, [script, "--report", join(dir, "none.json"), "--out", unstarted], {
      env: { ...env, PUSH_OUTCOME: "skipped", HAR_SHA: "" },
      encoding: "utf8",
    });
    assert.equal(missing.status, 0, missing.stderr);
    assert.ok(
      readFileSync(unstarted, "utf8").includes(
        "## Pipeline\n- No Playwright report: the run stopped before the tests finished\n"
      )
    );
    assert.equal(readFileSync(files.output, "utf8"), "red=false\nred=true\n");

    writeFileSync(reportFile, JSON.stringify({ suites: [], errors: [{ message: "Error: global setup failed" }] }));
    const broken = spawnSync(process.execPath, [script, "--report", reportFile, "--out", files.out], {
      env: { ...env, VALIDATE_OUTCOME: "failure", PUSH_OUTCOME: "failure", HAR_SHA: "" },
      encoding: "utf8",
    });
    assert.equal(broken.status, 0, broken.stderr);
    assert.ok(
      readFileSync(files.out, "utf8").includes(
        "## Pipeline\n- global setup failed\n- Recorded HARs failed validation\n- HAR push failed\n"
      )
    );
    assert.equal(readFileSync(files.output, "utf8"), "red=false\nred=true\nred=true\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
