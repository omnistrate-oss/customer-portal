# Decision log

Things in this repository that look like bugs but are intended, and why. In the code, a comment like `// Decision CP-1: …` marks each of them. Read the record here before you change the code below such a comment.

## When to add a record

Add one when all of these are true:

- Somebody decided it, and you can link to where: a pull request, an issue, a comment or a document.
- A sensible person or AI agent could take it for a bug and "fix" it.
- Undoing it would hurt a customer, a provider or security.
- No type, lint rule or rule in `AGENTS.md` already stops the change.

Normal design choices don't belong here, unless a reviewer took one for a bug (see below). Explain the others in the code or in the pull request.

Check the reason before you write it down, in the code, in the API types or in a running portal. A record with a wrong reason protects a mistake. If you can't check it, set the status to `Unconfirmed` and say what is not known.

**If your answer to a review comment is "this is intended", add a record in the same pull request and reply with its ID.** Reviewers: if you get that answer without an ID, ask for one.

## How to add a record

1. Copy the format of the records below and take the next free number. A number is never used again, even when its record is withdrawn.
2. Put the comment on its own line, right above the statement that matters: `// Decision CP-1: the reason in a few words`. In JSX, write `{/* Decision CP-1: the reason */}` and keep it on one line.
3. Put the same comment above the test assertion that fails when somebody breaks the rule. If there is no such test, write `- **Test:** none (reason)`.
4. Run `yarn check:decisions`.

This repository is public, so don't link to private repositories, and don't name customers or describe a weakness that is still open.

## How to change a record

When protected code changes, `yarn check:decisions --base origin/master` fails and prints the record. CI runs the same check. Then one of these is true:

- **You didn't mean to change it:** put the code and its comment back.
- **The behaviour is still the same:** add `- **Last checked:** <date>, <what you changed>` to the record.
- **The behaviour should change, and this was agreed:** update the record and link to the agreement under "Decided in".
- **The rule is not needed any more:** set the status to `Withdrawn (#123): reason`. The record stays.

AI agents: never edit a record only to make the check pass. Ask the user which of these is true.

The check compares the protected statements. It can't see something new that is added next to them or a test that is skipped, and it can't tell whether a record is right. Reviewers still have to read the change.

**Status** is `Active`, `Unconfirmed: what is not known`, `Superseded by CP-9 (#123)` or `Withdrawn (#123): reason`.

**Forks:** if you run your own copy of the portal, change these records as you need, and use your own prefix of 2 to 6 capital letters (such as `ACME-1`) for your own, so that the numbers don't clash when you pull updates.

## Records

### CP-1 · Create Instance · A cloud account that is being updated shows only when it can take deployments

- **Intended:** The cloud account dropdown lists an account in Pending Update only when its account configuration says `isDeploymentReady: true`. While the answer is loading, the field shows a spinner. After a failed read, or when the value is missing, the account stays hidden.
- **Why:** Changing the governance settings moves an account to Pending Update, although it may still take deployments. The status alone can't tell, so the portal asks the backend. If the answer is not a clear yes, a customer could pick an account that can't deploy.
- **Do not:** List every Pending Update account, or treat a missing or failed answer as ready.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1251
- **Status:** Active

### CP-2 · Modify Instance · A required field may stay empty when its value is not known

- **Intended:** When the API doesn't return the current value of a required field, the field shows no value but a hint that the current one stays the same, and the customer can still save. An empty value is not sent for a field that had no known value.
- **Why:** The API leaves some values out, such as passwords. Asking for them again would block every other change on the page. The backend merges the request into the stored values, so sending `""` would replace the stored password with nothing.
- **Do not:** Make every empty required field an error, or send empty values for fields that the customer didn't fill in.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1271
- **Status:** Active

### CP-3 · Cloud Accounts · The AWS update instructions leave three governance settings as they are

- **Intended:** The instructions to update the CloudFormation stack don't set `AccountAction`, `AgentInfrastructureMutationEnabled` and `K8sDebugAccessEnabled` from the setup link. The command says `UsePreviousValue=true` for them, and the AWS Console link leaves them out. An update link that comes from the backend is used as it is.
- **Why:** The setup link can miss these values or carry old ones. A parameter that is missing from the command goes back to the default of the template without any warning, so a customer who had restricted access would lose that restriction.
- **Do not:** Copy these three values from the setup link, or drop them from the command.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1227#discussion_r4465299803 (the command) and https://github.com/omnistrate-oss/customer-portal/pull/1230 (the AWS Console link)
- **Status:** Active

### CP-4 · Cloud Accounts · Adding an account doesn't send a Private Link choice

- **Intended:** The request that creates a cloud account doesn't include `private_link`. The portal only shows whether Private Link is enabled.
- **Why:** The backend decides this for the account. A value from the portal would only compete with it.
- **Do not:** Add a Private Link switch to the form, or send `private_link` in the request.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1171, reason confirmed in https://github.com/omnistrate-oss/customer-portal/pull/1274
- **Test:** none (the request is built inside the form, and no test covers creating an account yet)
- **Status:** Active

### CP-5 · Cloud Accounts · Saving one Nebius binding asks for the private key of every binding

- **Intended:** Before the portal verifies a Nebius binding or deletes a saved one, every binding that stays must have its private key filled in. The request always sends all of them.
- **Why:** `nebiusBindings` is a full replacement set: a binding that is not in the request is deleted. Saved bindings come back without their private key, so the portal can't fill it in for the customer.
- **Do not:** Send only the binding that changed, or leave out the ones without a key.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1063#discussion_r3274675758, and the description of `nebiusBindings` in `src/types/schema.ts`
- **Test:** none (no test covers this step yet)
- **Status:** Active

### CP-6 · Sign in · Every rejected sign-in gets the same message

- **Intended:** A wrong password, an unknown email, an account that isn't activated and the email of a provider's team member all get the same message. The route doesn't look the email up, and it waits for a short random time before it answers.
- **Why:** A more helpful message would let anyone find out which emails have an account, or who works for the provider.
- **Do not:** Add a hint for one of these cases, pass on the text of the backend, make a request that runs only for some emails, or remove the short wait.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1235#discussion_r4563041781
- **Status:** Active

### CP-7 · Reset password · A signed-in customer can skip reCAPTCHA, but only for their own email

- **Intended:** When reCAPTCHA is set up, a request without a valid answer is accepted only if it comes from a signed-in customer and is for that customer's own email.
- **Why:** The Settings page sends this request without a reCAPTCHA answer, for customers who sign in with an identity provider and want to set a password. For any other email, the request must pass reCAPTCHA like everyone else's.
- **Do not:** Remove the exception, which breaks the Settings page, or accept any signed-in customer without comparing the email.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1235#discussion_r4563042241
- **Status:** Active

### CP-8 · Reset password · A rejected request is answered like a successful one

- **Intended:** When the backend rejects a reset request (a 4xx answer), the portal still answers 200 with an empty body. Any other failure shows "Something went wrong. Please retry".
- **Why:** A different answer would let anyone find out which emails have an account.
- **Do not:** Show the customer that the email was not found, or pass the backend's status on.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1239 (the reason is in a code comment there)
- **Status:** Active

### CP-9 · Provider content · Only two inline styles are kept

- **Intended:** `sanitizeHTML` removes every inline style except `text-align` and `white-space: pre-wrap`.
- **Why:** Those are the two styles that the rich text editor writes. Others could move provider content over the portal's own buttons and forms, or change how they look.
- **Do not:** Allow more styles because some content looks plain. Check first that the editor writes them, and that they can't cover or restyle the page.
- **Decided in:** https://github.com/omnistrate-oss/customer-portal/pull/1235#discussion_r4563043873
- **Status:** Active
