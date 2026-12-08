"use client";

import Link from "next/link";
import { Clock, LogOut, Menu } from "lucide-react";

export interface TopBarMobileProps {
  timerDisplay: string;
  turnLimitDisplay: string | null;
  isLowTime: boolean;
  isLowTurn: boolean;
  isLandscape: boolean;
  connectionDotClass: string;
  connectionLabel: string;
  drawerOpen: boolean;
  queueCount: number;
  onOpenDrawer: () => void;
}

/**
 * Slim single-row (~44px) semi-transparent top bar for mobile (< 768px & mobile landscape).
 * Outer wrapper uses pointer-events-none so touches pass straight through to the 3D scene.
 */
export function TopBarMobile({
  timerDisplay,
  turnLimitDisplay,
  isLowTime,
  isLowTurn,
  isLandscape,
  connectionDotClass,
  connectionLabel,
  drawerOpen,
  queueCount,
  onOpenDrawer,
}: TopBarMobileProps) {
  return (
    <header className="hud-safe-top hud-safe-x pointer-events-none absolute inset-x-0 top-0 z-30">
      <div className="flex h-11 items-center justify-between gap-2">
        {/* Left: Menu / hamburger button (40x40 minimum tap target) */}
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-expanded={drawerOpen}
          aria-controls="mobile-room-drawer"
          aria-label="Open room menu"
          title="Room menu, topic, queue, transcript & settings"
          className="hud-pill hud-pill-interactive hud-focus pointer-events-auto relative inline-flex h-10 w-10 shrink-0 items-center justify-center text-[var(--hud-text)]"
        >
          <Menu className="h-5 w-5" strokeWidth={1.9} />
          {queueCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400"
            />
          )}
        </button>

        {/* Center: Compact timer chip + connection status dot */}
        <div className="hud-pill pointer-events-auto inline-flex h-10 min-w-0 items-center gap-2.5 px-3">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${
              isLowTime
                ? "text-[var(--hud-danger-warning)]"
                : "text-[var(--hud-text)]"
            }`}
            title="Time left"
          >
            <Clock
              className="h-3.5 w-3.5 shrink-0 text-[var(--hud-text-muted)]"
              strokeWidth={1.9}
            />
            <span>{timerDisplay}</span>
          </span>

          {/* Show turn timer only when active and not cramped in landscape */}
          {turnLimitDisplay && !isLandscape && (
            <>
              <span
                aria-hidden="true"
                className="h-3.5 w-px bg-[var(--hud-border)]"
              />
              <span
                className={`text-xs font-semibold tabular-nums ${
                  isLowTurn
                    ? "text-[var(--hud-danger-warning)]"
                    : "text-[var(--hud-text-muted)]"
                }`}
                title="Current turn limit"
              >
                {turnLimitDisplay}
              </span>
            </>
          )}

          <span
            aria-hidden="true"
            className="h-3.5 w-px bg-[var(--hud-border)]"
          />

          <span
            role="status"
            aria-label={`Connection: ${connectionLabel}`}
            title={`Connection: ${connectionLabel}`}
            className="inline-flex items-center"
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${connectionDotClass}`}
            />
          </span>
        </div>

        {/* Right: Leave button (>= 40x40 tap target) */}
        <Link
          href="/create"
          title="Leave room"
          aria-label="Leave room"
          className="hud-pill-danger hud-focus pointer-events-auto inline-flex h-10 min-w-[40px] shrink-0 items-center justify-center gap-1.5 px-2.5 text-xs font-semibold"
        >
          <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.9} />
          {!isLandscape && <span>Leave</span>}
        </Link>
      </div>
    </header>
  );
}

