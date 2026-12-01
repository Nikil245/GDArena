"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, transcribeAudio } from "@/lib/api";
import { connectMicStream } from "@/lib/audioLevel";
import { formatSttRateLimitMessage } from "@/lib/serviceStatus";
import { unlockAudio } from "@/lib/speech";

const MIN_AUDIO_BYTES = 200;

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

export interface UserVoiceSubtitleState {
  phase: "recording" | "transcribing" | "submitted";
  text: string;
  recordingSeconds: number;
  updatedAtMs: number;
}

export interface UseTurnRecorderOptions {
  isMyTurn: boolean;
  disabled: boolean;
  turnRemainingSeconds: number | null;
  onSubmitTurn: (text: string, source?: "text" | "voice") => void;
  onRecordingChange?: (recording: boolean) => void;
  onSubtitleStateChange?: (state: UserVoiceSubtitleState | null) => void;
}

export interface UseTurnRecorderResult {
  recording: boolean;
  recordingSeconds: number;
  transcribing: boolean;
  voiceError: string | null;
  voiceRateLimited: boolean;
  startRecording: () => Promise<void>;
  stopAndSubmitRecording: () => void;
  clearVoiceError: () => void;
}

export function useTurnRecorder({
  isMyTurn,
  disabled,
  turnRemainingSeconds,
  onSubmitTurn,
  onRecordingChange,
  onSubtitleStateChange,
}: UseTurnRecorderOptions): UseTurnRecorderResult {
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceRateLimited, setVoiceRateLimited] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micDisconnectRef = useRef<(() => void) | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardOnStopRef = useRef(false);
  const onSubtitleStateChangeRef = useRef(onSubtitleStateChange);
  onSubtitleStateChangeRef.current = onSubtitleStateChange;

  const stopStreamTracks = useCallback(() => {
    if (micDisconnectRef.current) {
      micDisconnectRef.current();
      micDisconnectRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    onRecordingChange?.(recording);
  }, [recording, onRecordingChange]);

  useEffect(() => {
    if (!recording) {
      setRecordingSeconds(0);
      return;
    }
    const id = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [recording]);

  // Publish live recording / transcribing phase to optional subtitle consumer
  useEffect(() => {
    if (recording) {
      onSubtitleStateChangeRef.current?.({
        phase: "recording",
        text: "Listening… speak into your microphone",
        recordingSeconds,
        updatedAtMs: Date.now(),
      });
    } else if (transcribing) {
      onSubtitleStateChangeRef.current?.({
        phase: "transcribing",
        text: "Transcribing your turn…",
        recordingSeconds: 0,
        updatedAtMs: Date.now(),
      });
    }
  }, [recording, recordingSeconds, transcribing]);

  useEffect(() => {
    return () => {
      discardOnStopRef.current = true;
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // Ignore
        }
      }
      stopStreamTracks();
    };
  }, [stopStreamTracks]);

  useEffect(() => {
    if (!isMyTurn) {
      setVoiceError(null);
      setVoiceRateLimited(false);
    }
  }, [isMyTurn]);

  useEffect(() => {
    if (!isMyTurn && recording) {
      discardOnStopRef.current = true;
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // Ignore
        }
      }
      setRecording(false);
      stopStreamTracks();
      onSubtitleStateChangeRef.current?.(null);
    }
  }, [isMyTurn, recording, stopStreamTracks]);

  useEffect(() => {
    if (
      recording &&
      isMyTurn &&
      turnRemainingSeconds !== null &&
      turnRemainingSeconds <= 1
    ) {
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        discardOnStopRef.current = false;
        rec.stop();
      }
    }
  }, [recording, isMyTurn, turnRemainingSeconds]);

  const stopAndSubmitRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      discardOnStopRef.current = false;
      rec.stop();
    }
  }, []);

  const clearVoiceError = useCallback(() => {
    setVoiceError(null);
    setVoiceRateLimited(false);
  }, []);

  const startRecording = useCallback(async () => {
    if (!isMyTurn || disabled || transcribing || recording) return;
    unlockAudio();
    setVoiceError(null);
    setVoiceRateLimited(false);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceError(
        "Microphone recording is not supported in this browser. Use text input instead."
      );
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setVoiceError(
          "Microphone permission was denied. Allow mic access in your browser settings or use text instead."
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setVoiceError(
          "No microphone was found on this device. Connect a mic or use text instead."
        );
      } else {
        setVoiceError("Could not access your microphone.");
      }
      return;
    }

    streamRef.current = stream;
    micDisconnectRef.current = connectMicStream(stream);
    chunksRef.current = [];
    discardOnStopRef.current = false;

    const mimeType = pickRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      stopStreamTracks();
      setVoiceError("Could not initialise audio recorder in this browser.");
      return;
    }

    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      setRecording(false);
      stopStreamTracks();
      recorderRef.current = null;

      if (discardOnStopRef.current) {
        chunksRef.current = [];
        onSubtitleStateChangeRef.current?.(null);
        return;
      }

      const blobType = recorder.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunksRef.current, { type: blobType });
      chunksRef.current = [];

      if (blob.size < MIN_AUDIO_BYTES) {
        setVoiceError(
          "Recording was empty. Click the microphone and speak clearly."
        );
        onSubtitleStateChangeRef.current?.(null);
        return;
      }

      setTranscribing(true);
      setVoiceError(null);
      setVoiceRateLimited(false);
      try {
        const res = await transcribeAudio(blob, "en");
        const cleaned = res.text.trim();
        if (!cleaned) {
          setVoiceError("No speech detected. Please try speaking again.");
          onSubtitleStateChangeRef.current?.(null);
          return;
        }
        onSubtitleStateChangeRef.current?.({
          phase: "submitted",
          text: cleaned,
          recordingSeconds: 0,
          updatedAtMs: Date.now(),
        });
        onSubmitTurn(cleaned, "voice");
      } catch (err) {
        onSubtitleStateChangeRef.current?.(null);
        if (err instanceof ApiError && err.code === "stt_rate_limited") {
          setVoiceRateLimited(true);
          setVoiceError(formatSttRateLimitMessage(err.retryAfterSeconds));
        } else if (err instanceof ApiError) {
          setVoiceRateLimited(false);
          setVoiceError(err.message);
        } else {
          setVoiceRateLimited(false);
          setVoiceError("Transcription failed. Please try again.");
        }
      } finally {
        setTranscribing(false);
      }
    };

    recorder.start(250);
    setRecording(true);
  }, [
    isMyTurn,
    disabled,
    transcribing,
    recording,
    stopStreamTracks,
    onSubmitTurn,
  ]);

  return {
    recording,
    recordingSeconds,
    transcribing,
    voiceError,
    voiceRateLimited,
    startRecording,
    stopAndSubmitRecording,
    clearVoiceError,
  };
}

