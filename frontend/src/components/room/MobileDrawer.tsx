"use client";

import { useEffect, useRef, useState, type TouchEvent } from "react";
import {
  BarChart3,
  Box,
  Check,
  Clock,
  Copy,
  Crosshair,
  Hand,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  MessageSquareText,
  Minimize2,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Square,
  Timer,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { LeaderboardPanel } from "@/components/LeaderboardPanel";
import { ModeratorPanel } from "@/components/ModeratorPanel";
import { TranscriptPanel } from "@/components/TranscriptPanel";
import type { RoomSocketActions, RoomSocketState } from "@/hooks/useRoomSocket";
import { formatCategory, formatSeconds } from "@/lib/format";
import { unlockAudio } from "@/lib/speech";
import type { GraphicsQuality, TableViewMode } from "@/lib/storage";
import type { Participant, RoomSnapshot } from "@/lib/types";

export type MobileDrawerTab =
  | "controls"
  | "transcript"
  | "leaderboard"
  | "moderator";

export interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  state: RoomSocketState;
  snapshot: RoomSnapshot;
  actions: RoomSocketActions;
  you: Participant | null;
  roleLabel: string | null;
  canModerate: boolean;
  isDisconnected: boolean;
  isLobby: boolean;
  isRunning: boolean;
  showTurnLimit: boolean;
  turnLimitDisplay: string;
  isLowTurn: boolean;
  isLowTime: boolean;
  showing3D: boolean;
  canRender3D: boolean;
  hasActiveSpeaker: boolean;
  graphicsQuality: GraphicsQuality;
  aiMuted: boolean;
  fullscreenSupported: boolean;
  isFullscreen: boolean;
  textMode: boolean;
  copiedCode: boolean;
  copiedLink: boolean;
  confirmEnd: boolean;
  onCopyCode: () => void;
  onCopyJoinLink: () => void;
  onSelectTableView: (mode: TableViewMode) => void;
  onResetCamera: () => void;
  onFocusSpeaker: () => void;
  onSelectQuality: (quality: GraphicsQuality) => void;
  onToggleAiMute: () => void;
  onToggleFullscreen: () => void;
  onToggleTextMode: () => void;
  onExitToDashboard: () => void;
  onRequestConfirmEnd: () => void;
  onCancelConfirmEnd: () => void;
  onConfirmEndGd: () => void;
}

const QUALITY_OPTIONS: ReadonlyArray<{
  value: GraphicsQuality;
  label: string;
}> = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Med" },
  { value: "high", label: "High" },
];

const SWIPE_CLOSE_THRESHOLD_PX = 64;

/**
 * Slide-in mobile drawer (from the left, 220ms smooth transition) holding
 * topic, room info, queue, camera/view controls, Low/Med/High quality,
 * AI Voice, fullscreen, and tabbed Transcript / Leaderboard / Moderator panels.
 * Closes on backdrop tap, X button, Escape key, or left horizontal swipe.
 */
export function MobileDrawer({
  open,
  onClose,
  roomCode,
  state,
  snapshot,
  actions,
  you,
  roleLabel,
  canModerate,
  isDisconnected,
  isLobby,
  isRunning,
  showTurnLimit,
  turnLimitDisplay,
  isLowTurn,
  isLowTime,
  showing3D,
  canRender3D,
  hasActiveSpeaker,
  graphicsQuality,
  aiMuted,
  fullscreenSupported,
  isFullscreen,
  textMode,
  copiedCode,
  copiedLink,
  confirmEnd,
  onCopyCode,
  onCopyJoinLink,
  onSelectTableView,
  onResetCamera,
  onFocusSpeaker,
  onSelectQuality,
  onToggleAiMute,
  onToggleFullscreen,
  onToggleTextMode,
  onExitToDashboard,
  onRequestConfirmEnd,
  onCancelConfirmEnd,
  onConfirmEndGd,
}: MobileDrawerProps) {
  const [activeTab, setActiveTab] = useState<MobileDrawerTab>("controls");
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; tracking: boolean }>({
    x: 0,
    y: 0,
    tracking: false,
  });

  // Focus close button & support Escape when drawer opens
  useEffect(() => {
    if (!open) {
      setDragOffsetX(0);
      return;
    }

    const rafId = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, onClose]);

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, tracking: true };
  };

  const handleTouchMove = (e: TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    if (!start.tracking || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    // Only capture clearly horizontal left swipes so vertical scrolling stays smooth
    if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      setDragOffsetX(Math.max(-320, dx));
    } else if (Math.abs(dy) > 16 && dragOffsetX === 0) {
      start.tracking = false;
    }
  };

  const handleTouchEnd = () => {
    touchStartRef.current.tracking = false;
    if (dragOffsetX <= -SWIPE_CLOSE_THRESHOLD_PX) {
      setDragOffsetX(0);
      onClose();
    } else {
      setDragOffsetX(0);
    }
  };

  const playersCount = snapshot.participants.filter(
    (p) => p.role === "player"
  ).length;
  const hostParticipant = snapshot.participants.find(
    (p) => p.can_moderate || p.role === "moderator"
  );

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-40 flex justify-start transition-opacity duration-200 motion-reduce:transition-none ${
        open
          ? "pointer-events-auto opacity-100"
          : "pointer-events-none opacity-0"
      }`}
    >
      {/* Translucent backdrop (closes drawer on tap) */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/50"
      />

      {/* Left slide-in drawer panel */}
      <aside
        id="mobile-room-drawer"
        role="dialog"
        aria-modal={open}
        aria-label="Room controls and panels"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
          paddingLeft: "env(safe-area-inset-left, 0px)",
          transform: open
            ? dragOffsetX < 0
              ? `translateX(${dragOffsetX}px)`
              : "translateX(0)"
            : "translateX(-100%)",
        }}
        className={`hud-drawer hud-drawer-left relative z-10 flex h-full w-[min(88vw,360px)] flex-col ${
          dragOffsetX < 0
            ? ""
            : "transition-transform duration-[220ms] ease-out motion-reduce:transition-none"
        }`}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--hud-border)] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <BrandMark onDark className="h-6 w-6 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--hud-text)]">
                GDArena
              </p>
              <p className="truncate text-[11px] text-[var(--hud-text-muted)]">
                Room {roomCode} · {playersCount}/{snapshot.room.max_participants}{" "}
                seats
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close room menu"
            title="Close (Esc)"
            className="hud-btn-secondary hud-focus inline-flex h-10 w-10 shrink-0 items-center justify-center"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Drawer Tabs: Controls | Transcript | Leaderboard | Moderator */}
        <div
          role="tablist"
          aria-label="Room drawer sections"
          className="flex shrink-0 items-center gap-1 border-b border-[var(--hud-border)] px-2.5 py-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "controls"}
            onClick={() => setActiveTab("controls")}
            className={`hud-focus inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-[8px] px-2 text-xs font-medium ${
              activeTab === "controls"
                ? "hud-chip-active font-semibold"
                : "text-[var(--hud-text-muted)] hover:bg-white/10 hover:text-[var(--hud-text)]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>Room</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "transcript"}
            onClick={() => setActiveTab("transcript")}
            className={`hud-focus inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-[8px] px-2 text-xs font-medium ${
              activeTab === "transcript"
                ? "hud-chip-active font-semibold"
                : "text-[var(--hud-text-muted)] hover:bg-white/10 hover:text-[var(--hud-text)]"
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Chat</span>
            {snapshot.transcript.length > 0 && (
              <span className="rounded-[5px] bg-white/15 px-1.5 py-0 text-[10px] font-semibold tabular-nums text-[var(--hud-text)]">
                {snapshot.transcript.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "leaderboard"}
            onClick={() => setActiveTab("leaderboard")}
            className={`hud-focus inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-[8px] px-2 text-xs font-medium ${
              activeTab === "leaderboard"
                ? "hud-chip-active font-semibold"
                : "text-[var(--hud-text-muted)] hover:bg-white/10 hover:text-[var(--hud-text)]"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Ranks</span>
          </button>

          {canModerate && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "moderator"}
              onClick={() => setActiveTab("moderator")}
              className={`hud-focus inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-[8px] px-2 text-xs font-medium ${
                activeTab === "moderator"
                  ? "hud-chip-active font-semibold"
                  : "text-[var(--hud-text-muted)] hover:bg-white/10 hover:text-[var(--hud-text)]"
              }`}
            >
              <Shield className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Mod</span>
            </button>
          )}
        </div>

        {/* Drawer Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
          {activeTab === "controls" && (
            <div className="space-y-4">
              {/* Section 1: Discussion Topic & Timers */}
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="hud-label inline-flex items-center gap-1">
                    <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
                    Discussion Topic
                  </h3>
                  <span className="rounded-[6px] border border-[var(--hud-accent-border)] bg-[var(--hud-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[#DBEAFE]">
                    {snapshot.room.topic_source === "bank"
                      ? formatCategory(snapshot.room.topic_category)
                      : "Custom Topic"}
                  </span>
                </div>

                <div className="hud-tile p-3">
                  <p className="break-words text-sm font-semibold leading-snug text-[var(--hud-text)]">
                    {snapshot.room.topic}
                  </p>

                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {showTurnLimit && (
                      <div className="rounded-[6px] border border-[var(--hud-border)] bg-slate-950/35 px-2.5 py-1.5">
                        <span className="hud-label flex items-center gap-1 text-[10px]">
                          <Timer className="h-3 w-3 shrink-0" />
                          Turn Limit
                        </span>
                        <span
                          className={`mt-0.5 block text-lg font-semibold leading-tight tabular-nums ${
                            isLowTurn
                              ? "text-[var(--hud-danger-warning)]"
                              : "text-[var(--hud-text)]"
                          }`}
                        >
                          {turnLimitDisplay}
                        </span>
                      </div>
                    )}

                    <div className="rounded-[6px] border border-[var(--hud-border)] bg-slate-950/35 px-2.5 py-1.5">
                      <span className="hud-label flex items-center gap-1 text-[10px]">
                        <Clock className="h-3 w-3 shrink-0" />
                        {isLobby ? "Length" : "Time Left"}
                      </span>
                      <span
                        className={`mt-0.5 block text-lg font-semibold leading-tight tabular-nums ${
                          isLowTime
                            ? "text-[var(--hud-danger-warning)]"
                            : "text-[var(--hud-text)]"
                        }`}
                      >
                        {formatSeconds(snapshot.timer.remaining_seconds)}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 2: Room Code & Host */}
              <section className="space-y-2">
                <h3 className="hud-label">Room Details</h3>
                <div className="hud-tile space-y-2.5 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-[var(--hud-text-muted)]">
                        Room code
                      </p>
                      <p className="text-sm font-semibold tracking-wider text-[var(--hud-text)]">
                        {roomCode}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onCopyCode}
                        className="hud-btn-secondary hud-focus inline-flex h-10 items-center gap-1.5 px-3 text-xs font-medium"
                      >
                        {copiedCode ? (
                          <Check className="h-3.5 w-3.5 text-[var(--hud-success)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedCode ? "Copied" : "Code"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onCopyJoinLink}
                        className="hud-btn-secondary hud-focus inline-flex h-10 items-center gap-1.5 px-3 text-xs font-medium"
                      >
                        {copiedLink ? (
                          <Check className="h-3.5 w-3.5 text-[var(--hud-success)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedLink ? "Copied" : "Invite"}</span>
                      </button>
                    </div>
                  </div>

                  {(you || hostParticipant) && (
                    <div className="border-t border-[var(--hud-border)] pt-2 text-xs text-[var(--hud-text-muted)]">
                      {you && roleLabel && (
                        <p className="truncate">
                          Signed in as{" "}
                          <span className="font-semibold text-[var(--hud-text)]">
                            {you.name} – {roleLabel}
                          </span>
                        </p>
                      )}
                      {hostParticipant && hostParticipant.id !== you?.id && (
                        <p className="mt-0.5 truncate">
                          Host:{" "}
                          <span className="font-medium text-[var(--hud-text)]">
                            {hostParticipant.name}
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  {isLobby && canModerate && (
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudio();
                        actions.startGd();
                        onClose();
                      }}
                      disabled={isDisconnected}
                      className="hud-btn-primary hud-focus inline-flex h-10 w-full items-center justify-center gap-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Play className="h-4 w-4" strokeWidth={2} />
                      <span>Start Discussion</span>
                    </button>
                  )}
                </div>
              </section>

              {/* Section 3: Speaking Queue */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="hud-label inline-flex items-center gap-1">
                    <Hand className="h-3 w-3 text-amber-300" strokeWidth={2} />
                    Speaking Queue
                  </h3>
                  <span className="text-[11px] tabular-nums text-[var(--hud-text-muted)]">
                    {snapshot.queue.length} waiting
                  </span>
                </div>
                <div className="hud-tile p-3">
                  {snapshot.queue.length === 0 ? (
                    <p className="text-xs text-[var(--hud-text-muted)]">
                      No raised hands — floor is open.
                    </p>
                  ) : (
                    <ol className="space-y-1.5">
                      {snapshot.queue.map((item, idx) => (
                        <li
                          key={item.participant_id}
                          className="flex items-center justify-between rounded-[6px] border border-[var(--hud-border)] bg-white/5 px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate font-medium text-[var(--hud-text)]">
                            {item.name}
                          </span>
                          <span className="ml-2 shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200">
                            #{idx + 1}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </section>

              {/* Section 4: View & Camera */}
              <section className="space-y-2">
                <h3 className="hud-label">View &amp; Camera</h3>
                <div className="hud-tile space-y-2.5 p-3">
                  {/* 3D / 2D Segmented Toggle */}
                  <div
                    role="group"
                    aria-label="Room rendering mode"
                    className="grid grid-cols-2 gap-1 rounded-[8px] border border-[var(--hud-border)] bg-slate-950/40 p-1"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTableView("3d")}
                      disabled={!canRender3D}
                      aria-pressed={showing3D}
                      className={`hud-focus inline-flex h-10 items-center justify-center gap-1.5 rounded-[6px] text-xs font-medium ${
                        showing3D
                          ? "hud-chip-active font-semibold"
                          : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)] disabled:cursor-not-allowed disabled:opacity-40"
                      }`}
                    >
                      <Box className="h-4 w-4" strokeWidth={1.8} />
                      <span>3D Room</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTableView("2d")}
                      aria-pressed={!showing3D}
                      className={`hud-focus inline-flex h-10 items-center justify-center gap-1.5 rounded-[6px] text-xs font-medium ${
                        !showing3D
                          ? "hud-chip-active font-semibold"
                          : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                      }`}
                    >
                      <LayoutGrid className="h-4 w-4" strokeWidth={1.8} />
                      <span>2D Table</span>
                    </button>
                  </div>

                  {showing3D && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onResetCamera();
                          onClose();
                        }}
                        className="hud-btn-secondary hud-focus inline-flex h-10 items-center justify-center gap-1.5 px-2.5 text-xs font-medium"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        <span>Reset view</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onFocusSpeaker();
                          onClose();
                        }}
                        disabled={!hasActiveSpeaker}
                        className="hud-btn-secondary hud-focus inline-flex h-10 items-center justify-center gap-1.5 px-2.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Crosshair className="h-3.5 w-3.5 shrink-0" />
                        <span>Focus speaker</span>
                      </button>
                    </div>
                  )}

                  {/* Quality Selector: Low / Med / High */}
                  {showing3D && (
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-[var(--hud-text-muted)]">
                        Graphics quality
                      </span>
                      <div
                        role="group"
                        aria-label="Graphics quality"
                        className="grid grid-cols-3 gap-1 rounded-[8px] border border-[var(--hud-border)] bg-slate-950/40 p-1"
                      >
                        {QUALITY_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => onSelectQuality(opt.value)}
                            aria-pressed={graphicsQuality === opt.value}
                            className={`hud-focus inline-flex h-10 items-center justify-center rounded-[6px] text-xs font-medium ${
                              graphicsQuality === opt.value
                                ? "hud-chip-active font-semibold"
                                : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Section 5: Audio, Input & Session */}
              <section className="space-y-2">
                <h3 className="hud-label">Audio &amp; Session</h3>
                <div className="hud-tile space-y-2 p-3">
                  <button
                    type="button"
                    onClick={onToggleAiMute}
                    aria-pressed={!aiMuted}
                    className="hud-btn-secondary hud-focus flex h-10 w-full items-center justify-between px-3 text-xs font-medium"
                  >
                    <span className="inline-flex items-center gap-2">
                      {aiMuted ? (
                        <VolumeX className="h-4 w-4 text-[var(--hud-text-muted)]" />
                      ) : (
                        <Volume2 className="h-4 w-4 text-[#93C5FD]" />
                      )}
                      <span>AI Voice</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--hud-text-muted)]">
                      {aiMuted ? "Muted" : "On"}
                    </span>
                  </button>

                  {isRunning && you && you.role === "player" && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleTextMode();
                        onClose();
                      }}
                      aria-pressed={textMode}
                      className={`hud-focus flex h-10 w-full items-center justify-between px-3 text-xs font-medium ${
                        textMode ? "hud-btn-primary" : "hud-btn-secondary"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Keyboard className="h-4 w-4" />
                        <span>
                          {textMode ? "Switch to microphone" : "Use text instead"}
                        </span>
                      </span>
                      <span className="text-[11px] opacity-80">
                        {textMode ? "Active" : "Off"}
                      </span>
                    </button>
                  )}

                  {fullscreenSupported && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleFullscreen();
                        onClose();
                      }}
                      aria-pressed={isFullscreen}
                      className="hud-btn-secondary hud-focus flex h-10 w-full items-center justify-between px-3 text-xs font-medium"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isFullscreen ? (
                          <Minimize2 className="h-4 w-4" />
                        ) : (
                          <Maximize2 className="h-4 w-4" />
                        )}
                        <span>
                          {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                        </span>
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onExitToDashboard();
                    }}
                    className="hud-btn-secondary hud-focus flex h-10 w-full items-center justify-between px-3 text-xs font-medium"
                  >
                    <span className="inline-flex items-center gap-2">
                      <LayoutDashboard className="h-4 w-4" />
                      <span>Switch to Dashboard view</span>
                    </span>
                  </button>

                  {isRunning && canModerate && (
                    <div className="border-t border-[var(--hud-border)] pt-2">
                      {!confirmEnd ? (
                        <button
                          type="button"
                          onClick={onRequestConfirmEnd}
                          disabled={isDisconnected}
                          className="hud-btn-danger hud-focus inline-flex h-10 w-full items-center justify-center gap-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Square className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>End Discussion</span>
                        </button>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onConfirmEndGd();
                              onClose();
                            }}
                            disabled={isDisconnected}
                            className="hud-btn-danger hud-focus inline-flex h-10 items-center justify-center text-xs font-semibold text-white"
                          >
                            Confirm End
                          </button>
                          <button
                            type="button"
                            onClick={onCancelConfirmEnd}
                            className="hud-btn-secondary hud-focus inline-flex h-10 items-center justify-center text-xs font-medium"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === "transcript" && (
            <TranscriptPanel
              entries={snapshot.transcript}
              activity={state.activity}
              showComments={canModerate}
            />
          )}

          {activeTab === "leaderboard" && (
            <LeaderboardPanel
              rows={snapshot.leaderboard}
              youId={you?.id ?? null}
            />
          )}

          {activeTab === "moderator" && canModerate && (
            <ModeratorPanel
              room={snapshot.room}
              participants={snapshot.participants}
              currentSpeaker={snapshot.current_speaker}
              transcript={snapshot.transcript}
              disabled={isDisconnected}
              onStartGd={actions.startGd}
              onEndGd={actions.endGd}
              onSkipSpeaker={actions.skipSpeaker}
              onGrantTurn={actions.grantTurn}
              onAdjustScore={actions.adjustScore}
            />
          )}
        </div>
      </aside>
    </div>
  );
}

