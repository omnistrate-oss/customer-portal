import {
  COOKIE_NAME,
  INDICATOR_COOKIE_NAME,
  maxAgeFromJWT,
  REFRESH_COOKIE_NAME,
} from "src/server/utils/authCookieConstants";
import { CreateResourceInstancePayload, ResourceInstance } from "src/types/resourceInstance";
import { ServiceOffering } from "src/types/serviceOffering";
import { Subscription } from "src/types/subscription";

import { sanitizeDiagnostic } from "../scripts/har-security.mjs";

import { apiContext, type ApiResponse } from "./api-request";
import { BackendError } from "./backend-error";
import { GlobalStateManager } from "./global-state-manager";
import { retryOnRateLimit } from "./retry-on-rate-limit";
import { sanitizeThrownErrors } from "./sanitize-thrown-errors";

// 429s and 5xx are the backend's problem, so they become BackendErrors.
const requestError = async (message: string, response: ApiResponse, isBackend = false) => {
  const status = response.status();
  const text = `${message}: ${status} ${sanitizeDiagnostic(await response.text())}`;
  return isBackend || status === 429 || status >= 500 ? new BackendError(text) : new Error(text);
};

// Dev's offerings list fails in the backend with 429s, 5xx and an intermittent 400 "service not found".
export const isOfferingsListBackendFault = async (response: { status(): number; text(): Promise<string> }) => {
  const status = response.status();
  return status === 429 || status >= 500 || (status === 400 && /service not found/i.test(await response.text()));
};

export class UserAPIClient {
  baseURL = `${process.env.NEXT_PUBLIC_BACKEND_BASE_DOMAIN}`;
  apiVersion = "2022-09-01-00";

  // Returns the session cookies set by /api/signin; the access token also becomes this client's token.
  // /api/signin answers a network failure between the portal and the backend with the same 400 as wrong
  // credentials. By the time a test signs in, user-setup has proved the credentials, so a failed sign-in
  // gets 3 attempts, 2 s apart, and then counts as the backend's.
  async userLogin(email: string, password: string) {
    // Playwright's default request timeout
    const context = apiContext({ baseURL: process.env.YOUR_SAAS_DOMAIN_URL, timeout: 30_000 });
    let response: ApiResponse;
    for (let attempt = 1; ; attempt++) {
      response = await context.post("/api/signin", {
        data: { email, password },
      });
      if (response.ok() || attempt === 3) break;

      console.warn(`Sign-in failed with ${response.status()}, retrying in 2s`);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }

    if (!response.ok()) {
      throw await requestError("Failed to sign in after 3 attempts", response, true);
    }

    // The tokens arrive only as cookies, never in the response body
    const setCookies = response.headers().getSetCookie().join("\n");
    const cookies = [COOKIE_NAME, REFRESH_COOKIE_NAME, INDICATOR_COOKIE_NAME].map((name) => ({
      name,
      value: setCookies.match(new RegExp(`(?:^|\\n)${name}=([^;\\n]+)`))?.[1] ?? "",
      httpOnly: name !== INDICATOR_COOKIE_NAME,
    }));

    if (cookies.some((cookie) => !cookie.value)) {
      throw await requestError("Failed to sign in", response);
    }

    GlobalStateManager.setState({ userToken: cookies[0].value });
    return cookies;
  }

  async createUserRequest() {
    let token = GlobalStateManager.getToken("user");

    if (!token) {
      throw new Error("User token not found");
    }

    // Dev access tokens last 15 minutes, so sign in again instead of sending one about to expire
    if (maxAgeFromJWT(token) < 2 * 60) {
      await this.userLogin(process.env.USER_EMAIL ?? "", process.env.USER_PASSWORD ?? "");
      token = GlobalStateManager.getToken("user");
    }

    return apiContext({
      baseURL: this.baseURL,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      // Listing offerings in a busy environment takes ~23s, over Playwright's 30s
      // default once the browser is competing for bandwidth. Matches ProviderAPIClient.
      timeout: 60000,
    });
  }

  async createInstance(
    serviceProviderId: string,
    serviceKey: string,
    serviceAPIVersion: string,
    serviceEnvironmentKey: string,
    serviceModelKey: string,
    productTierKey: string,
    resourceKey: string,
    subscriptionId: string,
    payload: CreateResourceInstancePayload
  ) {
    const context = await this.createUserRequest();
    const response = await retryOnRateLimit(() =>
      context.post(
        `/${this.apiVersion}/resource-instance/${serviceProviderId}/${serviceKey}/${serviceAPIVersion}/${serviceEnvironmentKey}/${serviceModelKey}/${productTierKey}/${resourceKey}?subscriptionId=${subscriptionId}`,
        { data: payload }
      )
    );

    if (!response.ok()) {
      throw await requestError("Failed to create resource instance", response);
    }

    const instanceId = (await response.json()).id;
    const instanceResponse = await context.get(
      `/${this.apiVersion}/resource-instance/${serviceProviderId}/${serviceKey}/${serviceAPIVersion}/${serviceEnvironmentKey}/${serviceModelKey}/${productTierKey}/${resourceKey}/${instanceId}?subscriptionId=${subscriptionId}`
    );

    if (!instanceResponse.ok()) {
      throw await requestError("Failed to get instance data", instanceResponse);
    }

    const instance = await instanceResponse.json();

    return instance as ResourceInstance;
  }

  async listServiceOffering() {
    let response: ApiResponse;
    let isBackendFault: boolean;
    // A GET, so a backend fault is safe to retry: 3 attempts, 10 s apart
    for (let attempt = 1; ; attempt++) {
      const context = await this.createUserRequest();
      response = await context.get(
        `/${this.apiVersion}/service-offering?environmentType=${process.env.ENVIRONMENT_TYPE}`
      );
      isBackendFault = await isOfferingsListBackendFault(response);
      if (!isBackendFault || attempt === 3) break;

      console.warn(`Listing service offerings failed with ${response.status()}, retrying in 10s`);
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }

    if (!response.ok()) {
      throw await requestError("Failed to list service offerings", response, isBackendFault);
    }

    const services = (await response.json()).services;
    const serviceOfferings: ServiceOffering[] = [];
    const date = GlobalStateManager.getDate();

    // Include only Playwright Services
    services
      .filter(
        (service) =>
          service.serviceName.startsWith("SaaSBuilder") &&
          (service.serviceName.includes(date) ||
            new Date(service.createdAt).getTime() > Date.now() - 2 * 60 * 60 * 1000) // 2 hours
      )
      .forEach((service) => {
        service.offerings.forEach((offering) => {
          const offeringData = {
            ...service,
            ...offering,
            offerings: undefined,
          };

          serviceOfferings.push(offeringData);
        });
      });

    // @ts-ignore
    serviceOfferings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return serviceOfferings;
  }

  async listResourceInstances() {
    const context = await this.createUserRequest();
    const response = await context.get(`/${this.apiVersion}/resource-instance`);

    if (!response.ok()) {
      throw await requestError("Failed to list resource instances", response);
    }

    const instances = (await response.json()).resourceInstances;
    return instances as ResourceInstance[];
  }

  async describeResourceInstance(
    serviceProviderId: string,
    serviceKey: string,
    serviceAPIVersion: string,
    serviceEnvironmentKey: string,
    serviceModelKey: string,
    productTierKey: string,
    resourceKey: string,
    instanceId: string,
    subscriptionId: string
  ) {
    const context = await this.createUserRequest();
    const response = await context.get(
      `/${this.apiVersion}/resource-instance/${serviceProviderId}/${serviceKey}/${serviceAPIVersion}/${serviceEnvironmentKey}/${serviceModelKey}/${productTierKey}/${resourceKey}/${instanceId}`,
      {
        params: {
          subscriptionId,
        },
      }
    );

    if (!response.ok()) {
      throw await requestError("Failed to describe resource instance", response);
    }

    return response.json();
  }

  async deleteResourceInstance(
    serviceProviderId: string,
    serviceKey: string,
    serviceAPIVersion: string,
    serviceEnvironmentKey: string,
    serviceModelKey: string,
    productTierKey: string,
    resourceKey: string,
    instanceId: string,
    subscriptionId: string
  ) {
    const context = await this.createUserRequest();
    await context.delete(
      `/${this.apiVersion}/resource-instance/${serviceProviderId}/${serviceKey}/${serviceAPIVersion}/${serviceEnvironmentKey}/${serviceModelKey}/${productTierKey}/${resourceKey}/${instanceId}`,
      {
        params: {
          subscriptionId,
        },
      }
    );
  }

  async listSubscriptions(): Promise<Subscription[]> {
    const context = await this.createUserRequest();
    const response = await context.get(
      `/${this.apiVersion}/subscription?environmentType=${process.env.ENVIRONMENT_TYPE}`
    );

    if (!response.ok()) {
      throw await requestError("Failed to list subscriptions", response);
    }

    return (await response.json()).subscriptions || [];
  }

  async createSubscription(serviceId: string, productTierId: string): Promise<string> {
    const context = await this.createUserRequest();
    const response = await context.post(`/${this.apiVersion}/subscription`, {
      data: { serviceId, productTierId },
    });

    if (!response.ok()) {
      throw await requestError("Failed to create subscription", response);
    }

    // The API returns the bare id, either as a JSON string or wrapped in an object
    const body = await response.json();
    return typeof body === "string" ? body : Object.values(body).join("");
  }

  async describeSubscription(subscriptionId?: string): Promise<Subscription> {
    if (!subscriptionId) {
      throw new Error("Subscription ID is required");
    }

    const context = await this.createUserRequest();
    const response = await context.get(`/${this.apiVersion}/subscription/${subscriptionId}`);

    if (!response.ok()) {
      throw await requestError("Failed to describe subscription", response);
    }

    return response.json();
  }
}

sanitizeThrownErrors(UserAPIClient);
