"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Box,
  Crosshair,
  Hand,
  LayoutGrid,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import {
  loadGraphicsQuality,
  loadTableViewMode,
  saveGraphicsQuality,
  saveTableViewMode,
  type GraphicsQuality,
  type TableViewMode,
} from "@/lib/storage";
import type { Participant, QueueItem, Room, Speaker } from "@/lib/types";
import { RoundTable2D } from "./RoundTable2D";
import { Table3DErrorBoundary } from "./table3d/Table3DErrorBoundary";
import {
  detectWebGLCapability,
  type WebGLCapabilityResult,
} from "./table3d/webgl";

const DiscussionTable3D = dynamic(
  () =>
    import("./table3d/DiscussionTable3D").then((mod) => mod.DiscussionTable3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[270px] w-full items-center justify-center rounded-control border border-line bg-subtle text-caption font-medium text-ink-muted sm:h-[430px] lg:h-[470px]">
        Loading 3D Discussion Table...
      </div>
    ),
  }
);

interface RoundTableProps {
  room: Room;
  participants: Participant[];
  currentSpeaker: Speaker | null;
  ttsSpeakingParticipantId?: number | null;
  isHumanRecording?: boolean;
  aiPaused?: boolean;
  queue: QueueItem[];
  youId: number | null;
}

export function RoundTable({
  room,
  participants,
  currentSpeaker,
  ttsSpeakingParticipantId = null,
  isHumanRecording = false,
  aiPaused = false,
  queue,
  youId,
}: RoundTableProps) {
  const [mounted, setMounted] = useState(false);
  const [viewMode, setViewMode] = useState<TableViewMode>("3d");
  const [hasMounted3D, setHasMounted3D] = useState(false);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>("high");
  const [webglCapability, setWebglCapability] =
    useState<WebGLCapabilityResult | null>(null);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const [sceneRetryKey, setSceneRetryKey] = useState(0);
  const webglCapabilityRef = useRef<WebGLCapabilityResult | null>(null);
  webglCapabilityRef.current = webglCapability;
  const [isCompact, setIsCompact] = useState(false);
  const [resetCameraSignal, setResetCameraSignal] = useState(0);
  const [focusSpeakerSignal, setFocusSpeakerSignal] = useState(0);

  useEffect(() => {
    setViewMode(loadTableViewMode());
    const capability = detectWebGLCapability();
    setWebglCapability(capability);
    if (!capability.supported) {
      setFailureReason(capability.reason ?? "WebGL unavailable");
    }

    const mediaQuery = window.matchMedia("(max-width: 639px)");
    const syncCompact = () => setIsCompact(mediaQuery.matches);
    syncCompact();
    setGraphicsQuality(
      loadGraphicsQuality(mediaQuery.matches, capability.isSoftwareRenderer)
    );

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", syncCompact);
    } else {
      mediaQuery.addListener(syncCompact);
    }

    setMounted(true);

    return () => {
      if (typeof mediaQuery.removeEventListener === "function") {
        mediaQuery.removeEventListener("change", syncCompact);
      } else {
        mediaQuery.removeListener(syncCompact);
      }
    };
  }, []);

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

  const handleSelectView = useCallback(
    (mode: TableViewMode) => {
      if (mode === "3d" && !canRender3D) {
        const capability = detectWebGLCapability();
        setWebglCapability(capability);
        if (capability.supported) {
          setSceneFailed(false);
          setFailureReason(null);
          if (capability.isSoftwareRenderer) {
            setGraphicsQuality("low");
          }
          setSceneRetryKey((k) => k + 1);
          setViewMode("3d");
          saveTableViewMode("3d");
        } else {
          setFailureReason(capability.reason ?? "WebGL unavailable");
          setViewMode("3d");
        }
        return;
      }
      setViewMode(mode);
      saveTableViewMode(mode);
    },
    [canRender3D]
  );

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

  const players = participants.filter((p) => p.role === "player");
  const showing3D = mounted && viewMode === "3d" && canRender3D;
  const fallbackNotice = mounted && viewMode === "3d" && !canRender3D;

  useEffect(() => {
    if (showing3D && !hasMounted3D) {
      setHasMounted3D(true);
    }
  }, [showing3D, hasMounted3D]);
  const hasActiveSpeaker = Boolean(
    (ttsSpeakingParticipantId !== null && !aiPaused) ||
      (currentSpeaker !== null && !(currentSpeaker.is_ai && aiPaused))
  );

  const fallback2D = (
    <RoundTable2D
      room={room}
      participants={participants}
      currentSpeaker={currentSpeaker}
      ttsSpeakingParticipantId={ttsSpeakingParticipantId}
      aiPaused={aiPaused}
      queue={queue}
      youId={youId}
    />
  );

  return (
    <section className="ui-card p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
          <h2 className="text-card-title font-semibold text-ink">
            Discussion Table
          </h2>
          <span className="text-caption text-ink-muted">
            {players.length}/{room.max_participants} seats
          </span>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2 text-caption text-ink-muted sm:gap-2.5">
          {queue.length > 0 && (
            <span className="inline-flex max-w-full items-center gap-1 rounded-chip border border-accent-border bg-accent-soft px-2 py-0.5 font-medium text-accent-text">
              <Hand className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                Queue: {queue.map((q) => q.name).join(", ")}
              </span>
            </span>
          )}

          {showing3D && (
            <div className="inline-flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setResetCameraSignal((n) => n + 1)}
                title="Reset camera to default table view"
                className="ui-focus inline-flex min-h-[28px] items-center gap-1 rounded-chip border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
              >
                <RotateCcw className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                <span className="hidden sm:inline">Reset</span>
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
                className="ui-focus inline-flex min-h-[28px] items-center gap-1 rounded-chip border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Crosshair className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                <span className="hidden sm:inline">Speaker</span>
              </button>
              <button
                type="button"
                onClick={handleToggleQuality}
                aria-pressed={graphicsQuality === "high"}
                title={`Graphics quality: ${
                  graphicsQuality === "high"
                    ? "High"
                    : graphicsQuality === "medium"
                    ? "Med"
                    : "Low"
                }`}
                className="ui-focus inline-flex min-h-[28px] items-center gap-1 rounded-chip border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
              >
                <SlidersHorizontal
                  className="h-3 w-3 shrink-0"
                  strokeWidth={1.75}
                />
                <span>
                  {graphicsQuality === "high"
                    ? "High"
                    : graphicsQuality === "medium"
                    ? "Med"
                    : "Low"}
                </span>
              </button>
            </div>
          )}

          {/* 2D / 3D View Toggle */}
          <div
            role="group"
            aria-label="Discussion table view mode"
            className="inline-flex shrink-0 rounded-chip border border-line bg-subtle p-0.5"
          >
            <button
              type="button"
              onClick={() => handleSelectView("3d")}
              aria-pressed={showing3D}
              title={
                canRender3D
                  ? webglCapability?.isSoftwareRenderer
                    ? "Show 3D conference table (software rendering · Low quality)"
                    : "Show 3D conference table"
                  : `${failureReason ?? "WebGL unavailable"} — click to retry 3D`
              }
              className={`ui-focus inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-chip px-2.5 py-1.5 text-[11px] font-medium transition-colors duration-150 sm:min-h-[28px] sm:px-2.5 sm:py-1 ${
                showing3D
                  ? "bg-surface font-semibold text-ink shadow-card"
                  : !canRender3D
                  ? "text-amber-700 hover:text-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Box className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              3D view
            </button>
            <button
              type="button"
              onClick={() => handleSelectView("2d")}
              aria-pressed={mounted && !showing3D}
              className={`ui-focus inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-chip px-2.5 py-1.5 text-[11px] font-medium transition-colors duration-150 sm:min-h-[28px] sm:px-2.5 sm:py-1 ${
                mounted && !showing3D
                  ? "bg-surface font-semibold text-ink shadow-card"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              2D view
            </button>
          </div>
        </div>
      </div>

      {fallbackNotice && (
        <div className="ui-card-subtle mb-3 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-caption text-ink-secondary">
          <span>
            3D view unavailable ({failureReason ?? "WebGL unavailable"}) —
            showing 2D table.
          </span>
          <button
            type="button"
            onClick={() => handleSelectView("3d")}
            className="ui-focus rounded border border-line-strong px-2 py-0.5 text-[11px] font-semibold text-ink hover:bg-surface"
          >
            Retry 3D
          </button>
        </div>
      )}

      {!mounted ? (
        <div className="flex h-[270px] w-full items-center justify-center rounded-control border border-line bg-subtle text-caption font-medium text-ink-muted sm:h-[430px] lg:h-[470px]">
          Preparing Discussion Table...
        </div>
      ) : (
        <div className="relative">
          {canRender3D && (showing3D || hasMounted3D) && (
            <div
              aria-hidden={!showing3D}
              className={
                showing3D
                  ? "block"
                  : "pointer-events-none invisible absolute inset-0 h-[270px] overflow-hidden sm:h-[430px] lg:h-[470px]"
              }
            >
              <Table3DErrorBoundary
                key={sceneRetryKey}
                fallback={fallback2D}
                onError={handleSceneFailure}
              >
                <DiscussionTable3D
                  room={room}
                  participants={participants}
                  currentSpeaker={currentSpeaker}
                  ttsSpeakingParticipantId={ttsSpeakingParticipantId}
                  isHumanRecording={isHumanRecording}
                  aiPaused={aiPaused}
                  queue={queue}
                  youId={youId}
                  isCompact={isCompact}
                  paused={!showing3D}
                  graphicsQuality={graphicsQuality}
                  resetCameraSignal={resetCameraSignal}
                  focusSpeakerSignal={focusSpeakerSignal}
                  onWebGLFailure={handleSceneFailure}
                  onAutoDowngradeQuality={handleAutoDowngradeQuality}
                  onSoftwareRendererDetected={handleSoftwareRendererDetected}
                />
              </Table3DErrorBoundary>
            </div>
          )}

          {!showing3D && fallback2D}
        </div>
      )}
    </section>
  );
}
