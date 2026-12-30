# Cloud Accounts

## Overview

The Cloud Accounts page lists the cloud accounts that customers connect for plans that deploy into their own cloud account. It is at `/cloud-accounts`, under **Deployments → Cloud Accounts** in the sidebar, which shows the entry only when a product has a plan with the service model `BYOA` or `ON_PREM_COPILOT`. The toolbar has Create, and a menu with Delete, Offboard, Modify VPCs and delete protection for the selected account.

Create opens a wizard (`components/CloudAccountWizard.tsx`) with the steps "Add New Account", "Grant Access" and "Configure VPCs". For a Nebius account, "Grant Access" shows the bindings of the account. For an on-premises cluster, the wizard ends after the first step and shows how to set up the cluster. Each account has a details page at `/cloud-accounts/[serviceId]/[servicePlanId]/[instanceId]/[subscriptionId]` with the tab "Account Details" and, for an AWS account with Private Link, "Governance Controls".

- **Main entities and states:** cloud account instances, each with a lifecycle status such as READY, PENDING_UPDATE or FAILED, and their account configurations, which hold the governance settings and the Nebius bindings.
- **APIs:** the `/2022-09-01-00/resource-instance` endpoints to list, create and delete cloud accounts, and `/2022-09-01-00/accountconfig/{id}` with its `cloud-native-networks` endpoints to read and change the account configuration and its VPCs.
- **Permissions:** Modify VPCs and delete protection need the Update permission of the customer's role in the subscription. Only the root and admin roles can change support debug access and AWS infrastructure permissions under Governance Controls.

**Tests**

- `scripts/aws-cloudformation.test.mjs`: the AWS CloudFormation update command and link.
- `tests/mocked/resource-instance-parameter-fallback.spec.ts`: one test for the private cluster setup dialog.

## Key decisions

| ID | What is intended | Why | Decided in, code |
| --- | --- | --- | --- |
| KD-1 | Before the portal verifies a Nebius binding or deletes a saved one, every binding that stays must be complete, with its private key filled in. The request sends all of them, not only the one that changed. When another binding is incomplete, the portal sends nothing and shows an error that starts with "Saving replaces all bindings for this tenant". | `nebiusBindings` is a full replacement set, as the API schema says: a binding that is not in the request is deleted. Saved bindings come back without their private key, so the portal can't fill it in for the customer. | [#1063](https://github.com/omnistrate-oss/customer-portal/pull/1063#discussion_r3274675758), `components/steps/NebiusBindingsStep.tsx` |
| KD-2 | The update instructions for the AWS CloudFormation stack never take AccountAction, AgentInfrastructureMutationEnabled and K8sDebugAccessEnabled from the setup link. The command sets UsePreviousValue=true for them, and the AWS Console link leaves them out. An update link that comes from the backend is used as it is. | The setup link can miss these values or carry old ones. A parameter that is missing from the command goes back to the template's default without a warning, so a customer who had restricted access would lose that restriction. | [#1227](https://github.com/omnistrate-oss/customer-portal/pull/1227#discussion_r4465299803), [#1230](https://github.com/omnistrate-oss/customer-portal/pull/1230), `src/utils/accountConfig/awsCloudFormation.ts`, `[serviceId]/[servicePlanId]/[instanceId]/[subscriptionId]/components/onboardingInstructions.tsx`, `src/components/AwsCloudFormationInstructions/AwsCloudFormationInstructions.tsx`, `src/components/CloudProviderAccountOrgIdModal/CloudProviderAccountOrgIdModal.jsx`, `scripts/aws-cloudformation.test.mjs` |
| KD-3 | The request that creates a cloud account doesn't send `private_link`, and the create wizard has no Private Link switch. The portal only shows whether Private Link is enabled. | The backend decides this for the account. A value from the portal would only compete with it. | [#1171](https://github.com/omnistrate-oss/customer-portal/pull/1171), [#1274](https://github.com/omnistrate-oss/customer-portal/pull/1274), `components/CloudAccountWizard.tsx`, `components/CloudAccountForm.tsx` |
