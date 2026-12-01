import assert from "assert/strict";
import {
  BackendUnavailableError,
  createApiFetcher,
  RequestInFlightError,
} from "../apiFetch";

const BASE_URL = "http://test-backend.local";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface TestCase {
  name: string;
  fn: () => Promise<void>;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => Promise<void>) {
  tests.push({ name, fn });
}

it("returns immediately on a fast 200 OK with cache no-store", async () => {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const apiFetch = createApiFetcher({
    getBaseUrl: () => BASE_URL,
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), init });
      return jsonResponse({ code: "OK0001" }, 201);
    },
  });

  const res = await apiFetch(
    "/rooms",
    { method: "POST", body: "{}" },
    { retryOnTransientError: true, actionKey: "create_room" }
  );

  assert.equal(res.status, 201);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${BASE_URL}/rooms`);
  assert.equal(calls[0].init?.cache, "no-store");
});

it("retries on network errors and 502/503/504 until the backend responds", async () => {
  let attempts = 0;
  const apiFetch = createApiFetcher({
    getBaseUrl: () => BASE_URL,
    defaultRetryDelayMs: 15,
    defaultRetryTimeoutMs: 500,
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError("Failed to fetch");
      if (attempts === 2) return new Response(null, { status: 502 });
      if (attempts === 3) return new Response(null, { status: 503 });
      if (attempts === 4) return new Response(null, { status: 504 });
      return jsonResponse({ code: "RETRY1" }, 201);
    },
  });

  const res = await apiFetch(
    "/rooms",
    { method: "POST", body: "{}" },
    { retryOnTransientError: true }
  );

  assert.equal(res.status, 201);
  assert.equal(attempts, 5);
});

it("guards against duplicate concurrent submits with actionKey", async () => {
  let attempts = 0;
  let resolveFirst!: (res: Response) => void;

  const apiFetch = createApiFetcher({
    getBaseUrl: () => BASE_URL,
    fetchImpl: async () => {
      attempts += 1;
      return new Promise<Response>((resolve) => {
        resolveFirst = resolve;
      });
    },
  });

  const first = apiFetch(
    "/rooms",
    { method: "POST", body: "{}" },
    { retryOnTransientError: true, actionKey: "create_room" }
  );

  await assert.rejects(
    () =>
      apiFetch(
        "/rooms",
        { method: "POST", body: "{}" },
        { retryOnTransientError: true, actionKey: "create_room" }
      ),
    (err: unknown) => err instanceof RequestInFlightError
  );

  resolveFirst(jsonResponse({ code: "DEDUP1" }, 201));
  const res = await first;
  assert.equal(res.status, 201);
  assert.equal(attempts, 1);
});

it("does not retry definite 4xx or 500 HTTP responses", async () => {
  for (const statusCode of [400, 401, 404, 422, 500]) {
    let attempts = 0;
    const apiFetch = createApiFetcher({
      getBaseUrl: () => BASE_URL,
      defaultRetryDelayMs: 10,
      defaultRetryTimeoutMs: 300,
      fetchImpl: async () => {
        attempts += 1;
        return jsonResponse(
          { error: { code: "real_err", message: `Error ${statusCode}` } },
          statusCode
        );
      },
    });

    const res = await apiFetch(
      "/rooms/MISSING",
      { method: "GET" },
      { retryOnTransientError: true }
    );
    assert.equal(res.status, statusCode);
    assert.equal(attempts, 1, `status ${statusCode} must not be retried`);
  }
});

it("throws BackendUnavailableError once total retry timeout budget expires", async () => {
  let attempts = 0;
  const apiFetch = createApiFetcher({
    getBaseUrl: () => BASE_URL,
    defaultRetryDelayMs: 20,
    defaultRetryTimeoutMs: 75,
    fetchImpl: async () => {
      attempts += 1;
      throw new TypeError("Failed to fetch");
    },
  });

  await assert.rejects(
    () =>
      apiFetch(
        "/rooms",
        { method: "POST", body: "{}" },
        { retryOnTransientError: true }
      ),
    (err: unknown) => err instanceof BackendUnavailableError
  );

  assert.ok(attempts >= 2, "must retry until timeout budget is exhausted");
});

it("aborts immediately without retrying when caller AbortSignal fires", async () => {
  let attempts = 0;
  const controller = new AbortController();

  const apiFetch = createApiFetcher({
    getBaseUrl: () => BASE_URL,
    defaultRetryDelayMs: 50,
    defaultRetryTimeoutMs: 1_000,
    fetchImpl: async (_input, init) => {
      attempts += 1;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true }
        );
      });
    },
  });

  const pending = apiFetch(
    "/rooms/ABC123",
    { method: "GET", signal: controller.signal },
    { retryOnTransientError: true }
  );

  setTimeout(() => controller.abort(), 20);

  await assert.rejects(
    () => pending,
    (err: unknown) =>
      err instanceof Error && err.name === "AbortError"
  );
  assert.equal(attempts, 1);
});

async function runAll() {
  let passed = 0;
  let failed = 0;

  for (const tc of tests) {
    try {
      await tc.fn();
      passed += 1;
      console.log(`PASS  ${tc.name}`);
    } catch (err) {
      failed += 1;
      console.error(`FAIL  ${tc.name}`);
      console.error(err);
    }
  }

  console.log(`\napiFetch tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

void runAll();
