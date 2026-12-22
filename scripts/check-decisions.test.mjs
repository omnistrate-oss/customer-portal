// Runs scripts/check-decisions.mjs in a small temporary repository: `yarn test:decisions`.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "check-decisions.mjs");
const RECORD = `# Decisions

## Records

### AB-1 · Customer Portal · A custom portal needs SMTP

- **Intended:** A custom portal can't be saved without SMTP.
- **Why:** Sign-up emails go through it.
- **Do not:** Make SMTP optional. Customers would get no emails.
- **Decided in:** https://example.com/pull/1
- **Status:** Active
`;
const CODE = `export const canSave = (portal) => {
  // Decision AB-1: Sign-up emails go through SMTP, so it is required.
  if (portal.isCustom && !portal.smtp) {
    return false;
  }
  return true;
};
`;
const TEST = `test("needs SMTP", () => {
  // Decision AB-1: Sign-up emails go through SMTP, so it is required.
  expect(canSave({ isCustom: true })).toBe(false);
});
`;

let repo;
const write = (file, text) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
};
const git = (...args) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
const check = (...args) => {
  const env = { ...process.env, GITHUB_ACTIONS: "" };
  const { status, stdout, stderr } = spawnSync("node", ["scripts/check-decisions.mjs", ...args], { cwd: repo, env });
  return { status, output: `${stdout}${stderr}` };
};
const passes = (...args) => {
  const { status, output } = check(...args);
  assert.equal(status, 0, output);
};
const fails = (pattern, ...args) => {
  const { status, output } = check(...args);
  assert.equal(status, 1, `expected a failure like ${pattern}, got: ${output}`);
  assert.match(output, pattern);
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "decisions-"));
  // Git hooks export these, and they would point the commands below at the real repository.
  for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];
  git("init", "-q");
  write("DECISIONS.md", RECORD);
  write("src/portal.ts", CODE);
  write("src/portal.test.ts", TEST);
  mkdirSync(join(repo, "scripts"));
  copyFileSync(SCRIPT, join(repo, "scripts/check-decisions.mjs"));
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "base");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

test("an unchanged repository passes, with and without a base", () => {
  passes();
  passes("--base", "HEAD");
});

test("removing the protected rule fails and shows the reason, and nothing that hides it", () => {
  write("src/portal.ts", "export const canSave = () => true;\n");
  write("src/portal.test.ts", 'test("saves", () => {});\n');
  fails(/^✗ This change touches code that is like this on purpose: AB-1[\s\S]*src\/portal\.ts:3/, "--base", "HEAD");
  fails(/Why: +Sign-up emails go through it/, "--base", "HEAD");
  assert.doesNotMatch(check("--base", "HEAD").output, /protects no code|has no test/);
  write("DECISIONS.md", `${RECORD}- **Last checked:** 22 Dec 2026, removed the rule.\n`);
  fails(/AB-1 protects no code/, "--base", "HEAD");
});

test("changing the rule fails even when the comment stays", () => {
  write("src/portal.ts", CODE.replace("return false", "return portal.isDraft"));
  fails(/like this on purpose: AB-1/, "--base", "HEAD");
});

test("removing only the comment fails", () => {
  write("src/portal.ts", CODE.replace(/ {2}\/\/ Decision.*\n/, ""));
  fails(/like this on purpose: AB-1/, "--base", "HEAD");
});

test("weakening the protected test fails", () => {
  write("src/portal.test.ts", TEST.replace("toBe(false)", "toBeDefined()"));
  fails(/src\/portal\.test\.ts:3/, "--base", "HEAD");
});

test("formatting, a reworded comment and code around the rule don't count", () => {
  write(
    "src/portal.ts",
    CODE.replace("if (portal.isCustom && !portal.smtp) {", "if (\n    portal.isCustom &&\n    !portal.smtp\n  ) {")
      .replace("so it is required", "so src/* can't work without it")
      .replace("return true", "return portal.name.length > 0")
  );
  passes("--base", "HEAD");
});

test("Windows line endings don't count", () => {
  write("src/portal.ts", CODE.replace(/\n/g, "\r\n"));
  passes("--base", "HEAD");
});

test("the text of a JSX element counts, also when its opening tag has several lines", () => {
  const jsx = `export const Save = () => (
  <>
    {/* Decision AB-1: Sign-up emails go through SMTP, so it is required. */}
    <Button
      disabled={!smtp}
    >
      Save
    </Button>
  </>
);
`;
  write("src/save.tsx", jsx);
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "jsx");
  passes("--base", "HEAD");
  write("src/save.tsx", jsx.replace("Save\n    </", "Skip\n    </"));
  fails(/src\/save\.tsx:4/, "--base", "HEAD");
});

test("a longer /* */ comment below the Decision comment doesn't hide the rule", () => {
  const code = CODE.replace("  if (portal", "  /*\n    The backend rejects it too.\n  */\n  if (portal");
  write("src/portal.ts", code);
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "comment");
  passes("--base", "HEAD");
  write("src/portal.ts", code.replace("return false", "return portal.isDraft"));
  fails(/like this on purpose: AB-1/, "--base", "HEAD");
});

test("moving the rule to another file doesn't count", () => {
  renameSync(join(repo, "src/portal.ts"), join(repo, "src/rules.ts"));
  passes("--base", "HEAD");
});

test("a refactor passes once the record says it was checked", () => {
  write("src/portal.ts", CODE.replace("!portal.smtp", "!hasSmtp(portal)"));
  fails(/like this on purpose: AB-1/, "--base", "HEAD");
  write("DECISIONS.md", `${RECORD}- **Last checked:** 22 Dec 2026, moved the SMTP test to a helper.\n`);
  passes("--base", "HEAD");
});

test("a new meaning needs a new link", () => {
  write("src/portal.ts", CODE.replace("return false", "return true"));
  const record = RECORD.replace("can't be saved", "can be saved");
  write("DECISIONS.md", record);
  fails(/AB-1 now says something else/, "--base", "HEAD");
  write("DECISIONS.md", record.replace("pull/1", "pull/2"));
  passes("--base", "HEAD");
});

test("a rule can be withdrawn but its record stays", () => {
  write("src/portal.ts", "export const canSave = () => true;\n");
  write("src/portal.test.ts", "");
  write("DECISIONS.md", RECORD.replace("Status:** Active", "Status:** Withdrawn (#2): the backend sends the emails."));
  passes("--base", "HEAD");
  write("DECISIONS.md", "# Decisions\n\n## Records\n");
  fails(/AB-1 was deleted/, "--base", "HEAD");
});

test("records and comments have to match", () => {
  const cases = [
    [/AB-1 has no "Why"/, () => write("DECISIONS.md", RECORD.replace(/- \*\*Why.*\n/, ""))],
    [/AB-1 has the status "Done"/, () => write("DECISIONS.md", RECORD.replace("Active", "Done"))],
    [/AB-1 needs a link/, () => write("DECISIONS.md", RECORD.replace("https://example.com/pull/1", "a meeting"))],
    [/AB-1 is used twice/, () => write("DECISIONS.md", `${RECORD}\n${RECORD.split("## Records\n")[1]}`)],
    [/superseded by AB-9, which/, () => write("DECISIONS.md", RECORD.replace("Active", "Superseded by AB-9 (#3)"))],
    [/AB-1 no longer applies/, () => write("DECISIONS.md", RECORD.replace("Active", "Withdrawn (#3): not needed"))],
    [/AB-1 has no test/, () => write("src/portal.test.ts", "")],
    [/AB-1 protects no code/, () => write("src/portal.ts", "")],
    [/AB-2 is not in DECISIONS\.md/, () => write("src/portal.ts", CODE.replace("AB-1", "AB-2"))],
    [/say in a few words why/, () => write("src/portal.ts", CODE.replace(/AB-1:.*/, "AB-1:"))],
    [
      /other\.ts:1: put the comment on its own line/,
      () => write("src/other.ts", "save(); // Decision AB-1: we need SMTP\n"),
    ],
    [
      /other\.ts:1: put the comment on its own line/,
      () => write("src/other.ts", "/* Decision AB-1: we need SMTP */ save();\n"),
    ],
    [
      /has to end on the same line/,
      () => write("src/other.ts", "/* Decision AB-1: sign-up emails\ngo through SMTP */\nsave();\n"),
    ],
    [/protects 43 lines/, () => write("src/portal.ts", CODE.replace("    return false;", "    a();\n".repeat(41)))],
    [/decisions now live in DECISIONS\.md/, () => write("src/KEY_DECISIONS.md", "# Old\n")],
  ];
  for (const [pattern, change] of cases) {
    change();
    fails(pattern);
    git("checkout", "-q", ".");
    git("clean", "-qfd");
  }
});

test("a record can say why it has no test", () => {
  write("src/portal.test.ts", "");
  write("DECISIONS.md", `${RECORD}- **Test:** none (needs a real mail server).\n`);
  passes();
});
