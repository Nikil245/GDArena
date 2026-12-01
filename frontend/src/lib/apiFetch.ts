import { getApiBaseUrl } from "./config";

export interface ApiFetchOptions {
  /** Retry on network errors or 502/503/504 up to timeoutMs total (default: false). */
  retryOnTransientError?: boolean;
  /** Total time budget in ms across attempts (default: 90_000 when retrying, 15_000 otherwise). */
  timeoutMs?: number;
  /** Delay between retry attempts in ms (default: 2_500). */
  retryDelayMs?: number;
  /** Optional key guarding against duplicate concurrent submits (e.g. "create_room"). */
  actionKey?: string;
}

export class RequestInFlightError extends Error {
  constructor(actionKey: string) {
    super(`Action "${actionKey}" is already in progress.`);
    this.name = "RequestInFlightError";
  }
}

export class BackendUnavailableError extends Error {
  constructor(
    message = "The server took too long to respond. Please try again."
  ) {
    super(message);
    this.name = "BackendUnavailableError";
  }
}

export interface ApiFetcherConfig {
  fetchImpl?: typeof fetch;
  getBaseUrl?: () => string;
  now?: () => number;
  defaultRetryTimeoutMs?: number;
  defaultSingleTimeoutMs?: number;
  defaultRetryDelayMs?: number;
}

const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

const DEFAULT_RETRY_TIMEOUT_MS = 90_000;
const DEFAULT_SINGLE_TIMEOUT_MS = 15_000;
const DEFAULT_RETRY_DELAY_MS = 2_500;

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    ("name" in err && (err as { name: unknown }).name === "AbortError")
  );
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

export function createApiFetcher(config: ApiFetcherConfig = {}) {
  const fetchFn: typeof fetch =
    config.fetchImpl ?? ((input, init) => fetch(input, init));
  const getBaseUrl = config.getBaseUrl ?? getApiBaseUrl;
  const now = config.now ?? (() => Date.now());
  const defaultRetryTimeoutMs =
    config.defaultRetryTimeoutMs ?? DEFAULT_RETRY_TIMEOUT_MS;
  const defaultSingleTimeoutMs =
    config.defaultSingleTimeoutMs ?? DEFAULT_SINGLE_TIMEOUT_MS;
  const defaultRetryDelayMs =
    config.defaultRetryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  const inFlightActions = new Set<string>();

  const resolveUrl = (pathOrUrl: string): string => {
    if (/^https?:\/\//i.test(pathOrUrl)) {
      return pathOrUrl;
    }
    const normalized = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
    return `${getBaseUrl()}${normalized}`;
  };

  return async function apiFetch(
    pathOrUrl: string,
    init?: RequestInit,
    options: ApiFetchOptions = {}
  ): Promise<Response> {
    const retryOnTransientError = Boolean(options.retryOnTransientError);
    const totalTimeoutMs =
      options.timeoutMs ??
      (retryOnTransientError ? defaultRetryTimeoutMs : defaultSingleTimeoutMs);
    const retryDelayMs = options.retryDelayMs ?? defaultRetryDelayMs;
    const actionKey = options.actionKey;

    if (actionKey) {
      if (inFlightActions.has(actionKey)) {
        throw new RequestInFlightError(actionKey);
      }
      inFlightActions.add(actionKey);
    }

    const url = resolveUrl(pathOrUrl);
    const callerSignal = init?.signal ?? null;
    const deadline = now() + totalTimeoutMs;

    try {
      while (true) {
        if (callerSignal?.aborted) {
          throw new DOMException("The operation was aborted.", "AbortError");
        }

        const remainingMs = deadline - now();
        if (remainingMs <= 0) {
          throw new BackendUnavailableError();
        }

        const controller = new AbortController();
        const onCallerAbort = () => controller.abort();
        callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

        let timedOut = false;
        const attemptTimer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, remainingMs);

        let response: Response | null = null;
        let fetchError: unknown = null;

        try {
          response = await fetchFn(url, {
            ...init,
            cache: init?.cache ?? "no-store",
            signal: controller.signal,
          });
        } catch (err) {
          fetchError = err;
        } finally {
          clearTimeout(attemptTimer);
          callerSignal?.removeEventListener("abort", onCallerAbort);
        }

        // Propagate caller-initiated aborts immediately without retrying
        if (
          fetchError !== null &&
          isAbortError(fetchError) &&
          callerSignal?.aborted
        ) {
          throw fetchError;
        }

        const isTransientStatus =
          response !== null && TRANSIENT_HTTP_STATUSES.has(response.status);

        // Any non-transient HTTP response (2xx, 4xx, 500, etc.) returns immediately
        if (response !== null && !isTransientStatus) {
          return response;
        }

        // If retries are disabled, return/throw immediately
        if (!retryOnTransientError) {
          if (timedOut) {
            throw new BackendUnavailableError();
          }
          if (response !== null) {
            return response;
          }
          throw fetchError;
        }

        // Budget exhausted after timeout or transient failure
        const remainingAfterAttempt = deadline - now();
        if (timedOut || remainingAfterAttempt <= 0) {
          throw new BackendUnavailableError();
        }

        // Wait briefly before retrying, respecting remaining budget and caller aborts
        const sleepMs = Math.min(retryDelayMs, remainingAfterAttempt);
        await waitWithSignal(sleepMs, callerSignal);
      }
    } finally {
      if (actionKey) {
        inFlightActions.delete(actionKey);
      }
    }
  };
}

export const apiFetch = createApiFetcher();
