# Instances

## Overview

The Instances page lists the customer's deployment instances. Customers open it from **Deployments → Instances** in the sidebar, at `/instances`. The toolbar acts on the selected instance: Create, Modify, Stop, Start and Delete, and a menu with Reboot, Restore, Upgrade, Generate Token and delete protection when they apply. Each instance has a details page at `/instances/[serviceId]/[servicePlanId]/[resourceId]/[instanceId]/[subscriptionId]`.

The same form, `components/InstanceForm.tsx`, creates an instance and modifies one.

- **Main entities and states:** resource instances of the customer's subscriptions, each with a lifecycle status. For a plan that deploys into the customer's own cloud account, the create form also lists those cloud accounts (see KD-2).
- **APIs:** `/2022-09-01-00/resource-instance` for the list, the endpoints under `/2022-09-01-00/resource-instance/{serviceProviderId}/…` to create, modify, start, stop, reboot and delete, and `GET /2022-09-01-00/accountconfig/{id}` for the readiness of a cloud account.
- **Permissions:** the toolbar actions check the customer's role in the instance's subscription (the Update and Delete permissions).

**Tests**

- `tests/deployments/instances/basic-tests.spec.ts`
- `tests/deployments/instances/helm-instance.spec.ts`
- `tests/deployments/instances/operational-tests.spec.ts`
- `tests/deployments/instances/cloud-account-eligibility.spec.ts`
- `tests/mocked/create-form-regression.spec.ts`
- `tests/mocked/modify-required-fields.spec.ts`
- `tests/mocked/nebius-cloud-accounts.spec.ts`
- `tests/mocked/resource-instance-parameter-fallback.spec.ts`
- `scripts/modify-required-fields.test.mjs`

## Key decisions

| ID | What is intended | Why | Decided in, code |
| --- | --- | --- | --- |
| KD-1 | On Modify, the request sends only the fields that changed. A field that had no known value and is still empty is left out, not sent as an empty value. This also covers a hidden field that the customer typed in and then cleared. | The API leaves some values out, such as passwords, so the form has no value for them. The backend merges the request into the stored values, so sending "" would replace the stored password with nothing. | [#1271](https://github.com/omnistrate-oss/customer-portal/pull/1271), `modifyRequiredFields.ts`, `components/InstanceForm.tsx`, `scripts/modify-required-fields.test.mjs` |
| KD-2 | The cloud account dropdown of the create form lists READY accounts, and a Pending Update account only when its account configuration says `isDeploymentReady: true`. While that answer loads, the field shows a spinner. After a failed read, or when the value is missing, the account stays hidden, and so does an account in any other status, RUNNING included. | Changing the governance settings moves an account to Pending Update, although it may still take deployments. The status alone can't tell, so the portal asks the backend. If the answer is not a clear yes, a customer could pick an account that can't deploy. Why RUNNING accounts are hidden was not written down; the pull request only lists it as agreed. | [#1251](https://github.com/omnistrate-oss/customer-portal/pull/1251), `cloudAccountEligibility.ts`, `components/InstanceForm.tsx`, `components/InstanceFormFields.tsx`, `tests/deployments/instances/cloud-account-eligibility.spec.ts` |
| KD-3 | On Modify, a required field whose current value the API doesn't return may stay empty, and Save still works. The field shows the hint "The current value stays the same unless you change it." Clearing a required field that had a value still shows an error, such as "Password is required". | The API leaves some values out, such as passwords. Asking for them again would block every other change on the page. | [#1271](https://github.com/omnistrate-oss/customer-portal/pull/1271), `modifyRequiredFields.ts`, `components/InstanceForm.tsx`, `components/InstanceFormFields.tsx`, `scripts/modify-required-fields.test.mjs` |
| KD-4 | For a deployment into the customer's own Nebius account, Region stays empty and locked until a cloud account is chosen. Then it lists only the plan's regions that a READY binding of that account covers, and none is selected in advance. | A Nebius binding belongs to one project in one region, so a deployment to another region of the plan could not run in that account. A region chosen in advance could be one that the account doesn't cover. | Decided December 28, 2026, `components/InstanceForm.tsx`, `components/InstanceFormFields.tsx`, `utils.ts`, `tests/mocked/nebius-cloud-accounts.spec.ts` |
