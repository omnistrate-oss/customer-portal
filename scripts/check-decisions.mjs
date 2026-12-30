#!/usr/bin/env node
/**
 * The decisions of a feature live in the "Key decisions" table of its FEATURE.md.
 *
 *   yarn check:decisions                checks these tables: IDs, columns, and that the code they name exists
 *   yarn check:decisions --base <ref>   lists the decisions about the code that changed since <ref>
 *
 * The list uses the tables as they were at <ref>, so it also shows a row that this change edits or removes.
 * It looks at the working tree, or at a commit with --head <ref>. CI posts it as a comment on pull requests.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

process.chdir(join(dirname(fileURLToPath(import.meta.url)), ".."));

const { base, head } = parseArgs({ options: { base: { type: "string" }, head: { type: "string" } } }).values;

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

/** Files called `name` in any folder, in the commit `ref` or in the working tree. */
const findFiles = (name, ref) =>
  (ref
    ? git("ls-tree", "-r", "-z", "--name-only", ref)
    : git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
  )
    .split("\0")
    .filter((file) => posix.basename(file) === name && (ref || existsSync(file)));

const read = (file, ref) => (ref ? git("show", `${ref}:${file}`) : readFileSync(file, "utf8"));

/** Rows of the "Key decisions" table, as arrays of cells. */
const parseTable = (markdown) =>
  (markdown.split(/^## Key decisions[ \t]*\r?$/im)[1] ?? "")
    .split(/^(?:## |---)/m)[0]
    .split(/\r?\n/)
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .replace(/^\||\|\s*$/g, "")
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim().replaceAll("\\|", "|"))
    )
    .filter(([id]) => id !== "ID" && !/^:?-+:?$/.test(id));

/** Paths in backticks: each can start at the feature's folder or at the root of the repository. */
const codePaths = (file, cell = "") =>
  [...cell.matchAll(/`([^`]+)`/g)].map(([, path]) => [posix.join(posix.dirname(file), path), posix.normalize(path)]);

const checkTables = () => {
  const failures = [];
  for (const file of findFiles("FEATURE.md")) {
    const ids = new Set();
    const markdown = read(file);
    const rows = parseTable(markdown);
    const written = markdown.match(/^[ \t]*\|?[ \t]*KD-\d+[ \t]*\|/gm) ?? [];
    if (written.length > rows.length)
      failures.push(
        `${file}: has a KD row that is not read. Put every row in the table under "## Key decisions", and start each row with |.`
      );
    for (const cells of rows) {
      const [id, intended, why, where] = cells;
      const fail = (message) => failures.push(`${file}: ${id} ${message}`);
      if (cells.length !== 4) {
        fail(`has ${cells.length} columns instead of 4. Inside a cell, write | as \\|.`);
        continue;
      }
      if (!/^KD-[1-9]\d*$/.test(id)) fail("should be an ID like KD-1.");
      if (ids.has(id)) fail("is used twice. Give the newer row the next free number.");
      ids.add(id);
      if (!intended || !why) fail('needs both "What is intended" and "Why".');
      const paths = codePaths(file, where);
      if (paths.length === 0)
        fail("names no code. Put the path of the file it is about in backticks, in the last column.");
      for (const candidates of paths) {
        if (!candidates.some((path) => existsSync(path))) fail(`names \`${candidates[1]}\`, which does not exist.`);
      }
    }
  }
  for (const file of [...findFiles("KEY_DECISIONS.md"), ...findFiles("DECISIONS.md")]) {
    failures.push(
      `${file}: move its rows to the "Key decisions" table in the feature's FEATURE.md and delete this file.`
    );
  }
  return failures;
};

const listDecisions = () => {
  const from = git("merge-base", base, head ?? "HEAD").trim();
  const diff = git("diff", "--name-status", "-M", from, ...(head ? [head] : []))
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t").slice(1)); // [path], or [old path, new path]
  const movedTo = new Map(diff.filter((paths) => paths.length === 2));
  const isTouched = (path) => diff.flat().some((name) => `${name}/`.startsWith(`${path.replace(/\/$/, "")}/`));
  const existing = new Set(findFiles("FEATURE.md", head));

  return findFiles("FEATURE.md", from).flatMap((file) => {
    const markdown = read(file, from);
    const newFile = movedTo.get(file) ?? file;
    const rowsNow = new Map(
      parseTable(existing.has(newFile) ? read(newFile, head) : "").map((cells) => [cells[0], cells])
    );
    const decisions = parseTable(markdown).flatMap(([id, intended, why, where]) => {
      const now = rowsNow.get(id);
      const files = codePaths(file, where).filter((candidates) => candidates.some(isTouched));
      const changes = [
        files.length > 0 && `changed: ${files.map(([, path]) => `\`${path}\``).join(", ")}`,
        !now && "row removed from this file",
        now && (now[1] !== intended || now[2] !== why) && "row edited",
      ].filter(Boolean);
      return changes.length > 0 ? [{ id, intended, why, changes: changes.join("; ") }] : [];
    });
    return decisions.length > 0 ? [{ title: markdown.match(/^# (.+)/m)?.[1] ?? file, file, decisions }] : [];
  });
};

if (base === undefined) {
  const failures = checkTables();
  for (const failure of failures) console.error(`✗ ${failure}`);
  if (failures.length > 0) process.exit(1);
  console.log("✓ Key decisions OK");
} else {
  const features = listDecisions();
  // Nobody reads a long comment, so a long list leaves out the reasons.
  const withReasons = features.flatMap(({ decisions }) => decisions).length <= 5;
  const describe = ({ id, intended, why, changes }) =>
    `- **${id}** (${changes}): ${intended}${withReasons ? `\n  - Why: ${why}` : ""}`;

  if (features.length > 0) {
    console.log(
      [
        "This change touches code that has key decisions. Check that each of them still holds. " +
          "If one should change, update its row in the same pull request." +
          (withReasons ? "" : " The reasons are in the tables."),
        ...features.map(
          ({ title, file, decisions }) => `**${title}** (\`${file}\`)\n\n${decisions.map(describe).join("\n")}`
        ),
      ].join("\n\n")
    );
  } else {
    console.error("No key decision names a file that this change touches.");
  }
}
