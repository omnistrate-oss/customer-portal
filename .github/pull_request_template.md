<!--
This repository is public.

Do not include private customer names, support tickets, incidents, internal
communications, private repository links, credentials, production data,
internal environment details, or unsanitized logs and screenshots. Use public
references and sanitized or synthetic data only.
-->

# <Concise pull request title>

<!--
Replace this heading with a proposed title that describes the outcome of the
change. Do not add a Pull Request Type section.
-->

## Summary

<!--
Explain what changed, why it changed, and how it works. Include enough
behavioral and implementation context for a reviewer to understand and
evaluate the change without reconstructing its purpose from the code. Link a
public issue when applicable.
-->

## Key Decisions

<!--
Describe important product, business-logic, workflow, role, validation,
compatibility, or technical decisions and their reasons. Keep the decisions
easy to read. If no significant decisions were required, state "Not applicable."

For a new feature or major enhancement, keep this section consistent with the
public-safe KEY_DECISIONS.md in the owning route or feature-area folder.
-->

## Root Cause Analysis

<!--
Required for bug fixes. Remove this section otherwise.

Reference only public issues, pull requests, or commits. Do not include private
incident, customer, support-ticket, or internal discussion details.
-->

- **Classification:** Implementation bug / Regression
- **Root cause:**
- **Introduced by:**
- **Why existing coverage did not detect it:**

## Impact Analysis

<!--
Describe all directly and indirectly affected areas. Consider:

- Existing user workflows and natural next actions
- Relevant roles, permissions, modes, and states
- Validation and submitted payloads
- API requests, cache updates, and persisted readback
- Shared components and related features
- Integrations and backend dependencies
- Upgrade and backward-compatibility impact
- Responsive behavior for visible changes
- Shared code, configuration, CI, dependencies, or workflows
-->

## User Stories Covered

<!--
Optional. Include only when there are meaningful user-centered outcomes to
describe; remove this section otherwise.

Describe what a user can accomplish or experience, including relevant
permissions, negative paths, and important edge cases. Do not list
implementation details, table alignment, internal architecture, or test
coverage as user stories.
-->

## Validation

<!--
Describe how the change and all impacted areas were validated. Include:

- Whether existing Playwright tests were updated or new tests were added
- The workflows, roles, states, and negative paths covered
- Commands run and their results
- Playwright HAR record/replay status
- Whether the tests/fixtures/hars pointer was updated
- Any manual validation performed

If HAR recording requires maintainer access, state that clearly. If no
automated coverage changed, explain why. If mocked tests were used instead of
live-backed HAR record/replay, explain why live-backed testing was not suitable.
-->

## Screenshots

<!--
For visible UI changes, provide sanitized before-and-after screenshots. Include
relevant roles, states, screen sizes, and a non-default provider brand color
when applicable. Do not include customer, production, or personal data.

For non-visual changes, state "Not applicable - no visible UI changes."
-->

## Checklist

- [ ] This pull request contains one concern and no unrelated refactoring or formatting.
- [ ] The description accurately represents the final diff and validation performed.
- [ ] No private customer, incident, employee, environment, credential, or production information is included.
- [ ] For code changes, `yarn lint`, `yarn typecheck`, `yarn check:guardrails --base origin/master`, and `yarn build` pass.
- [ ] Visible UI changes include sanitized before-and-after screenshots and follow the repository's white-label and shared-component guidance.
- [ ] New or changed Playwright specs pass `yarn check:playwright-discovery`.
- [ ] Playwright changes include recorded HARs and an updated `tests/fixtures/hars` pointer, or maintainer recording is explicitly requested.
- [ ] Changes to shared components, `src/api/`, `src/server/`, `pages/api/`, configuration, dependencies, workflows, or the HAR pointer are described above.
- [ ] A new feature or major enhancement includes an up-to-date, public-safe `KEY_DECISIONS.md` in its owning route or feature-area folder.
- [ ] Regenerated API types are isolated in a separate pull request.
- [ ] No guardrail allowlist entries, `eslint-disable` comments, or inline ESLint configurations were added.
