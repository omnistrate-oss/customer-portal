import _ from "lodash";

const { customerUserSignIn } = require("src/server/api/customer-user");
const { getEnvironmentType } = require("src/server/utils/getEnvironmentType");
import CaptchaVerificationError from "src/server/errors/CaptchaVerificationError";
import { setAuthCookie, setIndicatorCookie, setRefreshCookie } from "src/server/utils/authCookie";
import { checkReCaptchaSetup } from "src/server/utils/checkReCaptchaSetup";
import { errorSummary } from "src/server/utils/errorSummary";
import { verifyRecaptchaToken } from "src/server/utils/verifyRecaptchaToken";

export default async function handleSignIn(nextRequest, nextResponse) {
  if (nextRequest.method === "POST") {
    let environmentType;
    try {
      const requestBody = nextRequest.body || {};
      const isReCaptchaSetup = checkReCaptchaSetup();
      if (isReCaptchaSetup) {
        const { reCaptchaToken } = requestBody;
        const isVerified = await verifyRecaptchaToken(reCaptchaToken);
        if (!isVerified) throw new CaptchaVerificationError();
      }

      environmentType = getEnvironmentType();
      const payload = {
        email: requestBody.email,
        password: requestBody.password,
        environmentType,
      };
      //xForwardedForHeader has multiple IPs in the format <client>, <proxy1>, <proxy2>
      //get the first IP (client IP)
      const xForwardedForHeader = nextRequest.get("X-Forwarded-For") || "";
      const clientIP = xForwardedForHeader.split(",").shift().trim();
      const saasBuilderIP = process.env.POD_IP || "";

      const response = await customerUserSignIn(payload, {
        "Client-IP": clientIP,
        "SaaSBuilder-IP": saasBuilderIP,
      });
      const delayInMilliseconds = _.random(0, 150);

      //Wait for a random duration b/w 0ms and 150ms to mask the difference b/w response times of api when a user is present vs not present
      await new Promise((resolve) => {
        setTimeout(() => {
          resolve();
        }, delayInMilliseconds);
      });

      const responseData = response?.data || {};
      const { jwtToken, refreshToken, ...rest } = responseData;

      // Set httpOnly cookies — the client never sees the raw tokens.
      // Setting the indicator cookie here (not client-side) keeps its Max-Age
      // aligned with REFRESH_MAX_AGE, so client pages don't have to hardcode
      // an expiry that drifts from the backend's refresh lifetime.
      if (jwtToken) {
        setAuthCookie(nextResponse, jwtToken);
        setIndicatorCookie(nextResponse);
      }
      if (refreshToken) {
        setRefreshCookie(nextResponse, refreshToken);
      }

      nextResponse.status(200).send({ ...rest });
    } catch (error) {
      console.error("Error in sign in", errorSummary(error));
      // Decision CP-6: one message for every failed sign-in, so that nobody can use this form to find out
      // which emails exist or belong to the provider's team.
      const defaultErrorMessage =
        error.response?.status >= 500
          ? "Something went wrong. Please retry"
          : "Failed to sign in. Either the credentials are incorrect or the user does not exist";

      // Decision CP-6: a random wait makes it harder to tell from the response time which emails exist.
      const delayInMilliseconds = _.random(0, 150);
      await new Promise((resolve) => {
        setTimeout(() => {
          resolve();
        }, delayInMilliseconds);
      });

      // Decision CP-6: every case below sends the same message, without a hint and without the backend's own text.
      if (error.name === "ProviderAuthError" || error?.response?.status === undefined) {
        nextResponse.status(400).send({
          message: defaultErrorMessage,
        });
      } else if (error.response?.data?.message === "wrong user email or password") {
        nextResponse.status(400).send({
          message: defaultErrorMessage,
        });
      } else if (
        error.response?.data?.message?.toLowerCase() ===
        "user has not been activated. please check your email for activation link."
      ) {
        nextResponse.status(400).send({
          message: defaultErrorMessage,
        });
      } else {
        nextResponse.status(error.response?.status || 400).send({
          message: defaultErrorMessage,
        });
      }
    }
  } else {
    nextResponse.status(404).json({
      message: "Endpoint not found",
    });
  }
}
