# Reset Password

## Overview

On this page a customer asks for a password reset link by email, at `/reset-password`. It opens from the "Forgot Password" link of the sign-in page. After a submit, the page shows "Check Your Email for a Password Reset Link", whether the email has an account or not (see KD-1). The Settings page uses the same API for customers who signed in with an identity provider and want to set a password (see KD-2).

- **APIs:** `POST /api/reset-password` (`pages/api/reset-password.js`) checks reCAPTCHA when it is set up and calls the backend's `/customer-reset-password`.
- **Permissions:** public page.

**Tests**

- `scripts/reset-password-route.test.mjs`
- `tests/auth/signin.spec.ts`: "Forgot Password Action" submits this page in the Production environment.

## Key decisions

| ID | What is intended | Why | Decided in, code |
| --- | --- | --- | --- |
| KD-1 | When the backend rejects a reset request (a 4xx answer), the route still answers 200 with an empty body, exactly like a success. Any other failure, a failed reCAPTCHA check included, answers 500 with "Something went wrong. Please retry", never with the backend's own text. There is one exception: when reCAPTCHA is set up and the request has no reCAPTCHA answer, an expired session that can be refreshed gets 401 "Not authenticated". | A different answer would let anyone find out which emails have an account. The 401 is only about the session and comes before the backend is asked, so it says nothing about the email. | [#1239](https://github.com/omnistrate-oss/customer-portal/pull/1239), `pages/api/reset-password.js`, `scripts/reset-password-route.test.mjs` |
| KD-2 | When reCAPTCHA is set up, a request without a valid reCAPTCHA answer is accepted only from a signed-in customer, and only for that customer's own email, not for any email. | The Settings page sends this request without a reCAPTCHA answer, for customers who sign in with an identity provider and want to set a password, so removing the exception breaks that page. Any other email must pass reCAPTCHA like everyone else's. | [#1235](https://github.com/omnistrate-oss/customer-portal/pull/1235#discussion_r4563042241), `pages/api/reset-password.js`, `scripts/reset-password-route.test.mjs` |
