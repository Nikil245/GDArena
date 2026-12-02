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
import { isWebGLAvailable } from "@/components/table3d/webgl";
import type { UseAiSpeechResult } from "@/hooks/useAiSpeech";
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
import { ImmersiveDrawer } from "./ImmersiveDrawer";
import { SubtitleBar } from "./SubtitleBar";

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
  const [webglSupported, setWebglSupported] = useState(true);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [isShortViewport, setIsShortViewport] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [rotateHintDismissed, setRotateHintDismissed] = useState(true);

  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [resetCameraSignal, setResetCameraSignal] = useState(0);
  const [focusSpeakerSignal, setFocusSpeakerSignal] = useState(0);

  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>(null);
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
    setWebglSupported(isWebGLAvailable());
    setRotateHintDismissed(loadRotateHintDismissed());

    const canFullscreen = Boolean(
      typeof document !== "undefined" &&
        document.fullscreenEnabled &&
        typeof document.documentElement.requestFullscreen === "function"
    );
    setFullscreenSupported(canFullscreen);

    const compactMq = window.matchMedia("(max-width: 639px)");
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    setGraphicsQuality(loadGraphicsQuality(compactMq.matches));

    const syncViewport = () => {
      const compact = compactMq.matches;
      setIsCompact(compact);
      setIsShortViewport(window.innerHeight < 520);
      setIsPortraitMobile(
        window.innerWidth < 640 && window.innerHeight > window.innerWidth
      );
    };
    const syncMotion = () => setReducedMotion(motionMq.matches);
    const syncFullscreen = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));

    syncViewport();
    syncMotion();
    syncFullscreen();
    setMounted(true);

    compactMq.addEventListener?.("change", syncViewport);
    motionMq.addEventListener?.("change", syncMotion);
    window.addEventListener("resize", syncViewport);
    document.addEventListener("fullscreenchange", syncFullscreen);

    return () => {
      compactMq.removeEventListener?.("change", syncViewport);
      motionMq.removeEventListener?.("change", syncMotion);
      window.removeEventListener("resize", syncViewport);
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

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

  const handleSelectTableView = useCallback((mode: TableViewMode) => {
    setTableViewMode(mode);
    saveTableViewMode(mode);
  }, []);

  const handleToggleQuality = useCallback(() => {
    setGraphicsQuality((prev) => {
      const next: GraphicsQuality = prev === "high" ? "low" : "high";
      saveGraphicsQuality(next);
      return next;
    });
  }, []);

  const handleSceneFailure = useCallback(() => {
    setSceneFailed(true);
  }, []);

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

  const canRender3D = webglSupported && !sceneFailed;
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

  // Safe tag insets so projected 3D name tags never collide with HUD bars
  const safeInsets = useMemo<TagSafeInsets>(() => {
    if (isShortViewport) {
      return { top: 122, bottom: 108, left: 36, right: 36 };
    }
    return isCompact
      ? { top: 185, bottom: 168, left: 28, right: 28 }
      : { top: 190, bottom: 175, left: 56, right: 56 };
  }, [isCompact, isShortViewport]);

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
      ? "bg-emerald-500"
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
        isShortViewport ? "pb-28 pt-28" : "pb-44 pt-44 sm:pb-48 sm:pt-48"
      }`}
    >
      <div className="w-full max-w-4xl">
        {fallbackNotice && (
          <div className="mb-3 rounded-[6px] border border-line bg-surface px-3 py-1.5 text-center text-caption text-ink-secondary">
            3D view unavailable on this device — showing 2D table.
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
      className="relative h-[100dvh] w-full overflow-hidden bg-[#3B3026] text-white"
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
                isCompact={isCompact}
                immersive
                paused={!showing3D}
                graphicsQuality={graphicsQuality}
                reducedMotion={reducedMotion}
                resetCameraSignal={resetCameraSignal}
                focusSpeakerSignal={focusSpeakerSignal}
                safeInsets={safeInsets}
                scoreToasts={scoreToasts}
                onWebGLFailure={handleSceneFailure}
              />
            </Table3DErrorBoundary>
          </div>
        )}

        {mounted && !showing3D && (
          <div className="relative z-10 h-full w-full">{fallback2D}</div>
        )}
      </div>

      {/* Slim flat top bar floating over the scene */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30">
        <div
          className={`pointer-events-auto flex items-center justify-between gap-2 border-b border-slate-700/80 bg-[#0F172A]/[0.92] px-3 sm:px-4 ${
            isShortViewport ? "h-10" : "h-12"
          }`}
        >
          <Link
            href="/"
            title="GDArena home"
            className="flex shrink-0 items-center gap-2 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            <BrandMark onDark className="h-7 w-7 shrink-0" />
            <span className="hidden text-sm font-semibold tracking-tight text-white sm:inline">
              GDArena
            </span>
          </Link>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={copyCode}
              title={`Copy room code ${roomCode}`}
              aria-label={
                copiedCode
                  ? `Room code ${roomCode} copied`
                  : `Copy room code ${roomCode}`
              }
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border border-slate-700 bg-slate-900 px-2 text-xs font-semibold tracking-wider text-slate-100 transition-colors duration-150 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={2} />
              ) : (
                <Copy className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} />
              )}
              <span>{roomCode}</span>
            </button>

            {you && (
              <span
                className="hidden h-8 max-w-[175px] shrink-0 items-center truncate rounded-[6px] border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 md:inline-flex"
                title={`${you.name} · ${getRoleLabel(you.role, you.can_moderate)}`}
              >
                {you.name} · {getRoleLabel(you.role, you.can_moderate)}
              </span>
            )}

            <span
              role="status"
              title={`Connection: ${connectionLabel}`}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border border-slate-700 bg-slate-900 px-2 text-xs font-medium text-slate-200"
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${connectionDotClass}`}
              />
              {state.status === "connected" ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400 md:hidden" strokeWidth={2} />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-400 md:hidden" strokeWidth={2} />
              )}
              <span className="hidden md:inline">{connectionLabel}</span>
            </span>

            <button
              type="button"
              onClick={aiSpeech.toggleMute}
              aria-pressed={aiSpeech.muted}
              aria-label={aiSpeech.muted ? "Unmute AI voices" : "Mute AI voices"}
              title={aiSpeech.muted ? "Unmute AI voices" : "Mute AI voices"}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border px-2 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                aiSpeech.muted
                  ? "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500"
                  : "border-slate-700 bg-slate-900 text-slate-100 hover:border-slate-500"
              }`}
            >
              {aiSpeech.muted ? (
                <VolumeX className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-blue-400" strokeWidth={1.75} />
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
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-slate-700 bg-slate-900 text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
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
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border border-red-900/80 bg-[#2A1215] px-2 text-xs font-medium text-red-200 transition-colors duration-150 hover:border-red-700 hover:bg-[#451A1E] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Leave</span>
            </Link>
          </div>
        </div>

        {/* Top-centre compact topic card + TURN LIMIT and TIME LEFT timers */}
        <div
          className={`mx-auto max-w-4xl px-2.5 sm:px-4 ${
            isShortViewport ? "mt-1.5" : "mt-2.5"
          }`}
        >
          <div
            className={`pointer-events-auto rounded-[8px] border border-slate-700/80 bg-[#0F172A]/[0.92] ${
              isShortViewport ? "px-3 py-1.5" : "px-3 py-2.5 sm:px-4 sm:py-3"
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
                    Discussion Topic
                  </span>
                  <span className="rounded-[4px] border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-slate-200">
                    {snapshot.room.topic_source === "bank"
                      ? formatCategory(snapshot.room.topic_category)
                      : "Custom Topic"}
                  </span>
                </div>

                {/* Desktop: full topic; Mobile: 1-line collapsible button */}
                <h1 className="hidden break-words text-base font-semibold leading-snug text-white sm:block lg:text-lg">
                  {snapshot.room.topic}
                </h1>
                <button
                  type="button"
                  onClick={() => setTopicExpanded((v) => !v)}
                  aria-expanded={topicExpanded}
                  className="flex w-full items-start justify-between gap-2 text-left text-sm font-semibold leading-snug text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] sm:hidden"
                >
                  <span className={topicExpanded ? "break-words" : "line-clamp-1"}>
                    {snapshot.room.topic}
                  </span>
                  {topicExpanded ? (
                    <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>
              </div>

              {/* Timers with explicit text labels (accessible, flat red tint under 10s for turn limit) */}
              <div className="flex shrink-0 items-stretch gap-2">
                {showTurnLimit && (
                  <div
                    className={`flex min-w-[96px] flex-1 flex-col justify-center rounded-[6px] border px-2.5 py-1.5 sm:min-w-[112px] sm:flex-none ${
                      isLowTurn
                        ? "border-[#DC2626] bg-[#7F1D1D] text-white"
                        : "border-slate-700 bg-slate-900 text-white"
                    }`}
                  >
                    <span
                      className={`flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider ${
                        isLowTurn ? "text-red-100" : "text-slate-400"
                      }`}
                    >
                      <Timer className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                      <span>Turn Limit</span>
                    </span>
                    <span className="mt-0.5 text-lg font-semibold leading-none tabular-nums sm:text-xl">
                      {turnLimitDisplay}
                    </span>
                  </div>
                )}

                <div
                  className={`flex min-w-[96px] flex-1 flex-col justify-center rounded-[6px] border px-2.5 py-1.5 sm:min-w-[116px] sm:flex-none ${
                    isLowTime
                      ? "border-[#DC2626] bg-[#7F1D1D] text-white"
                      : "border-slate-700 bg-slate-900 text-white"
                  }`}
                >
                  <span
                    className={`flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider ${
                      isLowTime ? "text-red-100" : "text-slate-400"
                    }`}
                  >
                    <Clock className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    <span>{isLobby ? "Length" : "Time Left"}</span>
                  </span>
                  <span className="mt-0.5 text-lg font-semibold leading-none tabular-nums sm:text-xl">
                    {formatSeconds(snapshot.timer.remaining_seconds)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Utility row: Queue chip, 3D/2D toggle, Reset view, Drawers */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              {snapshot.queue.length > 0 && (
                <span className="inline-flex max-w-[230px] items-center gap-1 rounded-[6px] border border-slate-700 bg-[#0F172A]/[0.92] px-2.5 py-1 text-[11px] font-medium text-slate-200 sm:max-w-xs">
                  <Hand className="h-3 w-3 shrink-0 text-amber-400" strokeWidth={2} />
                  <span className="truncate">
                    Queue: {snapshot.queue.map((q) => q.name).join(", ")}
                  </span>
                </span>
              )}

              {/* 3D / 2D Toggle */}
              <div
                role="group"
                aria-label="Room rendering mode"
                className="inline-flex rounded-[6px] border border-slate-700 bg-[#0F172A]/[0.92] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleSelectTableView("3d")}
                  disabled={mounted && !canRender3D}
                  aria-pressed={showing3D}
                  title={
                    canRender3D
                      ? "3D discussion room"
                      : "3D view unavailable on this device"
                  }
                  className={`inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    showing3D
                      ? "bg-[#1E40AF] font-semibold text-white"
                      : "text-slate-300 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                  }`}
                >
                  <Box className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  <span>3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTableView("2d")}
                  aria-pressed={mounted && !showing3D}
                  title="2D table view (low-end devices)"
                  className={`inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    mounted && !showing3D
                      ? "bg-[#1E40AF] font-semibold text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  <LayoutGrid className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  <span>2D</span>
                </button>
              </div>

              {showing3D && (
                <>
                  <button
                    type="button"
                    onClick={() => setResetCameraSignal((n) => n + 1)}
                    title="Reset camera to full table framing"
                    className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-slate-700 bg-[#0F172A]/[0.92] px-2.5 text-[11px] font-medium text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" strokeWidth={1.75} />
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
                    className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-slate-700 bg-[#0F172A]/[0.92] px-2.5 text-[11px] font-medium text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
                  >
                    <Crosshair className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    <span className="hidden sm:inline">Focus speaker</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleQuality}
                    aria-pressed={graphicsQuality === "high"}
                    title={
                      graphicsQuality === "high"
                        ? "Graphics quality: High (shadows on). Click to switch to Low."
                        : "Graphics quality: Low (shadows off, lower DPR). Click to switch to High."
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-slate-700 bg-[#0F172A]/[0.92] px-2.5 text-[11px] font-medium text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
                  >
                    <SlidersHorizontal
                      className="h-3 w-3 shrink-0 text-slate-400"
                      strokeWidth={1.75}
                    />
                    <span className="hidden md:inline">Quality:</span>
                    <span className="font-semibold text-white">
                      {graphicsQuality === "high" ? "High" : "Low"}
                    </span>
                  </button>
                </>
              )}
            </div>

            {/* Drawer toggle buttons */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) =>
                    d === "transcript" ? null : "transcript"
                  )
                }
                aria-expanded={activeDrawer === "transcript"}
                title="Open live transcript drawer"
                className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  activeDrawer === "transcript"
                    ? "border-[#3B82F6] bg-[#1E40AF] text-white"
                    : "border-slate-700 bg-[#0F172A]/[0.92] text-slate-200 hover:border-slate-500 hover:text-white"
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="hidden min-[360px]:inline">Transcript</span>
                {snapshot.transcript.length > 0 && (
                  <span className="rounded bg-slate-800 px-1 py-0 text-[10px] font-semibold tabular-nums text-slate-200">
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
                className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  activeDrawer === "leaderboard"
                    ? "border-[#3B82F6] bg-[#1E40AF] text-white"
                    : "border-slate-700 bg-[#0F172A]/[0.92] text-slate-200 hover:border-slate-500 hover:text-white"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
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
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    activeDrawer === "moderator"
                      ? "border-[#3B82F6] bg-[#1E40AF] text-white"
                      : "border-slate-700 bg-[#0F172A]/[0.92] text-slate-200 hover:border-slate-500 hover:text-white"
                  }`}
                >
                  <Shield className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Moderator</span>
                </button>
              )}
            </div>
          </div>

          {/* Floating compact notices (reconnecting, usage limits, autoplay, errors, rotate hint) */}
          <div className="pointer-events-auto mt-2 space-y-1.5">
            {state.status === "reconnecting" && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-amber-500/70 bg-[#0F172A]/[0.94] px-3 py-1.5 text-xs text-amber-100"
              >
                <span className="flex items-center gap-1.5">
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  Connection interrupted. Reconnecting…
                </span>
                <button
                  type="button"
                  onClick={actions.reconnectNow}
                  className="inline-flex h-7 items-center gap-1 rounded border border-slate-600 bg-slate-800 px-2 text-[11px] font-medium text-white hover:bg-slate-700"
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#3B82F6] bg-[#0F172A]/[0.94] px-3 py-1.5 text-xs text-slate-100">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                  Browser blocked automatic AI audio playback.
                </span>
                <button
                  type="button"
                  onClick={aiSpeech.enableAudio}
                  className="rounded-[5px] border border-[#3B82F6] bg-[#1E40AF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E3A8A]"
                >
                  Enable AI voices
                </button>
              </div>
            )}

            {(state.lastError || aiSpeech.voiceNotice || voiceError) && (
              <div
                role={voiceRateLimited ? "status" : "alert"}
                className={`flex items-center justify-between gap-2 rounded-[6px] border px-3 py-1.5 text-xs ${
                  voiceRateLimited && !state.lastError && !aiSpeech.voiceNotice
                    ? "border-amber-500 bg-amber-950 text-amber-100"
                    : "border-red-700 bg-[#451A1E] text-red-100"
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {voiceRateLimited && !state.lastError ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-300" />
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
                  className="rounded p-1 hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {isPortraitMobile && !rotateHintDismissed && (
              <div className="flex items-center justify-between gap-2 rounded-[6px] border border-slate-700 bg-[#0F172A]/[0.92] px-3 py-1.5 text-xs text-slate-200">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                  Rotate your phone for a better view
                </span>
                <button
                  type="button"
                  onClick={dismissRotateHint}
                  aria-label="Dismiss rotate hint"
                  className="rounded p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Bottom HUD stack: Subtitle bar, optional text composer, and flat control bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-2.5 pb-2.5 sm:px-4 sm:pb-4">
        {/* Live subtitle bar (running state) */}
        {isRunning && (
          <SubtitleBar
            activeSpeech={aiSpeech.activeSpeech}
            getPlaybackProgress={aiSpeech.getPlaybackProgress}
            userVoiceState={userVoiceSubtitle}
            userName={you?.name ?? null}
            transcript={snapshot.transcript}
            welcomeCount={state.welcomeCount}
            aiMuted={aiSpeech.muted}
            reducedMotion={reducedMotion}
          />
        )}

        {/* Inline text fallback composer when "Use text instead" is toggled */}
        {isRunning && you && you.role === "player" && textMode && (
          <form
            onSubmit={handleTextFormSubmit}
            className="pointer-events-auto flex w-full max-w-2xl items-end gap-2 rounded-[8px] border border-slate-700 bg-[#0F172A]/[0.95] p-2.5"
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
              className="min-h-[40px] flex-1 resize-none rounded-[6px] border border-slate-600 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder:text-slate-400 focus:border-[#3B82F6] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/30 disabled:cursor-not-allowed disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={
                !isMyTurn || isDisconnected || draftText.trim().length === 0
              }
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[6px] border border-[#1E40AF] bg-[#1E40AF] px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#1E3A8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Send</span>
            </button>
          </form>
        )}

        {/* Lobby action bar OR Running bottom control bar */}
        {isLobby ? (
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-[10px] border border-slate-700/80 bg-[#0F172A]/[0.92] px-3 py-2">
            <span className="text-xs font-medium text-slate-300">
              Lobby · {players.length}/{snapshot.room.max_participants} seats
              {snapshot.room.fill_with_ai ? " (AI fills open seats)" : ""}
            </span>

            <button
              type="button"
              onClick={copyJoinLink}
              title="Copy shareable invite link"
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-slate-600 bg-slate-800 px-3 text-xs font-medium text-slate-100 transition-colors duration-150 hover:border-slate-500 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={2} />
              ) : (
                <Copy className="h-3.5 w-3.5 text-slate-300" strokeWidth={1.75} />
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
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#2563EB] bg-[#1E40AF] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#1E3A8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Start Discussion</span>
              </button>
            ) : !you ? (
              <Link
                href={`/join?code=${encodeURIComponent(roomCode)}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#2563EB] bg-[#1E40AF] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#1E3A8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              >
                <span>Join Room</span>
              </Link>
            ) : (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-slate-700 bg-slate-900 px-3 text-xs text-slate-300">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                Waiting for host to start…
              </span>
            )}

            <button
              type="button"
              onClick={handleExitToDashboard}
              title="Exit full screen and switch to Dashboard view"
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-slate-600 bg-slate-800 px-3 text-xs font-medium text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:bg-slate-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <LayoutDashboard className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden min-[360px]:inline">Dashboard view</span>
            </button>
          </div>
        ) : (
          <nav
            aria-label="Discussion room controls"
            className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-[10px] border border-slate-700/80 bg-[#0F172A]/[0.92] px-2.5 py-2 sm:gap-2"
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
                    className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-slate-600 bg-slate-800 px-3 text-xs font-medium text-slate-100 transition-colors duration-150 hover:border-slate-500 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <SkipForward className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span className="hidden min-[360px]:inline">Yield Turn</span>
                  </button>
                ) : isHandRaised ? (
                  <button
                    type="button"
                    onClick={() => actions.lowerHand()}
                    disabled={isDisconnected}
                    title={`Lower hand (currently #${myQueueIndex + 1} in queue)`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-amber-400 bg-amber-950 px-3 text-xs font-semibold text-amber-100 transition-colors duration-150 hover:bg-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Hand className="h-4 w-4 shrink-0" strokeWidth={2} />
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
                    className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-[#2563EB] bg-[#1E40AF] px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#1E3A8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Hand className="h-4 w-4 shrink-0" strokeWidth={2} />
                    <span className="hidden min-[360px]:inline">Raise Hand</span>
                  </button>
                )}

                {/* Mic record / stop button */}
                {recording ? (
                  <button
                    type="button"
                    onClick={stopAndSubmitRecording}
                    title="Stop recording and submit your turn"
                    className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-[#DC2626] bg-[#B91C1C] px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#991B1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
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
                    className="inline-flex h-10 cursor-not-allowed items-center gap-1.5 rounded-[6px] border border-slate-600 bg-slate-800 px-3.5 text-xs font-medium text-slate-300"
                  >
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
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
                    className={`inline-flex h-10 items-center gap-1.5 rounded-[6px] border px-3.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                      isMyTurn && !isDisconnected && !textMode
                        ? "border-emerald-500 bg-emerald-700 text-white hover:bg-emerald-800"
                        : "cursor-not-allowed border-slate-700 bg-slate-900 text-slate-400"
                    }`}
                  >
                    <Mic className="h-4 w-4 shrink-0" strokeWidth={2} />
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
                  className={`inline-flex h-10 items-center gap-1.5 rounded-[6px] border px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    textMode
                      ? "border-[#3B82F6] bg-[#1E40AF] text-white"
                      : "border-slate-600 bg-slate-800 text-slate-200 hover:border-slate-500 hover:bg-slate-700 hover:text-white"
                  }`}
                >
                  <Keyboard className="h-4 w-4 shrink-0" strokeWidth={1.75} />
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
                    onClick={actions.skipSpeaker}
                    disabled={isDisconnected}
                    title="Skip current speaker"
                    className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-slate-600 bg-slate-800 px-3 text-xs font-medium text-slate-100 transition-colors duration-150 hover:border-slate-500 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <SkipForward className="h-4 w-4 shrink-0" strokeWidth={1.75} />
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
                    className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-red-800 bg-[#451A1E] px-3 text-xs font-semibold text-red-100 transition-colors duration-150 hover:border-red-600 hover:bg-[#7F1D1D] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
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
                      className="inline-flex h-10 items-center rounded-[6px] border border-[#DC2626] bg-[#B91C1C] px-3 text-xs font-semibold text-white hover:bg-[#991B1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                    >
                      Confirm End
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEnd(false)}
                      className="inline-flex h-10 items-center rounded-[6px] border border-slate-600 bg-slate-800 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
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
              className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-slate-600 bg-slate-800 px-3 text-xs font-medium text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:bg-slate-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" strokeWidth={1.75} />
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
            onSkipSpeaker={actions.skipSpeaker}
            onGrantTurn={actions.grantTurn}
            onAdjustScore={actions.adjustScore}
          />
        </ImmersiveDrawer>
      )}
    </div>
  );
}
