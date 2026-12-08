"use client";

import { useEffect, useRef } from "react";
import { Loader2, Mic, Volume2 } from "lucide-react";
import type { ActiveAiSpeech } from "@/hooks/useAiSpeech";
import { useSyncedCaption } from "@/hooks/useSyncedCaption";
import type { UserVoiceSubtitleState } from "@/hooks/useTurnRecorder";
import { formatSeconds } from "@/lib/format";
import type { TranscriptEntry } from "@/lib/types";

export interface SubtitleBarProps {
  activeSpeech: ActiveAiSpeech | null;
  getPlaybackProgress: () => number | null;
  getBoundaryCharIndex?: () => number | null;
  interruptSeq?: number;
  userVoiceState: UserVoiceSubtitleState | null;
  userName: string | null;
  transcript: TranscriptEntry[];
  welcomeCount: number;
  aiMuted: boolean;
  autoplayBlocked?: boolean;
  reducedMotion: boolean;
  /** Compact 1-2 line presentation for mobile overlay. */
  compact?: boolean;
}

export function SubtitleBar({
  activeSpeech,
  getPlaybackProgress,
  getBoundaryCharIndex,
  interruptSeq = 0,
  userVoiceState,
  userName,
  transcript,
  welcomeCount,
  aiMuted,
  autoplayBlocked = false,
  reducedMotion,
  compact = false,
}: SubtitleBarProps) {
  const caption = useSyncedCaption({
    activeSpeech,
    getPlaybackProgress,
    getBoundaryCharIndex,
    interruptSeq,
    userVoiceState,
    userName,
    transcript,
    welcomeCount,
    aiMuted,
    autoplayBlocked,
    reducedMotion,
    compact,
  });

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [caption?.displayText, caption?.sourceKey]);

  if (!caption || !caption.displayText) {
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
      } ${caption.fadingOut ? "opacity-0" : "opacity-100"}`}
    >
      <div className={`flex items-start ${compact ? "gap-2" : "gap-2.5"}`}>
        <span
          aria-hidden="true"
          className={`mt-0.5 flex shrink-0 items-center justify-center rounded-[7px] border ${
            compact ? "h-5 w-5" : "h-6 w-6"
          } ${
            caption.mode === "user-recording"
              ? "border-[var(--hud-danger-border)] bg-[var(--hud-danger-bg)] text-white"
              : caption.isAi
              ? "border-[var(--hud-accent-border)] bg-[var(--hud-accent)] text-white"
              : "border-[var(--hud-border)] bg-white/10 text-[var(--hud-text)]"
          }`}
        >
          {caption.mode === "user-transcribing" ? (
            <Loader2
              className={`${
                compact ? "h-3 w-3" : "h-3.5 w-3.5"
              } animate-spin motion-reduce:animate-none`}
              strokeWidth={2}
            />
          ) : caption.isAi ? (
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
          ref={scrollRef}
          className={`min-w-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            compact
              ? "min-h-[2.25rem] max-h-[2.65rem] text-[12px] leading-[1.35]"
              : "min-h-[3.1rem] max-h-[4.5rem] text-xs leading-[1.45] sm:min-h-[3.6rem] sm:max-h-[5.25rem] sm:text-sm sm:leading-[1.45]"
          }`}
        >
          <span className="mr-1.5 font-semibold text-[var(--hud-text)]">
            {caption.speakerName}:
          </span>
          <span
            className={`break-words text-[var(--hud-text-body)] transition-opacity duration-150 motion-reduce:transition-none ${
              caption.chunkFading ? "opacity-0" : "opacity-100"
            }`}
          >
            {caption.displayText}
          </span>
          {caption.mode === "user-recording" &&
            caption.recordingSeconds !== undefined && (
              <span className="ml-1.5 inline-block rounded-[6px] border border-[var(--hud-danger-border)] bg-[var(--hud-danger-bg)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--hud-danger-text)]">
                {formatSeconds(caption.recordingSeconds)}
              </span>
            )}
        </div>
      </div>
    </div>
  );
}
