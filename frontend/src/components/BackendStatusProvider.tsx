"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { Server } from "lucide-react";
import {
  getBackendStatusSnapshot,
  notifyTabFocus,
  retryWakeUp,
  SERVER_BACKEND_STATUS_SNAPSHOT,
  startHealthCheck,
  stopHealthPolling,
  subscribeBackendStatus,
  type BackendStatusSnapshot,
} from "@/lib/apiFetch";
import { ServerWakingOverlay } from "./ServerWakingOverlay";

function isBackendRequiredRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/create" ||
    pathname.startsWith("/create/") ||
    pathname === "/join" ||
    pathname.startsWith("/join/") ||
    pathname.startsWith("/room/")
  );
}

export interface BackendStatusContextValue extends BackendStatusSnapshot {
  /** Derived from the single backend status + active route/requests; never stored as a separate flag. */
  overlayVisible: boolean;
  retryWakeUp: () => void;
}

const BackendStatusContext = createContext<BackendStatusContextValue | null>(
  null
);

export function BackendStatusProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const routeNeedsBackend = isBackendRequiredRoute(pathname);
  const prevRouteNeedsBackendRef = useRef(routeNeedsBackend);
  const wasShowingOverlayRef = useRef(false);

  const snapshot = useSyncExternalStore(
    subscribeBackendStatus,
    getBackendStatusSnapshot,
    () => SERVER_BACKEND_STATUS_SNAPSHOT
  );

  // Single mount-level health check + tab focus/visibility re-check.
  // Cleans up timers and aborts on unmount so React StrictMode double-mount is safe.
  useEffect(() => {
    startHealthCheck();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        notifyTabFocus();
      }
    };

    const handleFocus = () => {
      notifyTabFocus();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
      stopHealthPolling();
    };
  }, []);

  // When navigating from "/" into a backend-required route (/create, /join, /room/*):
  // if a stale error occurred while idle on "/", kick off a fresh health check.
  useEffect(() => {
    const enteredBackendRoute =
      routeNeedsBackend && !prevRouteNeedsBackendRef.current;
    prevRouteNeedsBackendRef.current = routeNeedsBackend;

    if (enteredBackendRoute) {
      const current = getBackendStatusSnapshot();
      if (current.status === "error") {
        retryWakeUp();
      } else if (current.status === "unknown") {
        startHealthCheck();
      }
    }
  }, [routeNeedsBackend]);

  // Derived overlay visibility: visible only on backend-required routes (or active API wake calls)
  // when status is "waking", "error", "unknown" past ~2.5s, or during the brief (<=500ms) "Ready" state
  // right after the overlay was actually visible.
  const needsOverlay =
    routeNeedsBackend || snapshot.activeOverlayRequests > 0;
  const baseWakingVisible =
    needsOverlay &&
    (snapshot.status === "waking" ||
      snapshot.status === "error" ||
      (snapshot.status === "unknown" && snapshot.unknownSlow));
  const showBriefReady =
    needsOverlay &&
    snapshot.status === "ready" &&
    snapshot.justBecameReady &&
    wasShowingOverlayRef.current;
  const overlayVisible = baseWakingVisible || showBriefReady;

  useEffect(() => {
    wasShowingOverlayRef.current = overlayVisible;
  }, [overlayVisible]);

  const value = useMemo<BackendStatusContextValue>(
    () => ({
      ...snapshot,
      overlayVisible,
      retryWakeUp,
    }),
    [snapshot, overlayVisible]
  );

  return (
    <BackendStatusContext.Provider value={value}>
      {children}
      <ServerWakingOverlay
        snapshot={snapshot}
        visible={overlayVisible}
        onRetry={retryWakeUp}
      />
    </BackendStatusContext.Provider>
  );
}

export function useBackendStatus(): BackendStatusContextValue {
  const ctx = useContext(BackendStatusContext);
  if (!ctx) {
    return {
      ...SERVER_BACKEND_STATUS_SNAPSHOT,
      overlayVisible: false,
      retryWakeUp,
    };
  }
  return ctx;
}

export function WarmupBanner() {
  const { warmingInBackground, overlayVisible, status } = useBackendStatus();

  if (
    !warmingInBackground ||
    overlayVisible ||
    status === "ready" ||
    status === "error"
  ) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="ui-card-subtle mb-4 flex items-center gap-2 px-3.5 py-2 text-caption font-medium text-ink-secondary"
    >
      <Server className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.75} />
      <span>Starting the server in the background...</span>
    </div>
  );
}
