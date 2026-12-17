// Builds the nightly recorder's Mattermost post from the record run's Playwright JSON report, and counts the
// backend calls that failed in the portal server's log. The test categories, the backend rules and the layout
// follow the Cloud UI nightly post, adapted to this repository's error messages.
//
// Usage: node scripts/nightly-summary.mjs --report test-results/record-report.json --out test-results/nightly-summary.md
//        node scripts/nightly-summary.mjs --server-log <log of a server started with NODE_DEBUG=fetch>
//
// The summary reads the workflow's PUSH_OUTCOME, HAR_SHA and VALIDATE_OUTCOME, writes the post to --out and to the
// job summary, and sets the step output red=true for a UI failure or a pipeline error. Backend problems are listed
// for information and do not turn the night red.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, stripVTControlCharacters as stripAnsi } from "node:util";

import { sanitizeDiagnostic } from "./har-security.mjs";

// A serial retry can skip a test that failed on an earlier attempt, and a flaky test passes on retry: the last
// failed attempt explains both. Other tests are explained by their last attempt.
const failedAttempt = (test) => test.results?.filter((result) => ["failed", "timedOut"].includes(result.status)).at(-1);
// A failed attempt that never passed is still a failure when a serial retry then skipped the test.
const failedThenSkipped = (test) =>
  test.results?.at(-1)?.status === "skipped" &&
  !test.results.some((result) => result.status === "passed") &&
  !!failedAttempt(test);
const explainingAttempt = (test) => {
  const last = test.results?.at(-1);
  if (!["passed", "skipped"].includes(last?.status ?? "")) return last;
  if (test.expectedStatus === "skipped" && !failedThenSkipped(test)) return last;
  return failedAttempt(test) ?? last;
};
const skipReasons = (test) =>
  (test.annotations ?? []).filter((note) => note.type === "skip").map((note) => stripAnsi(note.description ?? ""));

export const testCategory = (test) => {
  // Playwright also labels intentional skips "expected"; check the skip reason first.
  if (test.expectedStatus === "skipped" && !failedThenSkipped(test)) {
    const reasons = skipReasons(test);
    // The HAR fixture skips the rest of a spec after a backend failure; they are counted with that failure.
    if (reasons.some((reason) => reason.includes("hit a backend failure"))) return "did-not-run";
    return reasons.some((reason) => reason.includes("[backend]")) ? "skip-backend" : "skip-design";
  }
  if (test.status === "expected") return "passed";
  if (test.status === "flaky" && !failedThenSkipped(test)) return "flaky";
  const result = explainingAttempt(test);
  if (!result || result.status === "skipped") return "did-not-run";
  if (result.status === "interrupted") return "interrupted";
  return "failed";
};
// The API clients here report "Failed to <action>: <status> <body>", and Playwright's request log "← <status>".
const HTTP_STATUS = /(?:status|got|returned|Received:?|HTTP|Failed to [^:\n]+:|←)\s*[:=]?\s*(429|5\d\d)\b/i;
const BACKEND =
  /Too Many Requests|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Time-?out|fetch failed|ConnectTimeoutError|UND_ERR_[A-Z_]+|\bE(?:CONNRESET|CONNREFUSED|TIMEDOUT|AI_AGAIN|NOTFOUND)\b|socket hang up|net::ERR_(?:CONNECTION_[A-Z_]+|TIMED_OUT|NAME_NOT_RESOLVED|EMPTY_RESPONSE)|apiRequestContext\.\w+: Timeout \d+ms exceeded/i;
// A connection error to the app's own local server means the server under test went down, not the backend. With an
// HTTP 429 or 5xx the server answered: /api/action answers a backend connection failure with a 500 "fetch failed".
const isAppServerDown = (text) =>
  /net::ERR_(?:CONNECTION_[A-Z_]+|EMPTY_RESPONSE)|ECONNREFUSED|ECONNRESET|socket hang up|fetch failed/.test(text) &&
  /\b(?:localhost|127\.0\.0\.1)\b/.test(text) &&
  !HTTP_STATUS.test(text);
export const isBackendFailure = (test) => {
  const category = testCategory(test);
  const error = explainingAttempt(test)?.error;
  const text = stripAnsi(`${error?.message ?? ""}\n${error?.stack ?? ""}`);
  if (["skip-backend", "interrupted"].includes(category)) return true;
  if (isAppServerDown(text)) return false;
  return (
    error?.name === "BackendError" || /\bBackendError\b/.test(text) || HTTP_STATUS.test(text) || BACKEND.test(text)
  );
};
const diagnostic = (value) => sanitizeDiagnostic(stripAnsi(value)).slice(0, 300);

/** Flattens a Playwright JSON report into one entry per test, with its category and attempt counts. */
export const reportTests = (report) => {
  const tests = [];
  const walk = (suite, titles) => {
    const titlePath = suite.title ? [...titles, suite.title] : titles;
    for (const spec of suite.specs ?? [])
      for (const test of spec.tests ?? []) {
        const result = explainingAttempt(test);
        const ran = (test.results ?? []).filter((attempt) => attempt.status !== "skipped");
        tests.push({
          project: test.projectName,
          file: titlePath[0] || spec.file,
          title: [...titlePath.slice(1), spec.title].join(" › "),
          category: testCategory(test),
          backend: isBackendFailure(test),
          message: diagnostic(result?.error?.message || result?.error?.stack || skipReasons(test).join("; ")),
          failed: ran.filter((attempt) => ["failed", "timedOut"].includes(attempt.status)).length,
          attempts: ran.length,
        });
      }
    for (const child of suite.suites ?? []) walk(child, titlePath);
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  return tests;
};

const BLOCKED = ["failed", "did-not-run", "interrupted", "skip-backend"];
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);
const oneLine = (value) => diagnostic(value).replace(/\s+/g, " ").trim();
// The first line of an error or skip reason, without the prefixes the summary already implies.
const firstLine = (message) =>
  oneLine(
    stripAnsi(message)
      .split("\n")[0]
      .replace(/^(?:Backend)?Error:\s*/, "")
      .replace(/^Skipping:\s*/, "")
      .replace(/^\[backend\]\s*/, "")
  );
const groupBy = (items, key) => {
  const groups = new Map();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
};
const specOf = (test) => `${test.project}\0${test.file}`;

export const harStatus = (pushOutcome, sha) => {
  if (pushOutcome !== "success") return "HARs not committed";
  return sha ? `Committed HARs → customer-portal-har-files@${sha.slice(0, 7)}` : "No HAR changes to commit";
};

export const nightlySummary = ({ tests, errors, hars, date, run }) => {
  const failed = tests.filter((test) => test.category === "failed" && !test.backend);
  // Tests that lost the app server are one pipeline error, not UI failures.
  const serverDown = failed.filter((test) => isAppServerDown(test.message));
  const ui = failed.filter((test) => !serverDown.includes(test));
  const pipeline = [
    ...errors,
    ...(serverDown.length
      ? [
          `The app server stopped answering: ${plural(serverDown.length, "test")} in ${plural(new Set(serverDown.map(specOf)).size, "spec")} could not reach it (first: ${serverDown[0].file})`,
        ]
      : []),
  ];
  const red = !!(ui.length || pipeline.length);
  const backend = tests.filter((test) => test.backend && BLOCKED.includes(test.category));
  // Every deployment test depends on user-setup, so none of them ran.
  const setupFailed = tests.some((test) => test.project === "user-setup" && test.category === "failed");
  const icon = red ? ":red_circle:" : setupFailed ? ":warning:" : ":white_check_mark:";
  const flaky = tests.filter((test) => test.category === "flaky");
  // A test that didn't run after a failure or backend block is counted on the first line of its spec.
  const leads = new Map();
  for (const test of [...serverDown, ...ui, ...backend]) if (!leads.has(specOf(test))) leads.set(specOf(test), test);
  const didNotRun = tests.filter((test) => test.category === "did-not-run");
  const later = (test) => {
    const count =
      leads.get(specOf(test)) === test ? didNotRun.filter((other) => specOf(other) === specOf(test)).length : 0;
    return count ? ` · ${plural(count, "later test")} did not run` : "";
  };
  const attempts = (test) => ` · ${test.failed} of ${plural(test.attempts, "attempt")} failed`;
  const spec = (file) => `\`${oneLine(file)}\``;
  const title = (test) => oneLine(test.title.split(" › ").at(-1) ?? test.title);
  const cause = (test) => firstLine(test.message) || test.category;
  const sections = (fit) => [
    ["Pipeline", pipeline.map((error) => fit(oneLine(error), 200))],
    [
      "UI failures",
      ui.map(
        (test) =>
          `${spec(test.file)} › ${fit(title(test), 90)}: ${fit(firstLine(test.message) || "failed", 140)}${attempts(test)}${later(test)}`
      ),
    ],
    // Backend causes are never clipped, so instance IDs stay whole.
    [
      "Backend (FYI)",
      groupBy(backend, (test) => `${specOf(test)}\0${cause(test)}`).map(
        (same) => `${spec(same[0].file)} (${plural(same.length, "test")}): ${cause(same[0])}${later(same[0])}`
      ),
    ],
    [
      "Did not run, no failure recorded in the spec",
      groupBy(
        didNotRun.filter((test) => !leads.has(specOf(test))),
        specOf
      ).map((same) => `${spec(same[0].file)}: ${fit(same.map(title).join("; "), 200)}`),
    ],
    [
      "Skipped by design",
      groupBy(
        tests.filter((test) => test.category === "skip-design"),
        (test) => `${specOf(test)}\0${cause(test)}`
      ).map(
        (same) =>
          `${spec(same[0].file)} (${plural(same.length, "test")}): ${fit(firstLine(same[0].message) || "no reason given", 140)}`
      ),
    ],
    [
      "Flaky",
      flaky.map((test) => {
        const code = test.message.match(HTTP_STATUS)?.[1];
        const tag = test.backend ? ` (backend${code ? `: HTTP ${code}` : ""})` : "";
        return `${spec(test.file)} › ${fit(title(test), 90)}${tag}${attempts(test)}`;
      }),
    ],
  ];
  const counts = [
    pipeline.length && plural(pipeline.length, "pipeline error"),
    ui.length && plural(ui.length, "UI failure"),
    backend.length && `${plural(new Set(backend.map(specOf)).size, "spec")} blocked by the backend`,
    flaky.length && `${flaky.length} flaky`,
  ].filter(Boolean);
  const lines = [
    `# ${icon} Customer Portal nightly HARs ${date}`,
    "",
    `${hars} · [View run](${run})`,
    ...(counts.length ? [counts.join(" · ")] : []),
    ...(setupFailed ? [":warning: user-setup failed on every attempt, so no deployment test ran."] : []),
    "",
  ];
  // Mattermost gets at most 15 clipped lines per section; the GitHub job summary also gets every trimmed section.
  const details = [];
  const full = sections((value) => value);
  for (const [index, [heading, items]] of sections(clip).entries()) {
    if (!items.length) continue;
    lines.push(`## ${heading}`, ...items.slice(0, 15).map((item) => `- ${item}`));
    if (items.length > 15) lines.push(`…and ${items.length - 15} more`);
    lines.push("");
    const all = full[index][1];
    if (all.some((item, position) => position >= 15 || item !== items[position]))
      details.push(`## ${heading} (full)`, ...all.map((item) => `- ${item}`), "");
  }
  return {
    red,
    markdown: lines.join("\n").trimEnd() + "\n",
    details: details.length ? details.join("\n").trimEnd() + "\n" : "",
  };
};

// With NODE_DEBUG=fetch, Node logs every request the server sends, for example:
//   FETCH 1234: received response to GET https://<backend>/2022-09-01-00/service-offering?environmentType=DEV - HTTP 400
//   FETCH 1234: request to GET https://<backend>/2022-09-01-00/subscription errored - other side closed
// Failures are counted by method, API name (the path segment after the version) and status, so no ID, query
// string or body is printed: this repository's job logs are public.
const FETCH = /^FETCH \d+: (?:received response to (\S+) (\S+) - HTTP (\d{3})|request to (\S+) (\S+) errored - )/gm;
export const apiFailures = (log) => {
  let responses = 0;
  const counts = new Map();
  for (const match of log.matchAll(FETCH)) {
    const api = (match[2] ?? match[5]).split("?")[0].match(/\/2022-09-01-00\/+([a-z][a-z-]*)/)?.[1];
    if (!api) continue;
    if (match[3]) responses++;
    if (match[3] && Number(match[3]) < 400) continue;
    const key = `${match[1] ?? match[4]} ${api} ${match[3] ?? "error"}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (!responses && !counts.size)
    return "No backend calls in the portal server log; was the server started with NODE_DEBUG=fetch?";
  if (!counts.size) return `No failed backend calls among ${plural(responses, "response")} in the portal server log.`;
  return [
    `Failed backend calls in the portal server log, out of ${plural(responses, "response")}:`,
    ...[...counts]
      .sort(([a, first], [b, second]) => second - first || a.localeCompare(b))
      .map(([key, count]) => `  ${key} ×${count}`),
  ].join("\n");
};

const main = () => {
  const { values } = parseArgs({
    options: { report: { type: "string" }, out: { type: "string" }, "server-log": { type: "string" } },
  });
  const log = values["server-log"];
  if (log) {
    process.stdout.write(`${existsSync(log) ? apiFailures(readFileSync(log, "utf8")) : `No server log at ${log}.`}\n`);
    return;
  }
  if (!values.report || !values.out)
    throw new Error("Usage: nightly-summary.mjs --report <report.json> --out <summary.md> | --server-log <file>");
  let report;
  try {
    report = JSON.parse(readFileSync(values.report, "utf8"));
  } catch {
    report = undefined;
  }
  const errors = [
    ...(report
      ? (report.errors ?? []).map(
          (error) => firstLine(error.message ?? error.value ?? "") || "Playwright reported an error outside the tests"
        )
      : ["No Playwright report: the run stopped before the tests finished"]),
    ...(process.env.VALIDATE_OUTCOME === "failure" ? ["Recorded HARs failed validation"] : []),
    ...(process.env.PUSH_OUTCOME === "failure" ? ["HAR push failed"] : []),
  ];
  const { GITHUB_SERVER_URL = "https://github.com", GITHUB_REPOSITORY = "omnistrate-oss/customer-portal" } =
    process.env;
  const summary = nightlySummary({
    tests: report ? reportTests(report) : [],
    errors,
    hars: harStatus(process.env.PUSH_OUTCOME, process.env.HAR_SHA),
    date: new Date().toISOString().slice(0, 10),
    run: `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID ?? "local"}`,
  });
  // test-results/ doesn't exist when the run failed before Playwright started.
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, summary.markdown);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [summary.markdown, summary.details].filter(Boolean).join("\n"));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `red=${summary.red}\n`);
  process.stdout.write(summary.markdown);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
