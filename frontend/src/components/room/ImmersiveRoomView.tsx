"use client";

import {
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crosshair,
  Hand,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  LogOut,
  Maximize2,
  MessageSquare,
  MessageSquareText,
  Mic,
  Minimize2,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Square,
  Timer,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { LeaderboardPanel } from "@/components/LeaderboardPanel";
import { ModeratorPanel } from "@/components/ModeratorPanel";
import { RoundTable2D } from "@/components/RoundTable2D";
import { RoomServiceStatusBanner } from "@/components/ServiceStatusBanner";
import { TranscriptPanel } from "@/components/TranscriptPanel";
import type { TagSafeInsets } from "@/components/table3d/ConferenceRoomScene";
import { Table3DErrorBoundary } from "@/components/table3d/Table3DErrorBoundary";
import {
  detectWebGLCapability,
  type WebGLCapabilityResult,
} from "@/components/table3d/webgl";
import type { UseAiSpeechResult } from "@/hooks/useAiSpeech";
import { computeMobileViewport, useIsMobile } from "@/hooks/useIsMobile";
import type {
  RoomSocketActions,
  RoomSocketState,
} from "@/hooks/useRoomSocket";
import {
  useTurnRecorder,
  type UserVoiceSubtitleState,
} from "@/hooks/useTurnRecorder";
import { formatCategory, formatScore, formatSeconds } from "@/lib/format";
import { unlockAudio } from "@/lib/speech";
import {
  loadGraphicsQuality,
  loadRotateHintDismissed,
  loadTableViewMode,
  saveGraphicsQuality,
  saveRotateHintDismissed,
  saveTableViewMode,
  type GraphicsQuality,
  type TableViewMode,
} from "@/lib/storage";
import type { RoomSnapshot } from "@/lib/types";
import "@/styles/immersive-hud.css";
import { BottomActionsMobile } from "./BottomActionsMobile";
import { CaptionOverlay } from "./CaptionOverlay";
import { ImmersiveDrawer } from "./ImmersiveDrawer";
import { MobileDrawer } from "./MobileDrawer";
import { TopBarMobile } from "./TopBarMobile";

const DiscussionTable3D = dynamic(
  () =>
    import("@/components/table3d/DiscussionTable3D").then(
      (mod) => mod.DiscussionTable3D
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#3B3026] text-xs font-medium text-slate-300">
        Loading 3D Discussion Room...
      </div>
    ),
  }
);

const MAX_TURN_CHARS = 2000;
const SCORE_TOAST_DURATION_MS = 3_000;

type DrawerTab = "transcript" | "leaderboard" | "moderator" | null;

export interface ImmersiveRoomViewProps {
  roomCode: string;
  state: RoomSocketState;
  snapshot: RoomSnapshot;
  actions: RoomSocketActions;
  aiSpeech: UseAiSpeechResult;
  isHumanRecording: boolean;
  onHumanRecordingChange: (recording: boolean) => void;
  onSwitchToDashboard: () => void;
}

function getRoleLabel(role: "player" | "moderator", canModerate: boolean): string {
  if (role === "moderator") return "Moderator";
  return canModerate ? "Host" : "Player";
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function ImmersiveRoomView({
  roomCode,
  state,
  snapshot,
  actions,
  aiSpeech,
  isHumanRecording,
  onHumanRecordingChange,
  onSwitchToDashboard,
}: ImmersiveRoomViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const [mounted, setMounted] = useState(false);
  const [tableViewMode, setTableViewMode] = useState<TableViewMode>("3d");
  const [hasMounted3D, setHasMounted3D] = useState(false);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>("high");
  const [webglCapability, setWebglCapability] =
    useState<WebGLCapabilityResult | null>(null);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const [sceneRetryKey, setSceneRetryKey] = useState(0);
  const webglCapabilityRef = useRef<WebGLCapabilityResult | null>(null);
  webglCapabilityRef.current = webglCapability;
  const { isMobile, isPortraitMobile, isLandscapeMobile, isShortViewport } =
    useIsMobile();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [rotateHintDismissed, setRotateHintDismissed] = useState(true);

  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [resetCameraSignal, setResetCameraSignal] = useState(0);
  const [focusSpeakerSignal, setFocusSpeakerSignal] = useState(0);

  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [topicExpanded, setTopicExpanded] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const [textMode, setTextMode] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [userVoiceSubtitle, setUserVoiceSubtitle] =
    useState<UserVoiceSubtitleState | null>(null);

  // Per-participant short score toasts (auto-dismiss after 3s)
  const [scoreToasts, setScoreToasts] = useState<Map<number, string>>(
    () => new Map()
  );
  const seenScoredTurnIdsRef = useRef<Set<number>>(new Set());
  const lastWelcomeCountForScoresRef = useRef<number>(0);
  const toastTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const you = state.you;
  const isDisconnected = state.status !== "connected";
  const canModerate = Boolean(you?.can_moderate);
  const llmExhausted = state.serviceStatus.llmState === "exhausted";
  const isLobby = snapshot.room.status === "lobby";
  const isRunning = snapshot.room.status === "running";

  const isMyTurn = Boolean(
    you &&
      snapshot.current_speaker !== null &&
      snapshot.current_speaker.participant_id === you.id
  );
  const myQueueIndex = you
    ? snapshot.queue.findIndex((q) => q.participant_id === you.id)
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
    disabled: isDisconnected || !isRunning,
    turnRemainingSeconds: snapshot.timer.turn_remaining_seconds,
    onSubmitTurn: actions.submitTurn,
    onRecordingChange: onHumanRecordingChange,
    onSubtitleStateChange: setUserVoiceSubtitle,
  });

  // Mount-time capabilities, media queries & preferences
  useEffect(() => {
    setTableViewMode(loadTableViewMode());
    const capability = detectWebGLCapability();
    setWebglCapability(capability);
    if (!capability.supported) {
      setFailureReason(capability.reason ?? "WebGL unavailable");
    }
    setRotateHintDismissed(loadRotateHintDismissed());

    const canFullscreen = Boolean(
      typeof document !== "undefined" &&
        document.fullscreenEnabled &&
        typeof document.documentElement.requestFullscreen === "function"
    );
    setFullscreenSupported(canFullscreen);

    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const initialViewport = computeMobileViewport(
      window.innerWidth,
      window.innerHeight
    );

    setGraphicsQuality(
      loadGraphicsQuality(initialViewport.isMobile, capability.isSoftwareRenderer)
    );

    const syncMotion = () => setReducedMotion(motionMq.matches);
    const syncFullscreen = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));

    syncMotion();
    syncFullscreen();
    setMounted(true);

    motionMq.addEventListener?.("change", syncMotion);
    document.addEventListener("fullscreenchange", syncFullscreen);

    return () => {
      motionMq.removeEventListener?.("change", syncMotion);
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

  // Keep desktop and mobile drawer states mutually exclusive across viewport resizes
  useEffect(() => {
    if (isMobile) {
      setActiveDrawer(null);
    } else {
      setMobileDrawerOpen(false);
    }
  }, [isMobile]);

  // Cleanup score toast timers on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Detect newly scored turns and show a brief (3s) flat toast above the speaker
  useEffect(() => {
    if (state.welcomeCount > lastWelcomeCountForScoresRef.current) {
      lastWelcomeCountForScoresRef.current = state.welcomeCount;
      seenScoredTurnIdsRef.current = new Set(
        snapshot.transcript
          .filter((e) => e.turn_score !== null)
          .map((e) => e.turn_id)
      );
      return;
    }

    const newlyScored = snapshot.transcript.filter(
      (e) => e.turn_score !== null && !seenScoredTurnIdsRef.current.has(e.turn_id)
    );
    if (newlyScored.length === 0) return;

    newlyScored.forEach((entry) => {
      seenScoredTurnIdsRef.current.add(entry.turn_id);
      const label = `${entry.name} ${formatScore(entry.turn_score)}/10`;

      setScoreToasts((prev) => {
        const next = new Map(prev);
        next.set(entry.participant_id, label);
        return next;
      });

      const prevTimer = toastTimersRef.current.get(entry.participant_id);
      if (prevTimer) clearTimeout(prevTimer);

      const timer = setTimeout(() => {
        toastTimersRef.current.delete(entry.participant_id);
        setScoreToasts((prev) => {
          if (!prev.has(entry.participant_id)) return prev;
          const next = new Map(prev);
          next.delete(entry.participant_id);
          return next;
        });
      }, SCORE_TOAST_DURATION_MS);

      toastTimersRef.current.set(entry.participant_id, timer);
    });
  }, [snapshot.transcript, state.welcomeCount]);

  const toggleFullscreen = useCallback(async () => {
    if (!fullscreenSupported) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        const target = containerRef.current ?? document.documentElement;
        await target.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection (e.g. iframe policy)
    }
  }, [fullscreenSupported]);

  // Keyboard shortcut: F toggles browser fullscreen when not typing in an input
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "f" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isEditableElement(event.target)
      ) {
        if (fullscreenSupported) {
          event.preventDefault();
          void toggleFullscreen();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreenSupported, toggleFullscreen]);

  const handleSceneFailure = useCallback((reason?: string) => {
    const resolvedReason = reason?.trim() || "WebGL context lost";
    console.warn("[GDArena 3D] Falling back to 2D table:", {
      reason: resolvedReason,
      renderer: webglCapabilityRef.current?.renderer ?? null,
    });
    setSceneFailed(true);
    setHasMounted3D(false);
    setFailureReason(resolvedReason);
  }, []);

  const handleSoftwareRendererDetected = useCallback(
    (renderer: string | null) => {
      setGraphicsQuality("low");
      setWebglCapability((prev) =>
        prev
          ? {
              ...prev,
              isSoftwareRenderer: true,
              renderer: prev.renderer ?? renderer,
            }
          : prev
      );
    },
    []
  );

  const webglSupported = webglCapability?.supported ?? true;
  const canRender3D = webglSupported && !sceneFailed;

  const handleSelectTableView = useCallback(
    (mode: TableViewMode) => {
      if (mode === "3d" && (!webglSupported || sceneFailed)) {
        const capability = detectWebGLCapability();
        setWebglCapability(capability);
        if (capability.supported) {
          setSceneFailed(false);
          setFailureReason(null);
          if (capability.isSoftwareRenderer) {
            setGraphicsQuality("low");
          }
          setSceneRetryKey((k) => k + 1);
          setTableViewMode("3d");
          saveTableViewMode("3d");
        } else {
          setFailureReason(capability.reason ?? "WebGL unavailable");
          setTableViewMode("3d");
        }
        return;
      }
      setTableViewMode(mode);
      saveTableViewMode(mode);
    },
    [webglSupported, sceneFailed]
  );

  const handleSelectQuality = useCallback((next: GraphicsQuality) => {
    setGraphicsQuality(next);
    saveGraphicsQuality(next);
  }, []);

  const handleToggleQuality = useCallback(() => {
    setGraphicsQuality((prev) => {
      const next: GraphicsQuality =
        prev === "high" ? "medium" : prev === "medium" ? "low" : "high";
      saveGraphicsQuality(next);
      return next;
    });
  }, []);

  const handleAutoDowngradeQuality = useCallback(() => {
    setGraphicsQuality((prev) => {
      if (prev === "low") return prev;
      return prev === "high" ? "medium" : "low";
    });
  }, []);

  const handleSkipSpeaker = useCallback(() => {
    aiSpeech.stopCurrentSpeech();
    actions.skipSpeaker();
  }, [aiSpeech, actions]);

  const drawerActions = useMemo(
    () => ({ ...actions, skipSpeaker: handleSkipSpeaker }),
    [actions, handleSkipSpeaker]
  );

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const copyJoinLink = async () => {
    try {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      await navigator.clipboard.writeText(`${origin}/join?code=${roomCode}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const dismissRotateHint = () => {
    setRotateHintDismissed(true);
    saveRotateHintDismissed();
  };

  const submitTypedTurn = () => {
    const trimmed = draftText.trim();
    if (!trimmed || !isMyTurn || isDisconnected) return;
    actions.submitTurn(trimmed, "text");
    setDraftText("");
  };

  const handleTextFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitTypedTurn();
  };

  const handleTextKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitTypedTurn();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setTextMode(false);
    }
  };

  const showing3D = mounted && tableViewMode === "3d" && canRender3D;
  const fallbackNotice = mounted && tableViewMode === "3d" && !canRender3D;

  // Latch 3D mounted once shown so toggling 3D <-> 2D hides/pauses the Canvas
  // without destroying WebGL context or re-mounting characters.
  useEffect(() => {
    if (showing3D && !hasMounted3D) {
      setHasMounted3D(true);
    }
  }, [showing3D, hasMounted3D]);
  const hasActiveSpeaker = Boolean(
    (aiSpeech.aiSpeakingParticipantId !== null && !llmExhausted) ||
      (snapshot.current_speaker !== null &&
        !(snapshot.current_speaker.is_ai && llmExhausted))
  );

  const isLowTime = isRunning && snapshot.timer.remaining_seconds <= 60;
  const isLowTurn =
    isRunning &&
    snapshot.timer.turn_remaining_seconds !== null &&
    snapshot.timer.turn_remaining_seconds < 10;

  const showTurnLimit =
    snapshot.timer.turn_limit_seconds !== null ||
    (snapshot.current_speaker !== null &&
      snapshot.timer.turn_remaining_seconds !== null);

  const turnLimitDisplay =
    snapshot.current_speaker && snapshot.timer.turn_remaining_seconds !== null
      ? formatSeconds(snapshot.timer.turn_remaining_seconds)
      : formatSeconds(snapshot.timer.turn_limit_seconds ?? 60);

  const players = useMemo(
    () => snapshot.participants.filter((p) => p.role === "player"),
    [snapshot.participants]
  );

  // Safe tag insets so projected 3D name tags never collide with floating HUD cards
  const safeInsets = useMemo<TagSafeInsets>(() => {
    if (isLandscapeMobile) {
      return { top: 56, bottom: 90, left: 16, right: 16 };
    }
    if (isMobile) {
      return { top: 68, bottom: 118, left: 16, right: 16 };
    }
    if (isShortViewport) {
      return { top: 118, bottom: 108, left: 32, right: 32 };
    }
    return { top: 174, bottom: 166, left: 48, right: 48 };
  }, [isLandscapeMobile, isMobile, isShortViewport]);

  const handleExitToDashboard = useCallback(() => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {
        // Ignore
      });
    }
    onSwitchToDashboard();
  }, [onSwitchToDashboard]);

  const connectionDotClass =
    state.status === "connected"
      ? "bg-[var(--hud-success)]"
      : state.status === "reconnecting"
      ? "bg-amber-400"
      : "bg-red-500";

  const connectionLabel =
    state.status === "connected"
      ? "Connected"
      : state.status === "reconnecting"
      ? "Reconnecting…"
      : state.status === "error"
      ? "Disconnected"
      : "Connecting…";

  const fallback2D = (
    <div
      className={`flex h-full w-full flex-col items-center justify-center overflow-y-auto bg-page px-3 sm:px-6 ${
        isMobile
          ? "pb-24 pt-16"
          : isShortViewport
          ? "pb-28 pt-28"
          : "pb-44 pt-44 sm:pb-48 sm:pt-48"
      }`}
    >
      <div className="w-full max-w-4xl">
        {fallbackNotice && (
          <div className="mb-3 flex flex-wrap items-center justify-center gap-2 rounded-[6px] border border-line bg-surface px-3 py-1.5 text-center text-caption text-ink-secondary">
            <span>
              3D view unavailable (
              {failureReason ?? "WebGL unavailable"}) — showing 2D table.
            </span>
            <button
              type="button"
              onClick={() => handleSelectTableView("3d")}
              className="ui-focus rounded border border-line-strong px-2 py-0.5 text-[11px] font-semibold text-ink hover:bg-subtle"
            >
              Retry 3D
            </button>
          </div>
        )}
        <div className="ui-card p-3 sm:p-4">
          <RoundTable2D
            room={snapshot.room}
            participants={snapshot.participants}
            currentSpeaker={snapshot.current_speaker}
            ttsSpeakingParticipantId={aiSpeech.aiSpeakingParticipantId}
            aiPaused={llmExhausted}
            queue={snapshot.queue}
            youId={you?.id ?? null}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={containerRef}
      data-hud-solid={graphicsQuality === "low" ? "true" : undefined}
      className="immersive-hud-root relative h-[100dvh] w-full overflow-hidden bg-[#3B3026] text-[var(--hud-text)]"
    >
      {/* Full-viewport 3D (kept mounted & paused across 3D <-> 2D toggles) + 2D view */}
      <div className="absolute inset-0 z-0">
        {!mounted && (
          <div className="flex h-full w-full items-center justify-center bg-[#3B3026] text-xs font-medium text-slate-300">
            Preparing Discussion Room…
          </div>
        )}

        {mounted && canRender3D && (showing3D || hasMounted3D) && (
          <div
            aria-hidden={!showing3D}
            className={
              showing3D
                ? "absolute inset-0 z-0"
                : "pointer-events-none invisible absolute inset-0 z-0"
            }
          >
            <Table3DErrorBoundary
              key={sceneRetryKey}
              fallback={fallback2D}
              onError={handleSceneFailure}
            >
              <DiscussionTable3D
                room={snapshot.room}
                participants={snapshot.participants}
                currentSpeaker={snapshot.current_speaker}
                ttsSpeakingParticipantId={aiSpeech.aiSpeakingParticipantId}
                isHumanRecording={isHumanRecording}
                aiPaused={llmExhausted}
                queue={snapshot.queue}
                youId={you?.id ?? null}
                isCompact={isMobile}
                immersive
                paused={!showing3D}
                graphicsQuality={graphicsQuality}
                reducedMotion={reducedMotion}
                resetCameraSignal={resetCameraSignal}
                focusSpeakerSignal={focusSpeakerSignal}
                safeInsets={safeInsets}
                scoreToasts={scoreToasts}
                onWebGLFailure={handleSceneFailure}
                onAutoDowngradeQuality={handleAutoDowngradeQuality}
                onSoftwareRendererDetected={handleSoftwareRendererDetected}
              />
            </Table3DErrorBoundary>
          </div>
        )}

        {mounted && !showing3D && (
          <div className="relative z-10 h-full w-full">{fallback2D}</div>
        )}
      </div>

      {/* Mobile overlay (< 768px & mobile landscape): full-bleed 3D with slim top bar, caption, compact bottom actions & slide-in drawer */}
      {isMobile && (
        <>
          <TopBarMobile
            timerDisplay={formatSeconds(snapshot.timer.remaining_seconds)}
            turnLimitDisplay={
              isRunning && showTurnLimit ? turnLimitDisplay : null
            }
            isLowTime={isLowTime}
            isLowTurn={isLowTurn}
            isLandscape={isLandscapeMobile}
            connectionDotClass={connectionDotClass}
            connectionLabel={connectionLabel}
            drawerOpen={mobileDrawerOpen}
            queueCount={snapshot.queue.length}
            onOpenDrawer={() => setMobileDrawerOpen(true)}
          />

          {/* Compact non-blocking floating toasts below top bar (never squeezes the 3D scene) */}
          {(state.status === "reconnecting" ||
            state.serviceStatus.llmState === "exhausted" ||
            state.serviceStatus.showBackNotice ||
            (aiSpeech.autoplayBlocked && !aiSpeech.muted) ||
            Boolean(state.lastError || aiSpeech.voiceNotice || voiceError) ||
            (isPortraitMobile && !rotateHintDismissed)) && (
            <div
              style={{
                top: "calc(max(0.5rem, env(safe-area-inset-top, 0px)) + 3rem)",
              }}
              className="hud-safe-x pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-1.5"
            >
              {state.status === "reconnecting" && (
                <div
                  role="status"
                  className="hud-surface-strong pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-[var(--hud-radius-pill)] border-amber-400/50 px-3 py-1.5 text-xs text-amber-100"
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="truncate">Reconnecting…</span>
                  </span>
                  <button
                    type="button"
                    onClick={actions.reconnectNow}
                    className="hud-btn-secondary hud-focus inline-flex h-8 shrink-0 items-center gap-1 px-2.5 text-[11px] font-medium"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              )}

              {(state.serviceStatus.llmState === "exhausted" ||
                state.serviceStatus.showBackNotice) && (
                <div className="pointer-events-auto w-full max-w-md">
                  <RoomServiceStatusBanner
                    serviceStatus={state.serviceStatus}
                    canModerate={canModerate}
                    disabled={isDisconnected}
                    onContinueWithoutAi={actions.continueWithoutAi}
                    onEndSession={actions.endGd}
                    onDismissBackNotice={actions.dismissBackNotice}
                  />
                </div>
              )}

              {aiSpeech.autoplayBlocked && !aiSpeech.muted && (
                <div className="hud-surface-strong pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-[var(--hud-radius-pill)] px-3 py-1.5 text-xs text-[var(--hud-text)]">
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                    <span className="truncate">Tap to enable AI voices</span>
                  </span>
                  <button
                    type="button"
                    onClick={aiSpeech.enableAudio}
                    className="hud-btn-primary hud-focus h-8 shrink-0 px-2.5 text-[11px] font-semibold"
                  >
                    Enable
                  </button>
                </div>
              )}

              {(state.lastError || aiSpeech.voiceNotice || voiceError) && (
                <div
                  role={voiceRateLimited ? "status" : "alert"}
                  className={`hud-surface-strong pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-[var(--hud-radius-pill)] px-3 py-1 text-xs ${
                    voiceRateLimited && !state.lastError && !aiSpeech.voiceNotice
                      ? "border-amber-400/60 text-amber-100"
                      : "border-[var(--hud-danger-border)] bg-[var(--hud-danger-bg)] text-[var(--hud-danger-text)]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {voiceRateLimited && !state.lastError ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#FCA5A5]" />
                    )}
                    <span className="truncate">
                      {state.lastError?.message ??
                        aiSpeech.voiceNotice ??
                        voiceError}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (state.lastError) actions.clearError();
                      if (aiSpeech.voiceNotice) aiSpeech.clearVoiceNotice();
                      if (voiceError) clearVoiceError();
                    }}
                    aria-label="Dismiss notice"
                    className="hud-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* One-time dismissible portrait rotate hint toast (persisted in localStorage) */}
              {isPortraitMobile && !rotateHintDismissed && (
                <div
                  role="status"
                  className="hud-pill pointer-events-auto inline-flex max-w-full items-center gap-2 py-0.5 pl-3 pr-1 text-[11px] text-[var(--hud-text)]"
                >
                  <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                  <span className="truncate">
                    Rotate phone for a wider view
                  </span>
                  <button
                    type="button"
                    onClick={dismissRotateHint}
                    aria-label="Dismiss rotate hint"
                    className="hud-focus inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] text-[var(--hud-text-muted)] hover:bg-white/10 hover:text-[var(--hud-text)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Mobile bottom overlay: compact 1-2 line caption + icon-first actions */}
          <div className="hud-safe-bottom hud-safe-x pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-1.5">
            {isRunning && (
              <CaptionOverlay
                compact
                activeSpeech={aiSpeech.activeSpeech}
                getPlaybackProgress={aiSpeech.getPlaybackProgress}
                getBoundaryCharIndex={aiSpeech.getBoundaryCharIndex}
                interruptSeq={aiSpeech.interruptSeq}
                userVoiceState={userVoiceSubtitle}
                userName={you?.name ?? null}
                transcript={snapshot.transcript}
                welcomeCount={state.welcomeCount}
                aiMuted={aiSpeech.muted}
                autoplayBlocked={aiSpeech.autoplayBlocked}
                reducedMotion={reducedMotion}
              />
            )}

            <BottomActionsMobile
              roomCode={roomCode}
              isLobby={isLobby}
              isRunning={isRunning}
              isLandscape={isLandscapeMobile}
              showing3D={showing3D}
              hasActiveSpeaker={hasActiveSpeaker}
              you={you}
              canModerate={canModerate}
              isDisconnected={isDisconnected}
              isMyTurn={isMyTurn}
              isHandRaised={isHandRaised}
              myQueueIndex={myQueueIndex}
              currentSpeaker={snapshot.current_speaker}
              recording={recording}
              recordingSeconds={recordingSeconds}
              transcribing={transcribing}
              textMode={textMode}
              draftText={draftText}
              maxTurnChars={MAX_TURN_CHARS}
              copiedLink={copiedLink}
              onCopyJoinLink={() => void copyJoinLink()}
              onStartGd={actions.startGd}
              onRaiseHand={actions.raiseHand}
              onLowerHand={() => actions.lowerHand()}
              onYieldTurn={actions.yieldTurn}
              onStartRecording={() => void startRecording()}
              onStopAndSubmitRecording={stopAndSubmitRecording}
              onToggleTextMode={() => setTextMode((v) => !v)}
              onCloseTextMode={() => setTextMode(false)}
              onDraftTextChange={setDraftText}
              onTextFormSubmit={handleTextFormSubmit}
              onTextKeyDown={handleTextKeyDown}
              onSkipSpeaker={handleSkipSpeaker}
              onResetCamera={() => setResetCameraSignal((n) => n + 1)}
              onFocusSpeaker={() => setFocusSpeakerSignal((n) => n + 1)}
            />
          </div>

          <MobileDrawer
            open={mobileDrawerOpen}
            onClose={() => setMobileDrawerOpen(false)}
            roomCode={roomCode}
            state={state}
            snapshot={snapshot}
            actions={drawerActions}
            you={you}
            roleLabel={you ? getRoleLabel(you.role, you.can_moderate) : null}
            canModerate={canModerate}
            isDisconnected={isDisconnected}
            isLobby={isLobby}
            isRunning={isRunning}
            showTurnLimit={showTurnLimit}
            turnLimitDisplay={turnLimitDisplay}
            isLowTurn={isLowTurn}
            isLowTime={isLowTime}
            showing3D={showing3D}
            canRender3D={canRender3D}
            unavailableReason={failureReason}
            graphicsQuality={graphicsQuality}
            aiMuted={aiSpeech.muted}
            fullscreenSupported={fullscreenSupported}
            isFullscreen={isFullscreen}
            textMode={textMode}
            copiedCode={copiedCode}
            copiedLink={copiedLink}
            confirmEnd={confirmEnd}
            onCopyCode={() => void copyCode()}
            onCopyJoinLink={() => void copyJoinLink()}
            onSelectTableView={handleSelectTableView}
            onSelectQuality={handleSelectQuality}
            onToggleAiMute={aiSpeech.toggleMute}
            onToggleFullscreen={() => void toggleFullscreen()}
            onToggleTextMode={() => setTextMode((v) => !v)}
            onExitToDashboard={handleExitToDashboard}
            onRequestConfirmEnd={() => setConfirmEnd(true)}
            onCancelConfirmEnd={() => setConfirmEnd(false)}
            onConfirmEndGd={() => {
              setConfirmEnd(false);
              actions.endGd();
            }}
          />
        </>
      )}

      {/* Desktop HUD (>= 768px): preserved exactly as before */}
      {!isMobile && (
        <>
          {/* Transparent floating top HUD: brand left, action pills right, topic + chips top-left, timers top-right */}
          <header className="pointer-events-none absolute inset-x-0 top-0 z-30 hidden md:block">
        {/* Top bar: fully transparent background, only floating pills capture pointer events */}
        <div
          className={`flex items-center justify-between gap-2 px-3 sm:px-5 ${
            isShortViewport ? "pt-2" : "pt-3"
          }`}
        >
          <Link
            href="/"
            title="GDArena home"
            className="hud-pill hud-pill-interactive hud-focus pointer-events-auto inline-flex h-8 shrink-0 items-center gap-2 px-2.5"
          >
            <BrandMark onDark className="h-5 w-5 shrink-0" />
            <span className="hidden text-sm font-semibold tracking-tight text-[var(--hud-text)] sm:inline">
              GDArena
            </span>
          </Link>

          <div className="pointer-events-none flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={copyCode}
              title={`Copy room code ${roomCode}`}
              aria-label={
                copiedCode
                  ? `Room code ${roomCode} copied`
                  : `Copy room code ${roomCode}`
              }
              className="hud-pill hud-pill-interactive hud-focus pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-xs font-semibold tracking-wider text-[var(--hud-text)]"
            >
              {copiedCode ? (
                <Check
                  className="h-3.5 w-3.5 text-[var(--hud-success)]"
                  strokeWidth={2}
                />
              ) : (
                <Copy
                  className="h-3.5 w-3.5 text-[var(--hud-text-muted)]"
                  strokeWidth={1.75}
                />
              )}
              <span>{roomCode}</span>
            </button>

            {you && (
              <span
                className="hud-pill pointer-events-auto hidden h-8 max-w-[190px] shrink-0 items-center truncate px-2.5 text-xs font-medium text-[var(--hud-text)] md:inline-flex"
                title={`${you.name} – ${getRoleLabel(you.role, you.can_moderate)}`}
              >
                {you.name} – {getRoleLabel(you.role, you.can_moderate)}
              </span>
            )}

            <span
              role="status"
              title={`Connection: ${connectionLabel}`}
              className="hud-pill pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-xs font-medium text-[var(--hud-text)]"
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${connectionDotClass}`}
              />
              {state.status === "connected" ? (
                <Wifi
                  className="h-3.5 w-3.5 text-[var(--hud-success)] md:hidden"
                  strokeWidth={2}
                />
              ) : (
                <WifiOff
                  className="h-3.5 w-3.5 text-amber-400 md:hidden"
                  strokeWidth={2}
                />
              )}
              <span className="hidden md:inline">{connectionLabel}</span>
            </span>

            <button
              type="button"
              onClick={aiSpeech.toggleMute}
              aria-pressed={aiSpeech.muted}
              aria-label={aiSpeech.muted ? "Unmute AI voices" : "Mute AI voices"}
              title={aiSpeech.muted ? "Unmute AI voices" : "Mute AI voices"}
              className={`hud-pill hud-pill-interactive hud-focus pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-xs font-medium ${
                aiSpeech.muted
                  ? "text-[var(--hud-text-muted)]"
                  : "text-[var(--hud-text)]"
              }`}
            >
              {aiSpeech.muted ? (
                <VolumeX className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Volume2
                  className="h-3.5 w-3.5 text-[#93C5FD]"
                  strokeWidth={1.75}
                />
              )}
              <span className="hidden lg:inline">
                {aiSpeech.muted ? "Muted" : "AI Voice"}
              </span>
            </button>

            {fullscreenSupported && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-pressed={isFullscreen}
                aria-label={
                  isFullscreen ? "Exit browser fullscreen" : "Enter fullscreen (F)"
                }
                title={
                  isFullscreen ? "Exit fullscreen (Esc)" : "Fullscreen (F)"
                }
                className="hud-pill hud-pill-interactive hud-focus pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center text-[var(--hud-text)]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
            )}

            <Link
              href="/create"
              title="Leave room"
              aria-label="Leave room"
              className="hud-pill-danger hud-focus pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-xs font-medium"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Leave</span>
            </Link>
          </div>
        </div>

        {/* Floating top-left Topic + Chips & top-right Timers (open center stays pointer-events-none) */}
        <div
          className={`grid grid-cols-1 gap-2 px-3 sm:grid-cols-[minmax(0,560px)_auto] sm:items-start sm:justify-between sm:gap-x-4 sm:gap-y-2 sm:px-5 ${
            isShortViewport ? "mt-2" : "mt-3"
          }`}
        >
          {/* Top-left: Topic card (max 560px desktop, 1-line collapsible on mobile) */}
          <div
            className={`hud-surface-strong pointer-events-auto rounded-[var(--hud-radius-card)] ${
              isShortViewport ? "px-3 py-2" : "px-3.5 py-2.5 sm:px-4 sm:py-3"
            }`}
          >
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="hud-label inline-flex items-center gap-1">
                <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
                Discussion Topic
              </span>
              <span className="rounded-[6px] border border-[var(--hud-accent-border)] bg-[var(--hud-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[#DBEAFE]">
                {snapshot.room.topic_source === "bank"
                  ? formatCategory(snapshot.room.topic_category)
                  : "Custom Topic"}
              </span>
            </div>

            {/* Desktop: full topic; Mobile: 1-line tap-to-expand */}
            <h1 className="hidden break-words text-[15px] font-semibold leading-snug text-[var(--hud-text)] sm:block lg:text-[17px]">
              {snapshot.room.topic}
            </h1>
            <button
              type="button"
              onClick={() => setTopicExpanded((v) => !v)}
              aria-expanded={topicExpanded}
              className="hud-focus flex w-full items-start justify-between gap-2 rounded-[6px] text-left text-sm font-semibold leading-snug text-[var(--hud-text)] sm:hidden"
            >
              <span className={topicExpanded ? "break-words" : "line-clamp-1"}>
                {snapshot.room.topic}
              </span>
              {topicExpanded ? (
                <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hud-text-muted)]" />
              ) : (
                <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hud-text-muted)]" />
              )}
            </button>
          </div>

          {/* Top-right (row 2 on mobile so always visible): Separate translucent Timers card */}
          <div className="hud-surface-strong pointer-events-auto flex w-full shrink-0 items-stretch gap-1.5 rounded-[var(--hud-radius-card)] p-1.5 sm:w-auto sm:justify-self-end">
            {showTurnLimit && (
              <div className="hud-tile flex min-w-[96px] flex-1 flex-col justify-center px-3 py-1.5 sm:min-w-[106px] sm:flex-none">
                <span className="hud-label flex items-center gap-1">
                  <Timer className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  <span>Turn Limit</span>
                </span>
                <span
                  className={`mt-1 text-[20px] font-semibold leading-none tabular-nums sm:text-[22px] ${
                    isLowTurn
                      ? "text-[var(--hud-danger-warning)]"
                      : "text-[var(--hud-text)]"
                  }`}
                >
                  {turnLimitDisplay}
                </span>
              </div>
            )}

            <div className="hud-tile flex min-w-[96px] flex-1 flex-col justify-center px-3 py-1.5 sm:min-w-[106px] sm:flex-none">
              <span className="hud-label flex items-center gap-1">
                <Clock className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                <span>{isLobby ? "Length" : "Time Left"}</span>
              </span>
              <span
                className={`mt-1 text-[20px] font-semibold leading-none tabular-nums sm:text-[22px] ${
                  isLowTime
                    ? "text-[var(--hud-danger-warning)]"
                    : "text-[var(--hud-text)]"
                }`}
              >
                {formatSeconds(snapshot.timer.remaining_seconds)}
              </span>
            </div>
          </div>

          {/* Below Topic card (left column on desktop, row 3 on mobile): Control chips + notices */}
          <div className="pointer-events-none min-w-0 sm:col-start-1">
            {/* Compact control chips row below the topic card */}
            <div className="flex flex-wrap items-center gap-1.5">
              {snapshot.queue.length > 0 && (
                <span className="hud-chip pointer-events-auto inline-flex h-8 max-w-[230px] items-center gap-1.5 px-2.5 text-xs font-medium text-[var(--hud-text)] sm:max-w-[260px]">
                  <Hand
                    className="h-3.5 w-3.5 shrink-0 text-amber-300"
                    strokeWidth={2}
                  />
                  <span className="truncate">
                    Queue: {snapshot.queue.map((q) => q.name).join(", ")}
                  </span>
                </span>
              )}

              {/* 3D / 2D segmented toggle */}
              <div
                role="group"
                aria-label="Room rendering mode"
                className="hud-chip pointer-events-auto inline-flex h-8 items-center p-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleSelectTableView("3d")}
                  aria-pressed={showing3D}
                  title={
                    canRender3D
                      ? webglCapability?.isSoftwareRenderer
                        ? "3D discussion room (software rendering · Low quality)"
                        : "3D discussion room"
                      : `${failureReason ?? "WebGL unavailable"} — click to retry 3D`
                  }
                  className={`hud-focus inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-medium ${
                    showing3D
                      ? "hud-chip-active font-semibold"
                      : !canRender3D
                      ? "text-amber-300/90 hover:text-[var(--hud-text)]"
                      : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                  }`}
                >
                  <Box className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTableView("2d")}
                  aria-pressed={mounted && !showing3D}
                  title="2D table view (low-end devices)"
                  className={`hud-focus inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-medium ${
                    mounted && !showing3D
                      ? "hud-chip-active font-semibold"
                      : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                  }`}
                >
                  <LayoutGrid
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>2D</span>
                </button>
              </div>

              {showing3D && (
                <>
                  <button
                    type="button"
                    onClick={() => setResetCameraSignal((n) => n + 1)}
                    title="Reset camera to full table framing"
                    className="hud-chip hud-chip-interactive hud-focus pointer-events-auto inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium text-[var(--hud-text)]"
                  >
                    <RotateCcw
                      className="h-3.5 w-3.5 shrink-0 text-[var(--hud-text-muted)]"
                      strokeWidth={1.75}
                    />
                    <span className="hidden min-[360px]:inline">Reset view</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFocusSpeakerSignal((n) => n + 1)}
                    disabled={!hasActiveSpeaker}
                    title={
                      hasActiveSpeaker
                        ? "Focus camera on active speaker"
                        : "No active speaker to focus"
                    }
                    className="hud-chip hud-chip-interactive hud-focus pointer-events-auto inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium text-[var(--hud-text)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Crosshair
                      className="h-3.5 w-3.5 shrink-0 text-[var(--hud-text-muted)]"
                      strokeWidth={1.75}
                    />
                    <span className="hidden sm:inline">Focus speaker</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleQuality}
                    aria-pressed={graphicsQuality === "high"}
                    title={
                      graphicsQuality === "high"
                        ? "Graphics quality: High (shadows & blur on). Click to switch to Med."
                        : graphicsQuality === "medium"
                        ? "Graphics quality: Med (balanced resolution, blur on). Click to switch to Low."
                        : "Graphics quality: Low (shadows & blur off, solid HUD). Click to switch to High."
                    }
                    className="hud-chip hud-chip-interactive hud-focus pointer-events-auto inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium text-[var(--hud-text)]"
                  >
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 shrink-0 text-[var(--hud-text-muted)]"
                      strokeWidth={1.75}
                    />
                    <span className="hidden md:inline text-[var(--hud-text-muted)]">
                      Quality:
                    </span>
                    <span className="font-semibold text-[var(--hud-text)]">
                      {graphicsQuality === "high"
                        ? "High"
                        : graphicsQuality === "medium"
                        ? "Med"
                        : "Low"}
                    </span>
                  </button>
                </>
              )}

              {/* Drawer chips */}
              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) =>
                    d === "transcript" ? null : "transcript"
                  )
                }
                aria-expanded={activeDrawer === "transcript"}
                title="Open live transcript drawer"
                className={`hud-focus pointer-events-auto inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium ${
                  activeDrawer === "transcript"
                    ? "hud-chip-active"
                    : "hud-chip hud-chip-interactive"
                }`}
              >
                <MessageSquareText
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                />
                <span className="hidden min-[360px]:inline">Transcript</span>
                {snapshot.transcript.length > 0 && (
                  <span className="rounded-[5px] bg-white/15 px-1.5 py-0 text-[11px] font-semibold tabular-nums text-[var(--hud-text)]">
                    {snapshot.transcript.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) =>
                    d === "leaderboard" ? null : "leaderboard"
                  )
                }
                aria-expanded={activeDrawer === "leaderboard"}
                title="Open live leaderboard drawer"
                className={`hud-focus pointer-events-auto inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium ${
                  activeDrawer === "leaderboard"
                    ? "hud-chip-active"
                    : "hud-chip hud-chip-interactive"
                }`}
              >
                <BarChart3
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                />
                <span className="hidden min-[360px]:inline">Leaderboard</span>
              </button>

              {canModerate && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveDrawer((d) =>
                      d === "moderator" ? null : "moderator"
                    )
                  }
                  aria-expanded={activeDrawer === "moderator"}
                  title="Open moderator controls & score adjustments"
                  className={`hud-focus pointer-events-auto inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium ${
                    activeDrawer === "moderator"
                      ? "hud-chip-active"
                      : "hud-chip hud-chip-interactive"
                  }`}
                >
                  <Shield className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Moderator</span>
                </button>
              )}
            </div>

            {/* Compact floating notices (reconnecting, usage limits, autoplay, errors) */}
            {(state.status === "reconnecting" ||
              state.serviceStatus.llmState === "exhausted" ||
              state.serviceStatus.showBackNotice ||
              (aiSpeech.autoplayBlocked && !aiSpeech.muted) ||
              Boolean(state.lastError || aiSpeech.voiceNotice || voiceError)) && (
              <div className="pointer-events-auto mt-2 space-y-1.5">
                {state.status === "reconnecting" && (
                  <div
                    role="status"
                    className="hud-surface-strong flex flex-wrap items-center justify-between gap-2 rounded-[var(--hud-radius-pill)] border-amber-400/50 px-3 py-1.5 text-xs text-amber-100"
                  >
                    <span className="flex items-center gap-1.5">
                      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      Connection interrupted. Reconnecting…
                    </span>
                    <button
                      type="button"
                      onClick={actions.reconnectNow}
                      className="hud-btn-secondary hud-focus inline-flex h-7 items-center gap-1 px-2 text-[11px] font-medium"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </button>
                  </div>
                )}

                <RoomServiceStatusBanner
                  serviceStatus={state.serviceStatus}
                  canModerate={canModerate}
                  disabled={isDisconnected}
                  onContinueWithoutAi={actions.continueWithoutAi}
                  onEndSession={actions.endGd}
                  onDismissBackNotice={actions.dismissBackNotice}
                />

                {aiSpeech.autoplayBlocked && !aiSpeech.muted && (
                  <div className="hud-surface-strong flex flex-wrap items-center justify-between gap-2 rounded-[var(--hud-radius-pill)] px-3 py-1.5 text-xs text-[var(--hud-text)]">
                    <span className="flex items-center gap-1.5">
                      <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" />
                      Browser blocked automatic AI audio playback.
                    </span>
                    <button
                      type="button"
                      onClick={aiSpeech.enableAudio}
                      className="hud-btn-primary hud-focus px-2.5 py-1 text-[11px] font-semibold"
                    >
                      Enable AI voices
                    </button>
                  </div>
                )}

                {(state.lastError || aiSpeech.voiceNotice || voiceError) && (
                  <div
                    role={voiceRateLimited ? "status" : "alert"}
                    className={`hud-surface-strong flex items-center justify-between gap-2 rounded-[var(--hud-radius-pill)] px-3 py-1.5 text-xs ${
                      voiceRateLimited && !state.lastError && !aiSpeech.voiceNotice
                        ? "border-amber-400/60 text-amber-100"
                        : "border-[var(--hud-danger-border)] bg-[var(--hud-danger-bg)] text-[var(--hud-danger-text)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {voiceRateLimited && !state.lastError ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#FCA5A5]" />
                      )}
                      <span className="truncate">
                        {state.lastError?.message ??
                          aiSpeech.voiceNotice ??
                          voiceError}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (state.lastError) actions.clearError();
                        if (aiSpeech.voiceNotice) aiSpeech.clearVoiceNotice();
                        if (voiceError) clearVoiceError();
                      }}
                      aria-label="Dismiss notice"
                      className="hud-focus rounded p-1 hover:bg-white/10"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Bottom HUD stack: Subtitle bar, optional text composer, and translucent control bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 hidden flex-col items-center gap-2 px-3 pb-3 sm:px-5 sm:pb-4 md:flex">
        {/* Live subtitle bar (running state) */}
        {isRunning && (
          <CaptionOverlay
            activeSpeech={aiSpeech.activeSpeech}
            getPlaybackProgress={aiSpeech.getPlaybackProgress}
            getBoundaryCharIndex={aiSpeech.getBoundaryCharIndex}
            interruptSeq={aiSpeech.interruptSeq}
            userVoiceState={userVoiceSubtitle}
            userName={you?.name ?? null}
            transcript={snapshot.transcript}
            welcomeCount={state.welcomeCount}
            aiMuted={aiSpeech.muted}
            autoplayBlocked={aiSpeech.autoplayBlocked}
            reducedMotion={reducedMotion}
          />
        )}

        {/* Inline text fallback composer when "Use text instead" is toggled */}
        {isRunning && you && you.role === "player" && textMode && (
          <form
            onSubmit={handleTextFormSubmit}
            className="hud-surface-strong pointer-events-auto flex w-full max-w-[720px] items-end gap-2 rounded-[var(--hud-radius-card)] p-2.5"
          >
            <label htmlFor="immersive-turn-text" className="sr-only">
              Type your discussion point
            </label>
            <textarea
              id="immersive-turn-text"
              value={draftText}
              onChange={(e) =>
                setDraftText(e.target.value.slice(0, MAX_TURN_CHARS))
              }
              onKeyDown={handleTextKeyDown}
              disabled={!isMyTurn || isDisconnected}
              rows={2}
              placeholder={
                isMyTurn
                  ? "Type your point and press Enter to submit…"
                  : "Raise your hand and wait for the floor to submit."
              }
              className="hud-focus min-h-[40px] flex-1 resize-none rounded-[8px] border border-[var(--hud-border)] bg-slate-950/60 px-3 py-1.5 text-sm text-[var(--hud-text)] placeholder:text-[var(--hud-text-muted)] disabled:cursor-not-allowed disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={
                !isMyTurn || isDisconnected || draftText.trim().length === 0
              }
              className="hud-btn-primary hud-focus inline-flex h-10 shrink-0 items-center gap-1.5 px-3.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Send</span>
            </button>
          </form>
        )}

        {/* Lobby action bar OR Running bottom control bar */}
        {isLobby ? (
          <div className="hud-surface pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-[var(--hud-radius-card)] px-2.5 py-1.5 sm:gap-2">
            <span className="px-1.5 text-xs font-medium text-[var(--hud-text-muted)]">
              Lobby · {players.length}/{snapshot.room.max_participants} seats
              {snapshot.room.fill_with_ai ? " (AI fills open seats)" : ""}
            </span>

            <button
              type="button"
              onClick={copyJoinLink}
              title="Copy shareable invite link"
              className="hud-btn-secondary hud-focus inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium"
            >
              {copiedLink ? (
                <Check
                  className="h-3.5 w-3.5 text-[var(--hud-success)]"
                  strokeWidth={2}
                />
              ) : (
                <Copy
                  className="h-3.5 w-3.5 text-[var(--hud-text-muted)]"
                  strokeWidth={1.75}
                />
              )}
              <span>{copiedLink ? "Link Copied" : "Copy Invite"}</span>
            </button>

            {canModerate ? (
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  actions.startGd();
                }}
                disabled={isDisconnected}
                className="hud-btn-primary hud-focus inline-flex h-9 items-center gap-1.5 px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Start Discussion</span>
              </button>
            ) : !you ? (
              <Link
                href={`/join?code=${encodeURIComponent(roomCode)}`}
                className="hud-btn-primary hud-focus inline-flex h-9 items-center gap-1.5 px-4 text-xs font-semibold"
              >
                <span>Join Room</span>
              </Link>
            ) : (
              <span className="hud-tile inline-flex h-9 items-center gap-1.5 px-3 text-xs text-[var(--hud-text-muted)]">
                <Clock className="h-3.5 w-3.5" />
                Waiting for host to start…
              </span>
            )}

            <button
              type="button"
              onClick={handleExitToDashboard}
              title="Exit full screen and switch to Dashboard view"
              className="hud-btn-secondary hud-focus inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium"
            >
              <LayoutDashboard className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden min-[360px]:inline">Dashboard view</span>
            </button>
          </div>
        ) : (
          <nav
            aria-label="Discussion room controls"
            className="hud-surface pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-[var(--hud-radius-card)] p-1.5 sm:gap-2"
          >
            {/* Player controls: Raise Hand / Lower Hand / Yield + Mic + Text toggle */}
            {you && you.role === "player" && (
              <>
                {isMyTurn ? (
                  <button
                    type="button"
                    onClick={actions.yieldTurn}
                    disabled={isDisconnected || recording || transcribing}
                    title="Yield your speaking turn"
                    className="hud-btn-secondary hud-focus inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <SkipForward
                      className="h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span className="hidden min-[360px]:inline">Yield Turn</span>
                  </button>
                ) : isHandRaised ? (
                  <button
                    type="button"
                    onClick={() => actions.lowerHand()}
                    disabled={isDisconnected}
                    title={`Lower hand (currently #${myQueueIndex + 1} in queue)`}
                    className="hud-focus inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-amber-400/70 bg-amber-950/85 px-3 text-xs font-semibold text-amber-100 transition-colors duration-150 hover:bg-amber-900/90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Hand className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="hidden min-[360px]:inline">
                      Hand #{myQueueIndex + 1}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      actions.raiseHand();
                    }}
                    disabled={isDisconnected}
                    title="Raise your hand to join the speaking queue"
                    className="hud-btn-primary hud-focus inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Hand className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="hidden min-[360px]:inline">Raise Hand</span>
                  </button>
                )}

                {/* Mic record / stop button */}
                {recording ? (
                  <button
                    type="button"
                    onClick={stopAndSubmitRecording}
                    title="Stop recording and submit your turn"
                    className="hud-btn-danger hud-focus inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold text-white"
                  >
                    <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="tabular-nums">
                      Stop ({formatSeconds(recordingSeconds)})
                    </span>
                  </button>
                ) : transcribing ? (
                  <button
                    type="button"
                    disabled
                    title="Transcribing your spoken turn"
                    className="hud-btn-secondary inline-flex h-9 cursor-not-allowed items-center gap-1.5 px-3 text-xs font-medium opacity-75"
                  >
                    <Loader2
                      className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                      strokeWidth={2}
                    />
                    <span className="hidden min-[360px]:inline">
                      Transcribing…
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startRecording()}
                    disabled={!isMyTurn || isDisconnected || textMode}
                    title={
                      isMyTurn
                        ? "Start microphone recording for your turn"
                        : "Microphone unlocks when it is your turn"
                    }
                    className={`hud-focus inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-xs font-semibold transition-colors duration-150 ${
                      isMyTurn && !isDisconnected && !textMode
                        ? "border border-emerald-400/60 bg-emerald-700/90 text-white hover:bg-emerald-800"
                        : "hud-btn-secondary cursor-not-allowed text-[var(--hud-text-muted)] opacity-60"
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="hidden min-[360px]:inline">
                      {isMyTurn ? "Speak (Mic)" : "Mic"}
                    </span>
                  </button>
                )}

                {/* Use text instead toggle */}
                <button
                  type="button"
                  onClick={() => setTextMode((v) => !v)}
                  aria-pressed={textMode}
                  title={
                    textMode
                      ? "Switch back to microphone input"
                      : "Use text instead of microphone"
                  }
                  className={`hud-focus inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium ${
                    textMode ? "hud-btn-primary" : "hud-btn-secondary"
                  }`}
                >
                  <Keyboard
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span className="hidden sm:inline">
                    {textMode ? "Use mic" : "Use text instead"}
                  </span>
                </button>
              </>
            )}

            {/* Moderator controls: Skip Speaker + End GD */}
            {canModerate && (
              <>
                {snapshot.current_speaker && (
                  <button
                    type="button"
                    onClick={handleSkipSpeaker}
                    disabled={isDisconnected}
                    title="Skip current speaker"
                    className="hud-btn-secondary hud-focus inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <SkipForward
                      className="h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span className="hidden min-[360px]:inline">
                      Skip Speaker
                    </span>
                  </button>
                )}

                {!confirmEnd ? (
                  <button
                    type="button"
                    onClick={() => setConfirmEnd(true)}
                    disabled={isDisconnected}
                    title="End the group discussion and generate report"
                    className="hud-btn-danger hud-focus inline-flex h-9 items-center gap-1.5 px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Square className="h-3 w-3 shrink-0" strokeWidth={2} />
                    <span className="hidden min-[360px]:inline">End GD</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmEnd(false);
                        actions.endGd();
                      }}
                      disabled={isDisconnected}
                      className="hud-btn-danger hud-focus inline-flex h-9 items-center px-3 text-xs font-semibold text-white"
                    >
                      Confirm End
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEnd(false)}
                      className="hud-btn-secondary hud-focus inline-flex h-9 items-center px-2.5 text-xs font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Exit full screen / Dashboard view toggle */}
            <button
              type="button"
              onClick={handleExitToDashboard}
              title="Exit full screen and switch to Dashboard view"
              className="hud-btn-secondary hud-focus inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium"
            >
              <LayoutDashboard
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
              />
              <span className="hidden sm:inline">Dashboard view</span>
            </button>
          </nav>
        )}
      </div>

      {/* Right-side overlay drawers (closed by default, Esc or click-outside closes) */}
      <ImmersiveDrawer
        open={activeDrawer === "transcript"}
        title="Live Transcript"
        onClose={() => setActiveDrawer(null)}
      >
        <TranscriptPanel
          entries={snapshot.transcript}
          activity={state.activity}
          showComments={canModerate}
        />
      </ImmersiveDrawer>

      <ImmersiveDrawer
        open={activeDrawer === "leaderboard"}
        title="Live Leaderboard"
        onClose={() => setActiveDrawer(null)}
      >
        <LeaderboardPanel rows={snapshot.leaderboard} youId={you?.id ?? null} />
      </ImmersiveDrawer>

      {canModerate && (
        <ImmersiveDrawer
          open={activeDrawer === "moderator"}
          title="Moderator Controls"
          onClose={() => setActiveDrawer(null)}
        >
          <ModeratorPanel
            room={snapshot.room}
            participants={snapshot.participants}
            currentSpeaker={snapshot.current_speaker}
            transcript={snapshot.transcript}
            disabled={isDisconnected}
            onStartGd={actions.startGd}
            onEndGd={actions.endGd}
            onSkipSpeaker={handleSkipSpeaker}
            onGrantTurn={actions.grantTurn}
            onAdjustScore={actions.adjustScore}
          />
        </ImmersiveDrawer>
      )}
        </>
      )}
    </div>
  );
}
