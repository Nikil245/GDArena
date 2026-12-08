"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ActiveAiSpeech } from "@/hooks/useAiSpeech";
import type { UserVoiceSubtitleState } from "@/hooks/useTurnRecorder";
import {
  estimateSpeechDurationMs,
  pickActiveCaptionChunk,
  splitCaptionChunks,
  type CaptionChunk,
} from "@/lib/subtitles";
import type { TranscriptEntry } from "@/lib/types";

export type CaptionDisplayMode =
  | "ai-audio"
  | "user-recording"
  | "user-transcribing"
  | "estimated"
  | "static";

export interface UseSyncedCaptionOptions {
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
  compact?: boolean;
}

export interface SyncedCaptionState {
  sourceKey: string;
  speakerName: string;
  isYou: boolean;
  isAi: boolean;
  mode: CaptionDisplayMode;
  displayText: string;
  chunkIndex: number;
  chunkTotal: number;
  chunkFading: boolean;
  fadingOut: boolean;
  recordingSeconds?: number;
}

interface ActiveCaptionSession {
  sourceKey: string;
  speakerName: string;
  isYou: boolean;
  isAi: boolean;
  mode: CaptionDisplayMode;
  fullText: string;
  chunks: CaptionChunk[];
  startedAtMs: number;
  durationMs: number;
  followTail: boolean;
}

const POST_SPEECH_HOLD_MS = 1_500;
const SHORT_STATIC_HOLD_MS = 3_000;
const FADE_OUT_MS = 250;
const CHUNK_FADE_HALF_MS = 75;
const SYNC_TICK_MS = 80;
const DESKTOP_MAX_CHUNK_CHARS = 140;
const MOBILE_MAX_CHUNK_CHARS = 85;

/**
 * Shared caption synchronization hook used by both desktop SubtitleBar and mobile CaptionOverlay.
 * Splits long messages into sentence/word-bounded chunks synced to audio playback (or estimated
 * timing when muted/autoplay-blocked/paused), supports streaming text growth, and clears
 * immediately on speaker change or Skip Speaker interruption.
 */
export function useSyncedCaption({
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
}: UseSyncedCaptionOptions): SyncedCaptionState | null {
  const maxChunkChars = compact
    ? MOBILE_MAX_CHUNK_CHARS
    : DESKTOP_MAX_CHUNK_CHARS;

  const [caption, setCaption] = useState<SyncedCaptionState | null>(null);
  const captionRef = useRef<SyncedCaptionState | null>(null);
  captionRef.current = caption;

  const sessionRef = useRef<ActiveCaptionSession | null>(null);
  const pendingSwapRef = useRef<{ sourceKey: string; chunkIndex: number } | null>(
    null
  );

  const syncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeOutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunkSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lastWelcomeRef = useRef<number>(0);
  const lastSeenTurnIdRef = useRef<number>(0);
  const lastSeenTextLenRef = useRef<number>(0);
  const prevActiveSpeechRef = useRef<ActiveAiSpeech | null>(null);
  const prevInterruptSeqRef = useRef<number>(interruptSeq);
  const prevUserVoicePhaseRef = useRef<UserVoiceSubtitleState["phase"] | null>(
    null
  );

  const getProgressRef = useRef(getPlaybackProgress);
  getProgressRef.current = getPlaybackProgress;
  const getBoundaryRef = useRef(getBoundaryCharIndex);
  getBoundaryRef.current = getBoundaryCharIndex;
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const clearFadeTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (fadeOutTimerRef.current !== null) {
      clearTimeout(fadeOutTimerRef.current);
      fadeOutTimerRef.current = null;
    }
  }, []);

  const clearSyncInterval = useCallback(() => {
    if (syncIntervalRef.current !== null) {
      clearInterval(syncIntervalRef.current);
      syncIntervalRef.current = null;
    }
  }, []);

  const clearChunkSwapTimer = useCallback(() => {
    if (chunkSwapTimerRef.current !== null) {
      clearTimeout(chunkSwapTimerRef.current);
      chunkSwapTimerRef.current = null;
    }
    pendingSwapRef.current = null;
  }, []);

  const clearAllTimers = useCallback(() => {
    clearSyncInterval();
    clearFadeTimers();
    clearChunkSwapTimer();
  }, [clearChunkSwapTimer, clearFadeTimers, clearSyncInterval]);

  const clearCaptionNow = useCallback(() => {
    clearAllTimers();
    sessionRef.current = null;
    setCaption(null);
  }, [clearAllTimers]);

  const scheduleFadeOut = useCallback(
    (holdMs: number) => {
      clearFadeTimers();
      holdTimerRef.current = setTimeout(() => {
        holdTimerRef.current = null;
        if (reducedMotionRef.current) {
          sessionRef.current = null;
          setCaption(null);
          return;
        }
        setCaption((prev) => (prev ? { ...prev, fadingOut: true } : null));
        fadeOutTimerRef.current = setTimeout(() => {
          fadeOutTimerRef.current = null;
          sessionRef.current = null;
          setCaption(null);
        }, FADE_OUT_MS);
      }, holdMs);
    },
    [clearFadeTimers]
  );

  const applyChunkDisplay = useCallback(
    (
      meta: Omit<
        SyncedCaptionState,
        "displayText" | "chunkIndex" | "chunkTotal" | "chunkFading" | "fadingOut"
      >,
      displayText: string,
      chunkIndex: number,
      chunkTotal: number
    ) => {
      const current = captionRef.current;

      if (
        !current ||
        current.sourceKey !== meta.sourceKey ||
        reducedMotionRef.current
      ) {
        clearChunkSwapTimer();
        setCaption({
          ...meta,
          displayText,
          chunkIndex,
          chunkTotal,
          chunkFading: false,
          fadingOut: false,
        });
        return;
      }

      if (current.chunkIndex === chunkIndex) {
        if (
          current.displayText !== displayText ||
          current.chunkTotal !== chunkTotal ||
          current.recordingSeconds !== meta.recordingSeconds ||
          current.fadingOut
        ) {
          setCaption({
            ...meta,
            displayText,
            chunkIndex,
            chunkTotal,
            chunkFading: current.chunkFading,
            fadingOut: false,
          });
        }
        return;
      }

      // Already transitioning to this exact chunk; let the in-flight timer finish
      if (
        pendingSwapRef.current &&
        pendingSwapRef.current.sourceKey === meta.sourceKey &&
        pendingSwapRef.current.chunkIndex === chunkIndex &&
        chunkSwapTimerRef.current !== null
      ) {
        return;
      }

      clearChunkSwapTimer();
      pendingSwapRef.current = { sourceKey: meta.sourceKey, chunkIndex };
      setCaption((prev) =>
        prev ? { ...prev, chunkFading: true, fadingOut: false } : prev
      );

      chunkSwapTimerRef.current = setTimeout(() => {
        chunkSwapTimerRef.current = null;
        pendingSwapRef.current = null;
        setCaption({
          ...meta,
          displayText,
          chunkIndex,
          chunkTotal,
          chunkFading: false,
          fadingOut: false,
        });
      }, CHUNK_FADE_HALF_MS);
    },
    [clearChunkSwapTimer]
  );

  const startEstimatedSession = useCallback(
    (params: {
      sourceKey: string;
      speakerName: string;
      isYou: boolean;
      isAi: boolean;
      text: string;
      followTailOnAppend?: boolean;
    }) => {
      const chunks = splitCaptionChunks(params.text, { maxChunkChars });
      if (chunks.length === 0) return;

      clearFadeTimers();

      const existing = sessionRef.current;
      const isSameSourceGrow =
        existing !== null &&
        existing.sourceKey === params.sourceKey &&
        params.text.length >= existing.fullText.length;

      const totalDurationMs = estimateSpeechDurationMs(params.text);

      if (isSameSourceGrow) {
        existing.fullText = params.text;
        existing.chunks = chunks;
        existing.durationMs = Math.max(existing.durationMs, totalDurationMs);
        existing.followTail = Boolean(params.followTailOnAppend);
      } else {
        clearSyncInterval();
        clearChunkSwapTimer();
        sessionRef.current = {
          sourceKey: params.sourceKey,
          speakerName: params.speakerName,
          isYou: params.isYou,
          isAi: params.isAi,
          mode: chunks.length > 1 ? "estimated" : "static",
          fullText: params.text,
          chunks,
          startedAtMs: Date.now(),
          durationMs: totalDurationMs,
          followTail: false,
        };
      }

      const session = sessionRef.current;
      if (!session) return;

      if (session.chunks.length <= 1) {
        clearSyncInterval();
        applyChunkDisplay(
          {
            sourceKey: session.sourceKey,
            speakerName: session.speakerName,
            isYou: session.isYou,
            isAi: session.isAi,
            mode: "static",
          },
          session.chunks[0].text,
          0,
          1
        );
        scheduleFadeOut(SHORT_STATIC_HOLD_MS);
        return;
      }

      const tick = () => {
        const s = sessionRef.current;
        if (!s || s.sourceKey !== params.sourceKey) return;

        const elapsedMs = Date.now() - s.startedAtMs;
        const active = pickActiveCaptionChunk({
          chunks: s.chunks,
          progress: null,
          elapsedMs,
          totalDurationMs: s.durationMs,
          followTail: s.followTail,
        });
        if (!active) return;

        applyChunkDisplay(
          {
            sourceKey: s.sourceKey,
            speakerName: s.speakerName,
            isYou: s.isYou,
            isAi: s.isAi,
            mode: "estimated",
          },
          active.text,
          active.index,
          active.total
        );

        if (elapsedMs >= s.durationMs) {
          clearSyncInterval();
          scheduleFadeOut(POST_SPEECH_HOLD_MS);
        }
      };

      tick();
      if (syncIntervalRef.current === null) {
        syncIntervalRef.current = setInterval(tick, SYNC_TICK_MS);
      }
    },
    [
      applyChunkDisplay,
      clearChunkSwapTimer,
      clearFadeTimers,
      clearSyncInterval,
      maxChunkChars,
      scheduleFadeOut,
    ]
  );

  // Cleanup all timers/intervals on unmount
  useEffect(() => {
    return () => {
      clearAllTimers();
      sessionRef.current = null;
    };
  }, [clearAllTimers]);

  // Immediate clear when speech is interrupted (Skip Speaker, speaker change, mute, mic start)
  useEffect(() => {
    if (interruptSeq !== prevInterruptSeqRef.current) {
      prevInterruptSeqRef.current = interruptSeq;
      prevActiveSpeechRef.current = null;
      clearCaptionNow();
    }
  }, [interruptSeq, clearCaptionNow]);

  // 1. Live user voice recording / transcribing / STT submission takes priority
  useEffect(() => {
    const prevPhase = prevUserVoicePhaseRef.current;
    prevUserVoicePhaseRef.current = userVoiceState?.phase ?? null;

    if (!userVoiceState) {
      if (prevPhase === "recording" || prevPhase === "transcribing") {
        clearCaptionNow();
      }
      return;
    }

    const label = userName ? `${userName} (You)` : "You";

    if (userVoiceState.phase === "recording") {
      clearAllTimers();
      sessionRef.current = null;
      const chunks = splitCaptionChunks(userVoiceState.text, { maxChunkChars });
      const active =
        chunks.length > 0 ? chunks[chunks.length - 1] : { text: "" };
      applyChunkDisplay(
        {
          sourceKey: "user-rec",
          speakerName: label,
          isYou: true,
          isAi: false,
          mode: "user-recording",
          recordingSeconds: userVoiceState.recordingSeconds,
        },
        active.text,
        Math.max(0, chunks.length - 1),
        Math.max(1, chunks.length)
      );
    } else if (userVoiceState.phase === "transcribing") {
      clearAllTimers();
      sessionRef.current = null;
      applyChunkDisplay(
        {
          sourceKey: "user-stt",
          speakerName: label,
          isYou: true,
          isAi: false,
          mode: "user-transcribing",
        },
        userVoiceState.text,
        0,
        1
      );
    } else if (userVoiceState.phase === "submitted") {
      startEstimatedSession({
        sourceKey: `user-sub-${userVoiceState.updatedAtMs}`,
        speakerName: label,
        isYou: true,
        isAi: false,
        text: userVoiceState.text,
      });
    }
  }, [
    userVoiceState,
    userName,
    maxChunkChars,
    applyChunkDisplay,
    clearAllTimers,
    clearCaptionNow,
    startEstimatedSession,
  ]);

  // 2. Active AI speech synced in chunks to audio playback progress / boundary events
  useEffect(() => {
    const prev = prevActiveSpeechRef.current;
    prevActiveSpeechRef.current = activeSpeech;

    if (activeSpeech) {
      clearFadeTimers();

      const chunks = splitCaptionChunks(activeSpeech.text, { maxChunkChars });
      if (chunks.length === 0) {
        clearCaptionNow();
        return;
      }

      const sourceKey = `ai-${activeSpeech.turnId}`;
      const resolvedDurationMs =
        activeSpeech.durationSeconds && activeSpeech.durationSeconds > 0
          ? activeSpeech.durationSeconds * 1000
          : estimateSpeechDurationMs(activeSpeech.text);

      const isStreamingAppend =
        prev !== null &&
        prev.turnId === activeSpeech.turnId &&
        sessionRef.current?.sourceKey === sourceKey;

      if (isStreamingAppend && sessionRef.current) {
        const grew = activeSpeech.text.length > sessionRef.current.fullText.length;
        sessionRef.current.fullText = activeSpeech.text;
        sessionRef.current.chunks = chunks;
        sessionRef.current.durationMs = Math.max(
          sessionRef.current.durationMs,
          resolvedDurationMs
        );
        if (grew) {
          sessionRef.current.followTail = true;
        }
      } else {
        clearSyncInterval();
        clearChunkSwapTimer();
        sessionRef.current = {
          sourceKey,
          speakerName: activeSpeech.speakerName,
          isYou: false,
          isAi: true,
          mode: "ai-audio",
          fullText: activeSpeech.text,
          chunks,
          startedAtMs: activeSpeech.startedAtMs || Date.now(),
          durationMs: resolvedDurationMs,
          followTail: false,
        };
      }

      const tickAi = () => {
        const s = sessionRef.current;
        if (!s || s.sourceKey !== sourceKey) return;

        const progress = getProgressRef.current();
        const boundaryCharIndex = getBoundaryRef.current?.() ?? null;
        const elapsedMs = Date.now() - s.startedAtMs;

        const active = pickActiveCaptionChunk({
          chunks: s.chunks,
          progress,
          elapsedMs,
          totalDurationMs: s.durationMs,
          boundaryCharIndex,
          followTail: s.followTail && progress === null,
        });
        if (!active) return;

        applyChunkDisplay(
          {
            sourceKey: s.sourceKey,
            speakerName: s.speakerName,
            isYou: false,
            isAi: true,
            mode: "ai-audio",
          },
          active.text,
          active.index,
          active.total
        );
      };

      tickAi();
      clearSyncInterval();
      syncIntervalRef.current = setInterval(tickAi, SYNC_TICK_MS);
      return () => clearSyncInterval();
    }

    // Active AI speech ended naturally -> hold final chunk briefly (~1.5s) then fade out
    if (prev && !activeSpeech) {
      clearSyncInterval();
      const chunks = splitCaptionChunks(prev.text, { maxChunkChars });
      if (chunks.length > 0) {
        const lastIdx = chunks.length - 1;
        applyChunkDisplay(
          {
            sourceKey: `ai-${prev.turnId}`,
            speakerName: prev.speakerName,
            isYou: false,
            isAi: true,
            mode: "ai-audio",
          },
          chunks[lastIdx].text,
          lastIdx,
          chunks.length
        );
      }
      scheduleFadeOut(POST_SPEECH_HOLD_MS);
    }
  }, [
    activeSpeech,
    maxChunkChars,
    applyChunkDisplay,
    clearCaptionNow,
    clearChunkSwapTimer,
    clearFadeTimers,
    clearSyncInterval,
    scheduleFadeOut,
  ]);

  // 3. Fallback for human turns, AI turns when muted/autoplay-blocked, and streamed updates
  useEffect(() => {
    if (welcomeCount > lastWelcomeRef.current) {
      lastWelcomeRef.current = welcomeCount;
      const lastEntry =
        transcript.length > 0 ? transcript[transcript.length - 1] : null;
      lastSeenTurnIdRef.current = lastEntry ? lastEntry.turn_id : 0;
      lastSeenTextLenRef.current = lastEntry ? lastEntry.text.length : 0;
      return;
    }

    if (transcript.length === 0) return;

    const latest = transcript[transcript.length - 1];
    const isNewTurn = latest.turn_id > lastSeenTurnIdRef.current;
    const isStreamedGrowth =
      latest.turn_id === lastSeenTurnIdRef.current &&
      latest.text.length > lastSeenTextLenRef.current;

    if (!isNewTurn && !isStreamedGrowth) return;

    lastSeenTurnIdRef.current = latest.turn_id;
    lastSeenTextLenRef.current = latest.text.length;

    // Active AI speech owns the caption when audio playback isn't muted/blocked
    if (latest.is_ai && !aiMuted && !autoplayBlocked) {
      return;
    }

    // Don't interrupt live user mic recording
    if (userVoiceState?.phase === "recording") {
      return;
    }

    startEstimatedSession({
      sourceKey: `turn-${latest.turn_id}`,
      speakerName: latest.name,
      isYou: false,
      isAi: latest.is_ai,
      text: latest.text,
      followTailOnAppend: isStreamedGrowth,
    });
  }, [
    transcript,
    welcomeCount,
    aiMuted,
    autoplayBlocked,
    userVoiceState?.phase,
    startEstimatedSession,
  ]);

  return caption;
}

