import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before, beforeEach } from "node:test";

const backendCalls = [];
const backend = http.createServer((request, response) => {
  backendCalls.push(request.url.split("?")[0].split("/").pop());
  response.setHeader("Content-Type", "application/json");
  response.end("{}");
});

const routes = {};

before(async () => {
  await new Promise((resolve) => backend.listen(0, "127.0.0.1", resolve));
  process.env.NEXT_PUBLIC_BACKEND_BASE_DOMAIN = `http://127.0.0.1:${backend.address().port}`;
  delete process.env.GOOGLE_RECAPTCHA_SITE_KEY;
  delete process.env.GOOGLE_RECAPTCHA_SECRET_KEY;
  ({ default: routes.signin } = await import("../pages/api/signin.js"));
  ({ default: routes.signup } = await import("../pages/api/signup.js"));
});

beforeEach(() => {
  backendCalls.length = 0;
});

after(() => backend.close());

const setEnv = (name, value) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

const post = async (route, { environmentType, disablePasswordLogin }) => {
  setEnv("ENVIRONMENT_TYPE", environmentType);
  setEnv("DISABLE_PASSWORD_LOGIN", disablePasswordLogin);
  const result = {};
  const response = {
    status(code) {
      result.status = code;
      return response;
    },
    send(body) {
      result.message = body?.message;
      return response;
    },
  };
  const body = { email: "customer@example.com", password: "Example-Passw0rd" };
  await routes[route]({ method: "POST", body, get: () => "" }, response);
  // "signin" is the portal's own provider login, not the customer's
  return { ...result, reachedBackend: backendCalls.some((path) => path.startsWith("customer-user-")) };
};

for (const environmentType of ["PROD", undefined]) {
  for (const disablePasswordLogin of ["true", "TRUE"]) {
    test(`rejects a password sign-in with ENVIRONMENT_TYPE=${environmentType} and DISABLE_PASSWORD_LOGIN=${disablePasswordLogin}`, async () => {
      assert.deepEqual(await post("signin", { environmentType, disablePasswordLogin }), {
        status: 403,
        message: "Password login is not available. Please use another login method or contact support",
        reachedBackend: false,
      });
    });
  }
}

test("still accepts a password sign-in outside PROD, as the sign-in page does", async () => {
  const result = await post("signin", { environmentType: "DEV", disablePasswordLogin: "true" });
  assert.deepEqual(result, { status: 200, message: undefined, reachedBackend: true });
});

for (const environmentType of ["PROD", "DEV"]) {
  test(`rejects a password sign-up in ${environmentType}, as the sign-up page hides it everywhere`, async () => {
    assert.deepEqual(await post("signup", { environmentType, disablePasswordLogin: "true" }), {
      status: 403,
      message: "Password signup is not available. Please use another signup method or contact support",
      reachedBackend: false,
    });
  });
}

for (const route of ["signin", "signup"]) {
  for (const disablePasswordLogin of [undefined, "false", ""]) {
    test(`${route} works with DISABLE_PASSWORD_LOGIN=${disablePasswordLogin}`, async () => {
      const result = await post(route, { environmentType: "PROD", disablePasswordLogin });
      assert.deepEqual(result, { status: 200, message: undefined, reachedBackend: true });
    });
  }
}
