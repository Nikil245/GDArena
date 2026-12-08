"use client";

import {
  Component,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
  type RefObject,
} from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clone as cloneSkinnedScene } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  AVATAR_MODELS,
  logAvatarStatus,
  selectAvatarProfile,
  type AvatarVisualProfile,
} from "@/config/avatars";
import {
  DEFAULT_SEATING_CONFIG,
  type SeatingConfig,
} from "@/config/seating";
import { getParticipantAppearance } from "@/lib/avatar";
import type { GraphicsQuality } from "@/lib/storage";
import type { Participant } from "@/lib/types";
import type { Vec3 } from "./layout";
import type { TagAnchor, TagAnchorMap } from "./ParticipantTagOverlay";
import type { SceneAssets } from "./sceneAssets";
import { normalizeBoneName, useAvatarAnimation } from "./useAvatarAnimation";

// Module-level preload using the exact same URL constants & Meshopt flags as useGLTF below
if (typeof window !== "undefined") {
  for (const model of AVATAR_MODELS) {
    useGLTF.preload(model.url, false, true);
  }
}

export interface EmptySeatAnchorProps {
  tagKey: string;
  tagAnchorsRef: RefObject<TagAnchorMap>;
  position: Vec3;
  rotationY: number;
}

/**
 * Lightweight invisible anchor for unoccupied lobby chairs so "Open seat" / "AI slot"
 * DOM tags project cleanly above empty chairs without mounting any blocky avatar.
 */
export const EmptySeatAnchor = memo(function EmptySeatAnchor({
  tagKey,
  tagAnchorsRef,
  position,
  rotationY,
}: EmptySeatAnchorProps) {
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const anchors = tagAnchorsRef.current;
    const target = groupRef.current;
    if (!anchors || !target) return;
    const anchor: TagAnchor = { object: target, yOffset: 1.05 };
    anchors.set(tagKey, anchor);
    return () => {
      if (anchors.get(tagKey) === anchor) {
        anchors.delete(tagKey);
      }
    };
  }, [tagKey, tagAnchorsRef]);

  return <group ref={groupRef} position={position} rotation={[0, rotationY, 0]} />;
});

export interface RiggedParticipantAvatarProps {
  tagKey: string;
  seatIndex: number;
  tagAnchorsRef: RefObject<TagAnchorMap>;
  participant: Participant;
  position: Vec3;
  rotationY: number;
  seatRadiusOffset: number;
  tableRadius: number;
  seatingConfig?: SeatingConfig;
  showDebugWireframes?: boolean;
  isModeratorSeat?: boolean;
  isCompact?: boolean;
  graphicsQuality?: GraphicsQuality;
  isYou: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  isHumanRecording?: boolean;
  queuePosition: number | null;
  speakerWorldPosition: Vec3 | null;
  groupSeatPositions: readonly Vec3[];
  assets: SceneAssets;
  renderChair?: boolean;
  castShadow?: boolean;
  reducedMotion?: boolean;
}

interface AvatarErrorBoundaryProps {
  resetKey: string;
  seatLabel: string;
  modelId: string;
  canRetry: boolean;
  onRetry: () => void;
  fallback: ReactNode;
  children: ReactNode;
}

interface AvatarErrorBoundaryState {
  hasError: boolean;
  failedKey: string | null;
}

class AvatarErrorBoundary extends Component<
  AvatarErrorBoundaryProps,
  AvatarErrorBoundaryState
> {
  state: AvatarErrorBoundaryState = { hasError: false, failedKey: null };

  static getDerivedStateFromError(): Partial<AvatarErrorBoundaryState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    nextProps: AvatarErrorBoundaryProps,
    prevState: AvatarErrorBoundaryState
  ): Partial<AvatarErrorBoundaryState> | null {
    if (
      prevState.hasError &&
      prevState.failedKey !== null &&
      prevState.failedKey !== nextProps.resetKey
    ) {
      return { hasError: false, failedKey: null };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const stackSummary = error.stack
      ? `${error.message}\n${error.stack}`
      : error.message;
    this.setState({ failedKey: this.props.resetKey });
    if (this.props.canRetry) {
      logAvatarStatus(
        this.props.seatLabel,
        this.props.modelId,
        "error",
        `retrying once after: ${error.message}`
      );
      this.props.onRetry();
      return;
    }
    logAvatarStatus(
      this.props.seatLabel,
      this.props.modelId,
      "error",
      stackSummary
    );
    console.error(
      `[GDArena 3D] Failed to load rigged avatar (${this.props.modelId} @ ${this.props.seatLabel}):`,
      error,
      info
    );
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/**
 * Minimal neutral seated silhouette shown ONLY if a GLB genuinely fails to load
 * (never shown during normal loading and never renders the legacy blocky avatar).
 */
function NeutralSeatedPlaceholder({
  tagKey,
  tagAnchorsRef,
  position,
  rotationY,
  seatHeight,
  isSpeaking,
  isThinking,
  assets,
}: {
  tagKey: string;
  tagAnchorsRef: RefObject<TagAnchorMap>;
  position: Vec3;
  rotationY: number;
  seatHeight: number;
  isSpeaking: boolean;
  isThinking: boolean;
  assets: SceneAssets;
}) {
  const headRef = useRef<THREE.Mesh>(null);
  const neutralMat = useMemo(() => assets.getMat("#64748B", 0.88), [assets]);

  useEffect(() => {
    const anchors = tagAnchorsRef.current;
    const target = headRef.current;
    if (!anchors || !target) return;
    const anchor: TagAnchor = { object: target, yOffset: 0.34 };
    anchors.set(tagKey, anchor);
    return () => {
      if (anchors.get(tagKey) === anchor) {
        anchors.delete(tagKey);
      }
    };
  }, [tagKey, tagAnchorsRef]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {(isSpeaking || isThinking) && (
        <mesh
          geometry={assets.geometries.floorRing}
          material={
            isSpeaking
              ? assets.materials.speakingRing
              : assets.materials.thinkingRing
          }
          position={[0, 0.008, 0.02]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      )}
      <mesh
        geometry={assets.geometries.torso}
        material={neutralMat}
        position={[0, seatHeight + 0.28, -0.05]}
      />
      <mesh
        ref={headRef}
        geometry={assets.geometries.head}
        material={neutralMat}
        position={[0, seatHeight + 0.64, -0.03]}
      />
    </group>
  );
}

/**
 * Dev-only `?debug=seat` wireframe helper showing seat anchor, hips bone,
 * floor contact rings, and table edge plane.
 */
function SeatDebugWireframes({
  seatGroupRef,
  hipsBone,
  leftFootBone,
  rightFootBone,
  seatHeight,
  seatingConfig,
  seatRadiusOffset,
}: {
  seatGroupRef: RefObject<THREE.Group | null>;
  hipsBone: THREE.Object3D | null;
  leftFootBone: THREE.Object3D | null;
  rightFootBone: THREE.Object3D | null;
  seatHeight: number;
  seatingConfig: SeatingConfig;
  seatRadiusOffset: number;
}) {
  const hipsMarkerRef = useRef<THREE.Mesh>(null);
  const leftFootMarkerRef = useRef<THREE.Mesh>(null);
  const rightFootMarkerRef = useRef<THREE.Mesh>(null);
  const scratch = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const group = seatGroupRef.current;
    if (!group) return;
    if (hipsBone && hipsMarkerRef.current) {
      hipsBone.getWorldPosition(scratch);
      group.worldToLocal(scratch);
      hipsMarkerRef.current.position.copy(scratch);
    }
    if (leftFootBone && leftFootMarkerRef.current) {
      leftFootBone.getWorldPosition(scratch);
      group.worldToLocal(scratch);
      leftFootMarkerRef.current.position.set(scratch.x, 0.005, scratch.z);
    }
    if (rightFootBone && rightFootMarkerRef.current) {
      rightFootBone.getWorldPosition(scratch);
      group.worldToLocal(scratch);
      rightFootMarkerRef.current.position.set(scratch.x, 0.005, scratch.z);
    }
  });

  return (
    <group>
      <mesh position={[0, seatHeight - seatingConfig.seatThickness * 0.5, 0]}>
        <boxGeometry
          args={[
            seatingConfig.seatWidth,
            seatingConfig.seatThickness,
            seatingConfig.seatDepth,
          ]}
        />
        <meshBasicMaterial color="#22C55E" wireframe toneMapped={false} />
      </mesh>
      <mesh position={[0, seatHeight, 0]}>
        <sphereGeometry args={[0.02, 8, 8]} />
        <meshBasicMaterial color="#22C55E" wireframe toneMapped={false} />
      </mesh>
      <mesh ref={hipsMarkerRef} position={[0, seatHeight + 0.12, -0.14]}>
        <sphereGeometry args={[0.032, 10, 10]} />
        <meshBasicMaterial color="#06B6D4" wireframe toneMapped={false} />
      </mesh>
      <mesh
        ref={leftFootMarkerRef}
        position={[0.09, 0.005, 0.34]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.04, 0.06, 16]} />
        <meshBasicMaterial
          color="#FACC15"
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <mesh
        ref={rightFootMarkerRef}
        position={[-0.09, 0.005, 0.34]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.04, 0.06, 16]} />
        <meshBasicMaterial
          color="#FACC15"
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <mesh
        position={[
          0,
          seatingConfig.tableHeight - seatingConfig.tableThickness * 0.5,
          seatRadiusOffset,
        ]}
      >
        <boxGeometry args={[0.48, seatingConfig.tableThickness, 0.01]} />
        <meshBasicMaterial color="#F59E0B" wireframe toneMapped={false} />
      </mesh>
    </group>
  );
}

type RegionKind = "outfit" | "trouser" | "skin" | "hair";

function classifyBoneRegion(rawBoneName: string): RegionKind {
  const boneName = normalizeBoneName(rawBoneName);
  if (
    boneName === "Spine" ||
    boneName === "Spine1" ||
    boneName === "Spine2" ||
    boneName === "LeftShoulder" ||
    boneName === "RightShoulder" ||
    boneName === "LeftArm" ||
    boneName === "RightArm" ||
    boneName === "LeftForeArm" ||
    boneName === "RightForeArm"
  ) {
    return "outfit";
  }
  if (
    boneName === "Hips" ||
    boneName.includes("Leg") ||
    boneName.includes("Foot") ||
    boneName.includes("Toe")
  ) {
    return "trouser";
  }
  if (boneName === "HeadEnd" || boneName.startsWith("HeadEnd")) {
    return "hair";
  }
  return "skin";
}

// Shared downscaled texture cache keyed by (source Texture -> maxSize -> CanvasTexture)
// so Low (512px) and Medium (1024px) save GPU VRAM without touching High (2048px)
// and without duplicating canvases across avatars sharing the same GLB.
const scaledTextureCache = new WeakMap<
  THREE.Texture,
  Map<number, THREE.Texture>
>();

function getScaledTexture(
  source: THREE.Texture | null | undefined,
  maxSize: number
): THREE.Texture | null {
  if (!source) return null;
  if (maxSize >= 2048 || typeof document === "undefined") {
    return source;
  }
  const img = source.image as
    | { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
    | undefined;
  if (!img) return source;
  const w = img.naturalWidth ?? img.width ?? 0;
  const h = img.naturalHeight ?? img.height ?? 0;
  if (w <= 0 || h <= 0 || (w <= maxSize && h <= maxSize)) {
    return source;
  }

  let sizeMap = scaledTextureCache.get(source);
  if (sizeMap) {
    const cached = sizeMap.get(maxSize);
    if (cached) return cached;
  } else {
    sizeMap = new Map();
    scaledTextureCache.set(source, sizeMap);
  }

  const ratio = Math.min(maxSize / w, maxSize / h);
  const targetW = Math.max(1, Math.round(w * ratio));
  const targetH = Math.max(1, Math.round(h * ratio));

  try {
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return source;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    ctx.drawImage(img as CanvasImageSource, 0, 0, targetW, targetH);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = source.colorSpace;
    tex.flipY = source.flipY;
    tex.wrapS = source.wrapS;
    tex.wrapT = source.wrapT;
    tex.offset.copy(source.offset);
    tex.repeat.copy(source.repeat);
    tex.center.copy(source.center);
    tex.rotation = source.rotation;
    tex.anisotropy = 1;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    sizeMap.set(maxSize, tex);
    return tex;
  } catch {
    return source;
  }
}

interface ClonedRigBundle {
  clonedScene: THREE.Object3D;
  dispose: () => void;
}

/**
 * Clones a cached glTF scene with `SkeletonUtils.clone`, clones materials per
 * character instance (applying Low-quality Lambert simplification and 512/1024px
 * downscaled textures when enabled while keeping High desktop quality unchanged),
 * and attaches per-instance outfit/hair/skin vertex colors sharing heavy base buffers.
 */
function buildPersonalizedRigInstance(
  sourceScene: THREE.Object3D,
  profile: AvatarVisualProfile,
  graphicsQuality: GraphicsQuality = "high"
): ClonedRigBundle {
  const clonedScene = cloneSkinnedScene(sourceScene);
  const clonedMaterials: THREE.Material[] = [];
  const wrappedGeometries: Array<{
    geo: THREE.BufferGeometry;
    sharedAttrNames: string[];
  }> = [];
  const maxTexSize =
    graphicsQuality === "low" ? 512 : graphicsQuality === "medium" ? 1024 : 2048;

  clonedScene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.frustumCulled = true;

    const origMats = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    let applyVertexColors = false;

    // Attach bone-weighted outfit/trouser/skin/hair vertex colors on main body SkinnedMesh
    if (
      (mesh as THREE.SkinnedMesh).isSkinnedMesh &&
      mesh.name === "H_DDS_HighRes"
    ) {
      const skinned = mesh as THREE.SkinnedMesh;
      const origGeo = skinned.geometry;
      const posAttr = origGeo.attributes.position;
      const skinIdxAttr = origGeo.attributes.skinIndex;
      const skinWgtAttr = origGeo.attributes.skinWeight;
      const bones = skinned.skeleton?.bones ?? [];

      if (posAttr && skinIdxAttr && skinWgtAttr && bones.length > 0) {
        const boneRegions: RegionKind[] = bones.map((b) =>
          classifyBoneRegion(b.name)
        );
        const headBoneIdx = bones.findIndex((b) => b.name === "Head");

        // Measure head bone Y in raw vertex space to separate hair crown from face
        let headLocalY = Infinity;
        if (headBoneIdx >= 0) {
          let sumY = 0;
          let cnt = 0;
          for (let i = 0; i < posAttr.count; i += 8) {
            if (
              skinIdxAttr.getX(i) === headBoneIdx &&
              skinWgtAttr.getX(i) > 0.7
            ) {
              sumY += posAttr.getY(i);
              cnt += 1;
            }
          }
          if (cnt > 0) headLocalY = sumY / cnt;
        }

        const tintByRegion: Record<RegionKind, readonly [number, number, number]> = {
          outfit: profile.outfitTint,
          trouser: profile.trouserTint,
          skin: profile.skinTint,
          hair: profile.hairTint,
        };

        const colors = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i += 1) {
          const i0 = skinIdxAttr.getX(i);
          const i1 = skinIdxAttr.getY(i);
          const i2 = skinIdxAttr.getZ(i);
          const i3 = skinIdxAttr.getW(i);
          const w0 = skinWgtAttr.getX(i);
          const w1 = skinWgtAttr.getY(i);
          const w2 = skinWgtAttr.getZ(i);
          const w3 = skinWgtAttr.getW(i);
          const wSum = w0 + w1 + w2 + w3 || 1;

          const indices = [i0, i1, i2, i3];
          const weights = [w0 / wSum, w1 / wSum, w2 / wSum, w3 / wSum];

          let r = 0;
          let g = 0;
          let b = 0;
          const vy = posAttr.getY(i);

          for (let k = 0; k < 4; k += 1) {
            const w = weights[k];
            if (w <= 0) continue;
            const bIdx = indices[k];
            let reg: RegionKind = boneRegions[bIdx] ?? "skin";
            // Upper crown of head gets hair tint while face stays natural skin tint
            if (
              reg === "skin" &&
              bIdx === headBoneIdx &&
              Number.isFinite(headLocalY) &&
              vy > headLocalY + 6.5
            ) {
              reg = "hair";
            }
            const tint = tintByRegion[reg];
            r += tint[0] * w;
            g += tint[1] * w;
            b += tint[2] * w;
          }

          colors[i * 3] = r;
          colors[i * 3 + 1] = g;
          colors[i * 3 + 2] = b;
        }

        // Shallow wrapper shares ALL heavy buffers (positions, UVs, normals, morph targets) by reference
        const instGeo = new THREE.BufferGeometry();
        const sharedAttrNames: string[] = [];
        instGeo.setIndex(origGeo.getIndex());
        for (const [name, attr] of Object.entries(origGeo.attributes)) {
          if (name === "color") continue;
          instGeo.setAttribute(name, attr);
          sharedAttrNames.push(name);
        }
        instGeo.morphAttributes = origGeo.morphAttributes;
        instGeo.morphTargetsRelative = origGeo.morphTargetsRelative;
        instGeo.boundingBox = origGeo.boundingBox;
        instGeo.boundingSphere = origGeo.boundingSphere;
        instGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

        skinned.geometry = instGeo;
        wrappedGeometries.push({ geo: instGeo, sharedAttrNames });
        applyVertexColors = true;
      }
    }

    // Clone material per instance so one character's tints/roughness never leak to another
    const nextMats = origMats.map((orig) => {
      if (!orig) return orig;

      if (
        graphicsQuality === "low" &&
        (orig as THREE.MeshStandardMaterial).isMeshStandardMaterial
      ) {
        const stdOrig = orig as THREE.MeshStandardMaterial;
        const lambert = new THREE.MeshLambertMaterial({
          name: stdOrig.name,
          color: stdOrig.color.clone(),
          map: getScaledTexture(stdOrig.map, maxTexSize),
          vertexColors: applyVertexColors,
          transparent: stdOrig.transparent,
          opacity: stdOrig.opacity,
          alphaTest: stdOrig.alphaTest,
          side: stdOrig.side,
        });
        if (!applyVertexColors && (mesh.name === "h_wig" || stdOrig.name === "Hair")) {
          lambert.color.setRGB(
            profile.hairTint[0],
            profile.hairTint[1],
            profile.hairTint[2]
          );
        }
        lambert.needsUpdate = true;
        clonedMaterials.push(lambert);
        return lambert;
      }

      const clonedMat = orig.clone();
      clonedMaterials.push(clonedMat);

      if ("roughness" in clonedMat) {
        const std = clonedMat as THREE.MeshStandardMaterial;
        std.roughness = Math.max(0.58, Math.min(0.88, std.roughness || 0.74));
        std.metalness = Math.min(0.06, std.metalness || 0.02);

        if (maxTexSize < 2048) {
          std.map = getScaledTexture(std.map, maxTexSize);
          std.normalMap = getScaledTexture(std.normalMap, maxTexSize);
          std.roughnessMap = getScaledTexture(std.roughnessMap, maxTexSize);
        }

        if (applyVertexColors) {
          std.vertexColors = true;
        } else if (mesh.name === "h_wig" || std.name === "Hair") {
          std.color.setRGB(
            profile.hairTint[0],
            profile.hairTint[1],
            profile.hairTint[2]
          );
        }
        std.needsUpdate = true;
      }
      return clonedMat;
    });

    mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
  });

  const dispose = () => {
    for (const mat of clonedMaterials) {
      mat.dispose();
    }
    for (const { geo, sharedAttrNames } of wrappedGeometries) {
      // Detach shared attributes BEFORE disposing so cached GLB GPU buffers remain intact
      for (const name of sharedAttrNames) {
        geo.deleteAttribute(name);
      }
      geo.setIndex(null);
      geo.morphAttributes = {};
      geo.dispose();
    }
  };

  return { clonedScene, dispose };
}

// StrictMode-safe deferred disposal registry: React StrictMode runs
// mount -> effect -> cleanup -> effect synchronously on the same useMemo value,
// so deferring disposal by a short tick lets the immediate remount cancel it
// while genuine unmounts still free cloned materials/geometries promptly.
const pendingBundleDisposals = new Map<
  ClonedRigBundle,
  ReturnType<typeof setTimeout>
>();

interface LoadedAvatarMeshProps {
  profile: AvatarVisualProfile;
  modelUrl: string;
  seatLabel: string;
  tagKey: string;
  tagAnchorsRef: RefObject<TagAnchorMap>;
  participant: Participant;
  position: Vec3;
  rotationY: number;
  seatRadiusOffset: number;
  tableRadius: number;
  seatingConfig: SeatingConfig;
  showDebugWireframes: boolean;
  isModeratorSeat: boolean;
  isCompact: boolean;
  graphicsQuality: GraphicsQuality;
  isYou: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  isHumanRecording: boolean;
  queuePosition: number | null;
  speakerWorldPosition: Vec3 | null;
  groupSeatPositions: readonly Vec3[];
  assets: SceneAssets;
  renderChair: boolean;
  castShadow: boolean;
  reducedMotion: boolean;
}

const LoadedAvatarMesh = memo(function LoadedAvatarMesh({
  profile,
  modelUrl,
  seatLabel,
  tagKey,
  tagAnchorsRef,
  participant,
  position,
  rotationY,
  seatRadiusOffset,
  tableRadius,
  seatingConfig,
  showDebugWireframes,
  isModeratorSeat,
  isCompact,
  graphicsQuality,
  isYou,
  isSpeaking,
  isThinking,
  isHumanRecording,
  queuePosition,
  speakerWorldPosition,
  groupSeatPositions,
  assets,
  renderChair,
  castShadow,
  reducedMotion,
}: LoadedAvatarMeshProps) {
  const seatGroupRef = useRef<THREE.Group>(null);

  // Idiomatic top-level Suspense hook using exact URL constant from config/avatars.ts
  // (useDraco=false, useMeshopt=true -> matches preloadAllAvatarModels cache key 100%).
  const gltf = useGLTF(modelUrl, false, true);

  const appearance = useMemo(
    () =>
      getParticipantAppearance(participant.id, participant.name, participant.role),
    [participant.id, participant.name, participant.role]
  );

  // Per-instance rig clone + cloned materials + per-persona outfit/hair/skin variation
  const rigBundle = useMemo(
    () => buildPersonalizedRigInstance(gltf.scene, profile, graphicsQuality),
    [gltf.scene, profile, graphicsQuality]
  );

  const { clonedScene } = rigBundle;

  useEffect(() => {
    const existingTimer = pendingBundleDisposals.get(rigBundle);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      pendingBundleDisposals.delete(rigBundle);
    }
    return () => {
      const timer = setTimeout(() => {
        pendingBundleDisposals.delete(rigBundle);
        rigBundle.dispose();
      }, 60);
      pendingBundleDisposals.set(rigBundle, timer);
    };
  }, [rigBundle]);

  useEffect(() => {
    logAvatarStatus(seatLabel, profile.model.id, "ready", profile.lookLabel);
  }, [seatLabel, profile.model.id, profile.lookLabel]);

  // Sub-mesh LOD & shadow flags: on Low quality, cull micro tear glands and inner teeth meshes
  // (cuts 40 skinned draw calls across 10 seats); on Medium, show teeth only while speaking.
  useEffect(() => {
    clonedScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = castShadow;
        if (mesh.name === "h_L_gland" || mesh.name === "h_R_gland") {
          mesh.visible = graphicsQuality === "high";
        } else if (mesh.name === "h_TeethUp" || mesh.name === "h_TeethDown") {
          mesh.visible =
            graphicsQuality === "high" ||
            (graphicsQuality === "medium" && isSpeaking);
        } else {
          mesh.visible = true;
        }
      }
    });
  }, [clonedScene, castShadow, graphicsQuality, isSpeaking]);

  const isActiveTurn = isSpeaking || isThinking;
  const isHandRaised = queuePosition !== null && !isActiveTurn;

  const {
    headBone,
    hipsBone,
    leftFootBone,
    rightFootBone,
    resolvedSeatHeight,
  } = useAvatarAnimation({
    clonedScene,
    modelId: profile.model.id,
    participantId: participant.id,
    isAi: participant.is_ai,
    isYou,
    isSpeaking,
    isThinking,
    isHumanRecording,
    isHandRaised,
    seatPosition: position,
    seatRotationY: rotationY,
    seatRadiusOffset,
    tableRadius,
    seatingConfig,
    speakerWorldPosition,
    groupSeatPositions,
    idlePhase: appearance.idlePhase,
    idleSpeed: appearance.idleSpeed,
    reducedMotion,
    animationQuality: graphicsQuality,
    isCompact,
  });

  // Anchor DOM name tag cleanly above the rigged character's head
  useEffect(() => {
    const anchors = tagAnchorsRef.current;
    if (!anchors) return;
    const target = headBone ?? clonedScene;
    const anchor: TagAnchor = {
      object: target,
      yOffset: headBone ? 0.34 : 1.48,
    };
    anchors.set(tagKey, anchor);
    return () => {
      if (anchors.get(tagKey) === anchor) {
        anchors.delete(tagKey);
      }
    };
  }, [tagKey, headBone, clonedScene, tagAnchorsRef]);

  const g = assets.geometries;
  const m = assets.materials;
  const chairCushionMat = isModeratorSeat ? m.modChairCushion : m.chairCushion;

  const seatTopY = resolvedSeatHeight;
  const cushionCenterY = seatTopY - seatingConfig.seatThickness * 0.5;
  const legHeight = Math.max(0.25, seatTopY - seatingConfig.seatThickness);
  const reclineRad = (seatingConfig.chairBackReclineDeg * Math.PI) / 180;
  const backPadHeight = isModeratorSeat ? 0.35 : 0.31;
  const backCenterY = seatingConfig.chairBackTopY - backPadHeight * 0.5;
  const backCenterZ =
    seatingConfig.chairBackAnchorZ -
    Math.max(0, backCenterY - seatTopY) * Math.sin(reclineRad);
  const stileCenterY = seatTopY + (seatingConfig.chairBackTopY - seatTopY) * 0.45;
  const stileCenterZ =
    seatingConfig.chairBackAnchorZ -
    0.015 -
    Math.max(0, stileCenterY - seatTopY) * Math.sin(reclineRad);

  return (
    <group ref={seatGroupRef} position={position} rotation={[0, rotationY, 0]}>
      {isActiveTurn && (
        <mesh
          geometry={g.floorRing}
          material={isSpeaking ? m.speakingRing : m.thinkingRing}
          position={[0, 0.008, 0.02]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      )}

      {/* Moderator chair (player chairs are rendered via InstancedChairs) */}
      {renderChair && (
        <group>
          <mesh
            geometry={g.chairSeat}
            material={chairCushionMat}
            position={[0, cushionCenterY, 0]}
            castShadow={castShadow}
            receiveShadow={castShadow}
          />
          <mesh
            geometry={g.chairApron}
            material={m.chairWood}
            position={[0, seatTopY - seatingConfig.seatThickness - 0.016, 0]}
            castShadow={castShadow}
          />
          <mesh
            geometry={isModeratorSeat ? g.modChairBack : g.chairBack}
            material={chairCushionMat}
            position={[0, backCenterY, backCenterZ]}
            rotation={[-reclineRad, 0, 0]}
            castShadow={castShadow}
            receiveShadow={castShadow}
          />
          <mesh
            geometry={g.chairStile}
            material={m.chairWood}
            position={[-0.17, stileCenterY, stileCenterZ]}
            rotation={[-reclineRad, 0, 0]}
            castShadow={castShadow}
          />
          <mesh
            geometry={g.chairStile}
            material={m.chairWood}
            position={[0.17, stileCenterY, stileCenterZ]}
            rotation={[-reclineRad, 0, 0]}
            castShadow={castShadow}
          />
          <mesh
            geometry={g.chairLeg}
            material={m.chairWood}
            position={[-0.185, legHeight * 0.5, 0.175]}
            scale={[1, legHeight, 1]}
            castShadow={castShadow}
          />
          <mesh
            geometry={g.chairLeg}
            material={m.chairWood}
            position={[0.185, legHeight * 0.5, 0.175]}
            scale={[1, legHeight, 1]}
            castShadow={castShadow}
          />
          <mesh
            geometry={g.chairLeg}
            material={m.chairWood}
            position={[-0.185, legHeight * 0.5, -0.175]}
            scale={[1, legHeight, 1]}
            castShadow={castShadow}
          />
          <mesh
            geometry={g.chairLeg}
            material={m.chairWood}
            position={[0.185, legHeight * 0.5, -0.175]}
            scale={[1, legHeight, 1]}
            castShadow={castShadow}
          />
        </group>
      )}

      <primitive object={clonedScene} />

      {showDebugWireframes && (
        <SeatDebugWireframes
          seatGroupRef={seatGroupRef}
          hipsBone={hipsBone}
          leftFootBone={leftFootBone}
          rightFootBone={rightFootBone}
          seatHeight={seatTopY}
          seatingConfig={seatingConfig}
          seatRadiusOffset={seatRadiusOffset}
        />
      )}
    </group>
  );
});

/**
 * Renders a realistic rigged humanoid GLB character. Suspends directly to the
 * parent group-level `<Suspense>` boundary in `ConferenceRoomScene` (never
 * rendering the legacy blocky fallback) and isolates genuine GLB load errors
 * behind a neutral seated placeholder.
 */
export const RiggedParticipantAvatar = memo(function RiggedParticipantAvatar({
  tagKey,
  seatIndex,
  tagAnchorsRef,
  participant,
  position,
  rotationY,
  seatRadiusOffset,
  tableRadius,
  seatingConfig = DEFAULT_SEATING_CONFIG,
  showDebugWireframes = false,
  isModeratorSeat = false,
  isCompact = false,
  graphicsQuality = "high",
  isYou,
  isSpeaking,
  isThinking,
  isHumanRecording = false,
  queuePosition,
  speakerWorldPosition,
  groupSeatPositions,
  assets,
  renderChair = false,
  castShadow = true,
  reducedMotion = false,
}: RiggedParticipantAvatarProps) {
  // Stable per-participant model & visual profile (never depends on array seatIndex
  // or mutable stats like score, so existing seats never remount or reload)
  const participantId = participant.id;
  const participantName = participant.name;
  const profile = useMemo(
    () => selectAvatarProfile({ id: participantId, name: participantName }),
    [participantId, participantName]
  );

  const seatLabel = isModeratorSeat
    ? `mod(${participant.name})`
    : `${seatIndex + 1}(${participant.name})`;

  const [retryAttempt, setRetryAttempt] = useState(0);
  const modelUrl =
    retryAttempt === 0
      ? profile.model.url
      : `${profile.model.url}?retry=${retryAttempt}`;

  const handleRetry = useCallback(() => {
    useGLTF.clear(profile.model.url);
    setRetryAttempt((prev) => prev + 1);
  }, [profile.model.url]);

  return (
    <AvatarErrorBoundary
      resetKey={modelUrl}
      seatLabel={seatLabel}
      modelId={profile.model.id}
      canRetry={retryAttempt < 1}
      onRetry={handleRetry}
      fallback={
        <NeutralSeatedPlaceholder
          tagKey={tagKey}
          tagAnchorsRef={tagAnchorsRef}
          position={position}
          rotationY={rotationY}
          seatHeight={seatingConfig.seatHeight}
          isSpeaking={isSpeaking}
          isThinking={isThinking}
          assets={assets}
        />
      }
    >
      <LoadedAvatarMesh
        profile={profile}
        modelUrl={modelUrl}
        seatLabel={seatLabel}
        tagKey={tagKey}
        tagAnchorsRef={tagAnchorsRef}
        participant={participant}
        position={position}
        rotationY={rotationY}
        seatRadiusOffset={seatRadiusOffset}
        tableRadius={tableRadius}
        seatingConfig={seatingConfig}
        showDebugWireframes={showDebugWireframes}
        isModeratorSeat={isModeratorSeat}
        isCompact={isCompact}
        graphicsQuality={graphicsQuality}
        isYou={isYou}
        isSpeaking={isSpeaking}
        isThinking={isThinking}
        isHumanRecording={isHumanRecording}
        queuePosition={queuePosition}
        speakerWorldPosition={speakerWorldPosition}
        groupSeatPositions={groupSeatPositions}
        assets={assets}
        renderChair={renderChair}
        castShadow={castShadow}
        reducedMotion={reducedMotion}
      />
    </AvatarErrorBoundary>
  );
});
