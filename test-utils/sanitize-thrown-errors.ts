import { sanitizeDiagnostic } from "../scripts/har-security.mjs";

// A thrown message can quote what a request sent or received, such as a response body in a JSON parse error or a
// header value that fetch rejected, and the HTML report is a public artifact. Makes every method of the client class
// rethrow its errors with the message sanitized. The error object stays the same, so its class and name do too.
// ponytail: assumes every method is async (each wrapper returns a promise); wrap a sync one separately if added.
export const sanitizeThrownErrors = (client: { prototype: object }) => {
  const prototype = client.prototype as Record<string, unknown>;
  for (const name of Object.getOwnPropertyNames(prototype)) {
    const method = prototype[name];
    if (name === "constructor" || typeof method !== "function") continue;
    prototype[name] = async function (this: unknown, ...args: unknown[]) {
      try {
        return await method.apply(this, args);
      } catch (error) {
        if (!(error instanceof Error)) throw new Error(sanitizeDiagnostic(String(error)));
        const message = sanitizeDiagnostic(error.message);
        // The stack repeats the message
        if (error.stack) {
          error.stack = error.stack.includes(error.message)
            ? error.stack.replace(error.message, () => message)
            : sanitizeDiagnostic(error.stack);
        }
        error.message = message;
        throw error;
      }
    };
  }
};
