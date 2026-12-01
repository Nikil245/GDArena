"use client";

import { FormEvent, KeyboardEvent, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Hand,
  Loader2,
  Mic,
  Send,
  SkipForward,
  Square,
} from "lucide-react";
import { useTurnRecorder } from "@/hooks/useTurnRecorder";
import { formatSeconds } from "@/lib/format";
import { unlockAudio } from "@/lib/speech";
import type { Participant, QueueItem, Speaker } from "@/lib/types";

interface TurnControlsProps {
  you: Participant | null;
  currentSpeaker: Speaker | null;
  queue: QueueItem[];
  turnRemainingSeconds: number | null;
  disabled: boolean;
  onRecordingChange?: (recording: boolean) => void;
  onRaiseHand: () => void;
  onLowerHand: () => void;
  onSubmitTurn: (text: string, source?: "text" | "voice") => void;
  onYieldTurn: () => void;
}

const MAX_TURN_CHARS = 2000;

export function TurnControls({
  you,
  currentSpeaker,
  queue,
  turnRemainingSeconds,
  disabled,
  onRecordingChange,
  onRaiseHand,
  onLowerHand,
  onSubmitTurn,
  onYieldTurn,
}: TurnControlsProps) {
  const [textMode, setTextMode] = useState(false);
  const [text, setText] = useState("");

  const isMyTurn = Boolean(
    you && currentSpeaker !== null && currentSpeaker.participant_id === you.id
  );
  const myQueueIndex = you
    ? queue.findIndex((q) => q.participant_id === you.id)
    : -1;
  const isHandRaised = myQueueIndex !== -1;

  const {
    recording,
    recordingSeconds,
    transcribing,
    voiceError,
    voiceRateLimited,
    startRecording,
    stopAndSubmitRecording,
    clearVoiceError,
  } = useTurnRecorder({
    isMyTurn,
    disabled,
    turnRemainingSeconds,
    onSubmitTurn,
    onRecordingChange,
  });

  if (!you) {
    return (
      <section className="ui-card p-4 text-sm text-ink-muted">
        You are viewing this discussion as a read-only spectator.
      </section>
    );
  }

  if (you.role === "moderator") {
    return (
      <section className="ui-card p-4 text-sm text-ink-muted">
        You joined as <span className="font-semibold text-ink">Moderator</span>.
        Use the Moderator Panel to manage the discussion, skip turns, and adjust
        scores.
      </section>
    );
  }

  const submitDebugText = () => {
    const trimmed = text.trim();
    if (!trimmed || !isMyTurn || disabled) return;
    onSubmitTurn(trimmed, "text");
    setText("");
  };

  const handleTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitDebugText();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitDebugText();
    }
  };

  const handleRaiseHand = () => {
    unlockAudio();
    onRaiseHand();
  };

  return (
    <section
      className={`ui-card p-4 transition-colors duration-150 ${
        isMyTurn ? "border-2 border-accent" : ""
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`text-card-title font-semibold ${
              isMyTurn ? "text-accent-text" : "text-ink"
            }`}
          >
            {isMyTurn
              ? "Your turn to speak"
              : isHandRaised
              ? `Hand raised — position #${myQueueIndex + 1} in queue`
              : "Your Floor Controls"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isMyTurn ? (
            <button
              type="button"
              onClick={onYieldTurn}
              disabled={disabled || recording || transcribing}
              className="ui-btn-secondary min-h-[40px] px-3 py-1.5 text-xs sm:min-h-[36px]"
            >
              <SkipForward className="h-3.5 w-3.5" strokeWidth={1.75} />
              Yield Turn
            </button>
          ) : isHandRaised ? (
            <button
              type="button"
              onClick={onLowerHand}
              disabled={disabled}
              className="ui-focus inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-control border border-accent-border bg-accent-soft px-3.5 py-1.5 text-xs font-semibold text-accent-text transition-colors duration-150 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[36px]"
            >
              <Hand className="h-3.5 w-3.5" strokeWidth={1.75} />
              Lower Hand (#{myQueueIndex + 1})
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRaiseHand}
              disabled={disabled}
              className="ui-btn-primary min-h-[40px] px-3.5 py-1.5 text-xs sm:min-h-[36px]"
            >
              <Hand className="h-3.5 w-3.5" strokeWidth={1.75} />
              Raise Hand
            </button>
          )}
        </div>
      </div>

      {voiceError && (
        <div
          role={voiceRateLimited ? "status" : "alert"}
          aria-live="polite"
          className={`mb-3 flex flex-wrap items-start justify-between gap-2 rounded-control border px-3 py-2 text-caption ${
            voiceRateLimited
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-danger-border bg-danger-bg text-danger-text"
          }`}
        >
          <div className="flex min-w-0 items-start gap-2">
            {voiceRateLimited ? (
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-800"
                strokeWidth={1.75}
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
              />
            )}
            <span>{voiceError}</span>
          </div>
          {voiceRateLimited && !textMode && (
            <button
              type="button"
              onClick={() => {
                clearVoiceError();
                setTextMode(true);
              }}
              className="ui-focus shrink-0 rounded-chip text-caption font-semibold text-amber-950 underline underline-offset-2 hover:text-ink"
            >
              Use text instead
            </button>
          )}
        </div>
      )}

      {!textMode ? (
        <div className="space-y-3">
          {recording ? (
            <button
              type="button"
              onClick={stopAndSubmitRecording}
              className="ui-btn-destructive-solid w-full px-5 py-4"
            >
              <Square className="h-5 w-5 shrink-0" strokeWidth={2} />
              <span className="text-center tabular-nums">
                Recording... {formatSeconds(recordingSeconds)} — Click to Stop &
                Submit
              </span>
            </button>
          ) : transcribing ? (
            <button
              type="button"
              disabled
              className="flex w-full cursor-not-allowed items-center justify-center gap-2.5 rounded-control border border-line-input bg-muted px-5 py-4 text-sm font-semibold text-ink-secondary"
            >
              <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} />
              <span>Transcribing...</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={startRecording}
              disabled={!isMyTurn || disabled}
              className={`ui-focus flex w-full items-center justify-center gap-3 rounded-control border px-5 py-4 text-sm font-semibold transition-colors duration-150 ${
                isMyTurn && !disabled
                  ? "border-accent bg-accent text-white hover:border-accent-hover hover:bg-accent-hover"
                  : "cursor-not-allowed border-line bg-muted text-ink-muted"
              }`}
            >
              <Mic className="h-5 w-5 shrink-0" strokeWidth={2} />
              <span>
                {isMyTurn
                  ? "Click to Speak (Microphone)"
                  : "Raise your hand and wait for your turn to speak"}
              </span>
            </button>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-ink-muted">
            <span>
              {isMyTurn
                ? "Click to start recording, click again when done."
                : "Microphone unlocks automatically when you have the floor."}
            </span>
            <button
              type="button"
              onClick={() => setTextMode(true)}
              className="ui-focus shrink-0 rounded-chip text-caption font-medium text-ink-secondary underline underline-offset-2 transition-colors duration-150 hover:text-ink"
            >
              Use text instead
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleTextSubmit} className="space-y-2.5">
          <label htmlFor="debug-turn-text" className="sr-only">
            Turn text
          </label>
          <textarea
            id="debug-turn-text"
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX_TURN_CHARS))}
            onKeyDown={handleKeyDown}
            disabled={!isMyTurn || disabled}
            rows={2}
            placeholder={
              isMyTurn
                ? "Debug text input: type your point and press Enter..."
                : "Raise your hand and wait for the floor to submit."
            }
            className="ui-input h-auto resize-none py-2"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setTextMode(false)}
              className="ui-focus rounded-chip text-caption font-medium text-ink-secondary underline underline-offset-2 hover:text-ink"
            >
              Use microphone
            </button>
            <button
              type="submit"
              disabled={!isMyTurn || disabled || text.trim().length === 0}
              className="ui-btn-primary min-h-[38px] px-4 py-1.5 text-sm sm:min-h-[36px]"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              Submit Turn
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
