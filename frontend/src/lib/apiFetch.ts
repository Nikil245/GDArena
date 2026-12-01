import { getApiBaseUrl } from "./config";

export type BackendHealthStatus = "unknown" | "waking" | "ready" | "error";

export type HealthCheckPhase = "idle" | "contacting" | "responded" | "ready";

export interface BackendStatusSnapshot {
  /** Single source of truth for backend readiness. */
  status: BackendHealthStatus;
  /** True when the initial "unknown" probe has been pending past slowRequestMs (~2.5s). */
  unknownSlow: boolean;
  /** True briefly (<= 500ms) right after waking -> ready so the overlay can show "Ready" before hiding. */
  justBecameReady: boolean;
  /** True while a background warm-up probe is taking longer than bannerDelayMs. */
  warmingInBackground: boolean;
  /** Current probe phase for user-facing status text. */
  checkPhase: HealthCheckPhase;
  /** Timestamp when waking/polling began (drives elapsed & countdown display). */
  wakingStartedAt: number | null;
  /** Timestamp when the backend was last confirmed ready. */
  lastReadyAt: number | null;
  /** Monotonic counter incremented every time the backend becomes ready. */
  readySignal: number;
  /** Count of active apiFetch / WS calls currently requesting the overlay while waiting on readiness. */
  activeOverlayRequests: number;
  /** Most recent health check error summary (for diagnostics). */
  lastError: string | null;
}

export interface ApiFetchOptions {
  /** Whether a waking/slow request should surface the overlay while waiting (default: true). */
  showOverlay?: boolean;
  /** Whether to wait for backend readiness (and retry once on 502/503/504 or network failure). Defaults to true for GET/HEAD, false otherwise. */
  retryOnWake?: boolean;
  /** Optional per-action key guarding against duplicate concurrent requests (e.g. POST /rooms). */
  actionKey?: string;
  /** Optional override for how long a pending request waits before entering waking state. */
  slowRequestMs?: number;
  /** When true, this background probe will never transition backend status to waking or open the overlay. */
  suppressWaking?: boolean;
}

export class RequestInFlightError extends Error {
  constructor(actionKey: string) {
    super(`Action "${actionKey}" is already in progress.`);
    this.name = "RequestInFlightError";
  }
}

export class BackendUnavailableError extends Error {
  constructor(
    message = "The server did not start. Please try again in a minute."
  ) {
    super(message);
    this.name = "BackendUnavailableError";
  }
}

export interface BackendMonitorConfig {
  fetchImpl?: typeof fetch;
  getBaseUrl?: () => string;
  now?: () => number;
  slowRequestMs?: number;
  bannerDelayMs?: number;
  pollIntervalMs?: number;
  healthTimeoutMs?: number;
  estimatedWakeMs?: number;
  maxWakeMs?: number;
  readyFadeMs?: number;
  refocusWarmupMs?: number;
  simulateColdStart?: boolean;
  debug?: boolean;
}

const WAKING_HTTP_STATUSES = new Set([502, 503, 504]);

const DEFAULT_CONFIG = {
  slowRequestMs: 2_500,
  bannerDelayMs: 600,
  pollIntervalMs: 2_500,
  healthTimeoutMs: 8_000,
  estimatedWakeMs: 50_000,
  maxWakeMs: 120_000,
  readyFadeMs: 450,
  refocusWarmupMs: 10 * 60 * 1000,
} as const;

export const SERVER_BACKEND_STATUS_SNAPSHOT: BackendStatusSnapshot =
  Object.freeze({
    status: "unknown",
    unknownSlow: false,
    justBecameReady: false,
    warmingInBackground: false,
    checkPhase: "idle",
    wakingStartedAt: null,
    lastReadyAt: null,
    readySignal: 0,
    activeOverlayRequests: 0,
    lastError: null,
  });

function isDevColdStartSimulationEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_SIMULATE_COLD_START === "1"
  );
}

function isEnvDebugStatusEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_DEBUG_STATUS?.trim().toLowerCase();
  return raw === "1" || raw === "true";
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    ("name" in err && (err as { name: unknown }).name === "AbortError")
  );
}

function describeError(err: unknown): string {
  if (err instanceof Error) {
    return `${err.name}: ${err.message}`;
  }
  return String(err);
}

function waitWithSignal(
  ms: number,
  signal?: AbortSignal | null
): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The operation was aborted.", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("The operation was aborted.", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface StartHealthCheckOptions {
  /** Force a fresh check even if currently ready or polling. */
  force?: boolean;
  /** Enter "waking" immediately instead of starting in "unknown". */
  immediateWaking?: boolean;
  /** Reset the waking timer (used on Retry or after an error). */
  resetTimer?: boolean;
}

export interface BackendMonitor {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => BackendStatusSnapshot;
  apiFetch: (
    pathOrUrl: string,
    init?: RequestInit,
    options?: ApiFetchOptions
  ) => Promise<Response>;
  startHealthCheck: (opts?: StartHealthCheckOptions) => void;
  stopHealthPolling: () => void;
  onTabFocus: () => void;
  retryWakeUp: () => void;
  waitUntilReady: () => Promise<void>;
  notifyWsWakeFailure: () => Promise<void>;
  dispose: () => void;
}

export function createBackendMonitor(
  config: BackendMonitorConfig = {}
): BackendMonitor {
  const fetchFn: typeof fetch =
    config.fetchImpl ?? ((input, init) => fetch(input, init));
  const getBaseUrl = config.getBaseUrl ?? getApiBaseUrl;
  const now = config.now ?? (() => Date.now());

  const slowRequestMs = config.slowRequestMs ?? DEFAULT_CONFIG.slowRequestMs;
  const bannerDelayMs = config.bannerDelayMs ?? DEFAULT_CONFIG.bannerDelayMs;
  const pollIntervalMs = config.pollIntervalMs ?? DEFAULT_CONFIG.pollIntervalMs;
  const healthTimeoutMs =
    config.healthTimeoutMs ?? DEFAULT_CONFIG.healthTimeoutMs;
  const maxWakeMs = config.maxWakeMs ?? DEFAULT_CONFIG.maxWakeMs;
  const readyFadeMs = Math.min(
    500,
    config.readyFadeMs ?? DEFAULT_CONFIG.readyFadeMs
  );
  const refocusWarmupMs =
    config.refocusWarmupMs ?? DEFAULT_CONFIG.refocusWarmupMs;
  const debugEnabled = config.debug ?? isEnvDebugStatusEnabled();

  const debugLog = (message: string, details?: Record<string, unknown>) => {
    if (!debugEnabled) return;
    if (details) {
      console.debug(`[GDArena:BackendStatus] ${message}`, details);
    } else {
      console.debug(`[GDArena:BackendStatus] ${message}`);
    }
  };

  const listeners = new Set<() => void>();
  const inFlightActions = new Set<string>();
  const readyWaiters: Array<{
    resolve: () => void;
    reject: (err: Error) => void;
  }> = [];

  let snapshot: BackendStatusSnapshot = { ...SERVER_BACKEND_STATUS_SNAPSHOT };

  // Single-loop generation counter: incremented on every stop/start/ready/error
  // so stale fetch completions or React StrictMode cleanup aborts can never mutate state.
  let activeRunId = 0;
  let loopRunning = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let slowUnknownTimer: ReturnType<typeof setTimeout> | null = null;
  let bannerTimer: ReturnType<typeof setTimeout> | null = null;
  let maxWakeTimer: ReturnType<typeof setTimeout> | null = null;
  let requestTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  let readyFadeTimer: ReturnType<typeof setTimeout> | null = null;
  let activeAbort: AbortController | null = null;

  // Development-only cold-start simulator state (stripped in production builds)
  const simEnabled =
    process.env.NODE_ENV !== "production" &&
    (config.simulateColdStart !== undefined
      ? config.simulateColdStart
      : isDevColdStartSimulationEnabled());
  let simStartMs: number | null = null;
  let simReadyAtMs: number | null = null;
  let simFirstApiDelayed = false;
  let simFinished = false;
  let simLogged = false;

  const emit = (patch: Partial<BackendStatusSnapshot>) => {
    const prevStatus = snapshot.status;
    let changed = false;
    for (const key of Object.keys(patch) as Array<keyof BackendStatusSnapshot>) {
      if (snapshot[key] !== patch[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    snapshot = Object.freeze({ ...snapshot, ...patch });
    if (patch.status !== undefined && patch.status !== prevStatus) {
      debugLog("Status transition", {
        from: prevStatus,
        to: snapshot.status,
        checkPhase: snapshot.checkPhase,
        unknownSlow: snapshot.unknownSlow,
        lastError: snapshot.lastError,
      });
    }
    listeners.forEach((listener) => listener());
  };

  const resolveUrl = (pathOrUrl: string): string => {
    if (/^https?:\/\//i.test(pathOrUrl)) {
      return pathOrUrl;
    }
    const normalized = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
    return `${getBaseUrl()}${normalized}`;
  };

  const clearReadyFadeTimer = () => {
    if (readyFadeTimer !== null) {
      clearTimeout(readyFadeTimer);
      readyFadeTimer = null;
    }
  };

  const stopHealthPolling = () => {
    activeRunId += 1;
    loopRunning = false;
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (slowUnknownTimer !== null) {
      clearTimeout(slowUnknownTimer);
      slowUnknownTimer = null;
    }
    if (bannerTimer !== null) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
    if (maxWakeTimer !== null) {
      clearTimeout(maxWakeTimer);
      maxWakeTimer = null;
    }
    if (requestTimeoutTimer !== null) {
      clearTimeout(requestTimeoutTimer);
      requestTimeoutTimer = null;
    }
    if (activeAbort !== null) {
      const toAbort = activeAbort;
      activeAbort = null;
      toAbort.abort();
    }
  };

  const settleWaitersSuccess = () => {
    const waiters = readyWaiters.splice(0, readyWaiters.length);
    waiters.forEach((w) => w.resolve());
  };

  const settleWaitersFailure = (err: Error) => {
    const waiters = readyWaiters.splice(0, readyWaiters.length);
    waiters.forEach((w) => w.reject(err));
  };

  const runSimulatedOrRealFetch = async (
    url: string,
    init: RequestInit | undefined,
    isHealthCheck: boolean
  ): Promise<Response> => {
    if (process.env.NODE_ENV === "production" || !simEnabled || simFinished) {
      return fetchFn(url, init);
    }

    const current = now();
    if (simStartMs === null || simReadyAtMs === null) {
      simStartMs = current;
      simReadyAtMs = current + 20_000;
      if (!simLogged) {
        simLogged = true;
        console.info(
          "[GDArena Dev] Simulating Render cold start (20s) via NEXT_PUBLIC_SIMULATE_COLD_START=1"
        );
      }
    }

    if (current >= simReadyAtMs) {
      simFinished = true;
      return fetchFn(url, init);
    }

    if (isHealthCheck) {
      const elapsed = current - simStartMs;
      const remaining = simReadyAtMs - current;
      if (elapsed < 4_000) {
        await waitWithSignal(Math.min(1_200, remaining), init?.signal);
        if (now() < simReadyAtMs) {
          throw new TypeError("Failed to fetch (Simulated Cold Start)");
        }
        simFinished = true;
        return fetchFn(url, init);
      }
      await waitWithSignal(Math.min(500, remaining), init?.signal);
      if (now() >= simReadyAtMs) {
        simFinished = true;
        return fetchFn(url, init);
      }
      return new Response(null, {
        status: 503,
        statusText: "Service Unavailable (Simulated Cold Start)",
      });
    }

    if (!simFirstApiDelayed) {
      simFirstApiDelayed = true;
      const elapsed = current - simStartMs;
      if (elapsed < 6_000) {
        await waitWithSignal(
          Math.min(3_000, simReadyAtMs - current),
          init?.signal
        );
        if (now() < simReadyAtMs) {
          return new Response(null, {
            status: 503,
            statusText: "Service Unavailable (Simulated Cold Start)",
          });
        }
      } else {
        await waitWithSignal(simReadyAtMs - current, init?.signal);
      }
      simFinished = true;
    }

    return fetchFn(url, init);
  };

  const markReady = () => {
    const wasShowingWakeState =
      snapshot.status === "waking" ||
      snapshot.status === "error" ||
      snapshot.unknownSlow;

    stopHealthPolling();
    clearReadyFadeTimer();

    const nextSignal = snapshot.readySignal + 1;

    if (wasShowingWakeState) {
      emit({
        status: "ready",
        unknownSlow: false,
        justBecameReady: true,
        warmingInBackground: false,
        checkPhase: "ready",
        lastReadyAt: now(),
        readySignal: nextSignal,
        lastError: null,
      });
      settleWaitersSuccess();

      readyFadeTimer = setTimeout(() => {
        readyFadeTimer = null;
        emit({
          justBecameReady: false,
          checkPhase: "idle",
          wakingStartedAt: null,
        });
      }, readyFadeMs);
    } else {
      emit({
        status: "ready",
        unknownSlow: false,
        justBecameReady: false,
        warmingInBackground: false,
        checkPhase: "idle",
        wakingStartedAt: null,
        lastReadyAt: now(),
        readySignal: nextSignal,
        lastError: null,
      });
      settleWaitersSuccess();
    }
  };

  const markError = (reason?: string) => {
    stopHealthPolling();
    clearReadyFadeTimer();
    emit({
      status: "error",
      unknownSlow: false,
      justBecameReady: false,
      warmingInBackground: false,
      lastError: reason ?? snapshot.lastError ?? "Timed out waiting for server.",
    });
    settleWaitersFailure(new BackendUnavailableError());
  };

  const runHealthAttempt = async (myRunId: number): Promise<void> => {
    if (myRunId !== activeRunId || !loopRunning) return;

    if (
      snapshot.wakingStartedAt !== null &&
      now() - snapshot.wakingStartedAt >= maxWakeMs
    ) {
      markError("Exceeded maximum wake wait time.");
      return;
    }

    const healthUrl = resolveUrl("/health");
    const attemptStart = now();
    const controller = new AbortController();
    activeAbort = controller;

    let timedOut = false;
    requestTimeoutTimer = setTimeout(() => {
      timedOut = true;
      requestTimeoutTimer = null;
      controller.abort();
    }, healthTimeoutMs);

    debugLog("Polling /health", { url: healthUrl, status: snapshot.status });

    try {
      // Plain GET with no custom headers (avoids CORS preflight) and cache: "no-store".
      const res = await runSimulatedOrRealFetch(
        healthUrl,
        { method: "GET", cache: "no-store", signal: controller.signal },
        true
      );

      if (requestTimeoutTimer !== null) {
        clearTimeout(requestTimeoutTimer);
        requestTimeoutTimer = null;
      }
      if (activeAbort === controller) {
        activeAbort = null;
      }

      // Ignore stale responses from a cancelled/superseded run
      if (myRunId !== activeRunId || !loopRunning) return;

      if (res.ok) {
        debugLog("Health check succeeded", {
          url: healthUrl,
          httpStatus: res.status,
          elapsedMs: now() - attemptStart,
        });
        markReady();
        return;
      }

      const errMsg = `HTTP ${res.status}`;
      debugLog("Health check non-2xx", {
        url: healthUrl,
        httpStatus: res.status,
        elapsedMs: now() - attemptStart,
      });

      emit({
        status: "waking",
        unknownSlow: false,
        warmingInBackground: true,
        checkPhase: "responded",
        wakingStartedAt: snapshot.wakingStartedAt ?? now(),
        lastError: errMsg,
      });
    } catch (err) {
      if (requestTimeoutTimer !== null) {
        clearTimeout(requestTimeoutTimer);
        requestTimeoutTimer = null;
      }
      if (activeAbort === controller) {
        activeAbort = null;
      }

      // If this run was stopped (e.g. StrictMode unmount or markReady), do NOT touch state.
      if (myRunId !== activeRunId || !loopRunning) return;

      const errMsg = timedOut
        ? `Request timed out after ${healthTimeoutMs}ms`
        : describeError(err);

      debugLog("Health check error", {
        url: healthUrl,
        error: errMsg,
        elapsedMs: now() - attemptStart,
      });

      emit({
        status: "waking",
        unknownSlow: false,
        warmingInBackground: true,
        checkPhase:
          snapshot.checkPhase === "responded" ? "responded" : "contacting",
        wakingStartedAt: snapshot.wakingStartedAt ?? now(),
        lastError: errMsg,
      });
    }

    if (myRunId !== activeRunId || !loopRunning) return;

    if (
      snapshot.wakingStartedAt !== null &&
      now() - snapshot.wakingStartedAt >= maxWakeMs
    ) {
      markError("Exceeded maximum wake wait time.");
      return;
    }

    pollTimer = setTimeout(() => {
      pollTimer = null;
      void runHealthAttempt(myRunId);
    }, pollIntervalMs);
  };

  const startHealthCheck = (opts: StartHealthCheckOptions = {}) => {
    const force = Boolean(opts.force);
    const immediateWaking = Boolean(opts.immediateWaking);
    const resetTimer = Boolean(opts.resetTimer);

    if (
      !force &&
      !immediateWaking &&
      snapshot.status === "ready" &&
      snapshot.lastReadyAt !== null &&
      now() - snapshot.lastReadyAt < refocusWarmupMs
    ) {
      return;
    }

    if (loopRunning && !force) {
      // Loop already active: only promote unknown -> waking if explicitly requested
      if (immediateWaking && snapshot.status !== "waking") {
        emit({
          status: "waking",
          unknownSlow: false,
          warmingInBackground: true,
          checkPhase:
            snapshot.checkPhase === "responded" ? "responded" : "contacting",
          wakingStartedAt: snapshot.wakingStartedAt ?? now(),
        });
      }
      return;
    }

    stopHealthPolling();
    clearReadyFadeTimer();

    const myRunId = activeRunId;
    loopRunning = true;

    const startedAt =
      resetTimer || snapshot.wakingStartedAt === null
        ? now()
        : snapshot.wakingStartedAt;
    const elapsed = now() - startedAt;
    const msToError = Math.max(0, maxWakeMs - elapsed);

    if (msToError === 0) {
      markError("Exceeded maximum wake wait time.");
      return;
    }

    const nextStatus: BackendHealthStatus = immediateWaking
      ? "waking"
      : snapshot.status === "waking" && !resetTimer
      ? "waking"
      : "unknown";

    emit({
      status: nextStatus,
      unknownSlow: false,
      justBecameReady: false,
      warmingInBackground: nextStatus === "waking",
      checkPhase:
        !resetTimer && snapshot.checkPhase === "responded"
          ? "responded"
          : "contacting",
      wakingStartedAt: startedAt,
      lastError: resetTimer ? null : snapshot.lastError,
    });

    debugLog("Started health check loop", {
      url: resolveUrl("/health"),
      initialStatus: nextStatus,
      force,
      immediateWaking,
    });

    if (nextStatus === "unknown") {
      bannerTimer = setTimeout(() => {
        bannerTimer = null;
        if (myRunId === activeRunId && snapshot.status !== "ready") {
          emit({ warmingInBackground: true });
        }
      }, bannerDelayMs);

      slowUnknownTimer = setTimeout(() => {
        slowUnknownTimer = null;
        if (myRunId === activeRunId && snapshot.status === "unknown") {
          emit({
            status: "waking",
            unknownSlow: true,
            warmingInBackground: true,
          });
        }
      }, slowRequestMs);
    }

    maxWakeTimer = setTimeout(() => {
      maxWakeTimer = null;
      if (
        myRunId === activeRunId &&
        (snapshot.status === "unknown" || snapshot.status === "waking")
      ) {
        markError("Exceeded maximum wake wait time.");
      }
    }, msToError);

    void runHealthAttempt(myRunId);
  };

  const waitUntilReady = (): Promise<void> => {
    if (snapshot.status === "ready") {
      return Promise.resolve();
    }
    if (snapshot.status === "error" && !loopRunning) {
      return Promise.reject(new BackendUnavailableError());
    }
    return new Promise<void>((resolve, reject) => {
      readyWaiters.push({ resolve, reject });
    });
  };

  const onTabFocus = () => {
    if (snapshot.status === "error") {
      // Do not silently erase an explicit error state on window focus; user can click Retry.
      return;
    }
    if (
      snapshot.status === "unknown" ||
      snapshot.lastReadyAt === null ||
      now() - snapshot.lastReadyAt > refocusWarmupMs
    ) {
      startHealthCheck();
    }
  };

  const retryWakeUp = () => {
    startHealthCheck({ force: true, immediateWaking: true, resetTimer: true });
  };

  const withOverlayRequest = async <T>(
    enabled: boolean,
    fn: () => Promise<T>
  ): Promise<T> => {
    if (!enabled) return fn();
    emit({ activeOverlayRequests: snapshot.activeOverlayRequests + 1 });
    try {
      return await fn();
    } finally {
      emit({
        activeOverlayRequests: Math.max(0, snapshot.activeOverlayRequests - 1),
      });
    }
  };

  const notifyWsWakeFailure = (): Promise<void> => {
    return withOverlayRequest(true, () => {
      startHealthCheck({
        immediateWaking: true,
        resetTimer: snapshot.status === "error",
      });
      return waitUntilReady();
    });
  };

  const apiFetch = async (
    pathOrUrl: string,
    init?: RequestInit,
    options: ApiFetchOptions = {}
  ): Promise<Response> => {
    const suppressWaking = Boolean(options.suppressWaking);
    const showOverlay = suppressWaking ? false : (options.showOverlay ?? true);
    const method = (init?.method ?? "GET").toUpperCase();
    const retryOnWake = suppressWaking
      ? false
      : (options.retryOnWake ?? (method === "GET" || method === "HEAD"));
    const actionKey = options.actionKey;

    if (actionKey) {
      if (inFlightActions.has(actionKey)) {
        throw new RequestInFlightError(actionKey);
      }
      inFlightActions.add(actionKey);
    }

    const url = resolveUrl(pathOrUrl);
    const isHealthEndpoint = /\/health(?:\?|$)/.test(url);
    const requestInit: RequestInit = {
      ...init,
      cache: init?.cache ?? "no-store",
    };
    const reqSlowMs = options.slowRequestMs ?? slowRequestMs;

    try {
      // If backend is not yet confirmed ready and this request participates in wake handling,
      // wait for the single health check loop to confirm readiness before sending.
      const shouldWaitBeforeSend =
        retryOnWake &&
        !suppressWaking &&
        !isHealthEndpoint &&
        snapshot.status !== "ready" &&
        (snapshot.status === "waking" ||
          snapshot.status === "error" ||
          loopRunning);

      if (shouldWaitBeforeSend) {
        await withOverlayRequest(showOverlay, async () => {
          startHealthCheck({
            immediateWaking: snapshot.status !== "unknown",
            resetTimer: snapshot.status === "error",
          });
          await waitUntilReady();
        });
      }

      const attemptOnce = async (isRetry: boolean): Promise<Response> => {
        let slowTimerId: ReturnType<typeof setTimeout> | null = null;
        let overlayHeldForSlow = false;

        if (!isRetry && !suppressWaking) {
          slowTimerId = setTimeout(() => {
            slowTimerId = null;
            if (showOverlay && !overlayHeldForSlow) {
              overlayHeldForSlow = true;
              emit({
                activeOverlayRequests: snapshot.activeOverlayRequests + 1,
              });
            }
            startHealthCheck({ immediateWaking: true });
          }, reqSlowMs);
        }

        let response: Response | null = null;
        let fetchError: unknown = null;

        try {
          response = await runSimulatedOrRealFetch(
            url,
            requestInit,
            isHealthEndpoint
          );
        } catch (err) {
          fetchError = err;
        } finally {
          if (slowTimerId !== null) {
            clearTimeout(slowTimerId);
            slowTimerId = null;
          }
          if (overlayHeldForSlow) {
            overlayHeldForSlow = false;
            emit({
              activeOverlayRequests: Math.max(
                0,
                snapshot.activeOverlayRequests - 1
              ),
            });
          }
        }

        // Caller explicitly aborted the request -> propagate directly
        if (
          fetchError !== null &&
          isAbortError(fetchError) &&
          init?.signal?.aborted
        ) {
          throw fetchError;
        }

        const isWakingStatus =
          response !== null && WAKING_HTTP_STATUSES.has(response.status);

        // Running server responded (2xx, 400, 401, 404, 409, 422, 500, etc.)
        if (response !== null && !isWakingStatus) {
          markReady();
          return response;
        }

        // Network failure or 502/503/504 -> start/continue waking poll loop
        if (!suppressWaking) {
          startHealthCheck({
            immediateWaking: true,
            resetTimer: snapshot.status === "error",
          });
          if (
            isHealthEndpoint &&
            response !== null &&
            snapshot.checkPhase === "contacting"
          ) {
            emit({ checkPhase: "responded" });
          }
        }

        if (retryOnWake && !isRetry) {
          await withOverlayRequest(showOverlay, () => waitUntilReady());
          return attemptOnce(true);
        }

        if (response !== null) {
          return response;
        }
        throw fetchError;
      };

      return await attemptOnce(false);
    } finally {
      if (actionKey) {
        inFlightActions.delete(actionKey);
      }
    }
  };

  const dispose = () => {
    stopHealthPolling();
    clearReadyFadeTimer();
    settleWaitersFailure(new BackendUnavailableError("Monitor disposed."));
    listeners.clear();
    inFlightActions.clear();
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    apiFetch,
    startHealthCheck,
    stopHealthPolling,
    onTabFocus,
    retryWakeUp,
    waitUntilReady,
    notifyWsWakeFailure,
    dispose,
  };
}

const defaultMonitor = createBackendMonitor();

export const subscribeBackendStatus = defaultMonitor.subscribe;
export const getBackendStatusSnapshot = defaultMonitor.getSnapshot;
export const apiFetch = defaultMonitor.apiFetch;
export const startHealthCheck = defaultMonitor.startHealthCheck;
export const stopHealthPolling = defaultMonitor.stopHealthPolling;
export const notifyTabFocus = defaultMonitor.onTabFocus;
export const retryWakeUp = defaultMonitor.retryWakeUp;
export const waitUntilReady = defaultMonitor.waitUntilReady;
export const notifyWsWakeFailure = defaultMonitor.notifyWsWakeFailure;
