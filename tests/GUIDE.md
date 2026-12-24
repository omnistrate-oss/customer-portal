# Playwright E2E Test Guide — Customer Portal

## How It Works

Playwright is the main test tool in this repository. `scripts/` also holds small `node --test` suites, for the scripts, the test fixtures and a few portal helpers and API routes, which PR CI runs. Specs drive the portal in Chromium and can run in three HAR modes, selected with the `HAR_MODE` environment variable:

| Mode            | Command                           | Backend                                              | Used by                                                 |
| --------------- | --------------------------------- | ---------------------------------------------------- | ------------------------------------------------------- |
| `off` (default) | `yarn playwright test`            | Live                                                 | Local development                                       |
| `record`        | `yarn test:record`, `yarn record` | Live; each test's `/api/*` traffic is saved to a HAR | Recording new or changed tests, weekday re-recording    |
| `replay`        | `yarn test:replay`                | Recorded responses from `tests/fixtures/hars`        | Every non-draft PR (`.github/workflows/playwright.yml`) |

Settings from `playwright.config.ts`:

| Mode   | Test timeout | Retries            | Workers            |
| ------ | ------------ | ------------------ | ------------------ |
| replay | 60 s         | 0                  | 1 in CI, 3 locally |
| record | 12 min       | 2 in CI, 1 locally | 2                  |
| off    | 12 min       | 2 in CI, 1 locally | 1 in CI, 2 locally |

In record mode the `deployment-tests` project allows 16 minutes per test. Actions time out after 30 s, traces are kept on the first retry, and `test.only` fails in CI (`forbidOnly`).

## Directory Structure

```
tests/
  auth/                    # auth-tests project: sign-in page and authentication validation (signed out)
  deployments/             # deployment-tests project (signed in)
    instances/             # Instance lifecycle, operations, Helm
  fixtures/hars/           # Git submodule with the recorded HAR files and API fixtures
  user-setup.spec.ts       # user-setup project: signs in and saves the storage state
  GUIDE.md                 # This file
test-fixtures/
  har-test.ts              # `test` and `expect` with HAR record/replay (import these in specs)
  api-fixture.ts           # ApiFixture: saves direct API results so replay can reuse them
  global-setup.ts          # Auth and test services (record/off), saved state (replay)
  global-teardown.ts       # Cleanup: instances, cloud accounts, subscriptions, services
  utils/                   # Tab-level helpers for the instance details page
test-utils/
  har-mode.ts              # isRecordMode() and isReplayMode()
  global-state-manager.ts  # State shared across test files
  provider-api-client.ts   # Provider-side API calls
  user-api-client.ts       # Customer-side API calls
  backend-error.ts         # BackendError, BackendSetupGuard, skipOnBackendError
  soft-failure-tracker.ts  # Records backend soft failures to JSON for CI reporting
page-objects/              # Page object models
scripts/record-hars.ts     # `yarn record`
scripts/nightly-summary.mjs # Nightly recorder's Mattermost post and server log tally
```

## Getting Started

### Prerequisites

1. Create `.env.local` in the repository root (it is gitignored; there is no example file):

   ```
   PROVIDER_EMAIL=...
   PROVIDER_PASSWORD=...
   USER_EMAIL=...
   USER_PASSWORD=...
   MAIL_USER_EMAIL=...
   MAIL_USER_PASSWORD=...
   NEXT_PUBLIC_BACKEND_BASE_DOMAIN=<backend API base URL>
   YOUR_SAAS_DOMAIN_URL=http://localhost:3000
   ENVIRONMENT_TYPE=DEV
   ```

   Set `DISABLE_PASSWORD_LOGIN=true` only when the portal under test has password login turned off. A live run signs the test customer in with a password, so a portal with `ENVIRONMENT_TYPE=PROD` must have password login turned on.

2. Install the browser:

   ```bash
   yarn playwright install --with-deps chromium
   ```

3. For replay, check out the HAR submodule (this needs read access to the HAR repository):

   ```bash
   git submodule update --init tests/fixtures/hars
   ```

### Running tests

```bash
# Live backend. Starts `yarn dev:test` on port 3000 unless a server is already running.
yarn playwright test

# Replay recorded responses, as CI does
yarn test:replay

# One spec, one project, UI mode, last report
yarn playwright test tests/deployments/instances/basic-tests.spec.ts
yarn playwright test --project=auth-tests
yarn playwright test --ui
yarn playwright show-report

# Every spec must belong to a project
yarn check:playwright-discovery
```

> **Important:** Locally, the `webServer` in `playwright.config.ts` runs `yarn dev:test` (`node server.js`), not `yarn dev`. `yarn dev` uses `nodemon`, which restarts the server when `playwright-report/` and `test-results/` are written. In CI there is no `webServer`: the workflow builds the app, starts it on port 8080 and sets `YOUR_SAAS_DOMAIN_URL`.

### Controlled authentication regression tests

```bash
yarn test:replay tests/auth/auth-validation.spec.ts --project=auth-tests
```

The existing `auth-tests` project discovers this spec without changes to `playwright.config.ts` or the GitHub workflows. The command above selects the spec but still runs the normal global setup, teardown, and local portal-server configuration. Use the usual test credentials and backend prerequisites; global teardown can delete test infrastructure.

A worker-local harness runs the actual Pages API handlers through Next.js's API resolver against a synthetic HTTP backend. Browser tests bundle the existing Axios interceptor and exercise the real refresh and logout handlers. The harness does not cover Next.js's page proxy or a complete dashboard page.

The suite always uses live local requests, including in replay mode: replaying recorded error responses would bypass the server authentication logic being tested. Backend request tracking stores only token-identity booleans, never token values. Synthetic JWT signatures, expiry and revocation are checked by the test backend; these tests establish the portal's response to backend rejection, not the deployed backend's authentication correctness. Changes to this suite do not require backend HAR recordings.

`auth-validation-lifecycle.spec.ts` separately checks child-process cleanup, parent disconnection (including parent `SIGKILL` and startup races), open requests, bounded force-kill fallback, and listener cleanup. The server stops itself when its parent's IPC channel disconnects; fixture teardown allows five seconds for `SIGTERM`, then one second to confirm `SIGKILL` termination.

The four lifecycle cases run in the existing Ubuntu GitHub job through `yarn test:replay`. They signal only processes created by the tests, use ephemeral localhost ports, and need no real backend credentials or HAR files. Local verification with `CI=true` and the workflow's replay/environment settings passed; this is not a claim that the hosted GitHub job itself was executed. Windows signal behavior is outside this coverage.

#### Isolated local run without changing repository configuration

To run this spec without real credentials, global infrastructure provisioning/teardown, or the normal portal server, create a disposable configuration **outside the repository**. Run the following from the repository root in the same shell:

```bash
local_config="${TMPDIR:-/tmp}/customer-portal-auth-validation.local.config.cjs"
cat > "$local_config" <<'CONFIG'
const path = require("node:path");
const root = process.cwd();
const base = require(path.join(root, "playwright.config.ts")).default;
const authProject = base.projects.find((project) => project.name === "auth-tests");

module.exports = {
  ...base,
  globalSetup: undefined,
  globalTeardown: undefined,
  webServer: undefined,
  testDir: path.join(root, "tests"),
  tsconfig: path.join(root, "tsconfig.json"),
  outputDir: path.join(root, "test-results"),
  reporter: [
    ["list"],
    ["html", { outputFolder: path.join(root, "playwright-report"), open: "never" }],
  ],
  projects: [{
    ...authProject,
    testDir: path.join(root, "tests/auth"),
    testMatch: "auth-validation*.spec.ts",
  }],
};
CONFIG
yarn test:replay --config="$local_config"
```

This wrapper imports the existing configuration, selects the controlled and lifecycle specs, and disables only the global setup/teardown hooks and portal server that they do not need. Absolute paths keep discovery, TypeScript aliases, and reports rooted in the repository rather than the temporary directory. Add `--grep "equal organization IDs"`, `--grep "Provider API browser refresh"`, or `--grep "Authentication harness lifecycle"` for focused runs. The temporary file is local-only; do not commit it. You can delete it after testing. The existing CI configuration and full-suite command remain unchanged.

## HAR Record and Replay

### Always import from the HAR fixture

```ts
import { expect, test } from "test-fixtures/har-test";
```

The fixture replaces Playwright's browser `context`, which is what records and replays. A spec that imports `test` from `@playwright/test` bypasses it; lint rejects that (`[no-playwright-test-import]`). Page objects may still import types such as `Page` and `Locator` from `@playwright/test`.

### What recording saves

- One gzipped HAR per test: `tests/fixtures/hars/<project>/<spec-file-name>/<title-path>.har.gz`. The title path includes the spec path, every `describe` title and the test title, so renaming any of them orphans the recording.
- Only `/api/*` requests are captured, and the auth routes (`/api/signin`, `/api/signup`, `/api/refresh-token`, `/api/sign-in-with-idp`, `/api/logout`, `/api/reset-password`, `/api/change-password`) are skipped.
- `Authorization`, `Cookie` and `Set-Cookie` headers are removed, and JSON request fields whose names look like a password, secret, token, API key, access key, private key or credential are replaced with `[REDACTED]`.
- Failed network entries are dropped. After each test the fixture waits for the network to go idle plus four seconds, so refetches triggered by a mutation are captured.
- A skipped test saves nothing, and an existing HAR for a test is replaced the first time that test runs in record mode.

### How replay answers requests

- Every `/api/*` request is matched on method plus path and query string; host and port are ignored, so HARs recorded on port 3000 replay on port 8080.
- Each entry is served once. A request gets an unused entry with the same method, URL and sanitized JSON body first, else the first unused one with that method and URL in recorded order. Protected `/api/action` calls are recorded without bodies (see [Common Pitfalls](#common-pitfalls)), so they replay in recorded order. When a request has no unused entry left, the last response for the same method and URL is served again, which covers polling.
- A request with no recorded response at all is aborted, and the console shows `[HAR REPLAY] No matching HAR entry found for <method> <url>`. The test then fails on whatever waited for that data.
- The auth routes listed above always reach the real Next.js API routes, so replay still needs valid user credentials.
- A test without a HAR file is **skipped** with `[HAR REPLAY] No HAR file recorded for this test`. There is no strict-replay option in this repository, so check the report for unexpected skips.
- The `user-setup` project and `tests/auth/signin.spec.ts` always run live (HAR mode `off`): their recordings would contain tokens that expire after a day.

### Direct API calls: `ApiFixture`

Requests a spec makes itself, for example creating an instance with `UserAPIClient` before the UI test, are not part of the browser HAR. Wrap them in `ApiFixture` (`test-fixtures/api-fixture.ts`) so replay reuses the IDs the HAR responses refer to:

```ts
import { ApiFixture, isReplayMode } from "test-fixtures/api-fixture";

const instanceFixture = new ApiFixture("operational-tests");

// Record and off modes call the factory and save the result;
// replay returns the saved value, or throws if the key was never recorded.
instance = await instanceFixture.getOrCreate("postgres-instance", () => apiClient.createInstance(/* ... */));

test.afterAll(async () => {
  if (isReplayMode()) return; // nothing was created in replay
  // clean up the live resource here
});
```

Fixtures are stored as `tests/fixtures/hars/fixtures/<name>.fixture.json.gz`. Because `getOrCreate` also writes them in `off` mode, a live local run can leave changes in the submodule; discard them unless you are recording. `tests/deployments/instances/operational-tests.spec.ts` is the reference.

`UserAPIClient` and `ProviderAPIClient` send their requests with Node's `fetch` through `test-utils/api-request.ts`. Don't send a token through Playwright's request context (`request.newContext` or the `request` fixture): Playwright records its calls in the HTML report, which CI uploads as a public artifact.

### Global setup in each mode

- **record** and **off**: `test-fixtures/global-setup.ts` signs in as the provider and the user and creates two test services, Postgres DT and Redis Helm, from `constants/yaml-templates.ts`, named with the run's timestamp. In record mode it also saves the `date` field of the global state (never tokens) to the `global-setup` fixture.
- **replay**: it restores that saved state instead and, when `PROVIDER_EMAIL` and `PROVIDER_PASSWORD` are set, signs in again to refresh the provider token.
- `test-fixtures/global-teardown.ts` runs in every mode (see [Global setup / teardown](#global-setup--teardown)).

### Recording with `yarn record`

`yarn record` runs `scripts/record-hars.ts`:

```bash
yarn record                                                # interactive: pick all, modules or files
yarn record -f tests/deployments/instances/basic-tests.spec.ts
yarn record -m auth,deployments                            # modules are folders under tests/
yarn record --all --skip-push                              # record everything, push nothing
```

The script:

1. Refuses to run if you have uncommitted changes on a branch that is behind `origin/master`.
2. Initializes `tests/fixtures/hars` and, if the HAR repository's `master` has moved, resets the submodule to it, discarding local HAR changes. If it has not moved, earlier local recordings are kept.
3. Runs `yarn playwright test` with `HAR_MODE=record`, adding the `user-setup` project whenever a signed-in module or file is selected. It stops if any test fails.
4. Unless `--skip-push` is set, commits the changes in the submodule as `chore: update HAR files (<date>)` and pushes them to the HAR repository's `master`.

`yarn test:record` records every spec into the submodule without committing or pushing anything.

Recording needs the credentials above and push access to the HAR repository. Contributors without access ask a maintainer to record.

### Bump the submodule pointer in the same PR

CI (`.github/workflows/playwright.yml`) checks out the HAR commit that this repository pins, not the latest commit in the HAR repository. After recording:

```bash
git status                     # shows: modified: tests/fixtures/hars (new commits)
git add tests/fixtures/hars
git commit -m "test: record HARs for <feature>"
yarn test:replay               # confirm the new tests pass and are not skipped
```

Without the bump, CI replays the old pin, finds no HAR for the new tests and skips them. Also check that your PR does not move the pointer to an older commit by accident. In `git submodule status`, a leading `+` means your checkout differs from the pinned commit.

A weekday workflow re-records every spec and pushes the result to the HAR repository (see [Nightly re-recording](#nightly-re-recording)). It never changes the pointer in this repository.

### Nightly re-recording

`.github/workflows/playwright-recorder.yml` runs at 03:50 UTC, Monday to Friday, after the Cloud UI nightly, which uses the same Dev provider organization. It can also be started by hand from any branch.

- It builds the portal, starts it on port 8080 and runs `yarn test:record`.
- When Playwright reports the run as passed (a test that passed on a retry counts), it commits the changed HARs to the HAR repository's `master`, from a branch run too: a PR can bump its pointer to that commit. When Playwright reports the run as failed, the recording reporter restores every HAR, so nothing is committed. A backend skip keeps the previous HARs of its spec and of every spec that shares its fixtures.
- `scripts/nightly-summary.mjs` builds a summary from the Playwright JSON report that record mode writes in CI (record-report.json in the test-results folder). Every run adds it to the job summary. A scheduled run posts one message to Mattermost: the summary, every night, green nights included, or a short red message when the record job timed out or failed before it could post. Branch runs and manual cancels post nothing.

The post starts with an icon, the date, whether HARs were committed and a link to the run:

| Icon                 | When                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------- |
| `:red_circle:`       | A UI failure or a pipeline error. The job fails.                                       |
| `:warning:`          | Not red, but user-setup failed on every attempt, so no deployment test ran.            |
| `:white_check_mark:` | Anything else, including nights when only the backend failed. The job stays green.     |

Then come these sections, each at most 15 lines (the job summary also lists any clipped section in full):

- **Pipeline:** no Playwright report, a Playwright error outside the tests (global setup or teardown), a failed HAR validation or push, or tests that could not reach the portal server. Turns the night red. A connection error (such as `net::ERR_CONNECTION_REFUSED`, `ECONNREFUSED` or `socket hang up`) whose text names `localhost` or `127.0.0.1` means the portal server stopped answering, not the backend. All such tests share one line, `The app server stopped answering: N tests in M specs could not reach it (first: <spec>)`, and the later tests in their specs are not listed. If the text also shows an HTTP 429 or 5xx, the portal did answer and the failure stays the backend's: `/api/action` answers a backend connection failure with a 500 that says `fetch failed`.
- **UI failures:** a test with no passing attempt, including one that a serial retry then skipped, unless its error came from the backend or the portal server stopped answering. Turns the night red. Each line gives the spec, the test, the first line of the error, how many attempts failed and how many later tests in the spec did not run.
- **Backend (FYI):** one line per spec and cause. Backend failures are `[backend]` skips, a `BackendError`, HTTP 429 or 5xx (including the API clients' `Failed to <action>: <status>`), other network errors and API request timeouts. The tests the HAR fixture then skips ("an earlier test in this spec hit a backend failure") are counted as later tests that did not run.
- **Did not run, no failure recorded in the spec.**
- **Skipped by design:** one line per spec and skip reason.
- **Flaky:** passed on one attempt and failed on another (in a serial spec the failures can come after the pass), with how many attempts failed, and tagged `(backend: HTTP 503)` or `(backend)` when the failed attempt hit the backend.

A skip counts as a backend problem only when its reason contains `[backend]`, as `skipOnBackendError` and `BackendSetupGuard` write it. Apart from the HAR fixture's skip above, any other skip is listed as skipped by design.

After the tests, the step "Count failed API calls in the server log" prints how many of the portal server's backend calls failed, by method, API and status, for example `GET service-offering 400 ×3`. It counts the calls the server makes with `fetch`, which include every `/api/action` call and the token refresh; sign-in and the other routes that use the server's axios client are not counted. The server runs with `NODE_DEBUG=fetch` and writes its output to a file in the runner's temporary directory. The job log is public, so the step never prints IDs, query strings or bodies, and the file is not uploaded.

Record mode writes the JSON report only when `CI` is set: the report includes Playwright's config, and in a local run that config holds the web server's environment, passwords included. To check the summary locally, start the portal with `yarn dev:test`, record against it as CI does with `CI=true yarn test:record <spec>`, then run `node scripts/nightly-summary.mjs --report test-results/record-report.json --out /tmp/nightly-summary.md`. `yarn test:nightly-summary` runs the script's unit tests, as PR CI does (`.github/workflows/verify.yml`).

### Replay troubleshooting

| Symptom                                                       | Cause                                                                             | Fix                                                                                       |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Test skipped: `No HAR file recorded for this test`            | Never recorded, renamed since recording, or the pointer was not bumped            | Record with `yarn record -f <spec>`, then bump `tests/fixtures/hars`                      |
| `No matching HAR entry found for GET <url>`, then a timeout   | The UI now makes a request the recording does not have (new call, new parameters) | Re-record the spec; do not loosen the assertion                                           |
| `[ApiFixture] Missing key "<key>" ... Re-run in record mode.` | A new `getOrCreate` key has no recorded value                                     | Record the spec                                                                           |
| Passes locally in replay, fails or skips in CI                | Your local submodule checkout is not the pinned commit                            | Bump the pointer, or `git submodule update tests/fixtures/hars` to test the pinned commit |
| Auth failures in replay                                       | Auth routes are always live                                                       | Check `USER_EMAIL`, `USER_PASSWORD` and the provider credentials in `.env.local`          |

## Writing a New Test

### 1. Create the page object (if needed)

```ts
// page-objects/my-page.ts
import { Page } from "@playwright/test";

import { PageURLs } from "./pages";

export class MyPage {
  page: Page;

  dataTestIds = {
    createButton: "create-button",
  };

  pageElements = {
    heading: "My Page",
  };

  constructor(page: Page) {
    this.page = page;
  }

  async navigate() {
    await this.page.goto(PageURLs.instances);
  }
}
```

Build URLs in `page-objects/pages.ts` from the route helpers in `src/utils/routes.ts`. When the app and a page object share test IDs, keep them in `src/constants/testIds/` and import them in both places; app code must not import from `page-objects/`.

### 2. Create the spec file

```ts
// tests/deployments/my-feature/my-feature.spec.ts
import { expect, test } from "test-fixtures/har-test";
import { MyPage } from "page-objects/my-page";

test.describe.configure({ mode: "serial" });

test.describe("My Feature", () => {
  let myPage: MyPage;

  test.beforeEach(async ({ page }) => {
    myPage = new MyPage(page);
    await myPage.navigate();
  });

  test("shows the page", async ({ page }) => {
    await expect(page.getByTestId(myPage.dataTestIds.createButton)).toBeVisible();
  });
});
```

Signed-in specs go under `tests/deployments/`, which already runs signed in (see [User setup](#user-setup)). Signed-out page specs go under `tests/auth/`.

### 3. Register a project (only for a new top-level directory)

A spec outside `tests/auth/`, `tests/deployments/` and `tests/user-setup.spec.ts` runs in no project, and `yarn check:playwright-discovery` fails. For a new top-level directory, add a project to `playwright.config.ts`:

```ts
{
  name: "my-feature-tests",
  testDir: "./tests/my-feature",
  use: {
    ...devices["Desktop Chrome"],
    storageState: path.resolve("./playwright/auth/user.json"),
  },
  dependencies: ["user-setup"],
},
```

Then add the directory to `MODULE_TO_PROJECT` in `scripts/record-hars.ts` so `yarn record -m my-feature` finds the project. The project name also becomes the first folder of the HAR path.

### 4. Record, bump, replay

Record the new spec with `yarn record -f <spec>`, bump `tests/fixtures/hars` in the same PR, and run `yarn test:replay` (see [HAR Record and Replay](#har-record-and-replay)).

Add the spec to `RECORDING_OWNERS` in `test-fixtures/har-recording-state.ts`, with its HAR directory and the `ApiFixture` files it writes (`fixtures: []` when it writes none, as for a mocked spec). A `[backend]` skip in a spec missing from that list makes the recording reporter restore every HAR, so the run commits none.

## Test Conventions

### Serial execution

Suites whose tests build on each other (create, verify, delete) declare:

```ts
test.describe.configure({ mode: "serial" });
```

Every suite under `tests/deployments/` does.

### Selectors and waits

- Select by test ID (`page.getByTestId`), then by role and accessible name. Test IDs are kebab-case `data-testid` values.
- Wait for conditions: web-first assertions such as `await expect(locator).toBeVisible()`, or `page.waitForResponse(...)` registered before the action that triggers the request.
- No `page.waitForTimeout` (`[no-wait-for-timeout]`) and no `.only` (`[no-focused-tests]`). Older files that still use `waitForTimeout` are allowlisted in `eslint.migration-allowlists.cjs`; do not add new ones.
- To poll backend state, use `expect.poll` or `expect(...).toPass()`. The instances page object polls every 300 ms in replay and every 15 s live.

### Global setup / teardown

- **`global-setup.ts`** authenticates the provider and the user and creates the test services `SaaSBuilder Postgres DT - <timestamp>` and `SaaSBuilder Redis Helm - <timestamp>` (record and off modes; replay restores saved state, see above).
- **`global-teardown.ts`** runs in every mode, including replay, and cleans up in order:
  1. Delete all regular instances (waits up to 10 minutes)
  2. Delete all cloud account instances (waits up to 10 minutes)
  3. Delete the subscriptions of each service environment
  4. Delete `SaaSBuilder *` services created by the current run or more than 2 hours old

### User setup

`tests/user-setup.spec.ts` runs as the `user-setup` project, always live, and only signs in. It signs in through the browser, stores the `omnistrate_token` cookie as the user token (Playwright can read httpOnly cookies) and saves the storage state to playwright/auth/user.json. The `deployment-tests` project depends on it.

Replay runs the deployment tests with that saved session. Outside replay, a Dev access token lasts 15 minutes and a refresh token works once, so the `context` fixture in `test-fixtures/har-test.ts` signs each deployment test in for its own session: `UserAPIClient.userLogin` posts `USER_EMAIL` and `USER_PASSWORD` to `/api/signin`, the fixture adds the returned session cookies to the test's browser context, and the new access token becomes the user token. Before a direct API call, `UserAPIClient` signs in again when the user token has less than 2 minutes left. `/api/signin` answers a network failure between the portal and the backend with the same 400 as wrong credentials, so `userLogin` tries 3 times, 2 seconds apart, and then throws a `BackendError`; the fixture skips that test as `[backend] Failed to sign in after 3 attempts: <status> <sanitized body>`.

### State management

Use `GlobalStateManager` to share state across test files:

```ts
import { GlobalStateManager } from "test-utils/global-state-manager";

const date = GlobalStateManager.getDate(); // Timestamp from global setup
const token = GlobalStateManager.getToken("provider"); // or "user"
```

State is written to global-state.json in the test-results folder.

## Silent Failing for Infrastructure-Based Tests

Tests that depend on backend infrastructure (instance creation, status transitions) should **skip** instead of **fail** when the backend doesn't cooperate. This prevents false negatives from infrastructure issues unrelated to UI code.

**Applies to:** tests waiting for instance or upgrade status, and tests creating infrastructure resources.
**Does NOT apply to:** page structure tests, auth tests, or anything that doesn't depend on backend state.

### Setup

```ts
import { expect, test } from "test-fixtures/har-test";
import { BackendSetupGuard, skipOnBackendError } from "test-utils/backend-error";
import { registerSoftFailureRecorder } from "test-utils/soft-failure-tracker";

registerSoftFailureRecorder(); // each worker process must register the recorder

const guard = new BackendSetupGuard("deployments/instances/my-test.spec.ts");

test.describe.configure({ mode: "serial" });

test.describe("My Infra Test", () => {
  test.beforeAll(async () => {
    try {
      // create backend resources (wrap direct API calls in ApiFixture)
    } catch (error) {
      guard.handleError(error); // records BackendError and marks the suite; rethrows anything else
    }
  });

  test.beforeEach(async () => {
    // Skip all tests if setup failed due to backend issues
    test.skip(guard.setupFailed, `Skipping: ${guard.failureMessage}`);
  });

  test("waits for backend state", async ({ page }) => {
    await skipOnBackendError(test, async () => {
      await instancesPage.waitForStatus(instanceId, "Running", logPrefix);
    });
  });
});
```

### How it works

- **`BackendError`** marks a failure as the backend's:
  - `InstancesPage.waitForStatus` throws it when an instance reaches `Failed` status or the poll times out. Outside replay the poll also stops a minute before the test would time out, with `stopped polling after <N> s to fit the test's time budget`, so on a slow night a test that polls twice, such as the Reboot test in operational-tests, ends in a `[backend]` skip rather than a test timeout. The time left comes from `test.info()` and the start time that the HAR fixture records for each test (`test-utils/test-time-left.ts`). `waitForDelete` works the same way.
  - `InstancesPage.navigate` waits up to 3 minutes for the instances table to load. Outside replay, a page that never loads or shows the API error page ("Go to Home Page") throws `BackendError` only when every offerings-list response it saw, apart from 401s, failed with HTTP 429, a 5xx or a 400 "service not found". A 401 is an expired session that the app refreshes before it retries, so it counts neither way. With no other offerings response, or any other status, the page stays a test failure, and so does a row missing after the data loaded. The instance specs call it through `skipOnBackendError` in `beforeEach`.
  - `InstancesPage.submitCreateForm` waits for the create POST together with the click, skipping a 401 for the app's retry. The form stays open after a failed submit, so a 429, which the backend rejected without processing it, is submitted again, up to 4 attempts in all, 10, 20 and 30 seconds apart. A final 429 or a 5xx throws `BackendError` (`Create instance failed with <status>`), which the specs skip as `[backend]`; any other failed status fails the test. A 5xx is never resubmitted, because a create that failed with a 5xx may still have created an instance. It allows 90 seconds for the new instance ID.
  - `InstancesPage.submitModifyForm` does the same for the Modify form's PATCH to the instance's path, so a rejected update skips at once (`Modify instance <id> failed with <status>`) instead of waiting out the poll for `Deploying`.
  - Stop, Reboot and Delete (`InstancesPage.confirmAction`) take the response to a request for the action's endpoint, the instance's path plus `/stop`, `/restart` or nothing for Delete, that was sent after the confirm step began, skipping 401s. Selecting the row has already sent a describe GET to Delete's endpoint, so the request order tells the two apart. A 429 is clicked again, up to 4 attempts in all; a final 429 or a 5xx throws `BackendError`, and any other failed status fails the test.
  - `UserAPIClient` errors read `Failed to <action>: <status> <sanitized body>`. HTTP 429 and 5xx, the offerings list's 400 "service not found" and a sign-in that fails all 3 attempts (see [User setup](#user-setup)) are `BackendError`s; any other status fails the test. A request that gets no response fails with `fetch failed: <reason>`, for example `fetch failed: timed out after 60000 ms` or `fetch failed: other side closed (GET https://api.omnistrate.dev)`. A lost connection names the server's origin, so one to the portal at localhost counts as the portal server going down (see [Nightly re-recording](#nightly-re-recording)); a timeout names no server and stays the backend's. `UserAPIClient` and `ProviderAPIClient` rethrow every error with its message passed through `sanitizeDiagnostic` (`test-utils/sanitize-thrown-errors.ts`), because a message can quote a response body or a header value, and the HTML report is a public artifact.
- **`BackendSetupGuard`** catches `BackendError` in `beforeAll`/`beforeEach` setup and marks the suite for skipping. Non-backend errors (assertions, missing elements) still fail normally.
- **`skipOnBackendError(test, fn)`** wraps individual test bodies — it catches `BackendError` and calls `test.skip()`. The HAR fixture then skips the remaining tests in that spec file, since serial suites build on the skipped test's backend state.
- **The soft failure tracker** records every skip to backend-failures.json in the `tests` folder. Global setup deletes the file at the start of each run.

### CI behavior

When backend soft failures occur during a PR run (`.github/workflows/playwright.yml`):

1. Failures are recorded to backend-failures.json in the `tests` folder
2. A summary is added to the GitHub Actions job summary
3. The failure report is uploaded as an artifact
4. **Tests are marked as skipped, not failed** — they don't block merges

During nightly re-recording, the HAR files of specs with soft failures are left out of the commit, so replay keeps the last good recording, and the post lists the skips under Backend (FYI) (see [Nightly re-recording](#nightly-re-recording)).

## Common Pitfalls

**Server restarts during tests** — Use `yarn dev:test` (not `yarn dev`). The `nodemon` watcher in `yarn dev` sees `playwright-report/` and `test-results/` changes and restarts the server mid-test.

**Global setup fails with "Missing provider credentials in environment variables"** (or "Missing user credentials") — Ensure `.env.local` has `PROVIDER_EMAIL`, `PROVIDER_PASSWORD`, `USER_EMAIL` and `USER_PASSWORD` set. Replay also needs the user credentials, because sign-in is always live.

**Replay stops in global setup with `[ApiFixture] Missing key "globalState"`** — The HAR submodule is not checked out, so the saved global state is missing. Run `git submodule update --init tests/fixtures/hars`.

**Every test is skipped in replay** — The tests were never recorded, or your checkout of `tests/fixtures/hars` does not contain their HAR files (see [Replay troubleshooting](#replay-troubleshooting)).

**Instance creation times out** — The default `waitForStatus` timeout is 10 minutes, and `tests/deployments/instances/helm-instance.spec.ts` raises its test timeout to 20 minutes. In record mode the other deployment tests have 16 minutes, so the per-test sign-in, the instances page's 3-minute load and a full status poll end in a `[backend]` skip rather than a test timeout. Outside replay a poll that would outlast the test stops a minute before the test's timeout (`stopped polling after <N> s to fit the test's time budget`), so a test that polls twice is skipped the same way. In replay each test has 60 seconds; a replayed test that still polls for minutes is missing responses, so re-record it. If live runs keep timing out, the backend may be degraded; this is caught as a `BackendError` and skipped.

**Service Offering not found in operational-tests** — Outside replay, the spec's instance fixture lists the service offerings itself with `UserAPIClient.listServiceOffering()` (`test-utils/user-api-client.ts`), which tries up to 3 times, 10 seconds apart, when the backend fails. The list keeps only `SaaSBuilder` services whose name contains the current `date` stamp or that are less than 2 hours old, so this fails when `global-setup` could not create the services.

**Reading an `/api/action` request body in record mode** — In record mode, `request.postData()` is null for protected `/api/action` calls: `src/api/client.ts` clones those requests to retry them after a token refresh, and Playwright cannot see the body of a cloned request. Never add a `page.route` in a recorded spec or page object just to read a body. While any page route is installed, Chromium intercepts every request on the page and the HAR keeps their bodies, and replay serves a body-matched entry before earlier entries without one, which reorders the replay: the list refetched after a Stop, already `STOPPING`, would answer the next page load. Match on the endpoint and the request order instead, as `InstancesPage.confirmAction` does.

**Stale services accumulating** — `global-teardown` deletes all `SaaSBuilder *` services older than 2 hours as a safety net, even if they weren't created by the current run.

**Local HAR changes disappeared** — `yarn record` resets the submodule to the HAR repository's `master` when that branch has moved, discarding unpushed local recordings. Push (or copy) recordings you want to keep before recording again.
