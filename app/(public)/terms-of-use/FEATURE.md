# Terms of use, privacy policy and cookie policy

## Overview

These three public pages show the provider's terms of use, privacy policy and cookie policy, at `/terms-of-use`, `/privacy-policy` and `/cookie-policy`. The sign-up form and the dashboard footer link to the terms and the privacy policy, and the cookie consent dialog links to the cookie policy.

Each page uses the provider's own text when there is one. When that text is a safe external URL, the page redirects there. Any other text is rendered as HTML after `sanitizeHTML` cleans it (see KD-1). Without a text, the page shows a default one with the provider's name and support email.

- **APIs:** the texts are fields of the provider's organization (`orgTermsOfUse`, `orgPrivacyPolicy`, `orgCookiePolicy`), which the root layout (`app/layout.tsx`) loads from the backend's `/user`.
- **Permissions:** public pages.

**Tests**

- `scripts/sanitize-html.test.mjs`
- `tests/auth/signin.spec.ts`: "Cookie Settings Banner" checks the link to the cookie policy.

## Key decisions

| ID | What is intended | Why | Decided in, code |
| --- | --- | --- | --- |
| KD-1 | `sanitizeHTML` removes every inline style except `text-align` and `white-space: pre-wrap`, even when the content then looks plain. A new style is allowed only when the rich text editor writes it and it can't cover or restyle the page. Release notes, plan descriptions and installer instructions use the same function, so the rule holds there too. | Those are the two styles that the rich text editor writes. Other styles could move provider content over the portal's own buttons and forms, or change how they look. | [#1235](https://github.com/omnistrate-oss/customer-portal/pull/1235#discussion_r4563043873), `src/utils/sanitizeHTML.ts`, `scripts/sanitize-html.test.mjs` |
