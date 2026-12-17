// The API clients send their requests with Node's fetch, not Playwright's request context: Playwright records each
// call of a request context in the test report, which CI uploads as a public artifact, and these requests carry
// tokens. This keeps what the clients used of Playwright's: a base URL, default headers, JSON bodies, query
// parameters, a per-request timeout and a response whose body can be read more than once.

type RequestOptions = { params?: Record<string, string>; data?: unknown };

// fetch rejects with "The operation was aborted due to timeout" on the timeout, and with a TypeError whose cause says
// why on a lost connection. Both become "fetch failed: ...", which the nightly summary counts as a network failure. A
// lost connection names its cause, every address tried, and the server's origin, so one to localhost reads as the
// portal server going down; a timeout names neither, as a slow sign-in is the backend's.
const networkError = (error: unknown, method: string, url: URL, timeout: number) => {
  if (error instanceof Error && error.name === "TimeoutError") {
    return new Error(`fetch failed: timed out after ${timeout} ms`);
  }
  if (!(error instanceof TypeError) || !(error.cause instanceof Error)) return error;
  const causes = error.cause instanceof AggregateError ? error.cause.errors : [error.cause];
  const reason = causes.map((cause) => (cause instanceof Error ? cause.message : String(cause))).join(", ");
  return new Error(`fetch failed: ${reason} (${method} ${url.origin})`);
};

const send = async (method: string, url: URL, headers: Record<string, string>, timeout: number, data: unknown) => {
  try {
    const response = await fetch(url, {
      method,
      headers: data === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(timeout),
    });
    // The timeout covers the body too, as in Playwright
    const body = await response.text();
    return {
      url: () => response.url,
      status: () => response.status,
      ok: () => response.ok,
      headers: () => response.headers,
      text: async () => body,
      json: async () => JSON.parse(body),
    };
  } catch (error) {
    throw networkError(error, method, url, timeout);
  }
};

export type ApiResponse = Awaited<ReturnType<typeof send>>;

export const apiContext = ({
  baseURL,
  headers = {},
  timeout,
}: {
  baseURL?: string;
  headers?: Record<string, string>;
  timeout: number;
}) => {
  const request =
    (method: string) =>
    async (path: string, { params, data }: RequestOptions = {}) => {
      const url = new URL(path, baseURL);
      for (const [name, value] of Object.entries(params ?? {})) url.searchParams.append(name, value);
      return send(method, url, headers, timeout, data);
    };
  return { get: request("GET"), post: request("POST"), put: request("PUT"), delete: request("DELETE") };
};
