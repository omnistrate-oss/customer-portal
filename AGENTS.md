# Customer Portal

Rules for everyone changing this repository, people and coding agents alike. This file stays short: the how-to lives in the skills listed below, and lint and CI enforce most rules. If this file and the code disagree, fix the file in the same pull request.

The portal is white-label and self-hostable. SaaS providers deploy it, often from a fork, for their own customers, so everything an end customer sees carries the provider's brand.

**Stack:** Next.js 16 App Router for the UI plus `pages/api` routes as the backend-for-frontend, React 19, MUI 5, TypeScript (`strictNullChecks`), TanStack Query 5 through `openapi-react-query`, Formik + Yup, Tailwind CSS in a few components, Playwright with HAR record/replay, Yarn 4. Install with `YARN_ENABLE_SCRIPTS=false yarn install` (see `README.md`). There is no unit-test runner.

## Non-negotiables

Lint messages start with the guardrail name, for example `[no-axios]`. Existing violations are grandfathered on shrink-only allowlists in `eslint.migration-allowlists.cjs`. New code must comply, including new lines in an allowlisted file: its guardrail is off for that whole file, so lint won't catch them, and reviewers flag them. Never add an allowlist entry, an `eslint-disable` or an inline `/* eslint */` config comment for these rules: `yarn check:guardrails` rejects all three in CI. Keep an emptied list as `[]` instead of deleting it; a new list must start empty too, so grandfathering files under a new guardrail needs a maintainer to override the check. If a rule blocks legitimate code, say so in the pull request instead.

1. **Shared components, not raw MUI or native elements.** Use the wrappers in `src/components/` (`[no-raw-mui]`, `react/forbid-elements`).
2. **Theme colors, never hex; no CSS modules.** The brand color comes only from `theme.palette.primary`, because each provider sets their own (`[no-hex-colors]`, `[no-css-modules]`).
3. **Typography from the `Text` scale.** Never override font size, weight or line height (`[no-text-font-override]`).
4. **Icons in `src/components/Icons/`.** Until the team revisits icons, a new icon is a component at `src/components/Icons/<Name>/<Name>Icon.tsx`, like the ones already there; reuse an existing icon first. Add nothing to `src/icons/` for now, and no `react-icons` (`[no-react-icons]`).
5. **API calls through `$api`** (`src/api/query.ts`), which goes through the `/api/action` proxy. Add every new method and path to `src/server/utils/allowedRoutes.ts`, or the proxy answers 403. axios is legacy: new code doesn't import it, and `fetch` belongs only in `src/api/` and `pages/api/` (`[no-axios]`, `[no-raw-fetch]`).
6. **Types flow from the generated schema.** `src/types/schema.ts` → `src/types/<feature>.ts` → feature code. Regenerate the schema in its own pull request.
7. **Server state stays in React Query.** Don't copy it into `useState` or context; no setState or mutations inside effects (`react-hooks/set-state-in-effect`, `[no-mutate-in-effect]`).
8. **Every Formik form has a Yup `validationSchema`** (`[formik-requires-yup]`).
9. **TypeScript:** no `any` (`@typescript-eslint/no-explicit-any`); `type` over `interface` (`@typescript-eslint/consistent-type-definitions`); arrow-function components (`react/function-component-definition`); explicit types for props, hooks and API data.
10. **The left side of a JSX `&&` is a boolean:** `{!!count && <X />}` (`react/jsx-no-leaked-render`).
11. **No `console.log`** (`no-console`). **No new `dangerouslySetInnerHTML`**: `react/no-danger` rejects every use, sanitized or not. Render text. If HTML must render, sanitize it with `sanitizeHTML` (`src/utils/sanitizeHTML.ts`) and raise it in the pull request.
12. **White-label.** Never show "Omnistrate", "SaaS Builder" or another vendor name to end customers. Take the provider's name, logo and support email from `useProviderOrgDetails()` in `src/providers/ProviderOrgDetailsProvider.tsx` (review only; there is no lint rule).
13. **Unavailable actions are disabled with a reason, not hidden.** Actions that exist in the current workflow remain visible when permissions, status, readiness, prerequisites or an in-flight operation temporarily prevent them. Disable them with `disabledMessage`, and never rely on a backend 403. Hide an action only when it genuinely does not apply to the selected mode or entity. Forms and drawers keep their footer actions visible and disabled when editing is unavailable.
14. **Never render backend error text yourself.** Show fixed, friendly copy.
15. **Tests that run:** Playwright specs import `test` and `expect` from `test-fixtures/har-test`, run in a project in `playwright.config.ts`, and ship with recorded HARs and a bumped `tests/fixtures/hars` pointer (`check:playwright-discovery`, test lint rules). Mock requests, responses and domain entities use schema-derived types through `src/types/` when a generated contract exists; do not create untyped or lookalike API shapes.
16. **Small pull requests with one concern.** Keep schema regeneration and unrelated refactors out of feature PRs. Call out changes to shared components, `src/api/`, `next.config.js`, `package.json` and workflows in the description.
17. **Review the complete behavior chain.** Identify the user flow, natural next action, affected existing behavior, relevant roles and states, validation, API writes, cache updates and persisted readback. Tests must cover the affected workflow; the existence of tests alone does not establish adequate coverage.
18. **Keep public artifacts public-safe.** Never put non-public customer names, incidents, support tickets, employee discussions, private repository links, internal environment details, account identifiers, credentials, production data, or unsanitized logs and screenshots in code, tests, fixtures, documentation, issues or pull requests. Use public references and sanitized or synthetic data.
19. **Reuse existing logic, not only components.** Before adding a formatter, label map, validation rule, permission check, mutation lifecycle or helper, inspect the closest shipped feature and search `src/constants/`, `src/utils/`, `src/hooks/` and `src/components/`. Reuse the existing implementation or explain the genuine mismatch before introducing another one.
20. **Make the smallest complete change.** Separate adjacent improvements into required and optional work. Implement required work that is necessary for correct, clear behavior; propose optional cleanup separately and wait for confirmation. Preserve existing contracts unless the approved change requires otherwise.
21. **Maintain a feature decision record.** A new feature or major feature enhancement must add or update `KEY_DECISIONS.md` in its owning route or feature-area folder. Record the current confirmed product, business-logic and technical decisions with concise reasons. Keep it public-safe and current: it is a contract, not a transcript, incident history or changelog. The pull request's Key Decisions must agree with it and the final diff.

## Where code goes

- A signed-in page is `app/(dashboard)/<route>/page.tsx`, with its route-only `components/`, `hooks/` and `utils.ts` next to it. Code shared by several routes goes in `app/(dashboard)/components/`; generic UI goes in `src/components/`.
- A new feature or major feature enhancement keeps `KEY_DECISIONS.md` in the owning route folder, or in its dedicated feature-area folder when one exists.
- Signed-out pages live in `app/(public)/`. `pages/` holds only API routes, in `pages/api/`. Server-only code lives in `src/server/`; never import it from a `"use client"` file.
- **The alias trap:** `components/<path>` resolves to `src/components/`, while `@/components/<path>` resolves to the root `components/` folder, which has only three files. Root `constants/` holds Playwright YAML templates, not app constants (`src/constants/`). Write new imports as `src/<path>`.
- A new route needs a getter in `src/utils/routes.ts`, an entry in `PAGE_TITLE_MAP` in `src/constants/pageTitleMap.ts` (it is also the post-sign-in redirect allowlist) and, for the sidebar, `app/(dashboard)/components/Layout/Sidebar.tsx`.
- Test IDs live in `src/constants/testIds/`, page objects in `page-objects/`, and specs in `tests/`.

## Golden examples

Copy these before inventing anything. The few legacy parts left in them are listed in `.agents/skills/frontend-feature-development/SKILL.md` §1; don't copy those.

- `app/(dashboard)/custom-networks/`: list, create and modify drawer, type-to-confirm delete, disabled buttons with reasons.
- `app/(dashboard)/instance-snapshots/`: list plus detail route, `$api` for every query and mutation.
- `app/(dashboard)/access-control/`: RBAC with `isOperationAllowedByRBAC` and `disabledMessage`, Yup schema in `utils.ts`.

## Skills

| When you are                                           | Read                                                   |
| ------------------------------------------------------ | ------------------------------------------------------ |
| building or changing a feature end to end              | `.agents/skills/frontend-feature-development/SKILL.md` |
| choosing components, colors, typography or layout      | `.agents/skills/ui-and-styling/SKILL.md`               |
| adding or changing an icon                             | `.agents/skills/icons/SKILL.md`                        |
| fetching or mutating data                              | `.agents/skills/data-fetching/SKILL.md`                |
| building a form                                        | `.agents/skills/forms/SKILL.md`                        |
| writing Playwright tests (reference: `tests/GUIDE.md`) | `.agents/skills/playwright-tests/SKILL.md`             |

## Definition of done

| Change                         | Also run or provide                                                                                                                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code                           | `yarn lint`, `yarn typecheck`, `yarn check:guardrails --base origin/master` (`--base upstream/master` from a fork, see `README.md`), `yarn build`                                             |
| Documentation or guidance only | Prettier on changed files, `yarn check:guardrails --base origin/master` and `git diff --check`; no application build or Playwright run unless the change affects executable configuration      |
| Visible UI                     | before/after screenshots in the pull request, after checking the page in a browser, including with a non-default provider brand color (section 2 of `.agents/skills/ui-and-styling/SKILL.md`) |
| Playwright                     | `yarn check:playwright-discovery`, `yarn record` (or ask a maintainer to record the HARs), `yarn test:replay`, the `tests/fixtures/hars` pointer bump                                         |
| Shared component or `src/api/` | a check of its main consumers, called out in the pull request                                                                                                                                 |
| New feature or major enhancement | `KEY_DECISIONS.md` in the owning route or feature-area folder, consistent with the implementation, tests and pull request                                                                    |
| Public artifacts               | a check that descriptions, screenshots, logs, examples, fixtures and HARs contain no non-public or production information                                                                    |

## Customer-facing vocabulary

Match the page titles in `src/constants/pageTitleMap.ts` and the sidebar: Dashboard, Instances, Instance Snapshots, Customer Networks, Cloud Accounts, Access Control, Audit Logs, Alerts, Subscriptions, Billing, Payment Settings, Cost Explorer, Release History, Profile Settings ("Settings" in the sidebar). In labels, say Product, Plan (or Subscription Plan), Subscription and Instance.

## Security and privacy

- **Auth:** tokens live in the httpOnly cookies `omnistrate_token` and `omnistrate_refresh_token`, which only the `pages/api` auth routes set (`src/server/utils/authCookieConstants.ts`; the refresh cookie lasts one day). Browser code never reads, stores or logs a token. `omnistrate_logged_in` is the only JavaScript-readable auth cookie: a signed-in hint the API client checks before protected requests. It never carries a secret.
- **Storage and URLs:** no tokens, credentials, payment data or personal data in `localStorage`, `sessionStorage`, query strings or logs. Server code logs a caught error through `errorSummary` (`src/server/utils/errorSummary.js`), never as a raw axios error, which carries the request body and headers.
- **External URLs:** pass provider or backend URLs through `getSafeExternalURL` (`src/utils/getSafeExternalURL.ts`) before using them in `href`, `src` or an iframe. It allows only https, plus http outside production.
- **Redirects:** check targets with `checkRouteValidity` (`src/utils/route/checkRouteValidity.ts`); never navigate to a query parameter as-is.
- **Provider-token authentication:** any `pages/api/` route that uses the provider's credentials to return customer-visible data must first call `validateUserToken()` (`src/server/utils/validateUserToken.ts`). It validates the exact access token through backend `GET /auth/session`, then calls `GET /user` with the same token and compares `/user.orgId` with `/auth/session`'s `organizationID` in `PROD` or `serviceProviderID` in other environments. Never treat `jwtDecode` alone as authentication, and never make the provider request after validation fails.
- **Provider-token authorization:** after authentication, authorize every client-controlled object identifier before using it in a provider-token request. Use the pattern appropriate to the route's parameters and protected resource: `requireProductTierAccess()` applies specifically to `serviceId` plus `productTierId`; subscription-based routes derive provider lookup IDs only from subscriptions fetched with the validated customer token; other resource types need an equivalent customer-scoped check.
- **Provider-route refresh:** a browser caller of a same-origin `/api/*` route that can return `401` must use the existing refresh-aware client so an expired access token refreshes and retries once. Organization or object-access failures return `403` and must not trigger refresh.
- **HTML:** render text; no new `dangerouslySetInnerHTML` (non-negotiable 11); provider HTML goes through `sanitizeHTML` (`src/utils/sanitizeHTML.ts`).
- **Dependencies and CSP:** new packages, SDKs, third-party scripts or CSP changes in `next.config.js` need a maintainer's review, because every fork inherits them. Install scripts stay disabled. The policy text lives in `src/server/utils/contentSecurityPolicy.js`, `proxy.js` sends a per-request nonce policy, and any new inline or third-party `<script>` tag must carry the nonce from the `x-nonce` request header.

## Working agreements

- Asked a question or for a plan? Answer it. Don't edit code until you're told to implement.
- Stay inside the task: no drive-by refactors, and keep exported names and behavior stable unless the task changes them.
- Derive pull request descriptions from the final diff, public issues and checks actually run. Start with a proposed pull request title and do not add a Pull Request Type section. Include User Stories only when they describe meaningful user outcomes, permissions, negative paths or edge cases; omit the section instead of filling it with implementation details. Do not copy private conversation or incident context into the repository.
- Match the surrounding comment density. Write JSDoc only for exported hooks and utils whose behavior isn't obvious from the signature.
- `src/icons/` and `scripts/build-icons.mjs` are kept in sync with another codebase. Change them only through `yarn icons:build`, and mention any change to the generator in the pull request.
- When you learn something reusable, propose the guidance change in the pull request rather than editing guidance silently.
