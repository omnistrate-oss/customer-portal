# Sign In

## Overview

Customers sign in to the portal on this page, at `/signin`. They enter an email first, then sign in with a password or with one of the identity providers that the provider has set up. After a password sign-in, the page opens the `destination` from the URL when it is a valid route, and Instances otherwise.

- **APIs:** `POST /api/signin` (`pages/api/signin.js`) checks reCAPTCHA when it is set up, calls the backend's `/customer-user-signin` and sets the auth cookies. The identity provider flow ends on `/idp-auth`, which calls `/api/sign-in-with-idp`. The page reads the identity providers from the backend's `/identity-provider-render`.
- **Permissions:** public page. In the Production environment, `DISABLE_PASSWORD_LOGIN=true` turns password sign-in off; other environments always offer it (see KD-2). The "Forgot Password" link shows only in the Production environment.

**Tests**

- `tests/auth/signin.spec.ts`
- `scripts/signin-route.test.mjs`
- `scripts/password-login-switch.test.mjs`
- `scripts/sign-in-with-idp-route.test.mjs`

## Key decisions

| ID | What is intended | Why | Decided in, code |
| --- | --- | --- | --- |
| KD-1 | Every rejected sign-in gets the same message, "Failed to sign in. Either the credentials are incorrect or the user does not exist": a wrong password, an unknown email, an account that isn't activated and an email of the provider's team. The route never passes on the backend's own text, makes no extra request to look the email up, and waits a random 0 to 150 ms before it answers. There are only two other answers: the one in KD-2, which is the same for every email, and "Something went wrong. Please retry" when the backend itself fails (5xx). | A more helpful message, or a request that runs only for some emails, would let anyone find out which emails have an account or who works for the provider. The random wait makes it harder to tell from the response time which emails exist. | [#1235](https://github.com/omnistrate-oss/customer-portal/pull/1235#discussion_r4563041781), `pages/api/signin.js`, `scripts/signin-route.test.mjs` |
| KD-2 | `DISABLE_PASSWORD_LOGIN=true` also applies to the API, not only to the pages. `/api/signin` refuses passwords only in the Production environment, and `/api/signup` refuses them in every environment. Both answer 403 with a message that suggests another method, before they check reCAPTCHA or ask the backend. | The provider turned passwords off, so a request from a page that was opened earlier must not work either. Outside Production, the sign-in page always offers the password, for testing. The sign-up page hides its form in every environment. | [#1274](https://github.com/omnistrate-oss/customer-portal/pull/1274), `pages/api/signin.js`, `pages/api/signup.js`, `src/server/utils/checkPasswordLoginEnabled.ts`, `components/LoginMethodStep.tsx`, `app/(public)/(main-image)/signup/components/SignupForm.tsx`, `scripts/password-login-switch.test.mjs` |
