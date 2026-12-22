import assert from "node:assert/strict";
import test from "node:test";

import {
  getAwsCloudFormationUpdateConsoleUrl,
  getAwsCloudFormationUpdateStackCommand,
} from "../src/utils/accountConfig/awsCloudFormation.ts";

const GOVERNANCE_KEYS = ["AccountAction", "AgentInfrastructureMutationEnabled", "K8sDebugAccessEnabled"];

const setupLink =
  "https://us-east-1.console.aws.amazon.com/cloudformation/home?region=us-east-1#/stacks/quickcreate" +
  "?templateURL=https://s3.amazonaws.com/example/account-config-setup-template.yaml&stackName=AccountConfigSetup" +
  "&param_CreateLoadBalancerPolicy=true";
const setupLinkWithOldValues = `${setupLink}&param_AccountAction=Connect&param_AgentInfrastructureMutationEnabled=true&param_K8sDebugAccessEnabled=true`;

test("the update command keeps the governance values that the stack has now", () => {
  for (const link of [setupLink, setupLinkWithOldValues]) {
    const command = getAwsCloudFormationUpdateStackCommand(link);
    assert.match(command, /ParameterKey=CreateLoadBalancerPolicy,ParameterValue=true/);
    for (const key of GOVERNANCE_KEYS) {
      // Decision CP-3: a value from the setup link would reset what the customer has set.
      assert.deepEqual(command.match(new RegExp(`ParameterKey=${key},\\S+`, "g")), [
        `ParameterKey=${key},UsePreviousValue=true`,
      ]);
    }
  }
});

test("the update link leaves out the governance values", () => {
  const link = getAwsCloudFormationUpdateConsoleUrl(setupLinkWithOldValues);
  assert.match(link, /#\/stacks\/update\?.*param_CreateLoadBalancerPolicy=true/);
  // Decision CP-3: a value from the setup link would reset what the customer has set.
  for (const key of GOVERNANCE_KEYS) assert.ok(!link.includes(`param_${key}`), key);
});
