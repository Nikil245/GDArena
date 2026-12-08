"use client";

import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  Copy,
  Hand,
  Keyboard,
  Loader2,
  Mic,
  Play,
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
}

/**
 * Compact mobile bottom action bar with icon-first >= 44x44px tap targets:
 * Raise Hand, Mic, Keyboard (text toggle), and Skip Speaker (moderators).
 * Uses pointer-events-none on wrappers so surrounding 3D touch controls stay active.
 */
export function BottomActionsMobile({
  roomCode,
  isLobby,
  isRunning,
  isLandscape,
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
}: BottomActionsMobileProps) {
  const showLabels = !isLandscape;

  return (
    <div className="pointer-events-none flex w-full flex-col items-center gap-2">
      {/* Inline mobile text composer when toggled */}
      {isRunning && you && you.role === "player" && textMode && (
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

      {/* Lobby bar OR Running icon-first bar */}
      {isLobby ? (
        <div className="hud-surface pointer-events-auto flex items-center justify-center gap-2 rounded-[var(--hud-radius-card)] p-1.5">
          <button
            type="button"
            onClick={onCopyJoinLink}
            aria-label={copiedLink ? "Invite link copied" : "Copy invite link"}
            title="Copy shareable invite link"
            className="hud-btn-secondary hud-focus inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 px-3 text-xs font-medium"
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
              className="hud-btn-primary hud-focus inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" strokeWidth={2} />
              <span>Start Discussion</span>
            </button>
          ) : !you ? (
            <Link
              href={`/join?code=${encodeURIComponent(roomCode)}`}
              className="hud-btn-primary hud-focus inline-flex h-11 min-w-[44px] items-center justify-center px-4 text-xs font-semibold"
            >
              Join Room
            </Link>
          ) : (
            <span className="hud-tile inline-flex h-11 items-center gap-1.5 px-3 text-xs text-[var(--hud-text-muted)]">
              <Clock className="h-4 w-4 shrink-0" />
              <span>Waiting for host…</span>
            </span>
          )}
        </div>
      ) : (
        <nav
          aria-label="Mobile discussion controls"
          className="hud-surface pointer-events-auto flex items-center justify-center gap-2 rounded-[var(--hud-radius-card)] p-1.5"
        >
          {you && you.role === "player" && (
            <>
              {/* 1. Raise Hand / Hand #n / Yield */}
              {isMyTurn ? (
                <button
                  type="button"
                  onClick={onYieldTurn}
                  disabled={isDisconnected || recording || transcribing}
                  aria-label="Yield speaking turn"
                  title="Yield turn"
                  className="hud-btn-secondary hud-focus inline-flex h-11 min-w-[48px] flex-col items-center justify-center gap-0.5 px-3 disabled:cursor-not-allowed disabled:opacity-45"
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
                  className="hud-focus inline-flex h-11 min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-[8px] border border-amber-400/70 bg-amber-950/85 px-3 text-amber-100 transition-colors duration-150 hover:bg-amber-900/90 disabled:cursor-not-allowed disabled:opacity-45"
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
                  className="hud-btn-primary hud-focus inline-flex h-11 min-w-[56px] flex-col items-center justify-center gap-0.5 px-3 disabled:cursor-not-allowed disabled:opacity-45"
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
                  className="hud-btn-danger hud-focus inline-flex h-11 min-w-[64px] flex-col items-center justify-center gap-0.5 px-3 text-white"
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
                  className="hud-btn-secondary inline-flex h-11 min-w-[52px] cursor-not-allowed flex-col items-center justify-center gap-0.5 px-3 opacity-75"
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
                  className={`hud-focus inline-flex h-11 min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-[8px] px-3 transition-colors duration-150 ${
                    isMyTurn && !isDisconnected && !textMode
                      ? "border border-emerald-400/60 bg-emerald-700/90 text-white hover:bg-emerald-800"
                      : "hud-btn-secondary cursor-not-allowed text-[var(--hud-text-muted)] opacity-60"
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

              {/* 3. Single icon button for Keyboard / Use text instead */}
              <button
                type="button"
                onClick={onToggleTextMode}
                aria-pressed={textMode}
                aria-label={
                  textMode ? "Switch back to microphone" : "Use text instead"
                }
                title={textMode ? "Use mic" : "Use text instead"}
                className={`hud-focus inline-flex h-11 w-11 shrink-0 items-center justify-center ${
                  textMode ? "hud-btn-primary" : "hud-btn-secondary"
                }`}
              >
                <Keyboard className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              </button>
            </>
          )}

          {/* 4. Skip Speaker (moderators) */}
          {canModerate && currentSpeaker && (
            <button
              type="button"
              onClick={onSkipSpeaker}
              disabled={isDisconnected}
              aria-label="Skip current speaker"
              title="Skip speaker"
              className="hud-btn-secondary hud-focus inline-flex h-11 min-w-[52px] flex-col items-center justify-center gap-0.5 px-3 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <SkipForward className="h-4 w-4 shrink-0" strokeWidth={2} />
              {showLabels && (
                <span className="text-[10px] font-medium leading-none">
                  Skip
                </span>
              )}
            </button>
          )}
        </nav>
      )}
    </div>
  );
}

