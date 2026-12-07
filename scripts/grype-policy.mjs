// Applies the image vulnerability policy to a Grype JSON report.
//
// Policy: a High or Critical finding fails the scan when a fix is available.
// Findings without a fix are reported but do not fail it.
//
// Exceptions live in .github/grype-exceptions.json, for a finding whose fix
// can't be taken yet or that is a false positive. Each entry needs all four
// fields, and stops applying after its `expires` date, so the scan fails again
// until someone reviews it:
//   { "id": "GHSA-xxxx-xxxx-xxxx", "package": "name", "reason": "why", "expires": "2027-01-31" }
//
// Usage: node scripts/grype-policy.mjs --report grype-results.json \
//          --exceptions .github/grype-exceptions.json --label "image name" \
//          [--html grype-results.html] [--summary grype-summary.md]

import fs from "node:fs";
import { parseArgs } from "node:util";

const BLOCKING_SEVERITIES = new Set(["critical", "high"]);
const SEVERITY_RANK = { critical: 5, high: 4, medium: 3, low: 2, negligible: 1, unknown: 0 };
const EXCEPTION_FIELDS = ["id", "package", "reason", "expires"];

const severityOf = (match) => String(match?.vulnerability?.severity || "unknown").toLowerCase();
const fixVersionsOf = (match) => match?.vulnerability?.fix?.versions ?? [];

const describe = (match) => {
  const { vulnerability = {}, artifact = {} } = match;
  const fix = fixVersionsOf(match).length ? `fixed in ${fixVersionsOf(match).join(", ")}` : "no fix available";
  return `${vulnerability.severity} ${artifact.name}@${artifact.version} ${vulnerability.id} (${fix})`;
};

// True only for a calendar date written as YYYY-MM-DD. The round trip rejects
// dates that do not exist, such as 2027-02-30, which would otherwise never expire.
const isRealDate = (value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

/**
 * Sorts a report's High and Critical findings into those that fail the scan,
 * those with no fix, and those covered by an exception. `today` is YYYY-MM-DD.
 */
export const evaluate = (report, exceptions, today) => {
  const invalidExceptions = exceptions.filter(
    (entry) =>
      EXCEPTION_FIELDS.some((field) => typeof entry?.[field] !== "string" || !entry[field].trim()) ||
      !isRealDate(entry.expires)
  );
  const usable = exceptions.filter((entry) => !invalidExceptions.includes(entry));

  const blocking = [];
  const unfixable = [];
  const excepted = [];
  const expiredExceptions = new Set();

  for (const match of report.matches ?? []) {
    if (!BLOCKING_SEVERITIES.has(severityOf(match))) continue;
    if (match.vulnerability?.fix?.state !== "fixed") {
      unfixable.push(match);
      continue;
    }
    const exception = usable.find(
      (entry) => entry.id === match.vulnerability.id && entry.package === match.artifact?.name
    );
    if (exception && exception.expires >= today) {
      excepted.push(match);
      continue;
    }
    if (exception) expiredExceptions.add(exception);
    blocking.push(match);
  }

  return { blocking, unfixable, excepted, invalidExceptions, expiredExceptions: [...expiredExceptions] };
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const renderHtml = (report, label) => {
  const matches = [...(report.matches ?? [])].sort(
    (left, right) => (SEVERITY_RANK[severityOf(right)] || 0) - (SEVERITY_RANK[severityOf(left)] || 0)
  );
  const counts = {};
  for (const match of matches) counts[severityOf(match)] = (counts[severityOf(match)] || 0) + 1;

  const cards = Object.keys(SEVERITY_RANK)
    .map((severity) => `<div class="card"><span>${severity}</span><strong>${counts[severity] || 0}</strong></div>`)
    .join("\n");

  const rows = matches
    .map((match) => {
      const { vulnerability = {}, artifact = {} } = match;
      const url = vulnerability.urls?.[0] || vulnerability.dataSource || "";
      const id = escapeHtml(vulnerability.id);
      return `<tr>
        <td class="${escapeHtml(severityOf(match))}">${escapeHtml(vulnerability.severity || "unknown")}</td>
        <td>${/^https?:\/\//.test(url) ? `<a href="${escapeHtml(url)}">${id}</a>` : id}</td>
        <td>${escapeHtml(artifact.name)}</td>
        <td>${escapeHtml(artifact.version)}</td>
        <td>${escapeHtml(artifact.type)}</td>
        <td>${escapeHtml(fixVersionsOf(match).join(", ") || "No fix reported")}</td>
      </tr>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Grype Vulnerability Report</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 32px; }
  main { max-width: 1200px; margin: 0 auto; }
  .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin: 24px 0; }
  .card { border: 1px solid lightgray; border-radius: 8px; padding: 14px; text-transform: capitalize; }
  .card strong { display: block; font-size: 26px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 10px 12px; border-bottom: 1px solid lightgray; text-align: left; vertical-align: top; }
  /* Each of these is at least 4.5:1 against the white page (WCAG AA). */
  .critical { color: darkred; font-weight: 700; }
  .high { color: firebrick; font-weight: 700; }
  .medium { color: sienna; font-weight: 700; }
</style>
</head>
<body>
<main>
  <h1>Grype Vulnerability Report</h1>
  <p>Image: ${escapeHtml(label)}</p>
  <section class="summary">${cards}</section>
  ${
    matches.length === 0
      ? "<p>No vulnerabilities reported.</p>"
      : `<table>
    <thead><tr><th>Severity</th><th>Vulnerability</th><th>Package</th><th>Version</th><th>Type</th><th>Fix</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`
  }
</main>
</body>
</html>`;
};

const main = () => {
  const { values } = parseArgs({
    options: {
      report: { type: "string" },
      exceptions: { type: "string" },
      label: { type: "string", default: "image" },
      html: { type: "string" },
      summary: { type: "string" },
    },
  });

  if (!fs.existsSync(values.report) || fs.statSync(values.report).size === 0) {
    process.stderr.write(`No Grype report at ${values.report}: the scan did not finish.\n`);
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(values.report, "utf8"));
  const exceptions = JSON.parse(fs.readFileSync(values.exceptions, "utf8"));
  const today = new Date().toISOString().slice(0, 10);
  const result = evaluate(report, exceptions, today);

  if (values.html) fs.writeFileSync(values.html, renderHtml(report, values.label));

  const lines = [];
  const failed = result.blocking.length > 0 || result.invalidExceptions.length > 0;
  if (result.blocking.length > 0) {
    lines.push(`**${values.label}**: ${result.blocking.length} High or Critical findings with a fix available.`);
    // Grype reports a package once per place it is installed; list each finding once.
    const unique = [...new Set(result.blocking.map(describe))];
    lines.push(...unique.slice(0, 15).map((line) => `- ${line}`));
    if (unique.length > 15) lines.push(`- and ${unique.length - 15} more in the report`);
  } else {
    lines.push(`**${values.label}**: no High or Critical findings with a fix available.`);
  }
  for (const entry of result.expiredExceptions) {
    lines.push(`- The exception for ${entry.id} (${entry.package}) expired on ${entry.expires}; review it.`);
  }
  for (const entry of result.invalidExceptions) {
    lines.push(`- Invalid exception ${JSON.stringify(entry)}: it needs ${EXCEPTION_FIELDS.join(", ")} (YYYY-MM-DD).`);
  }
  lines.push(
    `${result.unfixable.length} High or Critical findings have no fix yet (not failing the scan); ${result.excepted.length} are covered by an exception.`
  );

  const summary = lines.join("\n");
  if (values.summary) fs.writeFileSync(values.summary, summary);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n\n`);
  process.stdout.write(`${summary}\n`);
  process.exit(failed ? 1 : 0);
};

if (import.meta.url === `file://${process.argv[1]}`) main();
