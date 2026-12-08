"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Volume2 } from "lucide-react";
import type { ActiveAiSpeech } from "@/hooks/useAiSpeech";
import type { UserVoiceSubtitleState } from "@/hooks/useTurnRecorder";
import { formatSeconds } from "@/lib/format";
import { revealSubtitleText } from "@/lib/subtitles";
import type { TranscriptEntry } from "@/lib/types";

export interface SubtitleBarProps {
  activeSpeech: ActiveAiSpeech | null;
  getPlaybackProgress: () => number | null;
  userVoiceState: UserVoiceSubtitleState | null;
  userName: string | null;
  transcript: TranscriptEntry[];
  welcomeCount: number;
  aiMuted: boolean;
  reducedMotion: boolean;
  /** Compact 1-2 line presentation for mobile overlay. */
  compact?: boolean;
}

interface DisplayedSubtitle {
  key: string;
  speakerName: string;
  isYou: boolean;
  isAi: boolean;
  fullText: string;
  mode: "ai-audio" | "user-recording" | "user-transcribing" | "static";
  recordingSeconds?: number;
}

const FADE_HOLD_MS = 2_000;
const FADE_OUT_MS = 300;
const MUTED_TURN_HOLD_MS = 6_500;

export function SubtitleBar({
  activeSpeech,
  getPlaybackProgress,
  userVoiceState,
  userName,
  transcript,
  welcomeCount,
  aiMuted,
  reducedMotion,
  compact = false,
}: SubtitleBarProps) {
  const [displayed, setDisplayed] = useState<DisplayedSubtitle | null>(null);
  const [visibleText, setVisibleText] = useState("");
  const [fadingOut, setFadingOut] = useState(false);

  const lastWelcomeRef = useRef<number>(0);
  const lastSeenTurnIdRef = useRef<number>(0);
  const fadeHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevActiveSpeechRef = useRef<ActiveAiSpeech | null>(null);
  const getProgressRef = useRef(getPlaybackProgress);
  getProgressRef.current = getPlaybackProgress;

  const clearFadeTimers = () => {
    if (fadeHoldTimerRef.current !== null) {
      clearTimeout(fadeHoldTimerRef.current);
      fadeHoldTimerRef.current = null;
    }
    if (fadeClearTimerRef.current !== null) {
      clearTimeout(fadeClearTimerRef.current);
      fadeClearTimerRef.current = null;
    }
  };

  const scheduleFadeOut = (holdMs: number) => {
    clearFadeTimers();
    fadeHoldTimerRef.current = setTimeout(() => {
      fadeHoldTimerRef.current = null;
      if (reducedMotion) {
        setDisplayed(null);
        setVisibleText("");
        setFadingOut(false);
        return;
      }
      setFadingOut(true);
      fadeClearTimerRef.current = setTimeout(() => {
        fadeClearTimerRef.current = null;
        setDisplayed(null);
        setVisibleText("");
        setFadingOut(false);
      }, FADE_OUT_MS);
    }, holdMs);
  };

  useEffect(() => {
    return () => clearFadeTimers();
  }, []);

  // 1. Live user voice recording / transcribing / STT submission takes immediate priority
  useEffect(() => {
    if (!userVoiceState) return;
    clearFadeTimers();
    setFadingOut(false);
    const label = userName ? `${userName} (You)` : "You";

    if (userVoiceState.phase === "recording") {
      setDisplayed({
        key: `user-rec`,
        speakerName: label,
        isYou: true,
        isAi: false,
        fullText: userVoiceState.text,
        mode: "user-recording",
        recordingSeconds: userVoiceState.recordingSeconds,
      });
      setVisibleText(userVoiceState.text);
    } else if (userVoiceState.phase === "transcribing") {
      setDisplayed({
        key: `user-stt`,
        speakerName: label,
        isYou: true,
        isAi: false,
        fullText: userVoiceState.text,
        mode: "user-transcribing",
      });
      setVisibleText(userVoiceState.text);
    } else if (userVoiceState.phase === "submitted") {
      setDisplayed({
        key: `user-sub-${userVoiceState.updatedAtMs}`,
        speakerName: label,
        isYou: true,
        isAi: false,
        fullText: userVoiceState.text,
        mode: "static",
      });
      setVisibleText(userVoiceState.text);
      scheduleFadeOut(FADE_HOLD_MS + 1_500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userVoiceState, userName, reducedMotion]);

  // 2. Active AI speech synced to audio duration
  useEffect(() => {
    const prev = prevActiveSpeechRef.current;
    prevActiveSpeechRef.current = activeSpeech;

    if (activeSpeech) {
      clearFadeTimers();
      setFadingOut(false);
      const next: DisplayedSubtitle = {
        key: `ai-${activeSpeech.turnId}`,
        speakerName: activeSpeech.speakerName,
        isYou: false,
        isAi: true,
        fullText: activeSpeech.text,
        mode: "ai-audio",
      };
      setDisplayed(next);
      const initialProgress = getProgressRef.current();
      setVisibleText(
        revealSubtitleText(activeSpeech.text, initialProgress, reducedMotion)
      );
      return;
    }

    // Active AI speech just ended -> show full text and fade out ~2s later
    if (prev && !activeSpeech) {
      setVisibleText(prev.text);
      scheduleFadeOut(FADE_HOLD_MS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSpeech, reducedMotion]);

  // Progressive word-by-word sync interval while AI audio is actively playing
  useEffect(() => {
    if (!activeSpeech) return;
    if (reducedMotion) {
      setVisibleText(activeSpeech.text);
      return;
    }

    const update = () => {
      const progress = getProgressRef.current();
      setVisibleText(revealSubtitleText(activeSpeech.text, progress, false));
    };

    update();
    const id = setInterval(update, 90);
    return () => clearInterval(id);
  }, [activeSpeech, reducedMotion]);

  // 3. Fallback for newly arriving human turns (or AI turns when AI audio is muted)
  useEffect(() => {
    if (welcomeCount > lastWelcomeRef.current) {
      lastWelcomeRef.current = welcomeCount;
      lastSeenTurnIdRef.current =
        transcript.length > 0 ? transcript[transcript.length - 1].turn_id : 0;
      return;
    }

    const incoming = transcript.filter(
      (entry) => entry.turn_id > lastSeenTurnIdRef.current
    );
    if (incoming.length === 0) return;

    const latest = incoming[incoming.length - 1];
    lastSeenTurnIdRef.current = latest.turn_id;

    // If it's an AI turn and audio isn't muted, activeSpeech handles synced subtitles
    if (latest.is_ai && !aiMuted) {
      return;
    }

    // Don't interrupt active user voice recording
    if (userVoiceState?.phase === "recording") {
      return;
    }

    clearFadeTimers();
    setFadingOut(false);
    setDisplayed({
      key: `turn-${latest.turn_id}`,
      speakerName: latest.name,
      isYou: false,
      isAi: latest.is_ai,
      fullText: latest.text,
      mode: "static",
    });
    setVisibleText(latest.text);
    scheduleFadeOut(latest.is_ai ? MUTED_TURN_HOLD_MS : FADE_HOLD_MS + 1_500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcript, welcomeCount, aiMuted, userVoiceState?.phase, reducedMotion]);

  if (!displayed || !visibleText) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="false"
      className={`hud-surface-strong pointer-events-none mx-auto w-full rounded-[var(--hud-radius-card)] text-left transition-opacity duration-200 motion-reduce:transition-none ${
        compact
          ? "max-w-[540px] px-2.5 py-1.5"
          : "max-w-[720px] px-3.5 py-2.5 sm:px-4 sm:py-3"
      } ${fadingOut ? "opacity-0" : "opacity-100"}`}
    >
      <div className={`flex items-start ${compact ? "gap-2" : "gap-2.5"}`}>
        <span
          aria-hidden="true"
          className={`mt-0.5 flex shrink-0 items-center justify-center rounded-[7px] border ${
            compact ? "h-5 w-5" : "h-6 w-6"
          } ${
            displayed.mode === "user-recording"
              ? "border-[var(--hud-danger-border)] bg-[var(--hud-danger-bg)] text-white"
              : displayed.isAi
              ? "border-[var(--hud-accent-border)] bg-[var(--hud-accent)] text-white"
              : "border-[var(--hud-border)] bg-white/10 text-[var(--hud-text)]"
          }`}
        >
          {displayed.mode === "user-transcribing" ? (
            <Loader2
              className={`${
                compact ? "h-3 w-3" : "h-3.5 w-3.5"
              } animate-spin motion-reduce:animate-none`}
              strokeWidth={2}
            />
          ) : displayed.isAi ? (
            <Volume2
              className={compact ? "h-3 w-3" : "h-3.5 w-3.5"}
              strokeWidth={2}
            />
          ) : (
            <Mic
              className={compact ? "h-3 w-3" : "h-3.5 w-3.5"}
              strokeWidth={2}
            />
          )}
        </span>

        <div
          className={`min-w-0 flex-1 ${
            compact
              ? "line-clamp-2 text-[12px] leading-snug"
              : "line-clamp-3 text-xs leading-relaxed sm:text-sm"
          }`}
        >
          <span className="mr-1.5 font-semibold text-[var(--hud-text)]">
            {displayed.speakerName}:
          </span>
          <span className="break-words text-[var(--hud-text-body)]">
            {visibleText}
          </span>
          {displayed.mode === "user-recording" &&
            displayed.recordingSeconds !== undefined && (
              <span className="ml-1.5 inline-block rounded-[6px] border border-[var(--hud-danger-border)] bg-[var(--hud-danger-bg)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--hud-danger-text)]">
                {formatSeconds(displayed.recordingSeconds)}
              </span>
            )}
        </div>
      </div>
    </div>
  );
}

