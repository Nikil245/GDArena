"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  Copy,
  Crosshair,
  Hand,
  Keyboard,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Square,
  X,
} from "lucide-react";
import { formatSeconds } from "@/lib/format";
import { unlockAudio } from "@/lib/speech";
import type { Participant, Speaker } from "@/lib/types";

export interface BottomActionsMobileProps {
  roomCode: string;
  isLobby: boolean;
  isRunning: boolean;
  isLandscape: boolean;
  showing3D: boolean;
  hasActiveSpeaker: boolean;
  you: Participant | null;
  canModerate: boolean;
  isDisconnected: boolean;
  isMyTurn: boolean;
  isHandRaised: boolean;
  myQueueIndex: number;
  currentSpeaker: Speaker | null;
  recording: boolean;
  recordingSeconds: number;
  transcribing: boolean;
  textMode: boolean;
  draftText: string;
  maxTurnChars: number;
  copiedLink: boolean;
  onCopyJoinLink: () => void;
  onStartGd: () => void;
  onRaiseHand: () => void;
  onLowerHand: () => void;
  onYieldTurn: () => void;
  onStartRecording: () => void;
  onStopAndSubmitRecording: () => void;
  onToggleTextMode: () => void;
  onCloseTextMode: () => void;
  onDraftTextChange: (value: string) => void;
  onTextFormSubmit: (e: FormEvent) => void;
  onTextKeyDown: (e: ReactKeyboardEvent<HTMLTextAreaElement>) => void;
  onSkipSpeaker: () => void;
  onResetCamera: () => void;
  onFocusSpeaker: () => void;
}

/**
 * Compact mobile bottom action bar:
 * Primary group [Raise] [Mic] [Skip] (icon + small label, >= 44px height)
 * separated by a subtle divider from secondary icon-only 40x40px controls
 * [Keyboard] [Reset view] [Focus speaker], spaced 8px apart so all 6 fit a 360px screen.
 */
export function BottomActionsMobile({
  roomCode,
  isLobby,
  isRunning,
  isLandscape,
  showing3D,
  hasActiveSpeaker,
  you,
  canModerate,
  isDisconnected,
  isMyTurn,
  isHandRaised,
  myQueueIndex,
  currentSpeaker,
  recording,
  recordingSeconds,
  transcribing,
  textMode,
  draftText,
  maxTurnChars,
  copiedLink,
  onCopyJoinLink,
  onStartGd,
  onRaiseHand,
  onLowerHand,
  onYieldTurn,
  onStartRecording,
  onStopAndSubmitRecording,
  onToggleTextMode,
  onCloseTextMode,
  onDraftTextChange,
  onTextFormSubmit,
  onTextKeyDown,
  onSkipSpeaker,
  onResetCamera,
  onFocusSpeaker,
}: BottomActionsMobileProps) {
  const showLabels = !isLandscape;
  const [pressedAction, setPressedAction] = useState<"reset" | "focus" | null>(
    null
  );
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current !== null) {
        clearTimeout(pressTimerRef.current);
      }
    };
  }, []);

  const flashPressed = (action: "reset" | "focus") => {
    setPressedAction(action);
    if (pressTimerRef.current !== null) {
      clearTimeout(pressTimerRef.current);
    }
    pressTimerRef.current = setTimeout(() => {
      pressTimerRef.current = null;
      setPressedAction(null);
    }, 180);
  };

  const handleResetPress = () => {
    flashPressed("reset");
    onResetCamera();
  };

  const handleFocusPress = () => {
    if (!hasActiveSpeaker) return;
    flashPressed("focus");
    onFocusSpeaker();
  };

  const isPlayer = Boolean(you && you.role === "player");
  const showSkip = Boolean(canModerate && currentSpeaker);
  const hasPrimary = isPlayer || showSkip;
  const hasSecondary = isPlayer || showing3D;

  return (
    <div className="pointer-events-none flex w-full flex-col items-center gap-2">
      {/* Inline mobile text composer when toggled */}
      {isRunning && isPlayer && textMode && (
        <form
          onSubmit={onTextFormSubmit}
          className="hud-surface-strong pointer-events-auto flex w-full max-w-[540px] items-end gap-1.5 rounded-[var(--hud-radius-card)] p-2"
        >
          <label htmlFor="mobile-turn-text" className="sr-only">
            Type your discussion point
          </label>
          <textarea
            id="mobile-turn-text"
            value={draftText}
            onChange={(e) =>
              onDraftTextChange(e.target.value.slice(0, maxTurnChars))
            }
            onKeyDown={onTextKeyDown}
            disabled={!isMyTurn || isDisconnected}
            rows={1}
            placeholder={
              isMyTurn
                ? "Type your point…"
                : "Raise hand & wait for your turn…"
            }
            className="hud-focus min-h-[42px] flex-1 resize-none rounded-[8px] border border-[var(--hud-border)] bg-slate-950/65 px-3 py-2 text-sm text-[var(--hud-text)] placeholder:text-[var(--hud-text-muted)] disabled:cursor-not-allowed disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={
              !isMyTurn || isDisconnected || draftText.trim().length === 0
            }
            aria-label="Send message"
            title="Send"
            className="hud-btn-primary hud-focus inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-4 w-4" strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={onCloseTextMode}
            aria-label="Close text input"
            title="Close text input"
            className="hud-btn-secondary hud-focus inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </form>
      )}

      {/* Lobby bar OR Running grouped bar */}
      {isLobby ? (
        <div className="hud-surface pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-[var(--hud-radius-card)] p-1.5">
          <button
            type="button"
            onClick={onCopyJoinLink}
            aria-label={copiedLink ? "Invite link copied" : "Copy invite link"}
            title="Copy shareable invite link"
            className="hud-btn-secondary hud-focus inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 px-3 text-xs font-medium"
          >
            {copiedLink ? (
              <Check
                className="h-4 w-4 text-[var(--hud-success)]"
                strokeWidth={2}
              />
            ) : (
              <Copy className="h-4 w-4" strokeWidth={1.9} />
            )}
            <span>{copiedLink ? "Copied" : "Invite"}</span>
          </button>

          {canModerate ? (
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                onStartGd();
              }}
              disabled={isDisconnected}
              className="hud-btn-primary hud-focus inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" strokeWidth={2} />
              <span>Start Discussion</span>
            </button>
          ) : !you ? (
            <Link
              href={`/join?code=${encodeURIComponent(roomCode)}`}
              className="hud-btn-primary hud-focus inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center px-4 text-xs font-semibold"
            >
              Join Room
            </Link>
          ) : (
            <span className="hud-tile inline-flex h-11 shrink-0 items-center gap-1.5 px-3 text-xs text-[var(--hud-text-muted)]">
              <Clock className="h-4 w-4 shrink-0" />
              <span>Waiting for host…</span>
            </span>
          )}

          {showing3D && (
            <>
              <span
                aria-hidden="true"
                className="h-6 w-px shrink-0 bg-[var(--hud-border)]"
              />
              <button
                type="button"
                onClick={handleResetPress}
                aria-label="Reset camera view"
                title="Reset view"
                className={`hud-btn-secondary hud-focus inline-flex h-10 w-10 shrink-0 items-center justify-center active:scale-95 ${
                  pressedAction === "reset"
                    ? "scale-95 !border-[var(--hud-accent-border)] !bg-[var(--hud-accent-soft)]"
                    : ""
                }`}
              >
                <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              </button>
            </>
          )}
        </div>
      ) : (
        <nav
          aria-label="Mobile discussion controls"
          className="hud-surface pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-[var(--hud-radius-card)] p-1.5"
        >
          {/* Primary group: [Raise] [Mic] [Skip] */}
          {isPlayer && (
            <>
              {/* 1. Raise Hand / Hand #n / Yield */}
              {isMyTurn ? (
                <button
                  type="button"
                  onClick={onYieldTurn}
                  disabled={isDisconnected || recording || transcribing}
                  aria-label="Yield speaking turn"
                  title="Yield turn"
                  className="hud-btn-secondary hud-focus inline-flex h-11 min-w-[46px] shrink-0 flex-col items-center justify-center gap-0.5 px-2 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <SkipForward className="h-4 w-4 shrink-0" strokeWidth={2} />
                  {showLabels && (
                    <span className="text-[10px] font-medium leading-none">
                      Yield
                    </span>
                  )}
                </button>
              ) : isHandRaised ? (
                <button
                  type="button"
                  onClick={onLowerHand}
                  disabled={isDisconnected}
                  aria-label={`Lower hand (queue position #${myQueueIndex + 1})`}
                  title={`Lower hand (#${myQueueIndex + 1})`}
                  className="hud-focus inline-flex h-11 min-w-[48px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-[8px] border border-amber-400/70 bg-amber-950/85 px-2 text-amber-100 transition-colors duration-150 hover:bg-amber-900/90 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Hand className="h-4 w-4 shrink-0" strokeWidth={2} />
                  <span className="text-[10px] font-semibold leading-none tabular-nums">
                    #{myQueueIndex + 1}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onRaiseHand();
                  }}
                  disabled={isDisconnected}
                  aria-label="Raise hand"
                  title="Raise hand"
                  className="hud-btn-primary hud-focus inline-flex h-11 min-w-[48px] shrink-0 flex-col items-center justify-center gap-0.5 px-2.5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Hand className="h-4 w-4 shrink-0" strokeWidth={2} />
                  {showLabels && (
                    <span className="text-[10px] font-semibold leading-none">
                      Raise
                    </span>
                  )}
                </button>
              )}

              {/* 2. Mic record / stop / transcribing */}
              {recording ? (
                <button
                  type="button"
                  onClick={onStopAndSubmitRecording}
                  aria-label="Stop recording and submit turn"
                  title="Stop & submit"
                  className="hud-btn-danger hud-focus inline-flex h-11 min-w-[54px] shrink-0 flex-col items-center justify-center gap-0.5 px-2.5 text-white active:scale-95"
                >
                  <Square className="h-4 w-4 shrink-0" strokeWidth={2} />
                  <span className="text-[10px] font-semibold leading-none tabular-nums">
                    {formatSeconds(recordingSeconds)}
                  </span>
                </button>
              ) : transcribing ? (
                <button
                  type="button"
                  disabled
                  aria-label="Transcribing spoken turn"
                  title="Transcribing…"
                  className="hud-btn-secondary inline-flex h-11 min-w-[46px] shrink-0 cursor-not-allowed flex-col items-center justify-center gap-0.5 px-2 opacity-75"
                >
                  <Loader2
                    className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
                    strokeWidth={2}
                  />
                  {showLabels && (
                    <span className="text-[10px] font-medium leading-none">
                      STT…
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStartRecording}
                  disabled={!isMyTurn || isDisconnected || textMode}
                  aria-label={
                    isMyTurn
                      ? "Speak using microphone"
                      : "Microphone unlocks on your turn"
                  }
                  title={
                    isMyTurn
                      ? "Speak (Mic)"
                      : "Microphone unlocks on your turn"
                  }
                  className={`hud-focus inline-flex h-11 min-w-[46px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-[8px] px-2 transition-colors duration-150 ${
                    isMyTurn && !isDisconnected && !textMode
                      ? "border border-emerald-400/60 bg-emerald-700/90 text-white hover:bg-emerald-800 active:scale-95"
                      : "hud-btn-secondary cursor-not-allowed text-[var(--hud-text-muted)] opacity-50"
                  }`}
                >
                  <Mic className="h-4 w-4 shrink-0" strokeWidth={2} />
                  {showLabels && (
                    <span className="text-[10px] font-semibold leading-none">
                      {isMyTurn ? "Speak" : "Mic"}
                    </span>
                  )}
                </button>
              )}
            </>
          )}

          {/* 3. Skip Speaker (moderators) */}
          {showSkip && (
            <button
              type="button"
              onClick={onSkipSpeaker}
              disabled={isDisconnected}
              aria-label="Skip current speaker"
              title="Skip speaker"
              className="hud-btn-secondary hud-focus inline-flex h-11 min-w-[44px] shrink-0 flex-col items-center justify-center gap-0.5 px-2 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <SkipForward className="h-4 w-4 shrink-0" strokeWidth={2} />
              {showLabels && (
                <span className="text-[10px] font-medium leading-none">
                  Skip
                </span>
              )}
            </button>
          )}

          {/* Divider between primary actions and secondary icon controls */}
          {hasPrimary && hasSecondary && (
            <span
              aria-hidden="true"
              className="h-6 w-px shrink-0 bg-[var(--hud-border)]"
            />
          )}

          {/* Secondary icon-only 40x40px group: [Keyboard] [Reset view] [Focus speaker] */}
          {isPlayer && (
            <button
              type="button"
              onClick={onToggleTextMode}
              aria-pressed={textMode}
              aria-label={
                textMode ? "Switch back to microphone" : "Use text instead"
              }
              title={textMode ? "Use mic" : "Use text instead"}
              className={`hud-focus inline-flex h-10 w-10 shrink-0 items-center justify-center active:scale-95 ${
                textMode ? "hud-btn-primary" : "hud-btn-secondary"
              }`}
            >
              <Keyboard className="h-4 w-4 shrink-0" strokeWidth={1.9} />
            </button>
          )}

          {showing3D && (
            <>
              <button
                type="button"
                onClick={handleResetPress}
                aria-label="Reset camera view"
                title="Reset view"
                className={`hud-btn-secondary hud-focus inline-flex h-10 w-10 shrink-0 items-center justify-center active:scale-95 ${
                  pressedAction === "reset"
                    ? "scale-95 !border-[var(--hud-accent-border)] !bg-[var(--hud-accent-soft)]"
                    : ""
                }`}
              >
                <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              </button>

              <button
                type="button"
                onClick={handleFocusPress}
                disabled={!hasActiveSpeaker}
                aria-label={
                  hasActiveSpeaker
                    ? "Focus camera on active speaker"
                    : "Focus speaker unavailable (no active speaker)"
                }
                title={
                  hasActiveSpeaker
                    ? "Focus speaker"
                    : "No active speaker to focus"
                }
                className={`hud-btn-secondary hud-focus inline-flex h-10 w-10 shrink-0 items-center justify-center active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                  pressedAction === "focus"
                    ? "scale-95 !border-[var(--hud-accent-border)] !bg-[var(--hud-accent-soft)]"
                    : ""
                }`}
              >
                <Crosshair className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              </button>
            </>
          )}
        </nav>
      )}
    </div>
  );
}

