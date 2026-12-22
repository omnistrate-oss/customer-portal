import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before, beforeEach } from "node:test";

const backendCalls = [];
const backend = http.createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    const path = request.url.split("?")[0];
    backendCalls.push(path.split("/").pop());
    response.setHeader("Content-Type", "application/json");

    if (path.endsWith("/customer-user-signin")) {
      const { email } = JSON.parse(body);
      if (email === "customer@example.com") return response.end(JSON.stringify({ jwtToken: "token" }));
      if (email === "locked@example.com") {
        response.statusCode = 403;
        return response.end(JSON.stringify({ message: "user account is locked" }));
      }
      response.statusCode = 400;
      const message =
        email === "pending@example.com"
          ? "user has not been activated. Please check your email for activation link."
          : "wrong user email or password";
      return response.end(JSON.stringify({ message }));
    }
    if (path.endsWith("/org-users")) {
      return response.end(JSON.stringify({ orgUsers: [{ email: "team@example.com" }] }));
    }
    response.end("{}");
  });
});

let handler;

before(async () => {
  await new Promise((resolve) => backend.listen(0, "127.0.0.1", resolve));
  process.env.NEXT_PUBLIC_BACKEND_BASE_DOMAIN = `http://127.0.0.1:${backend.address().port}`;
  process.env.ENVIRONMENT_TYPE = "PROD";
  delete process.env.GOOGLE_RECAPTCHA_SITE_KEY;
  delete process.env.GOOGLE_RECAPTCHA_SECRET_KEY;
  ({ default: handler } = await import("../pages/api/signin.js"));
});

beforeEach(() => {
  backendCalls.length = 0;
});

after(() => backend.close());

const signIn = async (email) => {
  const result = {};
  const response = {
    getHeader: () => undefined,
    setHeader: () => response,
    status(code) {
      result.status = code;
      return response;
    },
    send(body) {
      result.body = body;
      return response;
    },
  };
  await handler({ method: "POST", body: { email, password: "example" }, get: () => "" }, response);
  return result;
};

test("signs in a customer", async () => {
  assert.equal((await signIn("customer@example.com")).status, 200);
});

test("answers every rejected sign-in the same way, without looking the email up", async () => {
  const unknown = await signIn("unknown@example.com");
  assert.deepEqual(unknown, {
    status: 400,
    body: { message: "Failed to sign in. Either the credentials are incorrect or the user does not exist" },
  });
  for (const email of ["team@example.com", "pending@example.com"]) {
    // Decision CP-6: a different answer would show which emails exist or belong to the provider's team.
    assert.deepEqual(await signIn(email), unknown);
  }
  // Decision CP-6: a second request for some emails would also show in the time that the answer takes.
  assert.deepEqual(
    backendCalls.filter((path) => path !== "signin"), // "signin" is the portal's own provider login.
    ["customer-user-signin", "customer-user-signin", "customer-user-signin"]
  );
});

test("doesn't pass on the message of the backend", async () => {
  // Decision CP-6: the text of the backend can show that the email exists.
  assert.deepEqual((await signIn("locked@example.com")).body, {
    message: "Failed to sign in. Either the credentials are incorrect or the user does not exist",
  });
});
