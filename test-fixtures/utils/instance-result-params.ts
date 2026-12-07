import { getInitialValues as getCloudAccountInitialValues } from "app/(dashboard)/cloud-accounts/utils";
import { expect } from "test-fixtures/har-test";

import { ResourceInstance } from "src/types/resourceInstance";
import { getResultParams } from "src/utils/instance";

type ParameterSource = {
  launch_input_params?: unknown;
  result_params?: unknown;
};

const asResourceInstance = (instance: ParameterSource): ResourceInstance => instance as ResourceInstance;

export const TestResultParamMerging = (): void => {
  const cases: Array<{
    name: string;
    instance?: ParameterSource;
    expected: Record<string, unknown>;
  }> = [
    { name: "missing instance", instance: undefined, expected: {} },
    { name: "missing parameter sources", instance: {}, expected: {} },
    {
      name: "null parameter sources",
      instance: { launch_input_params: null, result_params: null },
      expected: {},
    },
    {
      name: "empty parameter sources",
      instance: { launch_input_params: {}, result_params: {} },
      expected: {},
    },
    {
      name: "launch parameters with null results",
      instance: { launch_input_params: { replicas: 3 }, result_params: null },
      expected: { replicas: 3 },
    },
    {
      name: "launch parameters with empty results",
      instance: { launch_input_params: { replicas: 3 }, result_params: {} },
      expected: { replicas: 3 },
    },
    {
      name: "result parameters with null launch inputs",
      instance: { launch_input_params: null, result_params: { endpoint: "db.example.com" } },
      expected: { endpoint: "db.example.com" },
    },
    {
      name: "result parameters with empty launch inputs",
      instance: { launch_input_params: {}, result_params: { endpoint: "db.example.com" } },
      expected: { endpoint: "db.example.com" },
    },
    {
      name: "complementary parameter sources",
      instance: {
        launch_input_params: { username: "launch-user", replicas: 3 },
        result_params: { endpoint: "db.example.com" },
      },
      expected: { username: "launch-user", replicas: 3, endpoint: "db.example.com" },
    },
    {
      name: "same overlapping value",
      instance: {
        launch_input_params: { username: "same-user" },
        result_params: { username: "same-user" },
      },
      expected: { username: "same-user" },
    },
    {
      name: "result value takes precedence",
      instance: {
        launch_input_params: { username: "launch-user" },
        result_params: { username: "result-user" },
      },
      expected: { username: "result-user" },
    },
    {
      name: "explicit null result takes precedence",
      instance: {
        launch_input_params: { username: "launch-user" },
        result_params: { username: null },
      },
      expected: { username: null },
    },
    {
      name: "falsy result values take precedence",
      instance: {
        launch_input_params: { enabled: true, replicas: 3, label: "launch" },
        result_params: { enabled: false, replicas: 0, label: "" },
      },
      expected: { enabled: false, replicas: 0, label: "" },
    },
    {
      name: "falsy launch values are preserved",
      instance: {
        launch_input_params: { enabled: false, replicas: 0, label: "" },
        result_params: { endpoint: "db.example.com" },
      },
      expected: { enabled: false, replicas: 0, label: "", endpoint: "db.example.com" },
    },
    {
      name: "invalid launch source is ignored",
      instance: { launch_input_params: "invalid", result_params: { endpoint: "db.example.com" } },
      expected: { endpoint: "db.example.com" },
    },
    {
      name: "invalid result source is ignored",
      instance: { launch_input_params: { replicas: 3 }, result_params: ["invalid"] },
      expected: { replicas: 3 },
    },
    {
      name: "nested values are merged shallowly",
      instance: {
        launch_input_params: { configuration: { username: "launch-user", replicas: 3 } },
        result_params: { configuration: { username: "result-user" } },
      },
      expected: { configuration: { username: "result-user" } },
    },
  ];

  for (const { name, instance, expected } of cases) {
    expect(getResultParams(instance), name).toEqual(expected);
  }

  const overlappingParams = getResultParams({
    launch_input_params: { username: "same-user" },
    result_params: { username: "same-user" },
  });
  expect(Object.keys(overlappingParams), "overlapping keys are not duplicated").toEqual(["username"]);

  const launchInputParams = { username: "launch-user" };
  const resultParams = { endpoint: "db.example.com" };
  getResultParams({ launch_input_params: launchInputParams, result_params: resultParams });
  expect(launchInputParams, "launch inputs are not mutated").toEqual({ username: "launch-user" });
  expect(resultParams, "result parameters are not mutated").toEqual({ endpoint: "db.example.com" });

  expect(
    getResultParams({ launch_input_params: ["invalid"], result_params: "invalid" }),
    "two invalid sources return empty parameters"
  ).toEqual({});
};

export const TestModifyInstanceResultParamMerging = (): void => {
  const requestParams = getResultParams({
    launch_input_params: {
      username: "launch-user",
      replicas: 3,
    },
    result_params: {
      username: "result-user",
      endpoint: "db.example.com",
    },
  });

  expect(requestParams).toEqual({
    username: "result-user",
    replicas: 3,
    endpoint: "db.example.com",
  });
};

export const TestCloudAccountResultParamMerging = (): void => {
  const launchFallbackValues = getCloudAccountInitialValues(
    { serviceId: "", servicePlanId: "", subscriptionId: "" },
    asResourceInstance({
      launch_input_params: {
        aws_account_id: "123456789012",
        private_link: true,
        account_configuration_method: "CloudFormation",
      },
      result_params: { generated_status: "ready" },
    }),
    [],
    {},
    [],
    []
  );

  expect(launchFallbackValues).toMatchObject({
    cloudProvider: "aws",
    awsAccountId: "123456789012",
    accountConfigurationMethod: "CloudFormation",
    enablePrivateConnectivity: true,
  });

  const authoritativeResultValues = getCloudAccountInitialValues(
    { serviceId: "", servicePlanId: "", subscriptionId: "" },
    asResourceInstance({
      launch_input_params: {
        aws_account_id: "111111111111",
        private_link: true,
      },
      result_params: {
        aws_account_id: "222222222222",
        private_link: false,
      },
    }),
    [],
    {},
    [],
    []
  );

  expect(authoritativeResultValues).toMatchObject({
    cloudProvider: "aws",
    awsAccountId: "222222222222",
    enablePrivateConnectivity: false,
  });

  const pollingParams = getResultParams({
    launch_input_params: { cluster_name: "customer-cluster" },
    result_params: { generated_status: "pending" },
  });
  expect(pollingParams.byoc_onprem_install_command).toBeUndefined();
};
