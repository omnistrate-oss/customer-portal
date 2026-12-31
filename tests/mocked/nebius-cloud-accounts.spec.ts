import type { Locator, Page, Route } from "@playwright/test";
import { CloudAccountsPage } from "page-objects/cloud-accounts-page";
import { expect, test } from "test-fixtures/har-test";

import { dataTestIds as instanceFormTestIds } from "src/constants/testIds/instances-page";
import type { AccountConfig, NebiusAccountBinding, NebiusTenantAccountConfig } from "src/types/account-config";
import type {
  DescribeResourceInstanceSuccessResponse,
  ListAllResourceInstancesSuccessResponse,
  ResourceInstance,
} from "src/types/resourceInstance";
import type {
  DescribeServiceOfferingResourceSuccessResponse,
  ListServiceOfferingSuccessResponse,
} from "src/types/serviceOffering";
import type { ListSubscriptionsSuccessResponse, Subscription } from "src/types/subscription";
import type { ProviderUser } from "src/types/users";

// Everything here is fake: no key, tenant, project or service account ID is real.
const ids = {
  service: "service-nebius-byoc",
  plan: "plan-nebius-byoc",
  subscription: "subscription-nebius-byoc",
  appResource: "r-nebius-app",
  accountResource: "r-injectedaccountconfig-nebius",
} as const;

const offeringKeys = {
  serviceProviderId: "provider-nebius-byoc",
  serviceURLKey: "nebius-byoc",
  serviceAPIVersion: "v1",
  serviceEnvironmentURLKey: "production",
  serviceModelURLKey: "byoa",
  productTierURLKey: "nebius-byoc-plan",
} as const;

const PLAN_REGIONS = ["eu-north1", "eu-west1", "us-central1"];
const AWS_PLAN_REGIONS = ["us-east-1", "us-east-2", "us-west-2"];
const RESOURCE_INSTANCE_PREFIX = `/2022-09-01-00/resource-instance/${Object.values(offeringKeys).join("/")}`;
const ACCOUNT_RESOURCE_PATH = `${RESOURCE_INSTANCE_PREFIX}/omnistrateCloudAccountConfig`;
const APP_RESOURCE_PATH = `${RESOURCE_INSTANCE_PREFIX}/app`;
const PUT_ERROR_MESSAGE = "Unable to verify the binding";
const CREATE_ERROR_MESSAGE = "Unable to create the cloud account";
const ROLE_REASON = "Only Root and Admin users can add or change bindings";

const typedBinding = {
  projectID: "project-fake-0001",
  serviceAccountID: "serviceaccount-fake-0001",
  publicKeyID: "publickey-fake-0001",
  privateKeyPEM: "not-a-real-private-key",
};

/** The four fields a customer types for binding n, as the PUT sends them. */
const bindingFields = (n: number, privateKeyPEM: string) => ({
  projectID: `project-fake-000${n}`,
  serviceAccountID: `serviceaccount-fake-000${n}`,
  publicKeyID: `publickey-fake-000${n}`,
  privateKeyPEM,
});

const subscription = (roleType: string): Subscription => ({
  id: ids.subscription,
  serviceId: ids.service,
  productTierId: ids.plan,
  serviceName: "Nebius BYOC Product",
  productTierName: "Nebius BYOC Plan",
  roleType,
  status: "ACTIVE",
  accountConfigIdentityId: "identity-fake",
  cloudProviderNames: ["nebius"],
  createdAt: "2026-12-01T00:00:00Z",
  defaultSubscription: true,
  rootUserId: "user-fake-root",
  serviceLogoURL: "",
  serviceOrgId: "org-fake-provider",
  serviceOrgName: "Mock Provider",
  subscriptionOwnerName: "Test Customer",
  paymentMethodConfigured: true,
});

type Provider = "nebius" | "aws";

// The same Plan serves either provider, so every resource instance path stays the same.
const serviceOfferingResponse = (provider: Provider) =>
  ({
    serviceIds: [ids.service],
    services: [
      {
        serviceId: ids.service,
        serviceName: "Nebius BYOC Product",
        serviceDescription: "Product used to verify Nebius cloud accounts.",
        createdAt: "2026-12-01T00:00:00Z",
        isDeprecated: false,
        serviceOrgId: "org-fake-provider",
        serviceProviderId: offeringKeys.serviceProviderId,
        serviceProviderName: "Mock Provider",
        serviceURLKey: offeringKeys.serviceURLKey,
        offerings: [
          {
            AutoApproveSubscription: true,
            productTierDocumentation: "",
            productTierID: ids.plan,
            productTierName: "Nebius BYOC Plan",
            productTierPricing: {},
            productTierSupport: "",
            productTierType: "OMNISTRATE_DEDICATED_TENANCY",
            productTierURLKey: offeringKeys.productTierURLKey,
            productTierVersion: "1.0",
            resourceParameters: [
              { resourceId: ids.appResource, name: "App", urlKey: "app", isBackupEnabled: false, isDeprecated: false },
              {
                resourceId: ids.accountResource,
                name: "Cloud Account",
                urlKey: "omnistrateCloudAccountConfig",
                isBackupEnabled: false,
                isDeprecated: false,
              },
            ],
            serviceAPIID: "api-fake",
            serviceAPIVersion: offeringKeys.serviceAPIVersion,
            serviceEnvironmentID: "environment-fake",
            serviceEnvironmentName: "Production",
            serviceEnvironmentType: "PROD",
            serviceEnvironmentURLKey: offeringKeys.serviceEnvironmentURLKey,
            serviceEnvironmentVisibility: "PUBLIC",
            serviceLogoURL: "",
            serviceModelID: "model-fake",
            serviceModelName: "BYOC",
            serviceModelStatus: "READY",
            serviceModelType: "BYOA",
            serviceModelURLKey: offeringKeys.serviceModelURLKey,
            cloudProviders: [provider],
            ...(provider === "aws" ? { awsRegions: AWS_PLAN_REGIONS } : { nebiusRegions: PLAN_REGIONS }),
            supportsPublicNetwork: true,
          },
        ],
      },
    ],
  }) satisfies ListServiceOfferingSuccessResponse;

const inputParameter = (key: string, displayName: string) => ({
  key,
  displayName,
  description: displayName,
  type: "STRING",
  custom: false,
  isList: false,
  modifiable: false,
  required: true,
  tabIndex: 0,
});

const appResourceSchema = {
  apis: [
    {
      verb: "CREATE",
      inputParameters: [
        inputParameter("cloud_provider", "Cloud Provider"),
        inputParameter("region", "Region"),
        inputParameter("cloud_provider_account_config_id", "Cloud Account"),
      ],
      outputParameters: [],
    },
  ],
} satisfies DescribeServiceOfferingResourceSuccessResponse;

const customerUser: ProviderUser = {
  id: "user-fake-customer",
  email: "customer@example.invalid",
  name: "Test Customer",
  orgId: "org-fake-customer",
  orgName: "Customer Org",
  roleType: "root",
};

const binding = (n: number, region: string, status: string): NebiusAccountBinding => ({
  projectID: `project-fake-000${n}`,
  serviceAccountID: `serviceaccount-fake-000${n}`,
  publicKeyID: `publickey-fake-000${n}`,
  region,
  status,
});

type CloudAccount = { instance: ResourceInstance & { id: string }; accountConfig: AccountConfig };

const nebiusAccount = ({
  name,
  status,
  bindings,
  withAccountConfigId = true,
}: {
  name: string;
  status: string;
  bindings: NebiusAccountBinding[];
  withAccountConfigId?: boolean;
}): CloudAccount => {
  const instanceId = `instance-nebius-${name}`;
  const accountConfigId = `ac-nebius-${name}`;
  const tenantId = `tenant-fake-${name}`;
  return {
    instance: {
      id: instanceId,
      resourceID: ids.accountResource,
      subscriptionId: ids.subscription,
      status,
      cloud_provider: "nebius",
      created_at: "2026-12-20T00:00:00Z",
      result_params: {
        cloud_provider: "nebius",
        nebius_tenant_id: tenantId,
        account_configuration_method: "Terraform",
        ...(withAccountConfigId ? { cloud_provider_account_config_id: accountConfigId } : {}),
      },
    },
    accountConfig: {
      id: accountConfigId,
      name: accountConfigId,
      description: "",
      cloudProviderId: "cloud-provider-nebius",
      status,
      statusMessage: "",
      nebiusTenantID: tenantId,
      nebiusBindings: bindings,
      byoaInstanceIDs: [instanceId],
    },
  };
};

const awsAccount = (name: string): CloudAccount => {
  const instanceId = `instance-aws-${name}`;
  const accountConfigId = `ac-aws-${name}`;
  return {
    instance: {
      id: instanceId,
      resourceID: ids.accountResource,
      subscriptionId: ids.subscription,
      status: "READY",
      cloud_provider: "aws",
      created_at: "2026-12-20T00:00:00Z",
      result_params: {
        cloud_provider: "aws",
        aws_account_id: "aws-account-fake",
        account_configuration_method: "CloudFormation",
        cloud_provider_account_config_id: accountConfigId,
      },
    },
    accountConfig: {
      id: accountConfigId,
      name: accountConfigId,
      description: "",
      cloudProviderId: "cloud-provider-aws",
      status: "READY",
      statusMessage: "",
      awsAccountID: "aws-account-fake",
      byoaInstanceIDs: [instanceId],
    },
  };
};

type MockState = {
  roleType: string;
  provider: Provider;
  allowedDeploymentLocations?: Subscription["allowedDeploymentLocations"];
  accounts: CloudAccount[];
  /** Setting up the next account fails in the background, after the backend accepted the request. */
  failNextSetup: boolean;
  /** The first read of the next account already names its account config. */
  linkNextAtOnce: boolean;
  /** Status of the bindings of the next account. */
  newBindingStatus: string;
  failNextCreate: boolean;
  createBodies: unknown[];
  pendingSetup: { instanceId: string; status: string } | null;
  putRequests: Array<{ accountConfigId: string; body: unknown }>;
  deploymentBodies: unknown[];
  deletedInstanceIds: string[];
  failNextPut: boolean;
  /** Tenant reads left before saved bindings turn READY; null when nothing is being verified. */
  readsUntilVerified: number | null;
  /** Status every tenant read answers with while set. */
  tenantErrorStatus: number | null;
  failNextTenantReads: number;
  tenantReads: number;
  reverseTenantBindings: boolean;
  hideAccountsInList: boolean;
  failAccountConfigReads: boolean;
  unmocked: string[];
};

const createState = (accounts: CloudAccount[], roleType = "root"): MockState => ({
  roleType,
  provider: "nebius",
  accounts,
  failNextSetup: false,
  linkNextAtOnce: false,
  newBindingStatus: "VERIFYING",
  failNextCreate: false,
  createBodies: [],
  pendingSetup: null,
  putRequests: [],
  deploymentBodies: [],
  deletedInstanceIds: [],
  failNextPut: false,
  readsUntilVerified: null,
  tenantErrorStatus: null,
  failNextTenantReads: 0,
  tenantReads: 0,
  reverseTenantBindings: false,
  hideAccountsInList: false,
  failAccountConfigReads: false,
  unmocked: [],
});

const fulfillJson = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const setAccountStatus = (account: CloudAccount, status: string) => {
  account.instance.status = status;
  account.accountConfig.status = status;
};

const tenantView = ({ accountConfig }: CloudAccount): NebiusTenantAccountConfig => ({
  id: accountConfig.id,
  name: accountConfig.name,
  description: accountConfig.description,
  cloudProviderId: accountConfig.cloudProviderId,
  status: accountConfig.status,
  statusMessage: accountConfig.statusMessage,
  nebiusTenantID: accountConfig.nebiusTenantID ?? "",
  nebiusBindings: accountConfig.nebiusBindings,
  byoaInstanceIDs: accountConfig.byoaInstanceIDs,
});

const handleAction = (state: MockState, endpoint: string, method: string, data: unknown): unknown => {
  const findByInstance = (id: string) => state.accounts.find((account) => account.instance.id === id);

  if (method === "GET" && endpoint === "/2022-09-01-00/subscription") {
    return {
      ids: [ids.subscription],
      subscriptions: [
        {
          ...subscription(state.roleType),
          cloudProviderNames: [state.provider],
          allowedDeploymentLocations: state.allowedDeploymentLocations,
        },
      ],
    } satisfies ListSubscriptionsSuccessResponse;
  }
  if (method === "GET" && endpoint === "/2022-09-01-00/subscription/request") return { subscriptionRequests: [] };
  if (method === "GET" && endpoint === "/2022-09-01-00/service-offering")
    return serviceOfferingResponse(state.provider);
  if (method === "GET" && endpoint === "/2022-09-01-00/user") return customerUser;
  if (method === "GET" && endpoint === "/2022-09-01-00/resource-instance") {
    return {
      resourceInstances: state.hideAccountsInList ? [] : state.accounts.map((account) => account.instance),
    } satisfies ListAllResourceInstancesSuccessResponse;
  }
  if (endpoint.endsWith("/resource-instance/billing-status")) return { enabled: false };
  if (method === "GET" && endpoint.startsWith(`/2022-09-01-00/service-offering/${ids.service}/resource/`)) {
    return appResourceSchema;
  }

  const tenantMatch = endpoint.match(/^\/2022-09-01-00\/accountconfig\/nebius\/tenant\/([^/]+)$/);
  if (method === "GET" && tenantMatch) {
    state.tenantReads += 1;
    if (state.tenantErrorStatus !== null) {
      return { status: state.tenantErrorStatus, body: { message: "Tenant lookup failed" } };
    }
    if (state.failNextTenantReads > 0) {
      state.failNextTenantReads -= 1;
      return { status: 500, body: { message: "Tenant lookup failed" } };
    }
    const account = state.accounts.find(({ accountConfig }) => accountConfig.nebiusTenantID === tenantMatch[1]);
    if (!account) return undefined;
    if (state.readsUntilVerified !== null) {
      if (state.readsUntilVerified === 0) {
        account.accountConfig.nebiusBindings = account.accountConfig.nebiusBindings?.map((item) => ({
          ...item,
          status: "READY",
        }));
        setAccountStatus(account, "READY");
        state.readsUntilVerified = null;
      } else {
        state.readsUntilVerified -= 1;
      }
    }
    const view = tenantView(account);
    return state.reverseTenantBindings ? { ...view, nebiusBindings: [...(view.nebiusBindings ?? [])].reverse() } : view;
  }

  const accountConfigMatch = endpoint.match(/^\/2022-09-01-00\/accountconfig\/([^/]+)$/);
  if (accountConfigMatch) {
    const account = state.accounts.find(({ accountConfig }) => accountConfig.id === accountConfigMatch[1]);
    if (!account) return undefined;
    if (method === "GET") {
      return state.failAccountConfigReads
        ? { status: 500, body: { message: "Account config read failed" } }
        : account.accountConfig;
    }
    if (method === "PUT") {
      state.putRequests.push({ accountConfigId: account.accountConfig.id, body: data });
      if (state.failNextPut) {
        state.failNextPut = false;
        return { status: 400, body: { message: PUT_ERROR_MESSAGE } };
      }
      const saved = (data as { nebiusBindings?: NebiusAccountBinding[] }).nebiusBindings ?? [];
      account.accountConfig.nebiusBindings = saved.map((item) => ({
        projectID: item.projectID,
        serviceAccountID: item.serviceAccountID,
        publicKeyID: item.publicKeyID,
        region: "eu-north1",
        status: "VERIFYING",
      }));
      setAccountStatus(account, "VERIFYING");
      state.readsUntilVerified = 1;
      return {};
    }
  }

  if (method === "GET" && endpoint === APP_RESOURCE_PATH) return { ids: [] };
  if (method === "POST" && endpoint === APP_RESOURCE_PATH) {
    state.deploymentBodies.push(data);
    return { id: "instance-fake-app" };
  }
  if (method === "GET" && endpoint === ACCOUNT_RESOURCE_PATH) {
    return { ids: state.accounts.map((account) => account.instance.id) };
  }
  if (method === "POST" && endpoint === ACCOUNT_RESOURCE_PATH) {
    state.createBodies.push(data);
    if (state.failNextCreate) {
      state.failNextCreate = false;
      return { status: 400, body: { message: CREATE_ERROR_MESSAGE } };
    }
    if (state.provider === "aws") {
      const created = awsAccount("new");
      state.accounts.push(created);
      return { id: created.instance.id };
    }
    const { nebius_tenant_id: tenantId = "", nebius_bindings: typed = [] } =
      (data as { requestParams?: { nebius_tenant_id?: string; nebius_bindings?: NebiusAccountBinding[] } })
        .requestParams ?? {};
    const created = nebiusAccount({
      name: "new",
      status: "DEPLOYING",
      bindings: typed.map(({ projectID, serviceAccountID, publicKeyID }) => ({
        projectID,
        serviceAccountID,
        publicKeyID,
        region: "eu-north1",
        status: state.newBindingStatus,
      })),
      withAccountConfigId: state.linkNextAtOnce,
    });
    // Like the real backend: the request is accepted, then the setup without bindings fails and links no account config.
    state.pendingSetup = {
      instanceId: created.instance.id,
      status: state.failNextSetup || typed.length === 0 ? "FAILED" : state.newBindingStatus,
    };
    state.readsUntilVerified = state.newBindingStatus === "VERIFYING" ? 2 : null;
    created.accountConfig.nebiusTenantID = tenantId;
    created.instance.result_params = { ...(created.instance.result_params as object), nebius_tenant_id: tenantId };
    state.accounts.push(created);
    return { id: created.instance.id };
  }

  const instanceMatch = endpoint.match(new RegExp(`^${RESOURCE_INSTANCE_PREFIX}/[^/]+/([^/]+)$`));
  if (instanceMatch) {
    const account = findByInstance(instanceMatch[1]);
    if (!account) return undefined;
    if (method === "GET") {
      const response = structuredClone(account.instance) satisfies DescribeResourceInstanceSuccessResponse;
      // The setup finishes after the first read.
      if (state.pendingSetup?.instanceId === account.instance.id) {
        const { status } = state.pendingSetup;
        state.pendingSetup = null;
        account.instance.status = status;
        if (state.failNextSetup) state.failNextSetup = false;
        else {
          account.accountConfig.status = status;
          account.instance.result_params = {
            ...(account.instance.result_params as object),
            cloud_provider_account_config_id: account.accountConfig.id,
          };
        }
      }
      return response;
    }
    if (method === "DELETE") {
      state.deletedInstanceIds.push(account.instance.id);
      account.instance.status = "DELETING";
      account.accountConfig.status = "READY_TO_OFFBOARD";
      return {};
    }
  }

  return undefined;
};

const mockPortal = async (page: Page, state: MockState, baseURL: string) => {
  const origin = new URL(baseURL).origin;

  // Registered first so it runs last: anything not mocked below is aborted, so no request leaves the machine.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin && !url.pathname.startsWith("/api/")) return route.continue();
    if (url.origin === origin) state.unmocked.push(`${route.request().method()} ${url.pathname}`);
    return route.abort();
  });

  await page.route(/\/api\/provider-details(?:\?|$)/, (route) => fulfillJson(route, { providerOrgFaviconURL: "" }));

  await page.route(/\/api\/resources(?:\?|$)/, (route) =>
    fulfillJson(route, { resources: [{ id: ids.appResource, key: "app", name: "App", customDNS: false }] })
  );

  await page.route(/\/api\/action(?:\?|$)/, async (route) => {
    const request = route.request().postDataJSON() as { endpoint?: string; method?: string; data?: unknown };
    const endpoint = (request.endpoint ?? "").split("?")[0];
    const method = (request.method ?? "GET").toUpperCase();
    const response = handleAction(state, endpoint, method, request.data);
    if (response === undefined) {
      state.unmocked.push(`${method} ${endpoint}`);
      return route.abort();
    }
    const error = response as { status?: number; body?: unknown };
    if (typeof error.status === "number" && error.status >= 400) return fulfillJson(route, error.body, error.status);
    return fulfillJson(route, response);
  });
};

// Records every snackbar message as it appears, so a test can tell one error from two.
const recordSnackbarMessages = (page: Page) =>
  page.addInitScript(() => {
    const messages: string[] = [];
    (window as Window & { snackbarMessages?: string[] }).snackbarMessages = messages;
    new MutationObserver(() => {
      document.querySelectorAll(".MuiAlert-message").forEach((node) => {
        const text = node.textContent ?? "";
        if (text && messages[messages.length - 1] !== text) messages.push(text);
      });
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });

const snackbarMessages = (page: Page) =>
  page.evaluate(() => (window as Window & { snackbarMessages?: string[] }).snackbarMessages ?? []);

test.describe.configure({ mode: "serial" });

test.describe("Nebius cloud accounts", () => {
  let state: MockState;
  let cloudAccounts: CloudAccountsPage;

  const setUp = async (page: Page, baseURL: string, accounts: CloudAccount[], roleType = "root") => {
    state = createState(accounts, roleType);
    await mockPortal(page, state, baseURL);
    await recordSnackbarMessages(page);
  };

  test.beforeEach(async ({ context, page, baseURL }) => {
    await context.addCookies([
      { name: "omnistrate_refresh_token", value: "mock-refresh-token", url: baseURL!, httpOnly: true },
      { name: "omnistrate_logged_in", value: "true", url: baseURL! },
    ]);
    await page.setViewportSize({ width: 1440, height: 1000 });
    cloudAccounts = new CloudAccountsPage(page);
  });

  test.afterEach(() => {
    expect(state.unmocked).toEqual([]);
  });

  const openBindingsStep = async (page: Page) => {
    await cloudAccounts.navigate();
    await page.getByTestId(cloudAccounts.testIds.createButton).click();
    await page.getByTestId(cloudAccounts.testIds.nebiusTenantIdInput).fill("tenant-fake-new");
    await page.getByTestId(cloudAccounts.testIds.wizardNextButton).click();
    await expect(page.getByTestId(cloudAccounts.testIds.addBindingButton)).toBeVisible();
  };

  const createAccountInWizard = async (page: Page) => {
    await openBindingsStep(page);
    await cloudAccounts.fillBinding(0, typedBinding);
    await cloudAccounts.bindingButton(0, "verify").click();
  };

  const VERIFYING_MESSAGE = "Verifying access. This binding is being checked for deployment readiness.";
  const VERIFIED_MESSAGE = "Access verified. This binding can be used for deployments.";

  test("creates a Nebius cloud account with all its bindings and enables Next once the account is READY", async ({
    page,
    baseURL,
  }) => {
    await setUp(page, baseURL!, []);
    await openBindingsStep(page);
    const next = page.getByTestId(cloudAccounts.testIds.wizardNextButton);
    await expect(next).toBeDisabled();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();

    await cloudAccounts.fillBinding(0, { ...typedBinding, projectID: ` ${typedBinding.projectID} ` });
    await page.getByTestId(cloudAccounts.testIds.addBindingButton).click();
    await cloudAccounts.fillBinding(1, bindingFields(2, "not-a-real-key-2"));
    expect(state.createBodies).toEqual([]);
    await cloudAccounts.bindingButton(1, "verify").click();

    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFYING_MESSAGE, { timeout: 15_000 });
    await expect(next).toBeDisabled();
    expect(state.createBodies).toEqual([
      {
        cloud_provider: "nebius",
        requestParams: {
          cloud_provider: "nebius",
          nebius_tenant_id: "tenant-fake-new",
          nebius_bindings: [typedBinding, bindingFields(2, "not-a-real-key-2")],
          account_configuration_method: "NebiusScript",
        },
      },
    ]);

    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFIED_MESSAGE, { timeout: 15_000 });
    await expect(next).toBeEnabled({ timeout: 15_000 });
    await expect(cloudAccounts.bindingInput(0, "privateKeyPEM")).toHaveValue("");
    expect(state.putRequests).toEqual([]);
  });

  test("shows one error for a refused create, keeps the typed values and lets the customer retry", async ({
    page,
    baseURL,
  }) => {
    await setUp(page, baseURL!, []);
    state.failNextCreate = true;
    await createAccountInWizard(page);

    await expect(page.locator(".MuiAlert-message")).toHaveText(CREATE_ERROR_MESSAGE);
    await expect(cloudAccounts.bindingButton(0, "verify")).toBeEnabled();
    expect(await snackbarMessages(page)).toEqual([CREATE_ERROR_MESSAGE]);
    for (const [field, value] of Object.entries(typedBinding)) {
      await expect(cloudAccounts.bindingInput(0, field as keyof typeof typedBinding)).toHaveValue(value);
    }

    await cloudAccounts.bindingButton(0, "verify").click();
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFYING_MESSAGE, { timeout: 15_000 });
    expect(state.createBodies).toHaveLength(2);
    expect(state.accounts).toHaveLength(1);
  });

  test("shows a new binding once and without its typed key when the account is linked at once", async ({
    page,
    baseURL,
  }) => {
    await setUp(page, baseURL!, []);
    state.linkNextAtOnce = true;
    await createAccountInWizard(page);

    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFYING_MESSAGE, { timeout: 15_000 });
    await expect(cloudAccounts.bindingInput(0, "privateKeyPEM")).toHaveValue("");
    await expect(cloudAccounts.bindingButton(1, "verify")).toHaveCount(0);
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFIED_MESSAGE, { timeout: 15_000 });
    expect(state.createBodies).toHaveLength(1);
    expect(state.putRequests).toEqual([]);
  });

  test("says that the setup failed, and shows no bindings before the new account is linked", async ({
    page,
    baseURL,
  }) => {
    const other = nebiusAccount({ name: "other", status: "READY", bindings: [binding(9, "eu-north1", "READY")] });
    other.accountConfig.nebiusTenantID = "tenant-fake-new";
    await setUp(page, baseURL!, [other]);
    state.failNextSetup = true;
    await createAccountInWizard(page);

    await expect(
      page.getByText(
        "This cloud account could not be set up. Close this form, delete the cloud account and create it again. If the issue persists, contact support."
      )
    ).toBeVisible({ timeout: 15_000 });
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveCount(0);
    await expect(page.getByTestId(cloudAccounts.testIds.wizardNextButton)).toBeDisabled();
    await expect(page.getByTestId("cloud-account-wizard").getByRole("button", { name: "Close" })).toBeVisible();
    expect(state.tenantReads).toBe(0);
    expect(state.putRequests).toEqual([]);
  });

  test("lets the customer correct a failed binding in the wizard", async ({ page, baseURL }) => {
    await setUp(page, baseURL!, []);
    state.newBindingStatus = "FAILED";
    await createAccountInWizard(page);
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(
      "Access verification failed. Review the binding details and verify again.",
      { timeout: 15_000 }
    );

    state.failNextPut = true;
    await cloudAccounts.bindingInput(0, "privateKeyPEM").fill("not-a-real-key-2");
    await cloudAccounts.bindingButton(0, "verify").click();
    await expect(page.locator(".MuiAlert-message")).toHaveText(PUT_ERROR_MESSAGE);
    expect(await snackbarMessages(page)).toEqual([PUT_ERROR_MESSAGE]);
    await expect(cloudAccounts.bindingInput(0, "privateKeyPEM")).toHaveValue("not-a-real-key-2");

    await cloudAccounts.bindingButton(0, "verify").click();
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFYING_MESSAGE);
    await expect(page.getByText("Setting up the cloud account.")).toHaveCount(0);
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFIED_MESSAGE, { timeout: 15_000 });
    await expect(page.getByTestId(cloudAccounts.testIds.wizardNextButton)).toBeEnabled({ timeout: 15_000 });
    expect(state.putRequests).toEqual(
      Array(2).fill({
        accountConfigId: "ac-nebius-new",
        body: { nebiusBindings: [{ ...typedBinding, privateKeyPEM: "not-a-real-key-2" }] },
      })
    );
    expect(state.createBodies).toHaveLength(1);
  });

  test("keeps polling binding statuses after one failed read", async ({ page, baseURL }) => {
    await setUp(page, baseURL!, []);
    await createAccountInWizard(page);
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFYING_MESSAGE, { timeout: 15_000 });

    state.failNextTenantReads = 1;
    await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(VERIFIED_MESSAGE, { timeout: 20_000 });
    expect(state.failNextTenantReads).toBe(0);
    await expect(page.getByTestId(cloudAccounts.testIds.wizardNextButton)).toBeEnabled({ timeout: 15_000 });
  });

  test("shows the bindings step read only, with the reason, to an Editor, and creates nothing", async ({
    page,
    baseURL,
  }) => {
    await setUp(page, baseURL!, [], "editor");
    await openBindingsStep(page);

    await expect(page.getByText(`${ROLE_REASON}. Ask one of them to create this cloud account.`)).toBeVisible();
    for (const field of ["projectID", "serviceAccountID", "publicKeyID", "privateKeyPEM"] as const) {
      await expect(cloudAccounts.bindingInput(0, field)).toBeDisabled();
    }
    await expect(cloudAccounts.bindingButton(0, "verify")).toBeDisabled();
    await expect(cloudAccounts.bindingButton(0, "delete")).toBeDisabled();
    const addBinding = page.getByTestId(cloudAccounts.testIds.addBindingButton);
    await expect(addBinding).toBeDisabled();
    await expect(await cloudAccounts.disabledReason(addBinding)).toHaveText(ROLE_REASON);
    expect(state.createBodies).toEqual([]);
  });

  test("disables Modify Bindings with a reason while no account config is linked", async ({ page, baseURL }) => {
    const account = nebiusAccount({ name: "a", status: "FAILED", bindings: [], withAccountConfigId: false });
    await setUp(page, baseURL!, [account]);
    await cloudAccounts.navigate();
    await cloudAccounts.selectAccount(account.instance.id);
    await cloudAccounts.openActions();

    const modifyBindings = cloudAccounts.action(cloudAccounts.testIds.modifyBindingsAction);
    await expect(modifyBindings).toHaveAttribute("aria-disabled", "true");
    await modifyBindings.locator("xpath=..").hover();
    await expect(page.getByRole("tooltip")).toHaveText(
      "Bindings can be modified once the cloud account is set up. If the setup failed, delete the cloud account and create it again"
    );
  });

  for (const roleType of ["root", "admin"]) {
    test(`lets a ${roleType} user modify the bindings of a Nebius account`, async ({ page, baseURL }) => {
      const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
      await setUp(page, baseURL!, [account], roleType);
      await cloudAccounts.navigate();
      await cloudAccounts.selectAccount(account.instance.id);
      await cloudAccounts.openActions();

      const modifyBindings = cloudAccounts.action(cloudAccounts.testIds.modifyBindingsAction);
      await expect(modifyBindings).not.toHaveAttribute("aria-disabled", "true");
      await modifyBindings.click();

      await expect(page.getByText("Update the Nebius bindings of this cloud account")).toBeVisible();
      await expect(cloudAccounts.bindingInput(0, "projectID")).toHaveValue("project-fake-0001");
      await expect(cloudAccounts.bindingStatusMessage(0)).toHaveText(
        "Access verified. This binding can be used for deployments."
      );
    });
  }

  for (const roleType of ["editor", "reader"]) {
    test(`disables Modify Bindings with a reason for a ${roleType} user`, async ({ page, baseURL }) => {
      const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
      await setUp(page, baseURL!, [account], roleType);
      await cloudAccounts.navigate();
      await cloudAccounts.selectAccount(account.instance.id);
      await cloudAccounts.openActions();

      const modifyBindings = cloudAccounts.action(cloudAccounts.testIds.modifyBindingsAction);
      await expect(modifyBindings).toHaveAttribute("aria-disabled", "true");
      await modifyBindings.locator("xpath=..").hover();
      await expect(page.getByRole("tooltip")).toHaveText("Only Root and Admin users can add or change bindings");
    });
  }

  const openModifyBindings = async (page: Page, account: CloudAccount) => {
    await cloudAccounts.navigate();
    await cloudAccounts.openModifyBindings(account.instance.id);
    await expect(page.getByText("Update the Nebius bindings of this cloud account")).toBeVisible();
  };

  test("Modify Bindings blocks a save while a saved binding has no key, then sends the full set", async ({
    page,
    baseURL,
  }) => {
    const account = nebiusAccount({
      name: "a",
      status: "READY",
      bindings: [binding(1, "eu-north1", "READY"), binding(2, "us-central1", "READY")],
    });
    await setUp(page, baseURL!, [account]);
    await openModifyBindings(page, account);

    await cloudAccounts.retypeSavedKey(0, "not-a-real-key-1");
    await page.getByTestId(cloudAccounts.testIds.addBindingButton).click();
    await cloudAccounts.fillBinding(2, bindingFields(3, "not-a-real-key-3"));
    await cloudAccounts.bindingButton(2, "verify").click();
    await expect(page.locator(".MuiAlert-message")).toHaveText(
      "Saving replaces all bindings for this tenant, so every binding must include its Private Key PEM. Complete Binding 2 first."
    );
    expect(state.putRequests).toEqual([]);

    await cloudAccounts.expandBinding(1);
    await cloudAccounts.retypeSavedKey(1, "not-a-real-key-2");
    await cloudAccounts.expandBinding(2);
    await cloudAccounts.bindingButton(2, "verify").click();
    await expect
      .poll(() => state.putRequests)
      .toEqual([
        {
          accountConfigId: account.accountConfig.id,
          body: {
            nebiusBindings: [
              bindingFields(1, "not-a-real-key-1"),
              bindingFields(2, "not-a-real-key-2"),
              { ...bindingFields(3, "not-a-real-key-3"), ownsArtifactBucket: false },
            ],
          },
        },
      ]);
  });

  test("Modify Bindings shows the account summary and closes from it", async ({ page, baseURL }) => {
    const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
    await setUp(page, baseURL!, [account]);
    await openModifyBindings(page, account);

    await expect(page.getByText("Nebius Tenant ID", { exact: true })).toBeVisible();
    await expect(page.getByTestId("wizard-next-button")).toHaveCount(0);
    await page.getByTestId("do-it-later-button").click();
    await expect(page.getByText("Update the Nebius bindings of this cloud account")).toBeHidden();
    expect(state.putRequests).toEqual([]);
  });

  test("Modify Bindings offers Retry instead of Add when the bindings cannot be read", async ({ page, baseURL }) => {
    const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
    await setUp(page, baseURL!, [account]);
    state.tenantErrorStatus = 500;
    await openModifyBindings(page, account);

    // The read is retried three times first, about 7 seconds.
    await expect(page.getByText("Bindings could not be loaded.")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId(cloudAccounts.testIds.addBindingButton)).toHaveCount(0);
    await expect(cloudAccounts.bindingButton(0, "verify")).toHaveCount(0);
    expect(await snackbarMessages(page)).toEqual([]);

    state.tenantErrorStatus = null;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(cloudAccounts.bindingInput(0, "projectID")).toHaveValue("project-fake-0001");
    await expect(page.getByTestId(cloudAccounts.testIds.addBindingButton)).toBeEnabled();
  });

  test("Modify Bindings saves nothing and keeps typed values when the saved set changed", async ({ page, baseURL }) => {
    const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
    await setUp(page, baseURL!, [account]);
    await openModifyBindings(page, account);
    await cloudAccounts.retypeSavedKey(0, "not-a-real-key-1");
    await page.getByTestId(cloudAccounts.testIds.addBindingButton).click();
    await cloudAccounts.fillBinding(1, bindingFields(3, "not-a-real-key-3"));

    // Another user adds a binding before this save.
    account.accountConfig.nebiusBindings = [
      ...(account.accountConfig.nebiusBindings ?? []),
      binding(2, "us-central1", "READY"),
    ];
    await cloudAccounts.bindingButton(1, "verify").click();

    await expect(page.locator(".MuiAlert-message")).toHaveText(
      "The bindings of this cloud account changed. Review them and save again."
    );
    expect(state.putRequests).toEqual([]);
    // The other user's binding is now second, and each typed value stays on its own binding.
    await expect(cloudAccounts.bindingInput(1, "projectID")).toHaveValue("project-fake-0002");
    await expect(cloudAccounts.bindingInput(1, "privateKeyPEM")).toHaveValue("");
    await cloudAccounts.expandBinding(2);
    for (const [field, value] of Object.entries(bindingFields(3, "not-a-real-key-3"))) {
      await expect(cloudAccounts.bindingInput(2, field as keyof typeof typedBinding)).toHaveValue(value);
    }
    await cloudAccounts.expandBinding(0);
    await expect(cloudAccounts.bindingInput(0, "privateKeyPEM")).toHaveValue("not-a-real-key-1");
  });

  test("Modify Bindings keeps a typed key on its binding when the bindings come back in another order", async ({
    page,
    baseURL,
  }) => {
    const account = nebiusAccount({
      name: "a",
      status: "VERIFYING",
      bindings: [binding(1, "eu-north1", "VERIFYING"), binding(2, "us-central1", "VERIFYING")],
    });
    await setUp(page, baseURL!, [account]);
    await openModifyBindings(page, account);
    await cloudAccounts.expandBinding(1);
    await cloudAccounts.bindingInput(1, "privateKeyPEM").fill("not-a-real-key-2");

    state.reverseTenantBindings = true;
    // The bindings are still being verified, so the step reads them again within a few seconds.
    await expect(cloudAccounts.bindingInput(1, "projectID")).toHaveValue("project-fake-0001", { timeout: 15_000 });
    await expect(cloudAccounts.bindingInput(1, "privateKeyPEM")).toHaveValue("");
    await cloudAccounts.expandBinding(0);
    await expect(cloudAccounts.bindingInput(0, "projectID")).toHaveValue("project-fake-0002");
    await expect(cloudAccounts.bindingInput(0, "privateKeyPEM")).toHaveValue("not-a-real-key-2");
  });

  test("Modify Bindings deletes a saved binding by sending the rest of the set", async ({ page, baseURL }) => {
    const account = nebiusAccount({
      name: "a",
      status: "READY",
      bindings: [binding(1, "eu-north1", "READY"), binding(2, "us-central1", "READY")],
    });
    await setUp(page, baseURL!, [account]);
    await openModifyBindings(page, account);
    await cloudAccounts.expandBinding(1);
    await cloudAccounts.retypeSavedKey(1, "not-a-real-key-2");
    await cloudAccounts.expandBinding(0);
    await cloudAccounts.bindingButton(0, "delete").click();

    await expect
      .poll(() => state.putRequests)
      .toEqual([
        {
          accountConfigId: account.accountConfig.id,
          body: { nebiusBindings: [bindingFields(2, "not-a-real-key-2")] },
        },
      ]);
  });

  for (const { name, bindings, reason } of [
    {
      name: "the binding that holds the deployment artifacts",
      bindings: [{ ...binding(1, "eu-north1", "READY"), ownsArtifactBucket: true }, binding(2, "us-central1", "READY")],
      reason: "This binding holds the account's deployment artifacts and can't be removed",
    },
    {
      name: "the only binding",
      bindings: [binding(1, "eu-north1", "READY")],
      reason: "A cloud account needs at least one binding",
    },
  ]) {
    test(`Modify Bindings disables Delete with a reason on ${name}`, async ({ page, baseURL }) => {
      const account = nebiusAccount({ name: "a", status: "READY", bindings });
      await setUp(page, baseURL!, [account]);
      await openModifyBindings(page, account);

      const deleteButton = cloudAccounts.bindingButton(0, "delete");
      await expect(deleteButton).toBeDisabled();
      await expect(await cloudAccounts.disabledReason(deleteButton)).toHaveText(reason);
    });
  }

  test("Modify Bindings keeps typed keys while the cloud account list refreshes", async ({ page, baseURL }) => {
    const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
    await setUp(page, baseURL!, [account]);
    // The list refreshes every minute; the installed clock lets the test move time forward.
    await page.clock.install();
    await openModifyBindings(page, account);
    await cloudAccounts.retypeSavedKey(0, "not-a-real-key-1");

    const accountRow = page.getByTestId(account.instance.id);
    state.hideAccountsInList = true;
    await page.clock.fastForward("01:00");
    await expect(accountRow).toHaveCount(0);
    state.hideAccountsInList = false;
    await page.clock.fastForward("01:00");
    await expect(accountRow).toHaveCount(1);

    await expect(cloudAccounts.bindingInput(0, "privateKeyPEM")).toHaveValue("not-a-real-key-1");
  });

  test("deletes a Nebius account, then offboards it with every binding listed", async ({ page, baseURL }) => {
    const account = nebiusAccount({
      name: "a",
      status: "READY",
      bindings: [binding(1, "eu-north1", "READY"), binding(2, "us-central1", "FAILED")],
    });
    await setUp(page, baseURL!, [account]);
    await cloudAccounts.navigate();
    await cloudAccounts.selectAccount(account.instance.id);
    await cloudAccounts.openActions();
    await cloudAccounts.action(cloudAccounts.testIds.deleteAction).click();

    await cloudAccounts.typeConfirmation("deleteme");
    await page.getByTestId(cloudAccounts.testIds.deleteSubmitButton).click();
    await expect.poll(() => state.deletedInstanceIds).toEqual([account.instance.id]);

    // The dialog polls every 10 seconds until the account is ready to offboard.
    await expect(page.getByTestId(cloudAccounts.testIds.offboardSubmitButton)).toBeVisible({ timeout: 25_000 });
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(account.accountConfig.nebiusTenantID ?? "", { exact: true })).toBeVisible();
    for (const [index, item] of (account.accountConfig.nebiusBindings ?? []).entries()) {
      const row = dialog.getByTestId(cloudAccounts.testIds.offboardNebiusBinding(index));
      await expect(row.getByText(item.projectID, { exact: true })).toBeVisible();
      await expect(row.getByText(item.serviceAccountID, { exact: true })).toBeVisible();
    }
    await expect(
      dialog.getByText("Revoke the service account key of each binding above in its Nebius project.")
    ).toBeVisible();

    await cloudAccounts.typeConfirmation("offboard");
    await page.getByTestId(cloudAccounts.testIds.offboardSubmitButton).click();
    await expect.poll(() => state.deletedInstanceIds).toEqual([account.instance.id, account.instance.id]);
    await expect(page.getByTestId(cloudAccounts.testIds.offboardSubmitButton)).toHaveCount(0);

    await cloudAccounts.selectAccount(account.instance.id);
    await cloudAccounts.openActions();
    await expect(cloudAccounts.action(cloudAccounts.testIds.modifyBindingsAction)).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  test("creates an AWS account from the first step, as before", async ({ page, baseURL }) => {
    await setUp(page, baseURL!, []);
    state.provider = "aws";
    state.failNextCreate = true;
    await cloudAccounts.navigate();
    await page.getByTestId(cloudAccounts.testIds.createButton).click();
    await page.getByTestId("aws-account-id-input").fill("123456789012");
    const next = page.getByTestId(cloudAccounts.testIds.wizardNextButton);
    await next.click();
    await expect(page.locator(".MuiAlert-message")).toHaveText(CREATE_ERROR_MESSAGE);
    expect(await snackbarMessages(page)).toEqual([CREATE_ERROR_MESSAGE]);
    await expect(page.getByTestId("aws-account-id-input")).toHaveValue("123456789012");

    await next.click();
    await expect(page.getByTestId("add-new-account-form")).toHaveCount(0);
    expect(state.createBodies).toHaveLength(2);
    expect(state.createBodies[1]).toEqual({
      cloud_provider: "aws",
      requestParams: {
        cloud_provider: "aws",
        aws_account_id: "123456789012",
        account_configuration_method: "CloudFormation",
        aws_bootstrap_role_arn: expect.stringContaining("123456789012"),
        allow_new_cloud_native_network_creation: expect.anything(),
      },
    });
  });

  test("deletes an AWS account, then offboards it, as before", async ({ page, baseURL }) => {
    const account = awsAccount("a");
    await setUp(page, baseURL!, [account]);
    state.provider = "aws";
    await cloudAccounts.navigate();
    await cloudAccounts.selectAccount(account.instance.id);
    await cloudAccounts.openActions();
    await expect(cloudAccounts.action(cloudAccounts.testIds.modifyBindingsAction)).toHaveCount(0);
    await cloudAccounts.action(cloudAccounts.testIds.deleteAction).click();

    await cloudAccounts.typeConfirmation("deleteme");
    await page.getByTestId(cloudAccounts.testIds.deleteSubmitButton).click();
    await expect.poll(() => state.deletedInstanceIds).toEqual([account.instance.id]);

    await expect(page.getByTestId(cloudAccounts.testIds.offboardSubmitButton)).toBeVisible({ timeout: 25_000 });
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("aws-account-fake", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Nebius Tenant ID")).toHaveCount(0);

    await cloudAccounts.typeConfirmation("offboard");
    await page.getByTestId(cloudAccounts.testIds.offboardSubmitButton).click();
    await expect.poll(() => state.deletedInstanceIds).toEqual([account.instance.id, account.instance.id]);
    await expect(page.getByTestId(cloudAccounts.testIds.offboardSubmitButton)).toHaveCount(0);
  });

  const openDeploymentForm = async (page: Page) => {
    await page.goto("/instances");
    await page.getByTestId(instanceFormTestIds.createButton).click();
    await expect(page.getByTestId("drawer-title")).toHaveText("Create Deployment Instance");
    const pick = async (select: Locator, option: string) => {
      await select.getByRole("combobox").click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    return {
      accountSelect: page.getByTestId(instanceFormTestIds.cloudAccountSelect),
      regionSelect: page.getByTestId(instanceFormTestIds.regionSelect),
      regionMessage: page.getByTestId(instanceFormTestIds.regionScopeMessage),
      submit: page.getByTestId(instanceFormTestIds.submitButton),
      pick,
    };
  };

  test("lists Nebius accounts on the deployment form and scopes regions to the chosen account", async ({
    page,
    baseURL,
  }) => {
    const accountA = nebiusAccount({
      name: "a",
      status: "READY",
      bindings: [binding(1, "eu-north1", "READY"), binding(2, "us-central1", "VERIFYING")],
    });
    const accountB = nebiusAccount({ name: "b", status: "READY", bindings: [binding(3, "ap-south1", "READY")] });
    await setUp(page, baseURL!, [accountA, accountB]);
    const { accountSelect, regionSelect, regionMessage, pick } = await openDeploymentForm(page);

    const regionOptions = async () => {
      await regionSelect.getByRole("combobox").click();
      const options = await page.getByRole("option").allTextContents();
      await page.keyboard.press("Escape");
      return options;
    };

    await expect(regionSelect.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
    await regionSelect.hover();
    await expect(page.getByRole("tooltip")).toHaveText(
      "Select a cloud account first to see the regions its bindings cover"
    );

    await accountSelect.getByRole("combobox").click();
    await expect(page.getByRole("option")).toHaveText([
      "instance-nebius-a (Tenant ID - tenant-fake-a)",
      "instance-nebius-b (Tenant ID - tenant-fake-b)",
    ]);
    await page.keyboard.press("Escape");

    await pick(accountSelect, "instance-nebius-a (Tenant ID - tenant-fake-a)");
    await expect.poll(regionOptions).toEqual(["eu-north1"]);
    await pick(regionSelect, "eu-north1");
    await expect(regionSelect.getByRole("combobox")).toHaveText("eu-north1");

    await pick(accountSelect, "instance-nebius-b (Tenant ID - tenant-fake-b)");
    await expect(regionSelect.getByRole("combobox")).not.toHaveText("eu-north1");
    await expect(regionMessage).toHaveText(
      "None of this cloud account's verified bindings is in a region of this plan. Add or verify a binding in Cloud Accounts."
    );
    expect(await regionOptions()).toEqual(["No regions available"]);
  });

  test("does not submit a Nebius region before the customer picks one when the subscription limits locations", async ({
    page,
    baseURL,
  }) => {
    const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
    await setUp(page, baseURL!, [account]);
    state.allowedDeploymentLocations = [{ cloudProvider: "nebius" }];
    const form = await openDeploymentForm(page);

    await form.pick(form.accountSelect, "instance-nebius-a (Tenant ID - tenant-fake-a)");
    await expect(form.regionSelect.getByRole("combobox")).not.toHaveText("eu-north1");
    await form.submit.click();
    await expect(page.locator(".MuiAlert-message")).toHaveText("Region is required");
    expect(state.deploymentBodies).toEqual([]);

    await form.pick(form.regionSelect, "eu-north1");
    await form.submit.click();
    await expect
      .poll(() => state.deploymentBodies)
      .toEqual([expect.objectContaining({ cloud_provider: "nebius", region: "eu-north1" })]);
  });

  test("shows one message when the chosen Nebius account's regions cannot be read", async ({ page, baseURL }) => {
    const account = nebiusAccount({ name: "a", status: "READY", bindings: [binding(1, "eu-north1", "READY")] });
    await setUp(page, baseURL!, [account]);
    state.failAccountConfigReads = true;
    const form = await openDeploymentForm(page);

    await form.pick(form.accountSelect, "instance-nebius-a (Tenant ID - tenant-fake-a)");
    await expect(form.regionMessage).toHaveText(
      "The regions of this cloud account could not be loaded. Try again later."
    );
    expect(await snackbarMessages(page)).toEqual([]);
  });

  test("defaults the region of an AWS deployment to the first allowed region, as before", async ({ page, baseURL }) => {
    const account = awsAccount("a");
    await setUp(page, baseURL!, [account]);
    state.provider = "aws";
    state.allowedDeploymentLocations = [{ cloudProvider: "aws", regions: ["us-east-2", "us-west-2"] }];
    const form = await openDeploymentForm(page);

    await expect(form.regionSelect.getByRole("combobox")).toHaveText("us-east-2");
    await form.pick(form.accountSelect, "instance-aws-a (Account ID - aws-account-fake)");
    await expect(form.regionSelect.getByRole("combobox")).toHaveText("us-east-2");
    await form.submit.click();
    await expect
      .poll(() => state.deploymentBodies)
      .toEqual([expect.objectContaining({ cloud_provider: "aws", region: "us-east-2" })]);
  });
});
