"use client";

import { memo, Suspense, useEffect, useMemo, useRef, type RefObject } from "react";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { ComponentRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { logAvatarStatus, selectAvatarModel } from "@/config/avatars";
import {
  DEFAULT_SEATING_CONFIG,
  resolveSeatingForModel,
  type SeatingConfig,
} from "@/config/seating";
import type { GraphicsQuality } from "@/lib/storage";
import type { Participant, Speaker } from "@/lib/types";
import type { SeatTransform, TableLayout, Vec3 } from "./layout";
import type { TagAnchorMap, TagElementMap } from "./ParticipantTagOverlay";
import {
  EmptySeatAnchor,
  RiggedParticipantAvatar,
} from "./RiggedParticipantAvatar";
import { createSceneAssets, type SceneAssets } from "./sceneAssets";

export interface TagSafeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ConferenceRoomSceneProps {
  players: Participant[];
  moderator: Participant | null;
  totalPlayerSeats: number;
  localPlayerIndex: number;
  isLocalModerator: boolean;
  layout: TableLayout;
  queuePosition: Map<number, number>;
  currentSpeaker: Speaker | null;
  ttsSpeakingParticipantId: number | null;
  isHumanRecording: boolean;
  youId: number | null;
  isCompact: boolean;
  immersive?: boolean;
  graphicsQuality?: GraphicsQuality;
  seatingConfig?: SeatingConfig;
  showDebugWireframes?: boolean;
  reducedMotion?: boolean;
  resetCameraSignal?: number;
  focusSpeakerSignal?: number;
  safeInsets?: TagSafeInsets;
  tagAnchorsRef: RefObject<TagAnchorMap>;
  tagElementsRef: RefObject<TagElementMap>;
  onModelsLoadingChange?: (loading: boolean) => void;
  isDemandMode?: boolean;
  perfTextRef?: RefObject<HTMLPreElement | null>;
}

/**
 * Mounted ONLY while the group `<Suspense>` boundary around the rigged avatars
 * is awaiting GLB downloads. Renders nothing in 3D (so the room, chairs, and
 * table stay visible with zero blocky avatars) and toggles the flat DOM indicator.
 */
function ParticipantsLoadingSignal({
  onLoadingChange,
}: {
  onLoadingChange?: (loading: boolean) => void;
}) {
  useEffect(() => {
    onLoadingChange?.(true);
    return () => {
      onLoadingChange?.(false);
    };
  }, [onLoadingChange]);

  return null;
}

interface TagOverlayProjectorProps {
  tagAnchorsRef: RefObject<TagAnchorMap>;
  tagElementsRef: RefObject<TagElementMap>;
  isInteractingRef: RefObject<boolean>;
  isCompact: boolean;
  activeSpeakerTagKey: string | null;
  safeInsets?: TagSafeInsets;
}

interface ProjectedTagItem {
  el: HTMLDivElement;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: string;
}

function TagOverlayProjector({
  tagAnchorsRef,
  tagElementsRef,
  isInteractingRef,
  isCompact,
  activeSpeakerTagKey,
  safeInsets,
}: TagOverlayProjectorProps) {
  const measuredSizesRef = useRef<WeakMap<HTMLDivElement, { w: number; h: number }>>(
    new WeakMap()
  );

  // Measure tag pill dimensions passively with ResizeObserver (ZERO offsetWidth reflows in useFrame)
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const sizes = measuredSizesRef.current;
    const ro = new ResizeObserver((entries) => {
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        const el = entry.target as HTMLDivElement;
        const rect = entry.contentRect;
        if (rect.width > 0 && rect.height > 0) {
          sizes.set(el, { w: rect.width, h: rect.height });
        }
      }
    });
    const observed = new Set<HTMLDivElement>();
    const syncObserved = () => {
      const elements = tagElementsRef.current;
      if (!elements) return;
      elements.forEach((el) => {
        if (!observed.has(el)) {
          observed.add(el);
          ro.observe(el);
        }
      });
    };
    syncObserved();
    const interval = setInterval(syncObserved, 750);
    return () => {
      clearInterval(interval);
      ro.disconnect();
    };
  }, [tagElementsRef]);

  const scratch = useMemo(
    () => ({
      worldPos: new THREE.Vector3(),
      camPos: new THREE.Vector3(),
      camDir: new THREE.Vector3(),
      toPoint: new THREE.Vector3(),
      visible: [] as ProjectedTagItem[],
      lastUpdateTime: -1,
      wasInteracting: false,
    }),
    []
  );

  useFrame(({ camera, size, clock }) => {
    const anchors = tagAnchorsRef.current;
    const elements = tagElementsRef.current;
    if (!anchors || !elements || elements.size === 0) return;

    const interacting = isInteractingRef.current;
    const now = clock.elapsedTime;
    const justStoppedInteracting = scratch.wasInteracting && !interacting;
    scratch.wasInteracting = interacting;

    // On mobile: throttle label projection while pinching/idle (~12 Hz interacting, ~15 Hz idle),
    // always keeping the active speaker's label smooth and snapping all tags cleanly on gesture end.
    const updateAll =
      !isCompact ||
      justStoppedInteracting ||
      scratch.lastUpdateTime < 0 ||
      now - scratch.lastUpdateTime >= (interacting ? 0.083 : 0.066);

    if (updateAll) {
      scratch.lastUpdateTime = now;
    } else if (!activeSpeakerTagKey) {
      return;
    }

    camera.updateMatrixWorld();
    const { worldPos, camPos, camDir, toPoint, visible } = scratch;
    visible.length = 0;
    camera.getWorldPosition(camPos);
    camera.getWorldDirection(camDir);

    const insetLeft = safeInsets?.left ?? 56;
    const insetRight = safeInsets?.right ?? 56;
    const insetTop = safeInsets?.top ?? 24;
    const insetBottom = safeInsets?.bottom ?? 28;
    const minX = Math.min(insetLeft, size.width * 0.4);
    const maxX = Math.max(minX, size.width - insetRight);
    const minY = Math.min(insetTop, size.height * 0.42);
    const maxY = Math.max(minY, size.height - insetBottom);
    const sizes = measuredSizesRef.current;

    const projectSingle = (el: HTMLDivElement, key: string) => {
      const anchor = anchors.get(key);
      if (!anchor) {
        if (el.style.visibility !== "hidden") {
          el.style.visibility = "hidden";
        }
        return;
      }

      anchor.object.getWorldPosition(worldPos);
      worldPos.y += anchor.yOffset;

      const depth = toPoint.copy(worldPos).sub(camPos).dot(camDir);
      if (depth <= 0) {
        if (el.style.visibility !== "hidden") {
          el.style.visibility = "hidden";
        }
        return;
      }

      worldPos.project(camera);
      if (worldPos.z < -1 || worldPos.z > 1) {
        if (el.style.visibility !== "hidden") {
          el.style.visibility = "hidden";
        }
        return;
      }

      const rawX = (worldPos.x * 0.5 + 0.5) * size.width;
      const rawY = (-worldPos.y * 0.5 + 0.5) * size.height;
      const cachedSize = sizes.get(el);
      const w = cachedSize?.w ?? 104;
      const h = cachedSize?.h ?? 28;
      const halfW = w * 0.5;
      const halfH = h * 0.5;

      const x = Math.max(
        Math.min(minX + halfW, size.width * 0.5),
        Math.min(Math.max(maxX - halfW, size.width * 0.5), rawX)
      );
      const y = Math.max(
        Math.min(minY + halfH, size.height * 0.5),
        Math.min(Math.max(maxY - halfH, size.height * 0.5), rawY)
      );

      visible.push({
        el,
        x,
        y,
        w,
        h,
        zIndex: String(Math.max(1, Math.min(100, Math.round(100 - depth * 5)))),
      });
    };

    if (updateAll) {
      elements.forEach((el, key) => {
        projectSingle(el, key);
      });
    } else if (activeSpeakerTagKey) {
      const activeEl = elements.get(activeSpeakerTagKey);
      if (activeEl) {
        projectSingle(activeEl, activeSpeakerTagKey);
      }
    }

    // Lightweight overlap separation pass (<= 11 tags) when updating all labels
    if (updateAll && visible.length > 1) {
      visible.sort((a, b) => a.y - b.y);
      const padX = 6;
      const padY = 4;
      for (let i = 0; i < visible.length; i += 1) {
        const a = visible[i];
        for (let j = i + 1; j < visible.length; j += 1) {
          const b = visible[j];
          const overlapX = (a.w + b.w) * 0.5 + padX - Math.abs(a.x - b.x);
          const overlapY = (a.h + b.h) * 0.5 + padY - Math.abs(a.y - b.y);
          if (overlapX > 0 && overlapY > 0) {
            const push = Math.min(overlapY * 0.55, 18);
            a.y = Math.max(minY + a.h * 0.5, a.y - push * 0.5);
            b.y = Math.min(maxY - b.h * 0.5, b.y + push * 0.5);
          }
        }
      }
    }

    for (let i = 0; i < visible.length; i += 1) {
      const item = visible[i];
      const nextTransform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      if (item.el.style.visibility !== "visible") {
        item.el.style.visibility = "visible";
      }
      if (item.el.style.transform !== nextTransform) {
        item.el.style.transform = nextTransform;
      }
      if (item.el.style.zIndex !== item.zIndex) {
        item.el.style.zIndex = item.zIndex;
      }
    }
  });

  return null;
}

interface InstancedChairsProps {
  seats: SeatTransform[];
  seatHeights: readonly number[];
  seatingConfig: SeatingConfig;
  assets: SceneAssets;
  castShadow: boolean;
}

const LEG_XZ_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-0.185, 0.175],
  [0.185, 0.175],
  [-0.185, -0.175],
  [0.185, -0.175],
];

const STILE_X_OFFSETS: readonly number[] = [-0.17, 0.17];

/**
 * Renders all repeated player conference chairs using 5 instanced meshes
 * (upholstered seat cushion, wooden under-frame apron, reclined upholstered backrest,
 * twin wooden back uprights, and 4 tapered wooden legs meeting Y=0 cleanly).
 * Uses the exact same seat anchor & per-character seatHeight as RiggedParticipantAvatar.
 */
const InstancedChairs = memo(function InstancedChairs({
  seats,
  seatHeights,
  seatingConfig,
  assets,
  castShadow,
}: InstancedChairsProps) {
  const seatMeshRef = useRef<THREE.InstancedMesh>(null);
  const apronMeshRef = useRef<THREE.InstancedMesh>(null);
  const backMeshRef = useRef<THREE.InstancedMesh>(null);
  const stileMeshRef = useRef<THREE.InstancedMesh>(null);
  const legMeshRef = useRef<THREE.InstancedMesh>(null);

  const count = seats.length;

  useEffect(() => {
    const seatMesh = seatMeshRef.current;
    const apronMesh = apronMeshRef.current;
    const backMesh = backMeshRef.current;
    const stileMesh = stileMeshRef.current;
    const legMesh = legMeshRef.current;
    if (!seatMesh || !apronMesh || !backMesh || !stileMesh || !legMesh) return;

    const seatMatrix = new THREE.Matrix4();
    const localMatrix = new THREE.Matrix4();
    const finalMatrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const legScale = new THREE.Vector3(1, 1, 1);
    const reclineRad = (seatingConfig.chairBackReclineDeg * Math.PI) / 180;
    const backQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-reclineRad, 0, 0)
    );
    const identityQuat = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const backPadHeight = 0.31;

    seats.forEach((seat, idx) => {
      const seatTopY = seatHeights[idx] ?? seatingConfig.seatHeight;
      const cushionCenterY = seatTopY - seatingConfig.seatThickness * 0.5;
      const legHeight = Math.max(0.25, seatTopY - seatingConfig.seatThickness);
      const backCenterY = seatingConfig.chairBackTopY - backPadHeight * 0.5;
      const backCenterZ =
        seatingConfig.chairBackAnchorZ -
        Math.max(0, backCenterY - seatTopY) * Math.sin(reclineRad);
      const stileCenterY =
        seatTopY + (seatingConfig.chairBackTopY - seatTopY) * 0.45;
      const stileCenterZ =
        seatingConfig.chairBackAnchorZ -
        0.015 -
        Math.max(0, stileCenterY - seatTopY) * Math.sin(reclineRad);

      quat.setFromAxisAngle(yAxis, seat.seatFacing);
      seatMatrix.compose(
        new THREE.Vector3(seat.position[0], seat.position[1], seat.position[2]),
        quat,
        scaleOne
      );

      // Upholstered seat cushion (top surface sits at exact seatTopY)
      localMatrix.compose(
        new THREE.Vector3(0, cushionCenterY, 0),
        identityQuat,
        scaleOne
      );
      finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
      seatMesh.setMatrixAt(idx, finalMatrix);

      // Wooden under-seat frame apron
      localMatrix.compose(
        new THREE.Vector3(0, seatTopY - seatingConfig.seatThickness - 0.016, 0),
        identityQuat,
        scaleOne
      );
      finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
      apronMesh.setMatrixAt(idx, finalMatrix);

      // Reclined upholstered backrest (top ~0.90 m, 8 deg recline, clean lumbar proportion)
      localMatrix.compose(
        new THREE.Vector3(0, backCenterY, backCenterZ),
        backQuat,
        scaleOne
      );
      finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
      backMesh.setMatrixAt(idx, finalMatrix);

      // Twin wooden backrest stiles
      STILE_X_OFFSETS.forEach((sx, stileIdx) => {
        localMatrix.compose(
          new THREE.Vector3(sx, stileCenterY, stileCenterZ),
          backQuat,
          scaleOne
        );
        finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
        stileMesh.setMatrixAt(idx * 2 + stileIdx, finalMatrix);
      });

      // Four tapered wooden legs reaching exact floor Y = 0
      legScale.set(1, legHeight, 1);
      LEG_XZ_OFFSETS.forEach(([lx, lz], legIdx) => {
        localMatrix.compose(
          new THREE.Vector3(lx, legHeight * 0.5, lz),
          identityQuat,
          legScale
        );
        finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
        legMesh.setMatrixAt(idx * 4 + legIdx, finalMatrix);
      });
    });

    seatMesh.instanceMatrix.needsUpdate = true;
    apronMesh.instanceMatrix.needsUpdate = true;
    backMesh.instanceMatrix.needsUpdate = true;
    stileMesh.instanceMatrix.needsUpdate = true;
    legMesh.instanceMatrix.needsUpdate = true;
  }, [seats, seatHeights, seatingConfig]);

  if (count === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`seats-${count}`}
        ref={seatMeshRef}
        args={[assets.geometries.chairSeat, assets.materials.chairCushion, count]}
        castShadow={castShadow}
        receiveShadow
      />
      <instancedMesh
        key={`aprons-${count}`}
        ref={apronMeshRef}
        args={[assets.geometries.chairApron, assets.materials.chairWood, count]}
        castShadow={castShadow}
      />
      <instancedMesh
        key={`backs-${count}`}
        ref={backMeshRef}
        args={[assets.geometries.chairBack, assets.materials.chairCushion, count]}
        castShadow={castShadow}
        receiveShadow
      />
      <instancedMesh
        key={`stiles-${count}`}
        ref={stileMeshRef}
        args={[assets.geometries.chairStile, assets.materials.chairWood, count * 2]}
        castShadow={castShadow}
      />
      <instancedMesh
        key={`legs-${count}`}
        ref={legMeshRef}
        args={[assets.geometries.chairLeg, assets.materials.chairWood, count * 4]}
        castShadow={castShadow}
      />
    </group>
  );
});

interface StaticPartSpec {
  geo: THREE.BufferGeometry;
  pos?: Vec3;
  rot?: Vec3;
}

/**
 * Merges static primitive geometries into a single BufferGeometry grouped by
 * material (reducing architectural room draw calls from 51 -> 12).
 */
export function mergeStaticParts(parts: readonly StaticPartSpec[]): THREE.BufferGeometry {
  const mat4 = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const vecPos = new THREE.Vector3();
  const vecScale = new THREE.Vector3(1, 1, 1);

  const processed: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const nonIndexed = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.pos || part.rot) {
      vecPos.set(part.pos?.[0] ?? 0, part.pos?.[1] ?? 0, part.pos?.[2] ?? 0);
      euler.set(part.rot?.[0] ?? 0, part.rot?.[1] ?? 0, part.rot?.[2] ?? 0);
      quat.setFromEuler(euler);
      mat4.compose(vecPos, quat, vecScale);
      nonIndexed.applyMatrix4(mat4);
    }
    processed.push(nonIndexed);
    part.geo.dispose();
  }

  const merged = mergeGeometries(processed, false);
  for (let i = 0; i < processed.length; i += 1) {
    processed[i].dispose();
  }
  if (!merged) {
    return new THREE.BufferGeometry();
  }
  merged.computeBoundingSphere();
  return merged;
}

const BACK_WALL_SLATS = [-6.2, -5.3, -4.4, -3.5, -2.6, 2.6, 3.5, 4.4, 5.3, 6.2];
const RIGHT_MULLIONS = [-6.2, -3.2, -0.2, 2.8, 5.6];
const LEFT_MULLIONS = [-4.3, -1.2, 1.9, 5.0];

/**
 * Procedural architectural conference room for immersive mode.
 * Static primitives sharing a material are merged once (51 draw calls -> 12)
 * with zero visual change and StrictMode-safe GPU disposal.
 */
const ImmersiveRoomEnvironment = memo(function ImmersiveRoomEnvironment({
  assets,
  rugRadius,
  receiveShadow,
}: {
  assets: SceneAssets;
  rugRadius: number;
  receiveShadow: boolean;
}) {
  const m = assets.materials;

  const merged = useMemo(() => {
    const floorGeo = new THREE.PlaneGeometry(18, 16);
    const rugGeo = new THREE.CircleGeometry(rugRadius, 40);
    const ceilingGeo = new THREE.PlaneGeometry(18, 16);
    const ceramicGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.24, 14);

    const wallWoodGeo = mergeStaticParts([
      { geo: new THREE.BoxGeometry(16.2, 5.0, 0.2), pos: [0, 2.5, -6.9] },
      { geo: new THREE.BoxGeometry(0.24, 0.9, 14.4), pos: [7.6, 4.55, 0] },
      { geo: new THREE.BoxGeometry(0.24, 0.5, 14.4), pos: [7.6, 0.25, 0] },
      { geo: new THREE.BoxGeometry(0.24, 0.9, 14.4), pos: [-7.6, 4.55, 0] },
      { geo: new THREE.BoxGeometry(0.24, 0.5, 14.4), pos: [-7.6, 0.25, 0] },
    ]);

    const wallTrimParts: StaticPartSpec[] = BACK_WALL_SLATS.map((x) => ({
      geo: new THREE.BoxGeometry(0.1, 4.9, 0.08),
      pos: [x, 2.5, -6.76],
    }));
    wallTrimParts.push(
      { geo: new THREE.BoxGeometry(16, 0.18, 0.06), pos: [0, 0.09, -6.77] },
      { geo: new THREE.BoxGeometry(3.5, 0.04, 0.6), pos: [0, 0.855, -6.31] },
      {
        geo: new THREE.BoxGeometry(1.22, 0.05, 0.44),
        pos: [-6.45, 1.92, -5.65],
        rot: [0, 0.32, 0],
      }
    );
    const wallTrimGeo = mergeStaticParts(wallTrimParts);

    const windowFrameParts: StaticPartSpec[] = [
      { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.32, 8), pos: [-2.1, 4.88, -0.3] },
      { geo: new THREE.CylinderGeometry(0.26, 0.32, 0.08, 16), pos: [-2.1, 4.72, -0.3] },
      { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.32, 8), pos: [2.1, 4.88, -0.3] },
      { geo: new THREE.CylinderGeometry(0.26, 0.32, 0.08, 16), pos: [2.1, 4.72, -0.3] },
      { geo: new THREE.BoxGeometry(0.14, 0.1, 12.2), pos: [7.58, 2.45, -0.4] },
      { geo: new THREE.BoxGeometry(0.14, 0.1, 9.5), pos: [-7.58, 2.45, 0.4] },
    ];
    RIGHT_MULLIONS.forEach((z) => {
      windowFrameParts.push({
        geo: new THREE.BoxGeometry(0.16, 4.0, 0.12),
        pos: [7.58, 2.35, z],
      });
    });
    LEFT_MULLIONS.forEach((z) => {
      windowFrameParts.push({
        geo: new THREE.BoxGeometry(0.16, 4.0, 0.12),
        pos: [-7.58, 2.35, z],
      });
    });
    const windowFrameGeo = mergeStaticParts(windowFrameParts);

    const windowPaneGeo = mergeStaticParts([
      { geo: new THREE.BoxGeometry(0.05, 3.8, 12.0), pos: [7.68, 2.35, -0.4] },
      { geo: new THREE.BoxGeometry(0.05, 3.8, 9.4), pos: [-7.68, 2.35, 0.4] },
    ]);

    const cabinetWoodGeo = mergeStaticParts([
      { geo: new THREE.BoxGeometry(3.4, 0.84, 0.56), pos: [0, 0.42, -6.32] },
      {
        geo: new THREE.BoxGeometry(1.15, 1.9, 0.4),
        pos: [-6.45, 0.95, -5.65],
        rot: [0, 0.32, 0],
      },
    ]);

    const lampBrassGeo = mergeStaticParts([
      { geo: new THREE.CylinderGeometry(0.08, 0.1, 0.08, 12), pos: [0, 0.92, -6.34] },
      { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.24, 8), pos: [0, 1.06, -6.34] },
    ]);

    const shelfLampOffsetX = 0.22 * Math.cos(0.32);
    const shelfLampOffsetZ = -0.22 * Math.sin(0.32);
    const lampShadeGeo = mergeStaticParts([
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.02, 16), pos: [-2.1, 4.675, -0.3] },
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.02, 16), pos: [2.1, 4.675, -0.3] },
      { geo: new THREE.CylinderGeometry(0.12, 0.18, 0.22, 14), pos: [0, 1.22, -6.34] },
      {
        geo: new THREE.CylinderGeometry(0.09, 0.11, 0.16, 12),
        pos: [-6.45 + shelfLampOffsetX, 2.02, -5.65 + shelfLampOffsetZ],
        rot: [0, 0.32, 0],
      },
    ]);

    const bookAOX = -0.25 * Math.cos(0.32) + 0.12 * Math.sin(0.32);
    const bookAOZ = 0.25 * Math.sin(0.32) + 0.12 * Math.cos(0.32);
    const bookAccentAGeo = mergeStaticParts([
      { geo: new THREE.BoxGeometry(0.32, 0.07, 0.22), pos: [-1.15, 0.91, -6.28] },
      {
        geo: new THREE.BoxGeometry(0.08, 0.28, 0.22),
        pos: [-6.45 + bookAOX, 1.46, -5.65 + bookAOZ],
        rot: [0, 0.32, 0],
      },
    ]);

    const bookBOX = -0.14 * Math.cos(0.32) + 0.12 * Math.sin(0.32);
    const bookBOZ = 0.14 * Math.sin(0.32) + 0.12 * Math.cos(0.32);
    const bookAccentBGeo = mergeStaticParts([
      { geo: new THREE.BoxGeometry(0.26, 0.06, 0.2), pos: [-1.13, 0.975, -6.3] },
      {
        geo: new THREE.BoxGeometry(0.08, 0.24, 0.22),
        pos: [-6.45 + bookBOX, 1.44, -5.65 + bookBOZ],
        rot: [0, 0.32, 0],
      },
    ]);

    const all = [
      floorGeo,
      rugGeo,
      ceilingGeo,
      ceramicGeo,
      wallWoodGeo,
      wallTrimGeo,
      windowFrameGeo,
      windowPaneGeo,
      cabinetWoodGeo,
      lampBrassGeo,
      lampShadeGeo,
      bookAccentAGeo,
      bookAccentBGeo,
    ];

    return {
      floorGeo,
      rugGeo,
      ceilingGeo,
      ceramicGeo,
      wallWoodGeo,
      wallTrimGeo,
      windowFrameGeo,
      windowPaneGeo,
      cabinetWoodGeo,
      lampBrassGeo,
      lampShadeGeo,
      bookAccentAGeo,
      bookAccentBGeo,
      dispose: () => {
        for (let i = 0; i < all.length; i += 1) {
          all[i].dispose();
        }
      },
    };
  }, [rugRadius]);

  const disposeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (disposeTimerRef.current !== null) {
      clearTimeout(disposeTimerRef.current);
      disposeTimerRef.current = null;
    }
    return () => {
      disposeTimerRef.current = setTimeout(() => {
        disposeTimerRef.current = null;
        merged.dispose();
      }, 60);
    };
  }, [merged]);

  return (
    <group>
      <mesh
        geometry={merged.floorGeo}
        material={m.warmWoodFloor}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow={receiveShadow}
      />
      <mesh
        geometry={merged.rugGeo}
        material={m.warmRug}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.003, 0]}
        receiveShadow={receiveShadow}
      />
      <mesh
        geometry={merged.ceilingGeo}
        material={m.ceiling}
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, 5.0, 0]}
      />
      <mesh
        geometry={merged.wallWoodGeo}
        material={m.wallWood}
        receiveShadow={receiveShadow}
      />
      <mesh geometry={merged.wallTrimGeo} material={m.wallTrim} />
      <mesh geometry={merged.windowFrameGeo} material={m.windowFrame} />
      <mesh geometry={merged.windowPaneGeo} material={m.windowPane} />
      <mesh
        geometry={merged.cabinetWoodGeo}
        material={m.cabinetWood}
        receiveShadow={receiveShadow}
      />
      <mesh geometry={merged.lampBrassGeo} material={m.lampBrass} />
      <mesh geometry={merged.lampShadeGeo} material={m.lampShade} />
      <mesh geometry={merged.bookAccentAGeo} material={m.bookAccentA} />
      <mesh geometry={merged.bookAccentBGeo} material={m.bookAccentB} />
      <mesh
        geometry={merged.ceramicGeo}
        material={m.notepadPaper}
        position={[1.15, 1.0, -6.32]}
      />
    </group>
  );
});

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

interface CameraGoal {
  camPos: Vec3;
  target: Vec3;
}

interface CameraRigProps {
  cameraPosition: Vec3;
  defaultTarget: Vec3;
  speakerPosition: Vec3 | null;
  minDistance: number;
  maxDistance: number;
  seatCountKey: string;
  isCompact: boolean;
  shadowsEnabled: boolean;
  reducedMotion: boolean;
  resetCameraSignal: number;
  focusSpeakerSignal: number;
  isInteractingRef: RefObject<boolean>;
  isCameraTransitioningRef: RefObject<boolean>;
}

function computeFocusSpeakerGoal(speakerPos: Vec3): CameraGoal {
  const [sx, , sz] = speakerPos;
  const len = Math.hypot(sx, sz);
  // Speaker faces inward toward the center of the table (-sx, -sz)
  const inwardX = len > 0.001 ? -sx / len : 0;
  const inwardZ = len > 0.001 ? -sz / len : 1;
  return {
    camPos: [sx + inwardX * 1.55, 1.38, sz + inwardZ * 1.55],
    target: [sx, 1.16, sz],
  };
}

function CameraRig({
  cameraPosition,
  defaultTarget,
  speakerPosition,
  minDistance,
  maxDistance,
  seatCountKey,
  isCompact,
  shadowsEnabled,
  reducedMotion,
  resetCameraSignal,
  focusSpeakerSignal,
  isInteractingRef,
  isCameraTransitioningRef,
}: CameraRigProps) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const transitionGoalRef = useRef<CameraGoal | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const panScratch = useMemo(
    () => ({
      forward: new THREE.Vector3(),
      right: new THREE.Vector3(),
      move: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0),
    }),
    []
  );

  // Snap to default framing on seat count / mode layout change
  useEffect(() => {
    transitionGoalRef.current = null;
    isCameraTransitioningRef.current = false;
    camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
    if (controlsRef.current) {
      controlsRef.current.target.set(
        defaultTarget[0],
        defaultTarget[1],
        defaultTarget[2]
      );
      controlsRef.current.update();
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatCountKey]);

  // Smooth transition when user clicks "Reset view"
  useEffect(() => {
    if (resetCameraSignal === 0) return;
    if (reducedMotion) {
      transitionGoalRef.current = null;
      isCameraTransitioningRef.current = false;
      camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
      if (controlsRef.current) {
        controlsRef.current.target.set(
          defaultTarget[0],
          defaultTarget[1],
          defaultTarget[2]
        );
        controlsRef.current.update();
      }
      invalidate();
    } else {
      transitionGoalRef.current = {
        camPos: [...cameraPosition],
        target: [...defaultTarget],
      };
      isCameraTransitioningRef.current = true;
      invalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetCameraSignal]);

  // Smooth transition when user clicks "Focus speaker"
  useEffect(() => {
    if (focusSpeakerSignal === 0 || !speakerPosition) return;
    const goal = computeFocusSpeakerGoal(speakerPosition);
    if (reducedMotion) {
      transitionGoalRef.current = null;
      isCameraTransitioningRef.current = false;
      camera.position.set(goal.camPos[0], goal.camPos[1], goal.camPos[2]);
      if (controlsRef.current) {
        controlsRef.current.target.set(goal.target[0], goal.target[1], goal.target[2]);
        controlsRef.current.update();
      }
      invalidate();
    } else {
      transitionGoalRef.current = goal;
      isCameraTransitioningRef.current = true;
      invalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSpeakerSignal]);

  // WASD / Arrow keys pan camera freely (ignored while typing in inputs)
  useEffect(() => {
    const PAN_KEYS = new Set([
      "w",
      "a",
      "s",
      "d",
      "arrowup",
      "arrowdown",
      "arrowleft",
      "arrowright",
    ]);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (!PAN_KEYS.has(key)) return;
      if (key.startsWith("arrow")) {
        event.preventDefault();
      }
      pressedKeysRef.current.add(key);
      // Cancel any running Reset / Focus transition as soon as user steers
      transitionGoalRef.current = null;
      isCameraTransitioningRef.current = true;
      invalidate();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      pressedKeysRef.current.delete(event.key.toLowerCase());
      if (pressedKeysRef.current.size === 0 && !transitionGoalRef.current) {
        isCameraTransitioningRef.current = false;
      }
    };

    const handleBlur = () => {
      pressedKeysRef.current.clear();
      if (!transitionGoalRef.current) {
        isCameraTransitioningRef.current = false;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [invalidate, isCameraTransitioningRef]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);
    const target = controls.target;

    // Keyboard WASD / Arrow camera panning
    const keys = pressedKeysRef.current;
    if (keys.size > 0) {
      isCameraTransitioningRef.current = true;
      let forwardInput = 0;
      let rightInput = 0;
      if (keys.has("w") || keys.has("arrowup")) forwardInput += 1;
      if (keys.has("s") || keys.has("arrowdown")) forwardInput -= 1;
      if (keys.has("d") || keys.has("arrowright")) rightInput += 1;
      if (keys.has("a") || keys.has("arrowleft")) rightInput -= 1;

      if (forwardInput !== 0 || rightInput !== 0) {
        const { forward, right, move, up } = panScratch;
        camera.getWorldDirection(forward);
        forward.y = 0;
        if (forward.lengthSq() < 1e-5) {
          forward.set(0, 0, -1);
        } else {
          forward.normalize();
        }
        right.crossVectors(forward, up).normalize();

        move.set(0, 0, 0);
        move.addScaledVector(forward, forwardInput);
        move.addScaledVector(right, rightInput);
        if (move.lengthSq() > 1e-5) {
          move.normalize();
          const dist = camera.position.distanceTo(target);
          const speed = Math.max(1.8, Math.min(10, dist * 0.65));
          move.multiplyScalar(speed * dt);
          camera.position.add(move);
          target.add(move);
          controls.update();
        }
      }
      invalidate();
      return;
    }

    if (isInteractingRef.current) return;

    // One-shot smooth transition for "Reset view" or "Focus speaker"
    // (No automatic nudging — camera never fights the user.)
    const goal = transitionGoalRef.current;
    if (!goal) {
      isCameraTransitioningRef.current = false;
      return;
    }

    isCameraTransitioningRef.current = true;
    const nextCamX = THREE.MathUtils.damp(camera.position.x, goal.camPos[0], 6, dt);
    const nextCamY = THREE.MathUtils.damp(camera.position.y, goal.camPos[1], 6, dt);
    const nextCamZ = THREE.MathUtils.damp(camera.position.z, goal.camPos[2], 6, dt);
    const nextTgtX = THREE.MathUtils.damp(target.x, goal.target[0], 6, dt);
    const nextTgtY = THREE.MathUtils.damp(target.y, goal.target[1], 6, dt);
    const nextTgtZ = THREE.MathUtils.damp(target.z, goal.target[2], 6, dt);

    camera.position.set(nextCamX, nextCamY, nextCamZ);
    target.set(nextTgtX, nextTgtY, nextTgtZ);
    controls.update();

    const camDist =
      Math.abs(nextCamX - goal.camPos[0]) +
      Math.abs(nextCamY - goal.camPos[1]) +
      Math.abs(nextCamZ - goal.camPos[2]);
    const tgtDist =
      Math.abs(nextTgtX - goal.target[0]) +
      Math.abs(nextTgtY - goal.target[1]) +
      Math.abs(nextTgtZ - goal.target[2]);
    if (camDist < 0.01 && tgtDist < 0.01) {
      camera.position.set(goal.camPos[0], goal.camPos[1], goal.camPos[2]);
      target.set(goal.target[0], goal.target[1], goal.target[2]);
      controls.update();
      transitionGoalRef.current = null;
      isCameraTransitioningRef.current = false;
    } else {
      invalidate();
    }
  });

  // Bound pinch/orbit distances & polar angles safely on mobile; keep desktop unrestricted
  const effectiveMinDist = isCompact ? Math.max(minDistance, 2.2) : minDistance;
  const effectiveMaxDist = isCompact ? Math.min(maxDistance, 16) : maxDistance;
  const effectiveMinPolar = isCompact ? 0.25 : 0;
  const effectiveMaxPolar = isCompact ? Math.PI * 0.48 : Math.PI;

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      regress
      enableRotate
      enablePan
      enableZoom
      screenSpacePanning
      zoomToCursor={!isCompact}
      enableDamping={!reducedMotion}
      dampingFactor={isCompact ? 0.06 : 0.08}
      minDistance={effectiveMinDist}
      maxDistance={effectiveMaxDist}
      minPolarAngle={effectiveMinPolar}
      maxPolarAngle={effectiveMaxPolar}
      onStart={() => {
        isInteractingRef.current = true;
        transitionGoalRef.current = null;
        isCameraTransitioningRef.current = false;
        if (shadowsEnabled) {
          gl.shadowMap.autoUpdate = false;
        }
        invalidate();
      }}
      onChange={() => {
        invalidate();
      }}
      onEnd={() => {
        isInteractingRef.current = false;
        gl.shadowMap.autoUpdate = shadowsEnabled;
        if (shadowsEnabled) {
          gl.shadowMap.needsUpdate = true;
        }
        invalidate();
      }}
    />
  );
}

/**
 * Demand-mode scheduler: avoids 60 fps GPU burn while the scene is idle
 * and drives smooth intervals only when speech/hand-raise animations play.
 */
function FrameDemandDriver({
  isDemandMode,
  hasActiveMotion,
  graphicsQuality,
  changeSignature,
}: {
  isDemandMode: boolean;
  hasActiveMotion: boolean;
  graphicsQuality: GraphicsQuality;
  changeSignature: string;
}) {
  const { invalidate } = useThree();

  useEffect(() => {
    invalidate();
  }, [changeSignature, invalidate]);

  useEffect(() => {
    if (!isDemandMode || !hasActiveMotion) return;
    const stepMs =
      graphicsQuality === "low" ? 33 : graphicsQuality === "medium" ? 22 : 16;
    const id = setInterval(() => {
      invalidate();
    }, stepMs);
    return () => clearInterval(id);
  }, [isDemandMode, hasActiveMotion, graphicsQuality, invalidate]);

  return null;
}

/**
 * Optional `?debug=1` performance counter updating a DOM `<pre>` ref twice per
 * second without causing React re-renders.
 */
function ScenePerfSampler({
  perfTextRef,
  graphicsQuality,
  isDemandMode,
}: {
  perfTextRef: RefObject<HTMLPreElement | null>;
  graphicsQuality: GraphicsQuality;
  isDemandMode: boolean;
}) {
  const { gl } = useThree();
  const sampleRef = useRef({ frames: 0, lastAt: 0 });

  useFrame(() => {
    const el = perfTextRef.current;
    if (!el) return;
    const now = performance.now();
    const s = sampleRef.current;
    if (s.lastAt === 0) {
      s.lastAt = now;
      s.frames = 0;
    }
    s.frames += 1;
    const elapsed = now - s.lastAt;
    if (elapsed >= 500) {
      const fps = Math.round((s.frames * 1000) / elapsed);
      const calls = gl.info.render.calls;
      const tris = gl.info.render.triangles;
      const textures = gl.info.memory.textures;
      const dpr = gl.getPixelRatio().toFixed(2);
      el.textContent = [
        `FPS: ${fps} (${isDemandMode ? "demand" : "60fps"} | ${graphicsQuality})`,
        `Calls: ${calls} | Tris: ${(tris / 1000).toFixed(1)}k`,
        `Textures: ${textures} | DPR: ${dpr}`,
      ].join("\n");
      s.frames = 0;
      s.lastAt = now;
    }
  });

  return null;
}

export const ConferenceRoomScene = memo(function ConferenceRoomScene({
  players,
  moderator,
  totalPlayerSeats,
  localPlayerIndex,
  isLocalModerator,
  layout,
  queuePosition,
  currentSpeaker,
  ttsSpeakingParticipantId,
  isHumanRecording,
  youId,
  isCompact,
  immersive = false,
  graphicsQuality = "high",
  seatingConfig = DEFAULT_SEATING_CONFIG,
  showDebugWireframes = false,
  reducedMotion = false,
  resetCameraSignal = 0,
  focusSpeakerSignal = 0,
  safeInsets,
  tagAnchorsRef,
  tagElementsRef,
  onModelsLoadingChange,
  isDemandMode = false,
  perfTextRef,
}: ConferenceRoomSceneProps) {
  const { gl } = useThree();
  const isLowQuality = graphicsQuality === "low";
  const useReducedLights = isCompact || graphicsQuality !== "high";
  const assets = useMemo(() => createSceneAssets(isLowQuality), [isLowQuality]);
  const shadowsEnabled = !isCompact && graphicsQuality === "high";
  const isInteractingRef = useRef(false);
  const isCameraTransitioningRef = useRef(false);

  // Match every player chair's seat top height to its seated character's calibrated seatHeight
  const playerSeatHeights = useMemo(
    () =>
      layout.playerSeats.map((seat) => {
        const participant = players[seat.index] ?? null;
        if (!participant) return seatingConfig.seatHeight;
        const model = selectAvatarModel(participant);
        return resolveSeatingForModel(
          seatingConfig,
          model.id,
          layout.seatRadiusOffset
        ).seatHeight;
      }),
    [layout.playerSeats, layout.seatRadiusOffset, players, seatingConfig]
  );

  const tableTopY = seatingConfig.tableHeight;
  const tableThickness = seatingConfig.tableThickness;
  const tableTopCenterY = tableTopY - tableThickness * 0.5;
  const tableApronHeight = 0.024;
  const tableApronCenterY = tableTopY - tableThickness - tableApronHeight * 0.5;
  const tablePedestalHeight = Math.max(
    0.4,
    tableTopY - tableThickness - tableApronHeight - 0.04
  );
  const tablePedestalCenterY = 0.04 + tablePedestalHeight * 0.5;

  // Merge table frame parts (apron + pedestal + base -> 1 draw call instead of 3)
  const mergedTableFrameGeo = useMemo(
    () =>
      mergeStaticParts([
        {
          geo: new THREE.CylinderGeometry(
            layout.tableRadius * 0.68,
            layout.tableRadius * 0.68,
            tableApronHeight,
            28
          ),
          pos: [0, tableApronCenterY, 0],
        },
        {
          geo: new THREE.CylinderGeometry(0.14, 0.18, tablePedestalHeight, 14),
          pos: [0, tablePedestalCenterY, 0],
        },
        {
          geo: new THREE.CylinderGeometry(0.56, 0.6, 0.04, 20),
          pos: [0, 0.02, 0],
        },
      ]),
    [
      layout.tableRadius,
      tableApronCenterY,
      tableApronHeight,
      tablePedestalHeight,
      tablePedestalCenterY,
    ]
  );

  const disposeTableFrameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  useEffect(() => {
    if (disposeTableFrameTimerRef.current !== null) {
      clearTimeout(disposeTableFrameTimerRef.current);
      disposeTableFrameTimerRef.current = null;
    }
    return () => {
      disposeTableFrameTimerRef.current = setTimeout(() => {
        disposeTableFrameTimerRef.current = null;
        mergedTableFrameGeo.dispose();
      }, 60);
    };
  }, [mergedTableFrameGeo]);

  useEffect(() => {
    gl.shadowMap.enabled = shadowsEnabled;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.shadowMap.needsUpdate = true;
  }, [gl, shadowsEnabled]);

  const disposeAssetsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  useEffect(() => {
    if (disposeAssetsTimerRef.current !== null) {
      clearTimeout(disposeAssetsTimerRef.current);
      disposeAssetsTimerRef.current = null;
    }
    return () => {
      disposeAssetsTimerRef.current = setTimeout(() => {
        disposeAssetsTimerRef.current = null;
        assets.dispose();
      }, 60);
    };
  }, [assets]);

  // Emit debug "loading" status OUTSIDE <Suspense> as soon as each occupied seat
  // enters the scene, so loading -> ready transitions capture real load durations.
  const loggedSeatLoadingRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const logged = loggedSeatLoadingRef.current;
    layout.playerSeats.forEach((seat) => {
      const participant = players[seat.index] ?? null;
      if (!participant) return;
      const key = `p-${participant.id}`;
      if (logged.has(key)) return;
      logged.add(key);
      const model = selectAvatarModel(participant);
      logAvatarStatus(`${seat.index + 1}(${participant.name})`, model.id, "loading");
    });
    if (moderator && layout.moderatorSeat) {
      const key = `p-${moderator.id}`;
      if (!logged.has(key)) {
        logged.add(key);
        const model = selectAvatarModel(moderator);
        logAvatarStatus(`mod(${moderator.name})`, model.id, "loading");
      }
    }
  }, [layout.playerSeats, layout.moderatorSeat, players, moderator]);

  const seatCountKey = `${totalPlayerSeats}:${Boolean(moderator)}:${localPlayerIndex}:${isLocalModerator}:${isCompact}:${immersive}`;

  const modQueuePos = moderator ? queuePosition.get(moderator.id) ?? null : null;

  const activeSpeakerId =
    ttsSpeakingParticipantId ?? currentSpeaker?.participant_id ?? null;
  const activeSpeakerTagKey =
    activeSpeakerId !== null ? `p-${activeSpeakerId}` : null;
  const hasActiveMotion =
    activeSpeakerId !== null || queuePosition.size > 0 || isHumanRecording;
  const demandSignature = `${seatCountKey}:${players.length}:${activeSpeakerId ?? "none"}:${queuePosition.size}:${graphicsQuality}:${shadowsEnabled}:${isHumanRecording}`;

  const speakerPosition = useMemo<Vec3 | null>(() => {
    if (activeSpeakerId === null) return null;
    if (moderator && moderator.id === activeSpeakerId && layout.moderatorSeat) {
      return layout.moderatorSeat.position;
    }
    const idx = players.findIndex((p) => p.id === activeSpeakerId);
    if (idx >= 0 && idx < layout.playerSeats.length) {
      return layout.playerSeats[idx].position;
    }
    return null;
  }, [activeSpeakerId, moderator, players, layout]);

  const groupSeatPositions = useMemo<Vec3[]>(() => {
    const positions: Vec3[] = [];
    for (let i = 0; i < layout.playerSeats.length; i += 1) {
      if (players[i]) {
        positions.push(layout.playerSeats[i].position);
      }
    }
    if (moderator && layout.moderatorSeat) {
      positions.push(layout.moderatorSeat.position);
    }
    return positions;
  }, [layout, players, moderator]);

  return (
    <>
      {immersive ? (
        <>
          <color attach="background" args={["#3B3026"]} />
          <fog attach="fog" args={["#3B3026", 16, 48]} />

          {useReducedLights ? (
            <>
              {/* Mobile / Low-Med lighting: max 2 dynamic lights (no point lights, no shadow pass) */}
              <hemisphereLight args={["#FFEBD2", "#6E4B2E", 1.25]} />
              <directionalLight
                position={[6.2, 7.6, 4.4]}
                intensity={1.15}
                color="#FFF5E6"
              />
            </>
          ) : (
            <>
              {/* Desktop High lighting: hemisphere + soft key directional + overhead & credenza warm lamps */}
              <ambientLight intensity={0.44} color="#FFF3E4" />
              <hemisphereLight args={["#DCEBFF", "#7C5636", 0.68]} />
              <directionalLight
                position={[6.2, 7.6, 4.4]}
                intensity={1.05}
                color="#FFF5E6"
                castShadow={shadowsEnabled}
                shadow-mapSize={[1024, 1024]}
                shadow-bias={-0.0004}
                shadow-normalBias={0.03}
                shadow-camera-left={-5.8}
                shadow-camera-right={5.8}
                shadow-camera-top={5.8}
                shadow-camera-bottom={-5.8}
                shadow-camera-near={1}
                shadow-camera-far={22}
              />
              <pointLight
                position={[0, 4.2, 0]}
                intensity={1.35}
                distance={12}
                decay={2}
                color="#FFE6C7"
              />
              <pointLight
                position={[0, 1.42, -6.15]}
                intensity={1.25}
                distance={5.5}
                decay={2}
                color="#FFD59E"
              />
            </>
          )}
        </>
      ) : (
        <>
          <color attach="background" args={["#F1F5F9"]} />

          {useReducedLights ? (
            <>
              <hemisphereLight args={["#FFFFFF", "#CBD5E1", 1.25]} />
              <directionalLight position={[4.5, 8.5, 5.5]} intensity={1.05} />
            </>
          ) : (
            <>
              {/* Soft, even studio lighting for Dashboard card */}
              <ambientLight intensity={0.74} color="#FFFFFF" />
              <hemisphereLight args={["#F8FAFC", "#CBD5E1", 0.6]} />
              <directionalLight
                position={[4.5, 8.5, 5.5]}
                intensity={0.95}
                castShadow={shadowsEnabled}
                shadow-mapSize={[1024, 1024]}
                shadow-bias={-0.0004}
                shadow-normalBias={0.03}
                shadow-camera-left={-5.5}
                shadow-camera-right={5.5}
                shadow-camera-top={5.5}
                shadow-camera-bottom={-5.5}
                shadow-camera-near={1}
                shadow-camera-far={20}
              />
            </>
          )}
        </>
      )}

      <FrameDemandDriver
        isDemandMode={isDemandMode}
        hasActiveMotion={hasActiveMotion}
        graphicsQuality={graphicsQuality}
        changeSignature={demandSignature}
      />

      {perfTextRef && (
        <ScenePerfSampler
          perfTextRef={perfTextRef}
          graphicsQuality={graphicsQuality}
          isDemandMode={isDemandMode}
        />
      )}

      <CameraRig
        cameraPosition={layout.cameraConfig.position}
        defaultTarget={layout.cameraConfig.target}
        speakerPosition={speakerPosition}
        minDistance={layout.cameraConfig.minDistance}
        maxDistance={layout.cameraConfig.maxDistance}
        seatCountKey={seatCountKey}
        isCompact={isCompact}
        shadowsEnabled={shadowsEnabled}
        reducedMotion={reducedMotion}
        resetCameraSignal={resetCameraSignal}
        focusSpeakerSignal={focusSpeakerSignal}
        isInteractingRef={isInteractingRef}
        isCameraTransitioningRef={isCameraTransitioningRef}
      />

      {immersive ? (
        <ImmersiveRoomEnvironment
          assets={assets}
          rugRadius={layout.seatRadius + 0.78}
          receiveShadow={shadowsEnabled}
        />
      ) : (
        <>
          {/* Neutral matte floor */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0, 0]}
            material={assets.materials.floor}
            receiveShadow={shadowsEnabled}
          >
            <circleGeometry args={[14, 40]} />
          </mesh>

          {/* Subtle flat floor mat under table */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.002, 0]}
            material={assets.materials.rug}
            receiveShadow={shadowsEnabled}
          >
            <circleGeometry args={[layout.seatRadius + 0.72, 40]} />
          </mesh>
        </>
      )}

      {/* Baked grounding contact shadows under table & chairs (Desktop High only) */}
      {shadowsEnabled && (
        <ContactShadows
          key={`contact-${seatCountKey}`}
          position={[0, 0.006, 0]}
          opacity={immersive ? 0.42 : 0.3}
          scale={layout.seatRadius * 2.8 + 2.4}
          blur={2.2}
          far={2.2}
          frames={1}
          resolution={256}
          color={immersive ? "#1E140B" : "#334155"}
        />
      )}

      {/* Center round conference table (tabletop + merged apron/pedestal/base -> 2 draw calls) */}
      <group>
        <mesh
          position={[0, tableTopCenterY, 0]}
          material={
            immersive
              ? assets.materials.warmTableTop
              : assets.materials.tableTop
          }
          castShadow={shadowsEnabled}
          receiveShadow={shadowsEnabled}
        >
          <cylinderGeometry
            args={[layout.tableRadius, layout.tableRadius, tableThickness, 40]}
          />
        </mesh>
        <mesh
          geometry={mergedTableFrameGeo}
          material={assets.materials.tableFrame}
          castShadow={shadowsEnabled}
          receiveShadow={shadowsEnabled}
        />
      </group>

      {/* Instanced player chairs sharing exact seat anchor & per-character seatHeight */}
      <InstancedChairs
        seats={layout.playerSeats}
        seatHeights={playerSeatHeights}
        seatingConfig={seatingConfig}
        assets={assets}
        castShadow={shadowsEnabled}
      />

      {/* Empty seat tag anchors stay visible immediately outside Suspense */}
      {layout.playerSeats.map((seat) => {
        const participant = players[seat.index] ?? null;
        if (participant) return null;
        const key = `empty-${seat.index}`;
        return (
          <EmptySeatAnchor
            key={key}
            tagKey={key}
            tagAnchorsRef={tagAnchorsRef}
            position={seat.position}
            rotationY={seat.seatFacing}
          />
        );
      })}

      {/* Moderator desk stays visible immediately outside Suspense */}
      {moderator && layout.moderatorSeat && (
        <group
          position={layout.moderatorSeat.deskPosition}
          rotation={[0, layout.moderatorSeat.deskRotationY, 0]}
        >
          <mesh
            geometry={assets.geometries.modDeskTop}
            material={assets.materials.modDeskTop}
            position={[0, tableTopCenterY, 0]}
            castShadow={shadowsEnabled}
            receiveShadow
          />
          <mesh
            geometry={assets.geometries.modDeskLeg}
            material={assets.materials.tableFrame}
            position={[-0.37, (tableTopY - tableThickness) * 0.5, -0.17]}
            scale={[1, (tableTopY - tableThickness) / 0.7, 1]}
            castShadow={shadowsEnabled}
          />
          <mesh
            geometry={assets.geometries.modDeskLeg}
            material={assets.materials.tableFrame}
            position={[0.37, (tableTopY - tableThickness) * 0.5, -0.17]}
            scale={[1, (tableTopY - tableThickness) / 0.7, 1]}
            castShadow={shadowsEnabled}
          />
          <mesh
            geometry={assets.geometries.modDeskLeg}
            material={assets.materials.tableFrame}
            position={[-0.37, (tableTopY - tableThickness) * 0.5, 0.17]}
            scale={[1, (tableTopY - tableThickness) / 0.7, 1]}
            castShadow={shadowsEnabled}
          />
          <mesh
            geometry={assets.geometries.modDeskLeg}
            material={assets.materials.tableFrame}
            position={[0.37, (tableTopY - tableThickness) * 0.5, 0.17]}
            scale={[1, (tableTopY - tableThickness) / 0.7, 1]}
            castShadow={shadowsEnabled}
          />
          <mesh
            geometry={assets.geometries.modNotepad}
            material={assets.materials.notepadPaper}
            position={[0, tableTopY + 0.006, -0.02]}
            receiveShadow
          />
        </group>
      )}

      {/* Single group-level Suspense boundary around ALL rigged characters.
          While GLBs download, room/table/chairs stay visible with a flat DOM indicator
          and ZERO legacy blocky avatars ever render. */}
      <Suspense
        fallback={
          <ParticipantsLoadingSignal onLoadingChange={onModelsLoadingChange} />
        }
      >
        {layout.playerSeats.map((seat) => {
          const participant = players[seat.index] ?? null;
          if (!participant) return null;

          const isThinking = Boolean(
            currentSpeaker?.participant_id === participant.id &&
              currentSpeaker.phase === "thinking"
          );
          const isSpeaking = Boolean(
            participant.is_ai
              ? ttsSpeakingParticipantId === participant.id
              : currentSpeaker?.participant_id === participant.id
          );
          const qPos = queuePosition.get(participant.id) ?? null;
          const key = `p-${participant.id}`;

          return (
            <RiggedParticipantAvatar
              key={key}
              tagKey={key}
              seatIndex={seat.index}
              tagAnchorsRef={tagAnchorsRef}
              participant={participant}
              position={seat.position}
              rotationY={seat.seatFacing}
              seatRadiusOffset={layout.seatRadiusOffset}
              tableRadius={layout.tableRadius}
              seatingConfig={seatingConfig}
              showDebugWireframes={showDebugWireframes}
              isCompact={isCompact}
              graphicsQuality={graphicsQuality}
              isYou={Boolean(youId !== null && participant.id === youId)}
              isSpeaking={isSpeaking}
              isThinking={isThinking}
              isHumanRecording={isHumanRecording}
              queuePosition={qPos}
              speakerWorldPosition={speakerPosition}
              groupSeatPositions={groupSeatPositions}
              assets={assets}
              renderChair={false}
              castShadow={shadowsEnabled}
              reducedMotion={reducedMotion}
            />
          );
        })}

        {moderator && layout.moderatorSeat && (
          <RiggedParticipantAvatar
            key={`p-${moderator.id}`}
            tagKey={`p-${moderator.id}`}
            seatIndex={layout.playerSeats.length}
            tagAnchorsRef={tagAnchorsRef}
            participant={moderator}
            position={layout.moderatorSeat.position}
            rotationY={layout.moderatorSeat.seatFacing}
            seatRadiusOffset={layout.seatRadiusOffset}
            tableRadius={layout.tableRadius}
            seatingConfig={seatingConfig}
            showDebugWireframes={showDebugWireframes}
            isModeratorSeat
            isCompact={isCompact}
            graphicsQuality={graphicsQuality}
            isYou={youId !== null && moderator.id === youId}
            isSpeaking={currentSpeaker?.participant_id === moderator.id}
            isThinking={false}
            isHumanRecording={isHumanRecording}
            queuePosition={modQueuePos}
            speakerWorldPosition={speakerPosition}
            groupSeatPositions={groupSeatPositions}
            assets={assets}
            renderChair
            castShadow={shadowsEnabled}
            reducedMotion={reducedMotion}
          />
        )}
      </Suspense>

      <TagOverlayProjector
        tagAnchorsRef={tagAnchorsRef}
        tagElementsRef={tagElementsRef}
        isInteractingRef={isInteractingRef}
        isCompact={isCompact}
        activeSpeakerTagKey={activeSpeakerTagKey}
        safeInsets={safeInsets}
      />
    </>
  );
});
