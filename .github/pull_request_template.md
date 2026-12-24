## Summary

<!-- What does this change and why? Link the issue if there is one. -->

## How it was tested

<!-- Commands you ran, pages you checked, and before/after screenshots for UI changes. -->

PR review skill: not run yet

<!-- Needed when the pull request changes app code: run the pr-review skill (Claude Code: /pr-review, Codex: $pr-review) and replace the line above with the one it gives you. CI looks for it. If you don't use an AI tool, ask a maintainer to run it. When the pull request changes no app code, delete the line. -->

## Checklist

- [ ] One concern per pull request; no unrelated refactors or formatting changes.
- [ ] `yarn lint`, `yarn typecheck`, `yarn check:guardrails --base origin/master`, `yarn check:decisions` and `yarn build` pass.
- [ ] Every rule that this adds or changes is in the "Key decisions" table of the page's `FEATURE.md`.
- [ ] UI changes include before/after screenshots and follow `.agents/skills/ui-and-styling/SKILL.md` (shared components, theme colors, white-label safe).
- [ ] New or changed Playwright specs are discovered (`yarn check:playwright-discovery`) and ship with recorded HAR files and a bumped `tests/fixtures/hars` pointer (or you asked a maintainer to record them).
- [ ] Changes to shared components, `src/api/`, `next.config.js`, `tsconfig.json`, `package.json`, workflows or the HAR submodule pointer are listed above.
- [ ] Regenerated API types are in their own pull request.
- [ ] No entries added to `eslint.migration-allowlists.cjs`, and no `eslint-disable` or inline `/* eslint */` config comment for guardrail rules.
