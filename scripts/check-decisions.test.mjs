// Runs scripts/check-decisions.mjs in a small temporary repository: `yarn test:decisions`.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "check-decisions.mjs");
const FEATURE = "src/features/Billing/FEATURE.md";
const HEADER = `# Billing

## Overview

| Not | a | decision | \`table\` |

## Key decisions

| ID | What is intended | Why | Decided in, code |
| --- | --- | --- | --- |
`;
const HIGHEST_DAY =
  "| KD-1 | The highest day, not the sum. | We charge for the peak. | [#1](https://example.com/1), `utils.ts` |";
const ONE_LIST =
  "| KD-2 | The request leaves out `a\\|b`. | The answer was too large. | [#2](https://example.com/2), `./src/api/cells.ts`, `hooks/` |";
const FOOTER =
  "\n\n### Open decisions\n\n- None.\n\n---\n\n## Usage\n\n| ID | Scenario |\n|---|---|\n| 1a | Not a decision |\n";
const table = (...rows) => HEADER + rows.join("\n") + FOOTER;

let repo;
const write = (file, text) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
};
const move = (from, to) => {
  mkdirSync(dirname(join(repo, to)), { recursive: true });
  renameSync(join(repo, from), join(repo, to));
};
const git = (...args) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
const commit = () => {
  git("add", "--all");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "x");
};
const run = (...args) => spawnSync("node", ["scripts/check-decisions.mjs", ...args], { cwd: repo, encoding: "utf8" });
const fails = (pattern) => {
  const { status, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, pattern);
};
const list = (...args) => {
  const { status, stdout, stderr } = run("--base", "base", ...args);
  assert.equal(status, 0, stderr);
  return stdout;
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "decisions-"));
  // Git hooks export these, and they would point the commands below at the real repository.
  for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];
  git("init", "-q");
  write(FEATURE, table(HIGHEST_DAY, ONE_LIST));
  write("src/features/Billing/utils.ts", "export const total = (days: number[]) => Math.max(...days);\n");
  write("src/features/Billing/hooks/useUsage.ts", "export const useUsage = () => null;\n");
  write("src/features/Billing/Billing.tsx", "export const Billing = () => null;\n");
  write("src/api/cells.ts", "export const params = { short: true };\n");
  mkdirSync(join(repo, "scripts"));
  copyFileSync(SCRIPT, join(repo, "scripts/check-decisions.mjs"));
  commit();
  git("branch", "base");
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

test("accepts a correct table", () => {
  assert.equal(run().status, 0);
});

test("rejects a table that nobody could rely on", () => {
  for (const [row, message] of [
    [HIGHEST_DAY, /KD-1 is used twice/],
    ["| 3 | Rule. | Reason. | `utils.ts` |", /should be an ID like KD-1/],
    ["| KD-3 | Rule. | | `utils.ts` |", /needs both/],
    ["| KD-3 | Rule. | Reason. | [#3](https://example.com/3) |", /names no code/],
    ["| KD-3 | Rule. | Reason. | `gone.ts` |", /names `gone\.ts`, which does not exist/],
    ["| KD-3 | a|b | Reason. | `utils.ts` |", /has 5 columns instead of 4/],
    ["KD-3 | Rule. | Reason. | `utils.ts` |", /has a KD row that is not read/],
  ]) {
    write(FEATURE, table(HIGHEST_DAY, ONE_LIST, row));
    fails(message);
  }
});

test("rejects a second file for decisions", () => {
  write("src/features/Billing/KEY_DECISIONS.md", "# Decisions\n");
  fails(/Billing\/KEY_DECISIONS\.md: move its rows/);
});

test("lists only the decisions about the changed code", () => {
  write("src/features/Billing/Billing.tsx", "export const Billing = () => 1;\n");
  assert.equal(list(), "");

  write("src/features/Billing/utils.ts", "export const total = (days: number[]) => days.length;\n");
  assert.match(list(), /\*\*Billing\*\*/);
  assert.match(
    list(),
    /\*\*KD-1\*\* \(changed: `utils\.ts`\): The highest day, not the sum\.\n {2}- Why: We charge for the peak\./
  );
  assert.doesNotMatch(list(), /KD-2/);
});

test("finds code outside the feature, in a named folder and under its old name", () => {
  write("src/api/cells.ts", "export const params = {};\n");
  assert.match(list(), /KD-2\*\* \(changed: `src\/api\/cells\.ts`\): The request leaves out `a\|b`\./);
  git("checkout", "-q", ".");

  write("src/features/Billing/hooks/useUsage.ts", "export const useUsage = () => 1;\n");
  assert.match(list(), /KD-2\*\* \(changed: `hooks\/`\)/);
  git("checkout", "-q", ".");

  move("src/features/Billing/utils.ts", "src/features/Billing/totals.ts");
  git("add", "--all");
  assert.match(list(), /KD-1\*\* \(changed: `utils\.ts`\)/);
});

test("shows the old text of a row that the change removes or edits", () => {
  write(FEATURE, table(HIGHEST_DAY.replace("highest day, not the sum", "sum of the days")));
  assert.match(
    list(),
    /KD-1\*\* \(row edited\): The highest day, not the sum\.[\s\S]*KD-2\*\* \(row removed from this file\)/
  );
});

test("leaves out the reasons when the list is long", () => {
  write(FEATURE, table(HIGHEST_DAY, ONE_LIST, ...[3, 4, 5, 6, 7].map((n) => HIGHEST_DAY.replace("KD-1", `KD-${n}`))));
  commit();
  git("branch", "-f", "base");
  write("src/features/Billing/utils.ts", "export const total = () => 0;\n");
  assert.match(list(), /The reasons are in the tables\.[\s\S]*KD-7/);
  assert.doesNotMatch(list(), /Why:/);
});

test("follows a feature folder that was renamed", () => {
  move("src/features/Billing", "src/features/Usage");
  commit();
  assert.doesNotMatch(list(), /row removed/);
});

test("can look at a commit instead of the working tree", () => {
  write("src/api/cells.ts", "export const params = {};\n");
  commit();
  git("checkout", "-q", "base");
  assert.equal(list(), "");
  assert.match(list("--head", "HEAD@{1}"), /KD-2/);
});
