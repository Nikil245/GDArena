"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AdaptiveDpr,
  AdaptiveEvents,
  PerformanceMonitor,
} from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Loader2 } from "lucide-react";
import * as THREE from "three";
import { preloadAllAvatarModels } from "@/config/avatars";
import {
  DEFAULT_SEATING_CONFIG,
  type SeatingConfig,
} from "@/config/seating";
import type { GraphicsQuality } from "@/lib/storage";
import type { Participant, QueueItem, Room, Speaker } from "@/lib/types";
import {
  ConferenceRoomScene,
  type TagSafeInsets,
} from "./ConferenceRoomScene";
import { computeTableLayout } from "./layout";
import {
  ParticipantTagOverlay,
  type TagAnchorMap,
  type TagDescriptor,
  type TagElementMap,
} from "./ParticipantTagOverlay";
import { SeatDebugPanel } from "./SeatDebugPanel";

export interface DiscussionTable3DProps {
  room: Room;
  participants: Participant[];
  currentSpeaker: Speaker | null;
  ttsSpeakingParticipantId?: number | null;
  isHumanRecording?: boolean;
  aiPaused?: boolean;
  queue: QueueItem[];
  youId: number | null;
  isCompact?: boolean;
  immersive?: boolean;
  paused?: boolean;
  graphicsQuality?: GraphicsQuality;
  reducedMotion?: boolean;
  resetCameraSignal?: number;
  focusSpeakerSignal?: number;
  safeInsets?: TagSafeInsets;
  scoreToasts?: ReadonlyMap<number, string>;
  onWebGLFailure?: () => void;
  onAutoDowngradeQuality?: () => void;
}

export function DiscussionTable3D({
  room,
  participants,
  currentSpeaker,
  ttsSpeakingParticipantId = null,
  isHumanRecording = false,
  aiPaused = false,
  queue,
  youId,
  isCompact = false,
  immersive = false,
  paused = false,
  graphicsQuality,
  reducedMotion = false,
  resetCameraSignal = 0,
  focusSpeakerSignal = 0,
  safeInsets,
  scoreToasts,
  onWebGLFailure,
  onAutoDowngradeQuality,
}: DiscussionTable3DProps) {
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === "undefined"
      ? true
      : document.visibilityState !== "hidden"
  );
  const [modelsLoading, setModelsLoading] = useState(false);
  const [seatDebugEnabled, setSeatDebugEnabled] = useState(false);
  const [perfDebugEnabled, setPerfDebugEnabled] = useState(false);
  const [seatingConfig, setSeatingConfig] = useState<SeatingConfig>(
    () => DEFAULT_SEATING_CONFIG
  );
  const [showDebugWireframes, setShowDebugWireframes] = useState(false);
  const cleanupContextListenerRef = useRef<(() => void) | null>(null);
  const tagAnchorsRef = useRef<TagAnchorMap>(new Map());
  const tagElementsRef = useRef<TagElementMap>(new Map());
  const perfTextRef = useRef<HTMLPreElement | null>(null);

  // `?debug=1` shows lightweight FPS/draw-call/triangle telemetry; dev-only `?debug=seat` opens seat tuner
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("debug") === "1") {
      setPerfDebugEnabled(true);
    }
    if (
      process.env.NODE_ENV !== "production" &&
      params.get("debug") === "seat"
    ) {
      setSeatDebugEnabled(true);
      setShowDebugWireframes(true);
    }
  }, []);

  const resolvedQuality: GraphicsQuality =
    graphicsQuality ?? (isCompact ? "low" : "high");
  const useDemandLoop = isCompact || resolvedQuality !== "high";
  const allowAntialias = !isCompact && resolvedQuality === "high";

  const handleModelsLoadingChange = useCallback((loading: boolean) => {
    setModelsLoading(loading);
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      setIsTabVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  useEffect(() => {
    return () => {
      cleanupContextListenerRef.current?.();
      cleanupContextListenerRef.current = null;
    };
  }, []);

  const players = useMemo(
    () =>
      participants
        .filter((p) => p.role === "player")
        .sort((a, b) => a.id - b.id),
    [participants]
  );

  const moderator = useMemo(
    () => participants.find((p) => p.role === "moderator") ?? null,
    [participants]
  );

  const totalPlayerSeats = Math.max(room.max_participants, players.length, 2);

  // Ensure all rigged character models are preloaded using the single-source catalog
  useEffect(() => {
    preloadAllAvatarModels();
  }, []);

  const localPlayerIndex = useMemo(
    () =>
      youId !== null ? players.findIndex((player) => player.id === youId) : -1,
    [players, youId]
  );

  const isLocalModerator = Boolean(
    moderator && youId !== null && moderator.id === youId
  );

  const layout = useMemo(
    () =>
      computeTableLayout({
        totalPlayerSeats,
        hasModerator: Boolean(moderator),
        localPlayerIndex,
        isLocalModerator,
        isCompact,
        immersive,
        seatingConfig,
      }),
    [
      totalPlayerSeats,
      moderator,
      localPlayerIndex,
      isLocalModerator,
      isCompact,
      immersive,
      seatingConfig,
    ]
  );

  const [initialCameraPos] = useState(() => layout.cameraConfig.position);

  const queuePosition = useMemo(() => {
    const map = new Map<number, number>();
    queue.forEach((item, idx) => {
      map.set(item.participant_id, idx + 1);
    });
    return map;
  }, [queue]);

  const tags = useMemo<TagDescriptor[]>(() => {
    const result: TagDescriptor[] = layout.playerSeats.map((seat) => {
      const participant = players[seat.index] ?? null;
      if (!participant) {
        return {
          kind: "empty",
          tagKey: `empty-${seat.index}`,
          seatIndex: seat.index,
          fillWithAi: room.fill_with_ai,
        };
      }

      const isPausedAi = participant.is_ai && aiPaused;
      const isThinking = Boolean(
        !isPausedAi &&
          currentSpeaker?.participant_id === participant.id &&
          currentSpeaker.phase === "thinking"
      );
      const isSpeaking = Boolean(
        isPausedAi
          ? false
          : participant.is_ai
          ? ttsSpeakingParticipantId === participant.id
          : currentSpeaker?.participant_id === participant.id
      );

      return {
        kind: "participant",
        tagKey: `p-${participant.id}`,
        participant,
        isYou: youId !== null && participant.id === youId,
        isSpeaking,
        isThinking,
        aiPaused: isPausedAi,
        queuePosition: isPausedAi
          ? null
          : (queuePosition.get(participant.id) ?? null),
        scoreToast: scoreToasts?.get(participant.id) ?? null,
      };
    });

    if (moderator && layout.moderatorSeat) {
      result.push({
        kind: "participant",
        tagKey: `p-${moderator.id}`,
        participant: moderator,
        isYou: youId !== null && moderator.id === youId,
        isSpeaking: currentSpeaker?.participant_id === moderator.id,
        isThinking: false,
        aiPaused: false,
        queuePosition: queuePosition.get(moderator.id) ?? null,
        scoreToast: scoreToasts?.get(moderator.id) ?? null,
      });
    }

    return result;
  }, [
    layout,
    players,
    moderator,
    room.fill_with_ai,
    currentSpeaker,
    ttsSpeakingParticipantId,
    aiPaused,
    queuePosition,
    youId,
    scoreToasts,
  ]);

  const playersCount = players.length;

  const statusText = useMemo(() => {
    if (room.status === "lobby") {
      return `Lobby · ${playersCount}/${room.max_participants} seats`;
    }
    if (ttsSpeakingParticipantId !== null && !aiPaused) {
      const ttsSpeaker = participants.find(
        (p) => p.id === ttsSpeakingParticipantId
      );
      if (ttsSpeaker) {
        return `Speaking · ${ttsSpeaker.name}`;
      }
    }
    if (currentSpeaker && !(currentSpeaker.is_ai && aiPaused)) {
      return currentSpeaker.phase === "thinking"
        ? `Preparing point · ${currentSpeaker.name}`
        : `Speaking · ${currentSpeaker.name}`;
    }
    return aiPaused
      ? "AI participants paused · Floor open"
      : "Floor open · No active speaker";
  }, [
    room.status,
    room.max_participants,
    playersCount,
    participants,
    ttsSpeakingParticipantId,
    aiPaused,
    currentSpeaker,
  ]);

  const containerClasses = immersive
    ? "relative h-full w-full touch-none overflow-hidden bg-[#3B3026] select-none"
    : "relative h-[270px] w-full touch-none overflow-hidden rounded border border-slate-200 bg-slate-100 select-none sm:h-[430px] lg:h-[470px]";

  return (
    <div className={containerClasses}>
      <Canvas
        dpr={
          resolvedQuality === "high"
            ? [1, 1.5]
            : resolvedQuality === "medium"
            ? [1, 1.25]
            : [1, 1]
        }
        shadows={!isCompact && resolvedQuality === "high"}
        frameloop={
          !isTabVisible || paused
            ? "never"
            : useDemandLoop
            ? "demand"
            : "always"
        }
        performance={{ min: isCompact ? 0.55 : 0.75, debounce: 180 }}
        camera={{
          fov: immersive ? (isCompact ? 46 : 42) : 44,
          near: 0.05,
          far: 200,
          position: initialCameraPos,
        }}
        gl={{
          antialias: allowAntialias,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          cleanupContextListenerRef.current?.();
          const canvas = gl.domElement;
          canvas.style.touchAction = "none";
          const handleContextLost = (event: Event) => {
            event.preventDefault();
            onWebGLFailure?.();
          };
          canvas.addEventListener("webglcontextlost", handleContextLost);
          cleanupContextListenerRef.current = () => {
            canvas.removeEventListener("webglcontextlost", handleContextLost);
          };
        }}
      >
        <AdaptiveDpr pixelated />
        <AdaptiveEvents />
        {!useDemandLoop && onAutoDowngradeQuality && (
          <PerformanceMonitor
            bounds={() => [40, 55]}
            flipflops={2}
            onDecline={onAutoDowngradeQuality}
          />
        )}
        <ConferenceRoomScene
          players={players}
          moderator={moderator}
          totalPlayerSeats={totalPlayerSeats}
          localPlayerIndex={localPlayerIndex}
          isLocalModerator={isLocalModerator}
          layout={layout}
          queuePosition={queuePosition}
          currentSpeaker={currentSpeaker}
          ttsSpeakingParticipantId={ttsSpeakingParticipantId}
          isHumanRecording={isHumanRecording}
          youId={youId}
          isCompact={isCompact}
          immersive={immersive}
          graphicsQuality={resolvedQuality}
          seatingConfig={seatingConfig}
          showDebugWireframes={seatDebugEnabled && showDebugWireframes}
          reducedMotion={reducedMotion}
          resetCameraSignal={resetCameraSignal}
          focusSpeakerSignal={focusSpeakerSignal}
          safeInsets={safeInsets}
          tagAnchorsRef={tagAnchorsRef}
          tagElementsRef={tagElementsRef}
          onModelsLoadingChange={handleModelsLoadingChange}
          isDemandMode={useDemandLoop}
          perfTextRef={perfDebugEnabled ? perfTextRef : undefined}
        />
      </Canvas>

      <ParticipantTagOverlay
        tags={tags}
        tagElementsRef={tagElementsRef}
        immersive={immersive}
      />

      {perfDebugEnabled && (
        <pre
          ref={perfTextRef}
          aria-hidden="true"
          className={
            immersive
              ? "pointer-events-none absolute bottom-[120px] left-3 z-30 rounded-[8px] border border-white/20 bg-slate-950/85 px-2.5 py-1.5 font-mono text-[10px] leading-snug text-emerald-300"
              : "pointer-events-none absolute right-2.5 top-2.5 z-30 rounded border border-slate-700 bg-slate-950/85 px-2.5 py-1.5 font-mono text-[10px] leading-snug text-emerald-300"
          }
        >
          {`Perf sampling… (${useDemandLoop ? "demand" : "60fps"} | ${resolvedQuality})`}
        </pre>
      )}

      {seatDebugEnabled && (
        <SeatDebugPanel
          config={seatingConfig}
          currentTableRadius={layout.tableRadius}
          showWireframes={showDebugWireframes}
          onChange={setSeatingConfig}
          onToggleWireframes={setShowDebugWireframes}
          onReset={() => setSeatingConfig(DEFAULT_SEATING_CONFIG)}
        />
      )}

      {/* Small non-blocking indicator while GLB characters stream in */}
      {modelsLoading && (
        <div
          role="status"
          aria-live="polite"
          className={
            immersive
              ? "hud-chip pointer-events-none absolute bottom-[72px] left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium"
              : "pointer-events-none absolute right-2.5 top-2.5 z-20 inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700"
          }
        >
          <Loader2
            className="h-3 w-3 animate-spin text-blue-400"
            strokeWidth={2}
          />
          <span>Loading participants…</span>
        </div>
      )}

      {!immersive && (
        <>
          {/* Flat status indicator */}
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 max-w-[calc(100%-20px)] truncate rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700">
            {statusText}
          </div>

          {/* Subtle camera control hint on tablet/desktop */}
          <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 hidden rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-500 sm:block">
            Drag: rotate · Right-drag / WASD: pan · Scroll: zoom
          </div>
        </>
      )}
    </div>
  );
}
