"use client";

import { Suspense, useEffect, useMemo, useRef, type RefObject } from "react";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { ComponentRef } from "react";
import * as THREE from "three";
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
  safeInsets,
}: TagOverlayProjectorProps) {
  const scratch = useMemo(
    () => ({
      worldPos: new THREE.Vector3(),
      camPos: new THREE.Vector3(),
      camDir: new THREE.Vector3(),
      toPoint: new THREE.Vector3(),
      visible: [] as ProjectedTagItem[],
    }),
    []
  );

  useFrame(({ camera, size }) => {
    const anchors = tagAnchorsRef.current;
    const elements = tagElementsRef.current;
    if (!anchors || !elements || elements.size === 0) return;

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

    elements.forEach((el, key) => {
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
      const w = el.offsetWidth || 104;
      const h = el.offsetHeight || 28;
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
    });

    // Lightweight overlap separation pass (<= 11 tags) so 10-seat rooms stay crisp
    if (visible.length > 1) {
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
function InstancedChairs({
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
}

const BACK_WALL_SLATS = [-6.2, -5.3, -4.4, -3.5, -2.6, 2.6, 3.5, 4.4, 5.3, 6.2];

/**
 * Procedural architectural conference room for immersive mode.
 * Built strictly from primitives & memoised materials (0 external textures/GLBs, no bloom/neon).
 */
function ImmersiveRoomEnvironment({
  assets,
  rugRadius,
}: {
  assets: SceneAssets;
  rugRadius: number;
}) {
  const m = assets.materials;

  return (
    <group>
      {/* Warm wood-coloured conference floor */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        material={m.warmWoodFloor}
        receiveShadow
      >
        <planeGeometry args={[18, 16]} />
      </mesh>

      {/* Subtle circular rug beneath the round table */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.003, 0]}
        material={m.warmRug}
        receiveShadow
      >
        <circleGeometry args={[rugRadius, 48]} />
      </mesh>

      {/* Ceiling */}
      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, 5.0, 0]}
        material={m.ceiling}
      >
        <planeGeometry args={[18, 16]} />
      </mesh>

      {/* Two simple ceiling pendant lamps */}
      {[-2.1, 2.1].map((x) => (
        <group key={x} position={[x, 4.72, -0.3]}>
          <mesh position={[0, 0.16, 0]} material={m.windowFrame}>
            <cylinderGeometry args={[0.02, 0.02, 0.32, 8]} />
          </mesh>
          <mesh position={[0, 0, 0]} material={m.windowFrame}>
            <cylinderGeometry args={[0.26, 0.32, 0.08, 20]} />
          </mesh>
          <mesh position={[0, -0.045, 0]} material={m.lampShade}>
            <cylinderGeometry args={[0.24, 0.24, 0.02, 20]} />
          </mesh>
        </group>
      ))}

      {/* Panelled back wall */}
      <mesh position={[0, 2.5, -6.9]} material={m.wallWood} receiveShadow>
        <boxGeometry args={[16.2, 5.0, 0.2]} />
      </mesh>

      {/* Vertical timber battens along back wall */}
      {BACK_WALL_SLATS.map((x) => (
        <mesh key={x} position={[x, 2.5, -6.76]} material={m.wallTrim}>
          <boxGeometry args={[0.1, 4.9, 0.08]} />
        </mesh>
      ))}

      {/* Back wall baseboard */}
      <mesh position={[0, 0.09, -6.77]} material={m.wallTrim}>
        <boxGeometry args={[16, 0.18, 0.06]} />
      </mesh>

      {/* Center credenza / console cabinet against back wall */}
      <group position={[0, 0, -6.32]}>
        <mesh position={[0, 0.42, 0]} material={m.cabinetWood} receiveShadow>
          <boxGeometry args={[3.4, 0.84, 0.56]} />
        </mesh>
        <mesh position={[0, 0.855, 0.01]} material={m.wallTrim}>
          <boxGeometry args={[3.5, 0.04, 0.6]} />
        </mesh>
        {/* Warm table lamp on credenza */}
        <group position={[0, 0.88, -0.02]}>
          <mesh position={[0, 0.04, 0]} material={m.lampBrass}>
            <cylinderGeometry args={[0.08, 0.1, 0.08, 14]} />
          </mesh>
          <mesh position={[0, 0.18, 0]} material={m.lampBrass}>
            <cylinderGeometry args={[0.02, 0.02, 0.24, 10]} />
          </mesh>
          <mesh position={[0, 0.34, 0]} material={m.lampShade}>
            <cylinderGeometry args={[0.12, 0.18, 0.22, 16]} />
          </mesh>
        </group>
        {/* Minimal stacked books on left of credenza */}
        <mesh position={[-1.15, 0.91, 0.04]} material={m.bookAccentA}>
          <boxGeometry args={[0.32, 0.07, 0.22]} />
        </mesh>
        <mesh position={[-1.13, 0.975, 0.02]} material={m.bookAccentB}>
          <boxGeometry args={[0.26, 0.06, 0.2]} />
        </mesh>
        {/* Simple ceramic accent on right of credenza */}
        <mesh position={[1.15, 1.0, 0]} material={m.notepadPaper}>
          <cylinderGeometry args={[0.07, 0.09, 0.24, 14]} />
        </mesh>
      </group>

      {/* Left corner side shelf unit */}
      <group position={[-6.45, 0, -5.65]} rotation={[0, 0.32, 0]}>
        <mesh position={[0, 0.95, 0]} material={m.cabinetWood}>
          <boxGeometry args={[1.15, 1.9, 0.4]} />
        </mesh>
        <mesh position={[0, 1.92, 0]} material={m.wallTrim}>
          <boxGeometry args={[1.22, 0.05, 0.44]} />
        </mesh>
        {/* Shelf books */}
        <mesh position={[-0.25, 1.46, 0.12]} material={m.bookAccentA}>
          <boxGeometry args={[0.08, 0.28, 0.22]} />
        </mesh>
        <mesh position={[-0.14, 1.44, 0.12]} material={m.bookAccentB}>
          <boxGeometry args={[0.08, 0.24, 0.22]} />
        </mesh>
        <mesh position={[0.22, 2.02, 0]} material={m.lampShade}>
          <cylinderGeometry args={[0.09, 0.11, 0.16, 14]} />
        </mesh>
      </group>

      {/* Right wall with large daylight windows & architectural mullions */}
      <group position={[7.6, 0, 0]}>
        {/* Upper lintel */}
        <mesh position={[0, 4.55, 0]} material={m.wallWood}>
          <boxGeometry args={[0.24, 0.9, 14.4]} />
        </mesh>
        {/* Lower sill wall */}
        <mesh position={[0, 0.25, 0]} material={m.wallWood}>
          <boxGeometry args={[0.24, 0.5, 14.4]} />
        </mesh>
        {/* Emissive pale-blue daylight panes */}
        <mesh position={[0.08, 2.35, -0.4]} material={m.windowPane}>
          <boxGeometry args={[0.05, 3.8, 12.0]} />
        </mesh>
        {/* Dark architectural window mullions */}
        {[-6.2, -3.2, -0.2, 2.8, 5.6].map((z) => (
          <mesh key={`rm-${z}`} position={[-0.02, 2.35, z]} material={m.windowFrame}>
            <boxGeometry args={[0.16, 4.0, 0.12]} />
          </mesh>
        ))}
        <mesh position={[-0.02, 2.45, -0.4]} material={m.windowFrame}>
          <boxGeometry args={[0.14, 0.1, 12.2]} />
        </mesh>
      </group>

      {/* Left wall with matching daylight window opening */}
      <group position={[-7.6, 0, 0]}>
        <mesh position={[0, 4.55, 0]} material={m.wallWood}>
          <boxGeometry args={[0.24, 0.9, 14.4]} />
        </mesh>
        <mesh position={[0, 0.25, 0]} material={m.wallWood}>
          <boxGeometry args={[0.24, 0.5, 14.4]} />
        </mesh>
        <mesh position={[-0.08, 2.35, 0.4]} material={m.windowPane}>
          <boxGeometry args={[0.05, 3.8, 9.4]} />
        </mesh>
        {[-4.3, -1.2, 1.9, 5.0].map((z) => (
          <mesh key={`lm-${z}`} position={[0.02, 2.35, z]} material={m.windowFrame}>
            <boxGeometry args={[0.16, 4.0, 0.12]} />
          </mesh>
        ))}
        <mesh position={[0.02, 2.45, 0.4]} material={m.windowFrame}>
          <boxGeometry args={[0.14, 0.1, 9.5]} />
        </mesh>
      </group>
    </group>
  );
}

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
  reducedMotion: boolean;
  resetCameraSignal: number;
  focusSpeakerSignal: number;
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
  reducedMotion,
  resetCameraSignal,
  focusSpeakerSignal,
}: CameraRigProps) {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const isInteractingRef = useRef(false);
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
    camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
    if (controlsRef.current) {
      controlsRef.current.target.set(
        defaultTarget[0],
        defaultTarget[1],
        defaultTarget[2]
      );
      controlsRef.current.update();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatCountKey]);

  // Smooth transition when user clicks "Reset view"
  useEffect(() => {
    if (resetCameraSignal === 0) return;
    if (reducedMotion) {
      transitionGoalRef.current = null;
      camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
      if (controlsRef.current) {
        controlsRef.current.target.set(
          defaultTarget[0],
          defaultTarget[1],
          defaultTarget[2]
        );
        controlsRef.current.update();
      }
    } else {
      transitionGoalRef.current = {
        camPos: [...cameraPosition],
        target: [...defaultTarget],
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetCameraSignal]);

  // Smooth transition when user clicks "Focus speaker"
  useEffect(() => {
    if (focusSpeakerSignal === 0 || !speakerPosition) return;
    const goal = computeFocusSpeakerGoal(speakerPosition);
    if (reducedMotion) {
      transitionGoalRef.current = null;
      camera.position.set(goal.camPos[0], goal.camPos[1], goal.camPos[2]);
      if (controlsRef.current) {
        controlsRef.current.target.set(goal.target[0], goal.target[1], goal.target[2]);
        controlsRef.current.update();
      }
    } else {
      transitionGoalRef.current = goal;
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
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      pressedKeysRef.current.delete(event.key.toLowerCase());
    };

    const handleBlur = () => {
      pressedKeysRef.current.clear();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);
    const target = controls.target;

    // Keyboard WASD / Arrow camera panning
    const keys = pressedKeysRef.current;
    if (keys.size > 0) {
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
      return;
    }

    if (isInteractingRef.current) return;

    // One-shot smooth transition for "Reset view" or "Focus speaker"
    // (No automatic nudging — camera never fights the user.)
    const goal = transitionGoalRef.current;
    if (!goal) return;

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
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableRotate
      enablePan
      enableZoom
      screenSpacePanning
      zoomToCursor
      enableDamping={!reducedMotion}
      dampingFactor={0.08}
      minDistance={minDistance}
      maxDistance={maxDistance}
      onStart={() => {
        isInteractingRef.current = true;
        transitionGoalRef.current = null;
      }}
      onEnd={() => {
        isInteractingRef.current = false;
      }}
    />
  );
}

export function ConferenceRoomScene({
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
}: ConferenceRoomSceneProps) {
  const { gl } = useThree();
  const assets = useMemo(() => createSceneAssets(), []);
  const shadowsEnabled = graphicsQuality === "high";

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

          {/* Warm realistic room lighting: hemisphere + soft key directional + overhead & credenza warm lamps */}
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
      ) : (
        <>
          <color attach="background" args={["#F1F5F9"]} />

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

      <CameraRig
        cameraPosition={layout.cameraConfig.position}
        defaultTarget={layout.cameraConfig.target}
        speakerPosition={speakerPosition}
        minDistance={layout.cameraConfig.minDistance}
        maxDistance={layout.cameraConfig.maxDistance}
        seatCountKey={seatCountKey}
        reducedMotion={reducedMotion}
        resetCameraSignal={resetCameraSignal}
        focusSpeakerSignal={focusSpeakerSignal}
      />

      {immersive ? (
        <ImmersiveRoomEnvironment
          assets={assets}
          rugRadius={layout.seatRadius + 0.78}
        />
      ) : (
        <>
          {/* Neutral matte floor */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0, 0]}
            material={assets.materials.floor}
            receiveShadow
          >
            <circleGeometry args={[14, 48]} />
          </mesh>

          {/* Subtle flat floor mat under table */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.002, 0]}
            material={assets.materials.rug}
            receiveShadow
          >
            <circleGeometry args={[layout.seatRadius + 0.72, 48]} />
          </mesh>
        </>
      )}

      {/* Baked grounding contact shadows under table & chairs (frames=1 -> zero ongoing per-frame cost) */}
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

      {/* Center round conference table (real-world height 0.75 m, thickness 0.04 m) */}
      <group>
        <mesh
          position={[0, tableTopCenterY, 0]}
          material={
            immersive
              ? assets.materials.warmTableTop
              : assets.materials.tableTop
          }
          castShadow={shadowsEnabled}
          receiveShadow
        >
          <cylinderGeometry
            args={[layout.tableRadius, layout.tableRadius, tableThickness, 48]}
          />
        </mesh>
        <mesh
          position={[0, tableApronCenterY, 0]}
          material={assets.materials.tableFrame}
          castShadow={shadowsEnabled}
        >
          <cylinderGeometry
            args={[
              layout.tableRadius * 0.68,
              layout.tableRadius * 0.68,
              tableApronHeight,
              32,
            ]}
          />
        </mesh>
        <mesh
          position={[0, tablePedestalCenterY, 0]}
          material={assets.materials.tableFrame}
          castShadow={shadowsEnabled}
        >
          <cylinderGeometry args={[0.14, 0.18, tablePedestalHeight, 16]} />
        </mesh>
        <mesh
          position={[0, 0.02, 0]}
          material={assets.materials.tableFrame}
          receiveShadow
        >
          <cylinderGeometry args={[0.56, 0.6, 0.04, 24]} />
        </mesh>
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
        safeInsets={safeInsets}
      />
    </>
  );
}
