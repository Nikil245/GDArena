"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { ComponentRef } from "react";
import * as THREE from "three";
import type { Participant, Speaker } from "@/lib/types";
import type { SeatTransform, TableLayout, Vec3 } from "./layout";
import { ParticipantAvatar } from "./ParticipantAvatar";
import type { TagAnchorMap, TagElementMap } from "./ParticipantTagOverlay";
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
  reducedMotion?: boolean;
  resetCameraSignal?: number;
  safeInsets?: TagSafeInsets;
  tagAnchorsRef: RefObject<TagAnchorMap>;
  tagElementsRef: RefObject<TagElementMap>;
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
  assets: SceneAssets;
  castShadow: boolean;
}

const LEG_OFFSETS: readonly Vec3[] = [
  [-0.17, 0.21, 0.17],
  [0.17, 0.21, 0.17],
  [-0.17, 0.21, -0.15],
  [0.17, 0.21, -0.15],
];

/**
 * Renders all repeated player chairs with 4 instanced meshes instead of 7 meshes per seat.
 */
function InstancedChairs({ seats, assets, castShadow }: InstancedChairsProps) {
  const seatMeshRef = useRef<THREE.InstancedMesh>(null);
  const backMeshRef = useRef<THREE.InstancedMesh>(null);
  const spineMeshRef = useRef<THREE.InstancedMesh>(null);
  const legMeshRef = useRef<THREE.InstancedMesh>(null);

  const count = seats.length;

  useEffect(() => {
    const seatMesh = seatMeshRef.current;
    const backMesh = backMeshRef.current;
    const spineMesh = spineMeshRef.current;
    const legMesh = legMeshRef.current;
    if (!seatMesh || !backMesh || !spineMesh || !legMesh) return;

    const seatMatrix = new THREE.Matrix4();
    const localMatrix = new THREE.Matrix4();
    const finalMatrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const backQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-0.08, 0, 0)
    );
    const identityQuat = new THREE.Quaternion();

    seats.forEach((seat, idx) => {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), seat.rotationY);
      seatMatrix.compose(
        new THREE.Vector3(seat.position[0], seat.position[1], seat.position[2]),
        quat,
        scaleOne
      );

      // Seat cushion
      localMatrix.compose(
        new THREE.Vector3(0, 0.44, 0.02),
        identityQuat,
        scaleOne
      );
      finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
      seatMesh.setMatrixAt(idx, finalMatrix);

      // Chair backrest
      localMatrix.compose(
        new THREE.Vector3(0, 0.68, -0.175),
        backQuat,
        scaleOne
      );
      finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
      backMesh.setMatrixAt(idx, finalMatrix);

      // Chair spine
      localMatrix.compose(
        new THREE.Vector3(0, 0.56, -0.19),
        identityQuat,
        scaleOne
      );
      finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
      spineMesh.setMatrixAt(idx, finalMatrix);

      // Four legs
      LEG_OFFSETS.forEach((offset, legIdx) => {
        localMatrix.compose(
          new THREE.Vector3(offset[0], offset[1], offset[2]),
          identityQuat,
          scaleOne
        );
        finalMatrix.multiplyMatrices(seatMatrix, localMatrix);
        legMesh.setMatrixAt(idx * 4 + legIdx, finalMatrix);
      });
    });

    seatMesh.instanceMatrix.needsUpdate = true;
    backMesh.instanceMatrix.needsUpdate = true;
    spineMesh.instanceMatrix.needsUpdate = true;
    legMesh.instanceMatrix.needsUpdate = true;
  }, [seats]);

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
        key={`backs-${count}`}
        ref={backMeshRef}
        args={[assets.geometries.chairBack, assets.materials.chairCushion, count]}
        castShadow={castShadow}
        receiveShadow
      />
      <instancedMesh
        key={`spines-${count}`}
        ref={spineMeshRef}
        args={[assets.geometries.chairSpine, assets.materials.chairFrame, count]}
        castShadow={castShadow}
      />
      <instancedMesh
        key={`legs-${count}`}
        ref={legMeshRef}
        args={[assets.geometries.chairLeg, assets.materials.chairFrame, count * 4]}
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

interface CameraRigProps {
  cameraPosition: Vec3;
  defaultTarget: Vec3;
  speakerPosition: Vec3 | null;
  minDistance: number;
  maxDistance: number;
  seatCountKey: string;
  immersive: boolean;
  reducedMotion: boolean;
  resetCameraSignal: number;
}

function CameraRig({
  cameraPosition,
  defaultTarget,
  speakerPosition,
  minDistance,
  maxDistance,
  seatCountKey,
  immersive,
  reducedMotion,
  resetCameraSignal,
}: CameraRigProps) {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const isDraggingRef = useRef(false);
  const userTookOverRef = useRef(false);
  const resettingRef = useRef(false);

  // Snap to default framing on seat count / mode layout change
  useEffect(() => {
    userTookOverRef.current = false;
    resettingRef.current = false;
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

  // Triggered when user clicks "Reset view"
  useEffect(() => {
    if (resetCameraSignal === 0) return;
    userTookOverRef.current = false;
    if (reducedMotion) {
      resettingRef.current = false;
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
      resettingRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetCameraSignal]);

  useFrame((_, delta) => {
    if (!controlsRef.current || isDraggingRef.current) return;
    const dt = Math.min(delta, 0.05);
    const target = controlsRef.current.target;

    // Smooth camera reset after "Reset view"
    if (resettingRef.current) {
      const nextCamX = THREE.MathUtils.damp(camera.position.x, cameraPosition[0], 6, dt);
      const nextCamY = THREE.MathUtils.damp(camera.position.y, cameraPosition[1], 6, dt);
      const nextCamZ = THREE.MathUtils.damp(camera.position.z, cameraPosition[2], 6, dt);
      const nextTgtX = THREE.MathUtils.damp(target.x, defaultTarget[0], 6, dt);
      const nextTgtY = THREE.MathUtils.damp(target.y, defaultTarget[1], 6, dt);
      const nextTgtZ = THREE.MathUtils.damp(target.z, defaultTarget[2], 6, dt);

      camera.position.set(nextCamX, nextCamY, nextCamZ);
      target.set(nextTgtX, nextTgtY, nextTgtZ);
      controlsRef.current.update();

      const camDist =
        Math.abs(nextCamX - cameraPosition[0]) +
        Math.abs(nextCamY - cameraPosition[1]) +
        Math.abs(nextCamZ - cameraPosition[2]);
      const tgtDist =
        Math.abs(nextTgtX - defaultTarget[0]) +
        Math.abs(nextTgtY - defaultTarget[1]) +
        Math.abs(nextTgtZ - defaultTarget[2]);
      if (camDist < 0.01 && tgtDist < 0.01) {
        camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
        target.set(defaultTarget[0], defaultTarget[1], defaultTarget[2]);
        controlsRef.current.update();
        resettingRef.current = false;
      }
      return;
    }

    // Gentle speaker nudge — disabled under prefers-reduced-motion or once user drags
    if (reducedMotion || userTookOverRef.current) return;

    const nudgeStrength = immersive ? 0.16 : 0.22;
    const goalX = speakerPosition
      ? speakerPosition[0] * nudgeStrength
      : defaultTarget[0];
    const goalY = speakerPosition ? defaultTarget[1] + 0.04 : defaultTarget[1];
    const goalZ = speakerPosition
      ? speakerPosition[2] * nudgeStrength + defaultTarget[2] * 0.5
      : defaultTarget[2];

    const nextX = THREE.MathUtils.damp(target.x, goalX, 2.0, dt);
    const nextY = THREE.MathUtils.damp(target.y, goalY, 2.0, dt);
    const nextZ = THREE.MathUtils.damp(target.z, goalZ, 2.0, dt);

    if (
      Math.abs(nextX - target.x) > 0.0002 ||
      Math.abs(nextY - target.y) > 0.0002 ||
      Math.abs(nextZ - target.z) > 0.0002
    ) {
      target.set(nextX, nextY, nextZ);
      controlsRef.current.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableDamping={!reducedMotion}
      dampingFactor={0.08}
      minAzimuthAngle={immersive ? -0.82 : -0.72}
      maxAzimuthAngle={immersive ? 0.82 : 0.72}
      minPolarAngle={immersive ? 0.54 : 0.62}
      maxPolarAngle={immersive ? 1.22 : 1.26}
      minDistance={minDistance}
      maxDistance={maxDistance}
      onStart={() => {
        isDraggingRef.current = true;
        userTookOverRef.current = true;
        resettingRef.current = false;
      }}
      onEnd={() => {
        isDraggingRef.current = false;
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
  reducedMotion = false,
  resetCameraSignal = 0,
  safeInsets,
  tagAnchorsRef,
  tagElementsRef,
}: ConferenceRoomSceneProps) {
  const assets = useMemo(() => createSceneAssets(), []);

  useEffect(() => {
    return () => {
      assets.dispose();
    };
  }, [assets]);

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

  return (
    <>
      {immersive ? (
        <>
          <color attach="background" args={["#3B3026"]} />
          <fog attach="fog" args={["#3B3026", 11.5, 24]} />

          {/* Warm architectural room lighting: soft ambient + daylight/wood hemisphere + window directional + 2 warm point lights */}
          <ambientLight intensity={0.46} color="#FFF3E4" />
          <hemisphereLight args={["#DCEBFF", "#7C5636", 0.64]} />
          <directionalLight
            position={[6.2, 7.6, 4.4]}
            intensity={0.95}
            color="#FFF5E6"
            castShadow={!isCompact}
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0004}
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
          <ambientLight intensity={0.78} color="#FFFFFF" />
          <hemisphereLight args={["#F8FAFC", "#CBD5E1", 0.55]} />
          <directionalLight
            position={[4.5, 8.5, 5.5]}
            intensity={0.9}
            castShadow={!isCompact}
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0004}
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
        immersive={immersive}
        reducedMotion={reducedMotion}
        resetCameraSignal={resetCameraSignal}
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

      {/* Center round conference table */}
      <group>
        <mesh
          position={[0, 0.71, 0]}
          material={
            immersive
              ? assets.materials.warmTableTop
              : assets.materials.tableTop
          }
          castShadow
          receiveShadow
        >
          <cylinderGeometry
            args={[layout.tableRadius, layout.tableRadius, 0.06, 40]}
          />
        </mesh>
        <mesh
          position={[0, 0.655, 0]}
          material={assets.materials.tableFrame}
          castShadow
        >
          <cylinderGeometry
            args={[
              layout.tableRadius * 0.82,
              layout.tableRadius * 0.82,
              0.05,
              32,
            ]}
          />
        </mesh>
        <mesh
          position={[0, 0.34, 0]}
          material={assets.materials.tableFrame}
          castShadow
        >
          <cylinderGeometry args={[0.14, 0.18, 0.64, 16]} />
        </mesh>
        <mesh
          position={[0, 0.025, 0]}
          material={assets.materials.tableFrame}
          receiveShadow
        >
          <cylinderGeometry args={[0.58, 0.62, 0.04, 24]} />
        </mesh>
      </group>

      {/* Instanced player chairs (4 draw calls total across 2..10 seats) */}
      <InstancedChairs
        seats={layout.playerSeats}
        assets={assets}
        castShadow={!isCompact}
      />

      {/* Player seats (2..10 evenly spaced around table) */}
      {layout.playerSeats.map((seat) => {
        const participant = players[seat.index] ?? null;
        const isThinking = Boolean(
          participant &&
            currentSpeaker?.participant_id === participant.id &&
            currentSpeaker.phase === "thinking"
        );
        const isSpeaking = Boolean(
          participant &&
            (participant.is_ai
              ? ttsSpeakingParticipantId === participant.id
              : currentSpeaker?.participant_id === participant.id)
        );
        const qPos = participant ? queuePosition.get(participant.id) ?? null : null;
        const key = participant ? `p-${participant.id}` : `empty-${seat.index}`;

        return (
          <ParticipantAvatar
            key={key}
            tagKey={key}
            tagAnchorsRef={tagAnchorsRef}
            participant={participant}
            position={seat.position}
            rotationY={seat.rotationY}
            isYou={Boolean(participant && youId !== null && participant.id === youId)}
            isSpeaking={isSpeaking}
            isThinking={isThinking}
            isHumanRecording={isHumanRecording}
            queuePosition={qPos}
            assets={assets}
            renderChair={false}
            reducedMotion={reducedMotion}
          />
        );
      })}

      {/* Dedicated Moderator seat & small desk at the head of the table */}
      {moderator && layout.moderatorSeat && (
        <group>
          <group
            position={layout.moderatorSeat.deskPosition}
            rotation={[0, layout.moderatorSeat.deskRotationY, 0]}
          >
            <mesh
              geometry={assets.geometries.modDeskTop}
              material={assets.materials.modDeskTop}
              position={[0, 0.71, 0]}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={assets.geometries.modDeskLeg}
              material={assets.materials.tableFrame}
              position={[-0.37, 0.35, -0.17]}
              castShadow
            />
            <mesh
              geometry={assets.geometries.modDeskLeg}
              material={assets.materials.tableFrame}
              position={[0.37, 0.35, -0.17]}
              castShadow
            />
            <mesh
              geometry={assets.geometries.modDeskLeg}
              material={assets.materials.tableFrame}
              position={[-0.37, 0.35, 0.17]}
              castShadow
            />
            <mesh
              geometry={assets.geometries.modDeskLeg}
              material={assets.materials.tableFrame}
              position={[0.37, 0.35, 0.17]}
              castShadow
            />
            <mesh
              geometry={assets.geometries.modNotepad}
              material={assets.materials.notepadPaper}
              position={[0, 0.736, -0.02]}
              receiveShadow
            />
          </group>

          <ParticipantAvatar
            key={`p-${moderator.id}`}
            tagKey={`p-${moderator.id}`}
            tagAnchorsRef={tagAnchorsRef}
            participant={moderator}
            position={layout.moderatorSeat.position}
            rotationY={layout.moderatorSeat.rotationY}
            isModeratorSeat
            isYou={youId !== null && moderator.id === youId}
            isSpeaking={currentSpeaker?.participant_id === moderator.id}
            isThinking={false}
            isHumanRecording={isHumanRecording}
            queuePosition={modQueuePos}
            assets={assets}
            reducedMotion={reducedMotion}
          />
        </group>
      )}

      <TagOverlayProjector
        tagAnchorsRef={tagAnchorsRef}
        tagElementsRef={tagElementsRef}
        safeInsets={safeInsets}
      />
    </>
  );
}
