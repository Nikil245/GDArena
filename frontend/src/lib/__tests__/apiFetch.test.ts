import assert from "assert/strict";
import {
  BackendUnavailableError,
  createBackendMonitor,
  RequestInFlightError,
  type BackendHealthStatus,
} from "../apiFetch";

const BASE_URL = "http://test-backend.local";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

it("marks backend ready on fast 200 /health with plain GET, cache no-store, no custom headers, and no waking flash", async () => {
  const seenStatuses: BackendHealthStatus[] = [];
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 60,
    pollIntervalMs: 30,
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), init });
      return jsonResponse(
        {
          status: "ok",
          llm_provider: "groq",
          llm_model: "openai/gpt-oss-120b",
        },
        200
      );
    },
  });

  const unsub = monitor.subscribe(() => {
    seenStatuses.push(monitor.getSnapshot().status);
  });

  try {
    monitor.startHealthCheck();
    await monitor.waitUntilReady();

    assert.equal(monitor.getSnapshot().status, "ready");
    assert.equal(monitor.getSnapshot().justBecameReady, false);
    assert.equal(monitor.getSnapshot().unknownSlow, false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `${BASE_URL}/health`);
    assert.equal(calls[0].init?.method, "GET");
    assert.equal(calls[0].init?.cache, "no-store");
    assert.equal(calls[0].init?.headers, undefined, "must not send custom headers on /health");
    assert.equal(seenStatuses.includes("waking"), false);
  } finally {
    unsub();
    monitor.dispose();
  }
});

it("does not spawn duplicate /health requests when the initial check is slow past slowRequestMs, and dismisses cleanly on 200", async () => {
  let healthCalls = 0;
  let resolveFirstHealth!: (res: Response) => void;

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 30,
    pollIntervalMs: 40,
    healthTimeoutMs: 500,
    maxWakeMs: 1_500,
    readyFadeMs: 25,
    fetchImpl: async (input) => {
      const url = String(input);
      assert.equal(url, `${BASE_URL}/health`);
      healthCalls += 1;
      return new Promise<Response>((resolve) => {
        resolveFirstHealth = resolve;
      });
    },
  });

  try {
    monitor.startHealthCheck();
    // Repeated startHealthCheck calls (e.g. route change / focus) must NOT start a second poll
    monitor.startHealthCheck();

    await delay(55);
    assert.equal(monitor.getSnapshot().status, "waking");
    assert.equal(monitor.getSnapshot().unknownSlow, true);
    assert.equal(healthCalls, 1, "must keep a single in-flight /health check without spawning duplicates");

    // First /health finally succeeds
    resolveFirstHealth(jsonResponse({ status: "ok" }, 200));
    await delay(10);

    assert.equal(monitor.getSnapshot().status, "ready");
    assert.equal(monitor.getSnapshot().justBecameReady, true);
    assert.equal(monitor.getSnapshot().checkPhase, "ready");

    // Brief "Ready" state clears within readyFadeMs (<= 500ms)
    await delay(40);
    assert.equal(monitor.getSnapshot().status, "ready");
    assert.equal(monitor.getSnapshot().justBecameReady, false);
    assert.equal(healthCalls, 1, "polling must stay stopped after ready");
  } finally {
    monitor.dispose();
  }
});

it("handles React StrictMode double-mount (start -> stop -> start) without false waking or duplicate polls", async () => {
  let healthCalls = 0;
  let abortedCount = 0;

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 80,
    pollIntervalMs: 30,
    fetchImpl: async (_input, init) => {
      healthCalls += 1;
      const callNum = healthCalls;
      return new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => {
          resolve(jsonResponse({ status: "ok" }, 200));
        }, 25);
        init?.signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            abortedCount += 1;
            reject(new DOMException(`Aborted call #${callNum}`, "AbortError"));
          },
          { once: true }
        );
      });
    },
  });

  const seenStatuses: BackendHealthStatus[] = [];
  const unsub = monitor.subscribe(() => {
    seenStatuses.push(monitor.getSnapshot().status);
  });

  try {
    // Simulated React StrictMode: mount #1 -> unmount cleanup -> mount #2
    monitor.startHealthCheck();
    monitor.stopHealthPolling();
    monitor.startHealthCheck();

    await monitor.waitUntilReady();
    await delay(20);

    assert.equal(monitor.getSnapshot().status, "ready");
    assert.equal(abortedCount, 1, "first mount fetch must be cleanly aborted on cleanup");
    assert.equal(healthCalls, 2);
    assert.equal(
      seenStatuses.includes("waking"),
      false,
      "cleanup abort from StrictMode unmount must never flip status to waking"
    );
  } finally {
    unsub();
    monitor.dispose();
  }
});

it("recovers automatically when blocked /health is unblocked and stops polling immediately", async () => {
  let blocked = true;
  let healthCalls = 0;

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 40,
    pollIntervalMs: 25,
    maxWakeMs: 1_500,
    readyFadeMs: 20,
    fetchImpl: async () => {
      healthCalls += 1;
      if (blocked) {
        throw new TypeError("Failed to fetch");
      }
      return jsonResponse({ status: "ok" }, 200);
    },
  });

  try {
    monitor.startHealthCheck();
    await delay(60);

    assert.equal(monitor.getSnapshot().status, "waking");
    assert.ok(healthCalls >= 2);

    // Unblock API domain -> next poll succeeds and dismisses overlay
    blocked = false;
    await monitor.waitUntilReady();
    assert.equal(monitor.getSnapshot().status, "ready");

    const callsAtReady = healthCalls;
    await delay(80);
    assert.equal(healthCalls, callsAtReady, "must stop polling once ready");
    assert.equal(monitor.getSnapshot().justBecameReady, false);
  } finally {
    monitor.dispose();
  }
});

it("awaits readiness on POST /rooms when status is waking and executes once with concurrent action guard", async () => {
  let roomCalls = 0;
  let healthCalls = 0;

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 40,
    pollIntervalMs: 20,
    maxWakeMs: 1_500,
    readyFadeMs: 15,
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        healthCalls += 1;
        if (healthCalls < 3) {
          return new Response(null, { status: 503 });
        }
        return jsonResponse({ status: "ok" }, 200);
      }
      roomCalls += 1;
      return jsonResponse({ code: "WAIT01" }, 201);
    },
  });

  try {
    monitor.startHealthCheck();
    await delay(10);
    assert.equal(monitor.getSnapshot().status, "waking");

    const first = monitor.apiFetch(
      "/rooms",
      { method: "POST", body: JSON.stringify({ max_participants: 6 }) },
      { showOverlay: true, retryOnWake: true, actionKey: "create_room" }
    );

    // Concurrent duplicate submit must be guarded
    await assert.rejects(
      () =>
        monitor.apiFetch(
          "/rooms",
          { method: "POST", body: "{}" },
          { showOverlay: true, retryOnWake: true, actionKey: "create_room" }
        ),
      (err: unknown) => err instanceof RequestInFlightError
    );

    const res = await first;
    assert.equal(res.status, 201);
    assert.equal(roomCalls, 1, "must wait for ready and send POST once");
    assert.equal(monitor.getSnapshot().status, "ready");
    assert.equal(monitor.getSnapshot().activeOverlayRequests, 0);
  } finally {
    monitor.dispose();
  }
});

it("detects waking on slow pending POST when already ready, polls /health without duplicating original, and marks ready when original resolves", async () => {
  let roomCalls = 0;
  let healthCalls = 0;
  let resolveRoom!: (res: Response) => void;

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 30,
    pollIntervalMs: 25,
    maxWakeMs: 1_500,
    readyFadeMs: 20,
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        healthCalls += 1;
        if (healthCalls === 1) {
          return jsonResponse({ status: "ok" }, 200);
        }
        return new Response(null, { status: 503 });
      }
      roomCalls += 1;
      return new Promise<Response>((resolve) => {
        resolveRoom = resolve;
      });
    },
  });

  try {
    // Initially ready
    monitor.startHealthCheck();
    await monitor.waitUntilReady();
    assert.equal(monitor.getSnapshot().status, "ready");

    // Backend later sleeps while POST /rooms is held open by proxy
    const pending = monitor.apiFetch(
      "/rooms",
      { method: "POST", body: "{}" },
      { showOverlay: true, retryOnWake: true, actionKey: "create_room" }
    );

    await delay(65);
    assert.equal(monitor.getSnapshot().status, "waking");
    assert.equal(monitor.getSnapshot().activeOverlayRequests, 1);
    assert.equal(roomCalls, 1, "must not duplicate a still-pending request");
    assert.ok(healthCalls >= 2, "must poll /health while waiting");

    resolveRoom(jsonResponse({ code: "ABC123" }, 201));
    const res = await pending;
    assert.equal(res.status, 201);
    assert.equal(roomCalls, 1);
    assert.equal(monitor.getSnapshot().status, "ready");
    assert.equal(monitor.getSnapshot().activeOverlayRequests, 0);

    await delay(35);
    assert.equal(monitor.getSnapshot().justBecameReady, false);
  } finally {
    monitor.dispose();
  }
});

it("does not treat real 4xx or 500 responses as waking and does not retry them", async () => {
  const statuses = [400, 401, 404, 422, 500];

  for (const statusCode of statuses) {
    let apiCalls = 0;
    let healthCalls = 0;

    const monitor = createBackendMonitor({
      getBaseUrl: () => BASE_URL,
      simulateColdStart: false,
      slowRequestMs: 40,
      pollIntervalMs: 20,
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith("/health")) {
          healthCalls += 1;
          return jsonResponse({ status: "ok" }, 200);
        }
        apiCalls += 1;
        return jsonResponse(
          { error: { code: "real_err", message: `Error ${statusCode}` } },
          statusCode
        );
      },
    });

    try {
      const res = await monitor.apiFetch(
        "/rooms/MISSING",
        { method: "GET" },
        { showOverlay: true, retryOnWake: true }
      );
      assert.equal(res.status, statusCode);
      assert.equal(apiCalls, 1, `status ${statusCode} must not be retried`);
      assert.equal(healthCalls, 0, `status ${statusCode} must not poll /health`);
      assert.equal(monitor.getSnapshot().status, "ready");
    } finally {
      monitor.dispose();
    }
  }
});

it("transitions waking -> error after maxWakeMs, stops polling, and recovers cleanly on retryWakeUp", async () => {
  let shouldFail = true;
  let healthCalls = 0;
  const transitions: BackendHealthStatus[] = [];

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 15,
    pollIntervalMs: 25,
    healthTimeoutMs: 50,
    maxWakeMs: 100,
    readyFadeMs: 15,
    fetchImpl: async () => {
      healthCalls += 1;
      if (shouldFail) {
        return new Response(null, { status: 503 });
      }
      return jsonResponse({ status: "ok" }, 200);
    },
  });

  const unsub = monitor.subscribe(() => {
    const s = monitor.getSnapshot().status;
    if (transitions[transitions.length - 1] !== s) {
      transitions.push(s);
    }
  });

  try {
    monitor.startHealthCheck();
    await assert.rejects(
      () => monitor.waitUntilReady(),
      (err: unknown) => err instanceof BackendUnavailableError
    );

    assert.equal(monitor.getSnapshot().status, "error");
    assert.deepEqual(transitions, ["unknown", "waking", "error"]);

    const callsAtError = healthCalls;
    await delay(70);
    assert.equal(healthCalls, callsAtError, "polling must stop in error state");

    // Backend comes up and user clicks Retry
    shouldFail = false;
    monitor.retryWakeUp();
    await monitor.waitUntilReady();
    assert.equal(monitor.getSnapshot().status, "ready");
    assert.deepEqual(transitions, ["unknown", "waking", "error", "waking", "ready"]);
  } finally {
    unsub();
    monitor.dispose();
  }
});

it("aborts individual hung /health requests at healthTimeoutMs and retries until ready", async () => {
  let healthCalls = 0;

  const monitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    slowRequestMs: 30,
    healthTimeoutMs: 45,
    pollIntervalMs: 20,
    maxWakeMs: 1_500,
    readyFadeMs: 15,
    fetchImpl: async (_input, init) => {
      healthCalls += 1;
      if (healthCalls === 1) {
        // Hang first attempt until per-request AbortController fires
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Timed out", "AbortError")),
            { once: true }
          );
        });
      }
      return jsonResponse({ status: "ok" }, 200);
    },
  });

  try {
    monitor.startHealthCheck();
    await monitor.waitUntilReady();

    assert.equal(monitor.getSnapshot().status, "ready");
    assert.equal(healthCalls, 2, "first hung attempt aborted at timeout, second succeeded");
  } finally {
    monitor.dispose();
  }
});

it("emits console.debug logs only when debug is enabled", async () => {
  const originalDebug = console.debug;
  const logged: unknown[][] = [];
  console.debug = (...args: unknown[]) => {
    logged.push(args);
  };

  const silentMonitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    debug: false,
    fetchImpl: async () => jsonResponse({ status: "ok" }, 200),
  });

  const noisyMonitor = createBackendMonitor({
    getBaseUrl: () => BASE_URL,
    simulateColdStart: false,
    debug: true,
    fetchImpl: async () => jsonResponse({ status: "ok" }, 200),
  });

  try {
    silentMonitor.startHealthCheck();
    await silentMonitor.waitUntilReady();
    assert.equal(logged.length, 0, "debug off must not log");

    noisyMonitor.startHealthCheck();
    await noisyMonitor.waitUntilReady();
    assert.ok(logged.length >= 2, "debug on must log health URL and status transitions");
  } finally {
    console.debug = originalDebug;
    silentMonitor.dispose();
    noisyMonitor.dispose();
  }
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
