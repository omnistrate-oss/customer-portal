import createFetchClient from "openapi-fetch";

import { baseDomain } from "src/api/client";
import { CONSOLE_EXPORTED_CREDENTIAL_PARAMS } from "src/constants/consoleCredentials";
import { getConsoleVisibility } from "src/server/api/consoleVisibility";
import { isAllowedRoute, normalizeEndpoint } from "src/server/utils/allowedRoutes";
import { getAuthToken } from "src/server/utils/authCookie";
import { filterConsolePayload, isHiddenRecord, isHiddenRequest } from "src/server/utils/consoleServiceFilter";
import { httpRequestMethods } from "src/server/utils/constants/httpsRequestMethods";
import { errorSummary } from "src/server/utils/errorSummary";
import { isConsoleLayout } from "src/server/utils/getConsoleLayout";
import { isInstanceEndpoint, sanitizeInstancePayload } from "src/server/utils/sanitizeInstanceResponse";
import { isSnapshotEndpoint, sanitizeSnapshotPayload } from "src/server/utils/sanitizeSnapshotResponse";
import { checkIsNonProtectedEndpoint } from "src/utils/authUtils";
import {
  isPasswordSameAsEmail,
  passwordMatchesEmailText,
  passwordRegex,
  passwordText as passwordRegexFailText,
} from "src/utils/passwordRegex";

// Create the API client
const apiClient = createFetchClient({
  baseUrl: baseDomain,
});

const defaultErrorMessage = "";

// Get app version from environment variable (set during Docker build) or fallback to "dev"
const appVersion = process.env.APP_VERSION || "dev";

export default async function handleAction(nextRequest, nextResponse) {
  if (nextRequest.method === "GET") {
    const endpointParam = nextRequest.query?.endpoint;
    const endpoint = Array.isArray(endpointParam) ? endpointParam[0] : endpointParam;

    if (!endpoint || typeof endpoint !== "string" || !endpoint.startsWith("/")) {
      return nextResponse.status(400).json({ message: "endpoint is required" });
    }

    // Dedicated GET proxy path for account-setup shell/tar installers used by
    // local terminal commands shown in the UI.
    const normalizedEndpoint = normalizeEndpoint(endpoint);
    if (!normalizedEndpoint.startsWith("/2022-09-01-00/account-setup/")) {
      return nextResponse.status(405).json({ message: "Method not allowed" });
    }

    try {
      const response = await fetch(baseDomain + endpoint, {
        method: "GET",
      });

      if (!response.ok) {
        const text = await response.text();
        return nextResponse.status(response.status).send({ message: text || defaultErrorMessage });
      }

      const contentType = response.headers.get("content-type") || "application/octet-stream";
      const contentDisposition = response.headers.get("content-disposition");

      nextResponse.setHeader("Content-Type", contentType);
      if (contentDisposition) {
        nextResponse.setHeader("Content-Disposition", contentDisposition);
      }

      const arrayBuffer = await response.arrayBuffer();
      return nextResponse.status(200).send(Buffer.from(arrayBuffer));
    } catch (error) {
      console.error("Action Route GET proxy error", errorSummary(error));
      return nextResponse.status(500).send({ message: defaultErrorMessage });
    }
  }

  if (nextRequest.method === "POST") {
    const { endpoint, method, data = {}, queryParams = {} } = nextRequest.body;

    if (endpoint && method && endpoint?.startsWith("/")) {
      // Reject requests to endpoints not in the allowlist
      if (!isAllowedRoute(method, endpoint)) {
        return nextResponse.status(403).send({ message: "Forbidden" });
      }

      try {
        // Password validation for change-password and update-password endpoints
        const normalizedEndpoint = normalizeEndpoint(endpoint);
        if (
          normalizedEndpoint === "/2022-09-01-00/change-password" ||
          normalizedEndpoint === "/2022-09-01-00/update-password"
        ) {
          const password = data.password;
          if (password && typeof password === "string") {
            if (!password.match(passwordRegex)) {
              return nextResponse.status(400).send({ message: passwordRegexFailText });
            }
            if (isPasswordSameAsEmail(password, data.email)) {
              return nextResponse.status(400).send({ message: passwordMatchesEmailText });
            }
          }
        }

        // Extract client IP from X-Forwarded-For header
        // xForwardedForHeader has multiple IPs in the format <client>, <proxy1>, <proxy2>
        // Get the first IP (client IP)
        const xForwardedForHeader = nextRequest.get("X-Forwarded-For") || "";
        const clientIP = xForwardedForHeader.split(",").shift().trim();
        const saasBuilderIP = process.env.POD_IP || "";

        // Build custom User-Agent: customer-portal/<version> (<original-user-agent>)
        const originalUserAgent = nextRequest.get("User-Agent") || "";
        const customUserAgent = `customer-portal/${appVersion} (${originalUserAgent})`;

        // Read auth token from httpOnly cookie (primary)
        // Authorization header fallback is restricted to non-production for Playwright tests
        const authToken = getAuthToken(nextRequest);
        const authorization = authToken
          ? `Bearer ${authToken}`
          : process.env.NODE_ENV !== "production"
            ? nextRequest.headers.authorization
            : undefined;

        // No auth token → return 401 so client-side refresh logic triggers
        // (without this, the backend returns 400 "token is missing" which
        // the client doesn't treat as an auth failure).
        // Skip for non-protected endpoints (e.g. /change-password, /reset-password,
        // /signin, /signup) which are used by unauthenticated users and so will
        // never have an auth cookie.
        if (!authorization && !checkIsNonProtectedEndpoint(endpoint)) {
          return nextResponse.status(401).json({ message: "Not authenticated" });
        }

        // The console layout shows only the NMC² services: requests that name another service
        // end here, and responses lose every record of another service (consoleServiceFilter.ts)
        const consoleVisibility =
          isConsoleLayout() && authorization ? await getConsoleVisibility(authorization) : undefined;
        if (consoleVisibility && isHiddenRequest(endpoint, queryParams, consoleVisibility)) {
          return nextResponse.status(404).send({ message: "Not found" });
        }

        // Prepare request options
        const requestOptions = {
          params: {
            query: queryParams,
          },
          headers: {
            ...(authorization ? { Authorization: authorization } : {}),
            "Client-IP": clientIP,
            "SaaSBuilder-IP": saasBuilderIP,
            "User-Agent": customUserAgent,
          },
        };

        let response;

        // Handle different HTTP methods
        if (method === httpRequestMethods.GET) {
          response = await apiClient.GET(endpoint, requestOptions);
        } else if (method === httpRequestMethods.POST) {
          response = await apiClient.POST(endpoint, {
            ...requestOptions,
            body: data,
          });
        } else if (method === httpRequestMethods.PATCH) {
          response = await apiClient.PATCH(endpoint, {
            ...requestOptions,
            body: data,
          });
        } else if (method === httpRequestMethods.PUT) {
          response = await apiClient.PUT(endpoint, {
            ...requestOptions,
            body: data,
          });
        } else if (method === httpRequestMethods.DELETE) {
          response = await apiClient.DELETE(endpoint, {
            ...requestOptions,
            body: data,
          });
        }

        if (response) {
          const { data: responseData, response: fetchResponse, error } = response;

          // Handle errors from OpenAPI Fetch
          if (error) {
            console.error("Action Route error", errorSummary(error));
            const errorCode = fetchResponse?.status || 500;
            const errorMessage = error.message || defaultErrorMessage;
            return nextResponse.status(errorCode).send({
              message: errorMessage,
            });
          }

          if (consoleVisibility && isHiddenRecord(responseData, consoleVisibility)) {
            return nextResponse.status(404).send({ message: "Not found" });
          }

          // Set response status
          const responseStatusCode = fetchResponse?.status || 200;
          nextResponse.status(responseStatusCode);

          // Handle binary content (octet-stream)
          const contentType = fetchResponse?.headers.get("content-type");
          if (contentType === "application/octet-stream") {
            return nextResponse.setHeader("content-type", contentType).send(responseData);
          }

          // Send response data. Snapshot and instance responses lose their credentials first:
          // their records carry database passwords and object storage keys.
          if (responseData) {
            const visibleData = consoleVisibility
              ? filterConsolePayload(responseData, consoleVisibility)
              : responseData;
            nextResponse.send(
              isSnapshotEndpoint(normalizedEndpoint)
                ? sanitizeSnapshotPayload(visibleData)
                : isInstanceEndpoint(normalizedEndpoint)
                  ? sanitizeInstancePayload(visibleData, {
                      // The console layout's Monitoring tab never needs the Grafana login
                      stripMetricsCredentials: isConsoleLayout(),
                      // The console shows the passwords that the NMC² plans export on purpose
                      keepResultParams: isConsoleLayout() ? CONSOLE_EXPORTED_CREDENTIAL_PARAMS : [],
                    })
                  : visibleData
            );
          } else {
            nextResponse.send();
          }
          return;
        }
      } catch (error) {
        console.error("Action Route error", errorSummary(error));
        const errorCode = error?.status || 500;
        const errorMessage = error?.message || defaultErrorMessage;
        return nextResponse.status(errorCode).send({
          message: errorMessage,
        });
      }
    }
  }

  // Respond with 500 by default
  return nextResponse.status(500).send({ message: defaultErrorMessage });
}

export const config = {
  api: {
    responseLimit: false,
  },
};
