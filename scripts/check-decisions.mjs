#!/usr/bin/env node
/**
 * Stops a change from quietly undoing behaviour that is intended but looks like a bug.
 *
 *   yarn check:decisions                 checks DECISIONS.md and the comments that point to it
 *   yarn check:decisions --base <ref>    also checks the code under those comments against <ref>
 *
 * A comment on its own line protects the statement below it:
 *
 *   // Decision ABC-1: a custom portal sends its emails through SMTP, so it can't work without it.
 *   if (isCustomPortal && !hasSmtp) return "SMTP is required";
 *
 * When that statement changes or loses its comment, its record in DECISIONS.md must change in the same pull request.
 * Formatting changes and moves to another file don't count.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// Repo-specific settings. This script is identical in another repository except for CONFIG; keep the copies in sync.
const CONFIG = {
  prefix: "CP", // Of this repository's records, for the examples in the messages.
  // Links that some readers of this repository can't open; null when everyone can.
  privateLink: /\bomnistrate\/[\w.-]+(?:\/|#\d)/i,
};

process.chdir(join(dirname(fileURLToPath(import.meta.url)), ".."));

const LOG = "DECISIONS.md";
const REQUIRED_FIELDS = ["Intended", "Why", "Do not", "Decided in", "Status"];
const MAX_PROTECTED_LINES = 40;
const ID = "[A-Z]{2,6}-[1-9][0-9]*";
const MENTION = new RegExp(`\\bDecision ${ID}\\b`);
const MARKER = new RegExp(`^\\s*(?://|/\\*+|\\{\\s*/\\*|\\*|#)\\s*Decision (${ID}):(.*)$`);
const HEADING = new RegExp(`^### (${ID}) [·-] (.+)$`, "m");
const STATUS = new RegExp(
  `^(?:Active|Unconfirmed: \\S.+|Superseded by (${ID}) \\(.*#\\d+.*\\)|Withdrawn \\(.*#\\d+.*\\): \\S.+)$`,
  "s"
);
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*|\{\s*\/\*|#\s)/;
const OPEN_BLOCK_COMMENT = /^\s*\{?\s*\/\*(?!.*\*\/)/;
const CLOSING_LINE = /^\s*(?:[}\])]|\/?>|<\/)/;
const OPENS_AGAIN = /(?:[{([?:]|=>|&&|\|\||^\s*>)\s*$/;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)tests\//;
const CODE_FILES = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "css", "yml", "yaml", "sh"].map((type) => `*.${type}`);

const failures = [];
const fail = (message, file, line) => failures.push({ message, file, line });
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const squash = (text = "") => text.replace(/\s+/g, " ").trim();

/** Records by ID: "### ABC-1 · Page · Title", then one "- **Field:** text" per field. */
const parseRecords = (markdown) => {
  const records = new Map();
  for (const text of (markdown.split(/^## Records\s*$/m)[1] ?? "").split(/^(?=### )/m).slice(1)) {
    const [, id, title] = text.match(HEADING) ?? [];
    const fields = Object.fromEntries(
      text
        .split(/^- \*\*/m)
        .slice(1)
        .map((part) => [part.split(":**")[0], squash(part.split(":**").slice(1).join(":**"))])
    );
    if (!id)
      fail(`${LOG}: "${text.split("\n")[0]}" should look like "### ${CONFIG.prefix}-1 · Page · What the user sees".`);
    else if (records.has(id)) fail(`${LOG}: ${id} is used twice. Give the newer record the next free number.`);
    else records.set(id, { id, title, fields, text: squash(text) });
  }
  return records;
};

/** The statement under a comment, without formatting: the next line, its deeper lines and its closing line. */
const protectedCode = (lines, commentIndex) => {
  let index = commentIndex + 1;
  while (index < lines.length && (!lines[index].trim() || COMMENT_LINE.test(lines[index]))) {
    // The inner lines of a /* */ comment need not start with "*", so skip to its last line.
    if (OPEN_BLOCK_COMMENT.test(lines[index])) {
      while (index + 1 < lines.length && !lines[index].includes("*/")) index++;
    }
    index++;
  }
  const line = index + 1;
  const code = [lines[index] ?? ""];
  const indent = code[0].search(/\S/);
  for (index++; index < lines.length; index++) {
    const depth = lines[index].search(/\S/);
    if (depth !== -1 && depth <= indent && (depth < indent || !CLOSING_LINE.test(lines[index]))) break;
    code.push(lines[index]);
    if (depth === indent && !OPENS_AGAIN.test(lines[index])) break;
  }
  const statements = code.filter((codeLine) => codeLine.trim() && !COMMENT_LINE.test(codeLine));
  return {
    line,
    size: statements.length,
    code: statements
      .join("")
      .replace(/\s/g, "")
      .replace(/,(?=[)\]}])/g, ""),
  };
};

/** Every "Decision ABC-1: reason" comment in the working tree, or in the commit `ref`. */
const findMarkers = (ref) => {
  let files = "";
  try {
    const where = ref ? ["-e", `Decision ${ID}`, ref] : ["--untracked", "-e", `Decision ${ID}`];
    files = git("grep", "-lzE", ...where, "--", ...CODE_FILES, ":!scripts/check-decisions*");
  } catch (error) {
    if (error.status !== 1) throw error; // 1: nothing matched
  }
  return files
    .split("\0")
    .filter(Boolean)
    .flatMap((name) => {
      const file = ref ? name.slice(ref.length + 1) : name;
      const lines = (ref ? git("show", name) : readFileSync(file, "utf8")).split(/\r?\n/);
      return lines.flatMap((text, index) => {
        if (!MENTION.test(text)) return [];
        // A /* comment has to end this line: text below it or code after it would hide the code to protect.
        const hidesCode = /^\s*\{?\s*\/\*/.test(text) && !/\*\/\}?\s*$/.test(text);
        const [, id, words] = (hidesCode ? null : text.match(MARKER)) ?? [];
        const reason = words?.replace(/\*\/\}?\s*$/, "").trim();
        return [{ file, id, reason, commentLine: index + 1, ...protectedCode(lines, index) }];
      });
    });
};

let baseRef;
try {
  baseRef = parseArgs({ options: { base: { type: "string" } } }).values.base;
  if (baseRef === "") throw new Error("Option '--base <value>' argument missing");
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exit(1);
}

const log = existsSync(LOG) ? readFileSync(LOG, "utf8") : "";
const records = parseRecords(log);
const markers = findMarkers();
const explained = new Set(); // Records whose code changed. The reason is printed first, and nothing else about them.

if (baseRef !== undefined) {
  const base = git("merge-base", baseRef, "HEAD").trim();
  const oldLog = git("ls-tree", "--name-only", base, LOG).trim() ? git("show", `${base}:${LOG}`) : "";
  const failuresNow = failures.length;
  const oldRecords = parseRecords(oldLog);
  failures.length = failuresNow; // Mistakes in the old log are not this change's.

  const unmatched = [...markers];
  const changed = new Map();
  for (const marker of findMarkers(base)) {
    const match = unmatched.findIndex(({ id, code }) => id === marker.id && code === marker.code);
    if (match === -1) changed.set(marker.id, [...(changed.get(marker.id) ?? []), marker]);
    else unmatched.splice(match, 1);
  }

  for (const [id, old] of oldRecords) {
    const now = records.get(id);
    const places = changed.get(id) ?? [];
    if (!now) {
      fail(`${LOG}: ${id} was deleted. Keep the record and set its Status to "Withdrawn (#123): reason".`);
    } else if (places.length > 0 && now.text === old.text) {
      const [{ file, line }] = places;
      const at = unmatched.find((marker) => marker.id === id && marker.file === file)?.line ?? line;
      explained.add(id);
      fail(
        [
          `This change touches code that is like this on purpose: ${id} · ${old.title}`,
          ...places.map((place) => `    was at ${place.file}:${place.line}`),
          `  Intended:   ${old.fields.Intended}`,
          `  Why:        ${old.fields.Why}`,
          `  Do not:     ${old.fields["Do not"]}`,
          `  Decided in: ${old.fields["Decided in"]}`,
          `  What to do next, whichever is true:`,
          `  - You did not mean to change this: put the code and its comment back.`,
          `  - The behaviour is still the same: add "- **Last checked:** <date>, <what you changed>" to ${id} in ${LOG}.`,
          `  - The behaviour should change, and this was agreed: update ${id}, and link the agreement in "Decided in".`,
          `  - The rule is not needed any more: set the Status of ${id} to "Withdrawn (#123): reason".`,
          `  AI agents: never edit the record only to make this check pass. Ask the user which one is true.`,
        ].join("\n"),
        file,
        at
      );
    } else if (
      places.length > 0 &&
      ["Intended", "Why"].some((field) => now.fields[field] !== old.fields[field]) &&
      now.fields["Decided in"] === old.fields["Decided in"]
    ) {
      fail(`${LOG}: ${id} now says something else. Link where that was agreed in its "Decided in".`);
    }
  }
}

for (const { id, fields } of records.values()) {
  for (const field of REQUIRED_FIELDS) if (!fields[field]) fail(`${LOG}: ${id} has no "${field}".`);
  const [status, successor] = fields.Status?.match(STATUS) ?? [];
  if (fields.Status && !status) {
    fail(
      `${LOG}: ${id} has the status "${fields.Status}". Use "Active", "Unconfirmed: what is not known", ` +
        `"Superseded by ${CONFIG.prefix}-9 (#123)" or "Withdrawn (#123): reason".`
    );
  }
  if (successor && !records.has(successor)) fail(`${LOG}: ${id} is superseded by ${successor}, which does not exist.`);
  if (fields["Decided in"] && !/https:\/\/|#\d+|this PR/.test(fields["Decided in"])) {
    fail(`${LOG}: ${id} needs a link under "Decided in": the PR, task, comment or document where it was agreed.`);
  }
  if (status !== "Active" || explained.has(id)) continue;
  const own = markers.filter((marker) => marker.id === id);
  if (!own.some(({ file }) => !TEST_FILE.test(file))) {
    fail(`${LOG}: ${id} protects no code. Add "// Decision ${id}: reason" above the statement it is about.`);
  }
  if (!own.some(({ file }) => TEST_FILE.test(file)) && !/^none \(.+\)/.test(fields.Test ?? "")) {
    fail(`${LOG}: ${id} has no test. Add the comment above the assertion, or "- **Test:** none (reason)".`);
  }
}

for (const { file, commentLine: line, id, reason, size } of markers) {
  const at = `${file}:${line}`;
  if (!id) {
    fail(
      `${at}: put the comment on its own line above the code, like "// Decision ${CONFIG.prefix}-1: reason". ` +
        `A /* */ comment has to end on the same line. To only mention a record, write its ID without "Decision".`,
      file,
      line
    );
  } else if (!records.has(id)) {
    fail(`${at}: ${id} is not in ${LOG}.`, file, line);
  } else if (/^(Superseded|Withdrawn)/.test(records.get(id).fields.Status)) {
    fail(`${at}: ${id} no longer applies. Remove the comment, or point it to the new record.`, file, line);
  } else if (reason.split(/\s+/).length < 4) {
    fail(`${at}: say in a few words why, after "Decision ${id}:". Not everyone will open ${LOG}.`, file, line);
  } else if (size > MAX_PROTECTED_LINES) {
    fail(`${at}: ${id} protects ${size} lines. Move the comment closer to the line that matters.`, file, line);
  }
}

if (CONFIG.privateLink?.test(log)) {
  fail(`${LOG}: links to a private repository. This repository is public, so describe the decision instead.`);
}
for (const file of git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*KEY_DECISIONS.md")
  .split("\0")
  .filter((name) => name && existsSync(name))) {
  fail(`${file}: decisions now live in ${LOG}. Move the ones that look like bugs there and delete this file.`, file);
}

if (failures.length > 0) {
  for (const { message, file, line } of failures) {
    console.error(`✗ ${message}\n`);
    // Shows the message next to the code in the pull request's Files tab.
    if (process.env.GITHUB_ACTIONS && file && existsSync(file)) {
      const text = message.replace(/%/g, "%25").replace(/\n/g, "%0A");
      console.log(`::error file=${file},line=${line ?? 1},title=${LOG}::${text}`);
    }
  }
  process.exit(1);
}
console.log(`✓ Decisions OK (${records.size} records, ${markers.length} comments)`);
