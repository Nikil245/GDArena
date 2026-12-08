"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  checkSeatedCollisions,
  DEFAULT_SEATING_CONFIG,
  getBackrestFrontZAtY,
  resolveSeatingForModel,
  type SeatingConfig,
} from "@/config/seating";
import { sampleAudioBands } from "@/lib/audioLevel";
import {
  audioBandsToLipSyncTarget,
  proceduralLipSyncTarget,
  smoothLipSyncWeights,
  ZERO_LIP_SYNC,
  type LipSyncWeights,
} from "@/lib/lipSync";
import type { GraphicsQuality } from "@/lib/storage";
import type { Vec3 } from "./layout";

interface BoneBindInfo {
  bone: THREE.Object3D;
  localPos: THREE.Vector3;
  localQuat: THREE.Quaternion;
  /** Bone orientation in `clonedScene`-root space at bind pose (immune to parent seat rotation). */
  rootQuat: THREE.Quaternion;
  /** Parent orientation in `clonedScene`-root space at bind pose. */
  parentRootQuat: THREE.Quaternion;
  parentRootQuatInv: THREE.Quaternion;
}

interface MorphBinding {
  mesh: THREE.SkinnedMesh | THREE.Mesh;
  indices: {
    mouthOpen: number;
    aa: number;
    ao: number;
    oo: number;
    uu: number;
    ee: number;
    ss: number;
    blinkL: number;
    blinkR: number;
    browUpL: number;
    browUpR: number;
    smileL: number;
    smileR: number;
  };
}

interface BindPoseSnapshot {
  bones: Map<string, BoneBindInfo>;
  morphBindings: MorphBinding[];
  bodyMesh: THREE.SkinnedMesh | null;
  rawStandingHeight: number;
  rawSoleMinY: number;
  rawTorsoBackMinZ: number;
  rawButtBackMinZ: number;
  restDirs: {
    LeftUpLeg: THREE.Vector3;
    RightUpLeg: THREE.Vector3;
    LeftLeg: THREE.Vector3;
    RightLeg: THREE.Vector3;
    LeftFoot: THREE.Vector3;
    RightFoot: THREE.Vector3;
    LeftArm: THREE.Vector3;
    RightArm: THREE.Vector3;
    LeftForeArm: THREE.Vector3;
    RightForeArm: THREE.Vector3;
    LeftHand: THREE.Vector3;
    RightHand: THREE.Vector3;
  };
}

type ClipName =
  | "idleRest"
  | "speakA"
  | "speakB"
  | "speakC"
  | "speakD"
  | "raiseHand";

const SPEAK_CLIPS: readonly ClipName[] = [
  "speakA",
  "speakB",
  "speakC",
  "speakD",
];

const SCRATCH_DELTA_EULER = new THREE.Euler(0, 0, 0, "YXZ");
const SCRATCH_DELTA_QUAT = new THREE.Quaternion();
const SCRATCH_MAT_CHAIN: THREE.Matrix4[] = [];
const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();

function findMorphIndex(
  dict: Record<string, number> | undefined,
  candidates: readonly string[]
): number {
  if (!dict) return -1;
  for (const name of candidates) {
    if (typeof dict[name] === "number") {
      return dict[name];
    }
  }
  return -1;
}

/**
 * Computes `obj`'s transform matrix strictly in `root`-local space (including
 * `root.scale`, excluding any ancestor above `root` such as the rotated seat
 * `<group rotation={[0, rotationY, 0]}>`). Completely side-effect free.
 */
function getMatrixInRootSpace(
  obj: THREE.Object3D,
  root: THREE.Object3D,
  out = new THREE.Matrix4()
): THREE.Matrix4 {
  SCRATCH_MAT_CHAIN.length = 0;
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    cur.updateMatrix();
    SCRATCH_MAT_CHAIN.push(cur.matrix);
    if (cur === root) break;
    cur = cur.parent;
  }
  out.identity();
  for (let i = SCRATCH_MAT_CHAIN.length - 1; i >= 0; i -= 1) {
    out.multiply(SCRATCH_MAT_CHAIN[i]);
  }
  return out;
}

function getRootSpacePosition(
  obj: THREE.Object3D,
  root: THREE.Object3D,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const mat = getMatrixInRootSpace(obj, root);
  mat.decompose(out, SCRATCH_QUAT, SCRATCH_SCALE);
  return out;
}

function getRootSpaceQuaternion(
  obj: THREE.Object3D,
  root: THREE.Object3D,
  out = new THREE.Quaternion()
): THREE.Quaternion {
  const mat = getMatrixInRootSpace(obj, root);
  mat.decompose(SCRATCH_POS, out, SCRATCH_SCALE);
  return out;
}

function getBindDirection(
  bones: Map<string, BoneBindInfo>,
  root: THREE.Object3D,
  fromName: string,
  toName: string
): THREE.Vector3 {
  const from = bones.get(fromName)?.bone;
  const to = bones.get(toName)?.bone;
  if (!from || !to) return new THREE.Vector3(0, -1, 0);
  const a = getRootSpacePosition(from, root, new THREE.Vector3());
  const b = getRootSpacePosition(to, root, new THREE.Vector3());
  return b.sub(a).normalize();
}

/**
 * Computes the local quaternion that aims a bone from its standing rest direction
 * to `targetCharDir` in character (`clonedScene`) space, accounting for the
 * parent bone's current orientation (immune to seat world rotation).
 */
function computeAimLocalQuat(
  info: BoneBindInfo,
  root: THREE.Object3D,
  restRootDir: THREE.Vector3,
  targetCharDir: THREE.Vector3,
  rollRad = 0
): THREE.Quaternion {
  const curParentRootQ = info.bone.parent
    ? getRootSpaceQuaternion(info.bone.parent, root, new THREE.Quaternion())
    : new THREE.Quaternion();
  const desired = targetCharDir.clone().normalize();
  const qSwing = new THREE.Quaternion().setFromUnitVectors(restRootDir, desired);
  if (rollRad !== 0) {
    const qRoll = new THREE.Quaternion().setFromAxisAngle(desired, rollRad);
    qSwing.premultiply(qRoll);
  }
  const targetRootQ = qSwing.multiply(info.rootQuat);
  return curParentRootQ.invert().multiply(targetRootQ);
}

/**
 * Computes the local quaternion representing a character-space Euler delta applied
 * around the bone's bind orientation (independent of rig local bone axes).
 */
function computeRootDeltaLocalQuat(
  info: BoneBindInfo,
  rx: number,
  ry: number,
  rz: number,
  out?: THREE.Quaternion
): THREE.Quaternion {
  SCRATCH_DELTA_EULER.set(rx, ry, rz, "YXZ");
  SCRATCH_DELTA_QUAT.setFromEuler(SCRATCH_DELTA_EULER);
  const res = out ?? new THREE.Quaternion();
  return res
    .copy(info.parentRootQuatInv)
    .multiply(SCRATCH_DELTA_QUAT)
    .multiply(info.parentRootQuat)
    .multiply(info.localQuat);
}

interface UpperBodyPoseSpec {
  spine1Rx: number;
  spine1Rz: number;
  spine2Rx: number;
  spine2Ry: number;
  leftArmDir: Vec3;
  leftForeArmDir: Vec3;
  leftHandDir: Vec3;
  rightArmDir: Vec3;
  rightForeArmDir: Vec3;
  rightHandDir: Vec3;
}

/**
 * Samples an upper-body pose into local bone quaternions for AnimationClip
 * track construction. STRICTLY touches only spine/arms/hands — NEVER legs or hips.
 */
function sampleUpperBodyPose(
  bones: Map<string, BoneBindInfo>,
  root: THREE.Object3D,
  restDirs: BindPoseSnapshot["restDirs"],
  spec: UpperBodyPoseSpec
): Map<string, THREE.Quaternion> {
  const out = new Map<string, THREE.Quaternion>();
  const s1 = bones.get("Spine1");
  const s2 = bones.get("Spine2");
  const la = bones.get("LeftArm");
  const lf = bones.get("LeftForeArm");
  const lh = bones.get("LeftHand");
  const ra = bones.get("RightArm");
  const rf = bones.get("RightForeArm");
  const rh = bones.get("RightHand");

  if (s1) {
    const q = computeRootDeltaLocalQuat(s1, spec.spine1Rx, 0, spec.spine1Rz);
    s1.bone.quaternion.copy(q);
    out.set("Spine1", q);
  }
  if (s2) {
    const q = computeRootDeltaLocalQuat(s2, spec.spine2Rx, spec.spine2Ry, 0);
    s2.bone.quaternion.copy(q);
    out.set("Spine2", q);
  }
  if (la) {
    const q = computeAimLocalQuat(
      la,
      root,
      restDirs.LeftArm,
      new THREE.Vector3(...spec.leftArmDir)
    );
    la.bone.quaternion.copy(q);
    out.set("LeftArm", q);
  }
  if (lf) {
    const q = computeAimLocalQuat(
      lf,
      root,
      restDirs.LeftForeArm,
      new THREE.Vector3(...spec.leftForeArmDir)
    );
    lf.bone.quaternion.copy(q);
    out.set("LeftForeArm", q);
  }
  if (lh) {
    const q = computeAimLocalQuat(
      lh,
      root,
      restDirs.LeftHand,
      new THREE.Vector3(...spec.leftHandDir)
    );
    lh.bone.quaternion.copy(q);
    out.set("LeftHand", q);
  }
  if (ra) {
    const q = computeAimLocalQuat(
      ra,
      root,
      restDirs.RightArm,
      new THREE.Vector3(...spec.rightArmDir)
    );
    ra.bone.quaternion.copy(q);
    out.set("RightArm", q);
  }
  if (rf) {
    const q = computeAimLocalQuat(
      rf,
      root,
      restDirs.RightForeArm,
      new THREE.Vector3(...spec.rightForeArmDir)
    );
    rf.bone.quaternion.copy(q);
    out.set("RightForeArm", q);
  }
  if (rh) {
    const q = computeAimLocalQuat(
      rh,
      root,
      restDirs.RightHand,
      new THREE.Vector3(...spec.rightHandDir)
    );
    rh.bone.quaternion.copy(q);
    out.set("RightHand", q);
  }

  return out;
}

function buildGestureClip(
  name: ClipName,
  duration: number,
  bones: Map<string, BoneBindInfo>,
  root: THREE.Object3D,
  restDirs: BindPoseSnapshot["restDirs"],
  keyframes: ReadonlyArray<{ time: number; pose: UpperBodyPoseSpec }>
): THREE.AnimationClip {
  const times = keyframes.map((k) => k.time);
  const perBoneValues = new Map<string, number[]>();

  for (const kf of keyframes) {
    const sampled = sampleUpperBodyPose(bones, root, restDirs, kf.pose);
    sampled.forEach((q, boneName) => {
      let arr = perBoneValues.get(boneName);
      if (!arr) {
        arr = [];
        perBoneValues.set(boneName, arr);
      }
      arr.push(q.x, q.y, q.z, q.w);
    });
  }

  const tracks: THREE.KeyframeTrack[] = [];
  perBoneValues.forEach((values, boneName) => {
    tracks.push(
      new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values)
    );
  });

  return new THREE.AnimationClip(name, duration, tracks);
}

/**
 * Applies a relaxed, lightly curled finger resting pose on both hands and tucks
 * the thumbs cleanly beside the palms so no digits poke below the tabletop.
 */
function applyRelaxedFingerPose(bones: Map<string, BoneBindInfo>): void {
  const qCurl = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (const side of ["Left", "Right"] as const) {
    for (const finger of ["Index", "Middle", "Ring", "Pinky"] as const) {
      for (const [seg, angle] of [
        [1, 0.16],
        [2, 0.24],
        [3, 0.18],
      ] as const) {
        const info = bones.get(`${side}Hand${finger}${seg}`);
        if (info) {
          qCurl.setFromAxisAngle(xAxis, angle);
          info.bone.quaternion.copy(info.localQuat).multiply(qCurl);
        }
      }
    }

    // Lift thumb gently beside the palm so it rests cleanly on top of the table (Y >= tableHeight)
    const thumb1 = bones.get(`${side}HandThumb1`);
    if (thumb1) {
      const sign = side === "Left" ? 1 : -1;
      qCurl.setFromAxisAngle(zAxis, sign * 0.52);
      thumb1.bone.quaternion.copy(thumb1.localQuat).multiply(qCurl);
      qCurl.setFromAxisAngle(xAxis, 0.35);
      thumb1.bone.quaternion.multiply(qCurl);
    }
    const thumb2 = bones.get(`${side}HandThumb2`);
    if (thumb2) {
      qCurl.setFromAxisAngle(xAxis, 0.14);
      thumb2.bone.quaternion.copy(thumb2.localQuat).multiply(qCurl);
    }
  }
}

const BONE_NAME_ALIASES: Record<string, string> = {
  Pelvis: "Hips",
  pelvis: "Hips",
  hips: "Hips",
  L_Thigh: "LeftUpLeg",
  LeftThigh: "LeftUpLeg",
  R_Thigh: "RightUpLeg",
  RightThigh: "RightUpLeg",
  L_Calf: "LeftLeg",
  LeftShin: "LeftLeg",
  R_Calf: "RightLeg",
  RightShin: "RightLeg",
  L_Foot: "LeftFoot",
  R_Foot: "RightFoot",
  L_Toe0: "LeftToeBase",
  R_Toe0: "RightToeBase",
  L_Clavicle: "LeftShoulder",
  R_Clavicle: "RightShoulder",
  L_UpperArm: "LeftArm",
  R_UpperArm: "RightArm",
  L_Forearm: "LeftForeArm",
  R_Forearm: "RightForeArm",
  L_Hand: "LeftHand",
  R_Hand: "RightHand",
};

/** Normalises Mixamo / Rocketbox / Bip01 bone names to canonical humanoid keys. */
export function normalizeBoneName(rawName: string): string {
  const stripped = rawName
    .replace(/^mixamorig\d*:?/i, "")
    .replace(/^Bip\d+[\s_]+/i, "")
    .replace(/^Armature[\s_.:]+/i, "")
    .trim();
  return BONE_NAME_ALIASES[stripped] ?? stripped;
}

/**
 * Captures the immutable standing bind-pose snapshot once per cloned rig,
 * including exact skinned-mesh standing height, sole offset, and back surfaces.
 */
function captureBindPoseSnapshot(clonedScene: THREE.Object3D): BindPoseSnapshot {
  clonedScene.scale.set(1, 1, 1);
  clonedScene.position.set(0, 0, 0);
  clonedScene.rotation.set(0, 0, 0);
  clonedScene.updateMatrix();

  const bones = new Map<string, BoneBindInfo>();
  const morphBindings: MorphBinding[] = [];
  let bodyMesh: THREE.SkinnedMesh | null = null;

  clonedScene.traverse((obj) => {
    if (obj.name) {
      const rootQuat = getRootSpaceQuaternion(obj, clonedScene, new THREE.Quaternion());
      const parentRootQuat = obj.parent
        ? getRootSpaceQuaternion(obj.parent, clonedScene, new THREE.Quaternion())
        : new THREE.Quaternion();
      const bindInfo: BoneBindInfo = {
        bone: obj,
        localPos: obj.position.clone(),
        localQuat: obj.quaternion.clone(),
        rootQuat,
        parentRootQuat,
        parentRootQuatInv: parentRootQuat.clone().invert(),
      };
      bones.set(obj.name, bindInfo);
      const canonical = normalizeBoneName(obj.name);
      if (canonical && canonical !== obj.name && !bones.has(canonical)) {
        bones.set(canonical, bindInfo);
      }
    }

    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const skinned = obj as THREE.SkinnedMesh;
      if (!bodyMesh || skinned.name === "H_DDS_HighRes") {
        bodyMesh = skinned;
      }
    }

    if (
      (obj as THREE.SkinnedMesh).isMesh &&
      (obj as THREE.SkinnedMesh).morphTargetDictionary &&
      (obj as THREE.SkinnedMesh).morphTargetInfluences
    ) {
      const mesh = obj as THREE.SkinnedMesh;
      const dict = mesh.morphTargetDictionary;
      morphBindings.push({
        mesh,
        indices: {
          mouthOpen: findMorphIndex(dict, [
            "h_expressions.MouthOpen_h",
            "h_teeth.t_MouthOpen_h",
            "t_MouthOpen_h",
            "jawOpen",
            "mouthOpen",
          ]),
          aa: findMorphIndex(dict, [
            "h_expressions.AE_AA_h",
            "h_teeth.t_AE_AA_h",
            "t_AE_AA_h",
            "viseme_aa",
          ]),
          ao: findMorphIndex(dict, [
            "h_expressions.AO_a_h",
            "h_teeth.t_AO_a_h",
            "t_AO_a_h",
            "viseme_O",
          ]),
          oo: findMorphIndex(dict, [
            "h_expressions.UH_OO_h",
            "h_teeth.t_UH_OO_h",
            "t_UH_OO_h",
            "viseme_O",
          ]),
          uu: findMorphIndex(dict, [
            "h_expressions.UW_U_h",
            "h_teeth.t_UW_U_h",
            "t_UW_U_h",
            "viseme_U",
          ]),
          ee: findMorphIndex(dict, [
            "h_expressions.TD_I_h",
            "h_teeth.t_TD_I_h",
            "t_TD_I_h",
            "h_expressions.Ax_E_h",
            "h_teeth.t_Ax_E_h",
            "viseme_I",
            "viseme_E",
          ]),
          ss: findMorphIndex(dict, [
            "h_expressions.S_h",
            "h_teeth.t_S_h",
            "t_S_h",
            "viseme_SS",
          ]),
          blinkL: findMorphIndex(dict, [
            "h_expressions.LeyeClose_h",
            "eyeBlinkLeft",
          ]),
          blinkR: findMorphIndex(dict, [
            "h_expressions.ReyeClose_h",
            "eyeBlinkRight",
          ]),
          browUpL: findMorphIndex(dict, [
            "h_expressions.LbrowUp_h",
            "browInnerUp",
            "browOuterUpLeft",
          ]),
          browUpR: findMorphIndex(dict, [
            "h_expressions.RbrowUp_h",
            "browInnerUp",
            "browOuterUpRight",
          ]),
          smileL: findMorphIndex(dict, [
            "h_expressions.LsmileClose_h",
            "mouthSmileLeft",
          ]),
          smileR: findMorphIndex(dict, [
            "h_expressions.RsmileClose_h",
            "mouthSmileRight",
          ]),
        },
      });
    }
  });

  const restDirs = {
    LeftUpLeg: getBindDirection(bones, clonedScene, "LeftUpLeg", "LeftLeg"),
    RightUpLeg: getBindDirection(bones, clonedScene, "RightUpLeg", "RightLeg"),
    LeftLeg: getBindDirection(bones, clonedScene, "LeftLeg", "LeftFoot"),
    RightLeg: getBindDirection(bones, clonedScene, "RightLeg", "RightFoot"),
    LeftFoot: getBindDirection(bones, clonedScene, "LeftFoot", "LeftToeBase"),
    RightFoot: getBindDirection(bones, clonedScene, "RightFoot", "RightToeBase"),
    LeftArm: getBindDirection(bones, clonedScene, "LeftArm", "LeftForeArm"),
    RightArm: getBindDirection(bones, clonedScene, "RightArm", "RightForeArm"),
    LeftForeArm: getBindDirection(bones, clonedScene, "LeftForeArm", "LeftHand"),
    RightForeArm: getBindDirection(bones, clonedScene, "RightForeArm", "RightHand"),
    LeftHand: getBindDirection(bones, clonedScene, "LeftHand", "LeftHandMiddle1"),
    RightHand: getBindDirection(bones, clonedScene, "RightHand", "RightHandMiddle1"),
  };

  // Measure standing anatomical landmarks in root space (bind pose)
  let rawSoleMinY = 0;
  let rawHeadMaxY = 1.72;
  let rawTorsoBackMinZ = -0.065;
  let rawButtBackMinZ = -0.095;

  const h0 = bones.get("Hips")
    ? getRootSpacePosition(bones.get("Hips")!.bone, clonedScene)
    : new THREE.Vector3(0, 0.96, -0.02);
  const u0 = bones.get("LeftUpLeg")
    ? getRootSpacePosition(bones.get("LeftUpLeg")!.bone, clonedScene)
    : new THREE.Vector3(0.09, 0.9, 0.055);
  const s2_0 = bones.get("Spine2")
    ? getRootSpacePosition(bones.get("Spine2")!.bone, clonedScene)
    : new THREE.Vector3(0, 1.22, -0.025);

  if (bodyMesh) {
    const mesh: THREE.SkinnedMesh = bodyMesh;
    const posAttr = mesh.geometry.attributes.position;
    if (posAttr) {
      clonedScene.updateMatrixWorld(true);
      mesh.skeleton.update();
      const meshToRoot = clonedScene.matrixWorld
        .clone()
        .invert()
        .multiply(mesh.matrixWorld);
      const v = new THREE.Vector3();
      let minY = Infinity;
      let maxY = -Infinity;
      let torsoBackZ = Infinity;
      let buttBackZ = Infinity;

      // Sample every 2nd vertex using real skinned bind-pose transform (<2ms)
      const step = posAttr.count > 12000 ? 2 : 1;
      for (let i = 0; i < posAttr.count; i += step) {
        v.fromBufferAttribute(posAttr, i);
        mesh.applyBoneTransform(i, v);
        v.applyMatrix4(meshToRoot);
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
        if (
          Math.abs(v.y - s2_0.y) < 0.08 &&
          Math.abs(v.x) < 0.14 &&
          v.z < torsoBackZ
        ) {
          torsoBackZ = v.z;
        }
        if (
          v.y > u0.y - 0.04 &&
          v.y < h0.y + 0.04 &&
          Math.abs(v.x) < 0.14 &&
          v.z < buttBackZ
        ) {
          buttBackZ = v.z;
        }
      }

      if (Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY > 0.8) {
        rawSoleMinY = minY;
        rawHeadMaxY = maxY;
      }
      if (Number.isFinite(torsoBackZ)) rawTorsoBackMinZ = torsoBackZ;
      if (Number.isFinite(buttBackZ)) rawButtBackMinZ = buttBackZ;
    }
  }

  return {
    bones,
    morphBindings,
    bodyMesh,
    rawStandingHeight: Math.max(1.2, rawHeadMaxY - rawSoleMinY),
    rawSoleMinY,
    rawTorsoBackMinZ,
    rawButtBackMinZ,
    restDirs,
  };
}

export interface UseAvatarAnimationOptions {
  clonedScene: THREE.Object3D;
  modelId: string;
  participantId: number;
  isAi: boolean;
  isYou: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  isHumanRecording: boolean;
  isHandRaised: boolean;
  seatPosition: Vec3;
  seatRotationY: number;
  seatRadiusOffset: number;
  tableRadius: number;
  seatingConfig?: SeatingConfig;
  speakerWorldPosition: Vec3 | null;
  groupSeatPositions: readonly Vec3[];
  idlePhase: number;
  idleSpeed: number;
  reducedMotion: boolean;
  animationQuality?: GraphicsQuality;
  isCompact?: boolean;
}

export interface AvatarRigHandles {
  headBone: THREE.Object3D | null;
  hipsBone: THREE.Object3D | null;
  leftFootBone: THREE.Object3D | null;
  rightFootBone: THREE.Object3D | null;
  resolvedSeatHeight: number;
}

const loggedCollisionKeySet = new Set<string>();

export function useAvatarAnimation({
  clonedScene,
  modelId,
  participantId,
  isAi,
  isYou,
  isSpeaking,
  isThinking,
  isHumanRecording,
  isHandRaised,
  seatPosition,
  seatRotationY,
  seatRadiusOffset,
  tableRadius,
  seatingConfig = DEFAULT_SEATING_CONFIG,
  speakerWorldPosition,
  groupSeatPositions,
  idlePhase,
  idleSpeed,
  reducedMotion,
  animationQuality = "high",
  isCompact = false,
}: UseAvatarAnimationOptions): AvatarRigHandles {
  // 1. Capture immutable standing bind pose once per cloned GLB instance
  const bindPose = useMemo(
    () => captureBindPoseSnapshot(clonedScene),
    [clonedScene]
  );

  // Resolve effective seating parameters for this specific model + live debug tweaks
  const resolved = useMemo(
    () => resolveSeatingForModel(seatingConfig, modelId, seatRadiusOffset),
    [seatingConfig, modelId, seatRadiusOffset]
  );

  // 2. Apply idempotent seated pose + build upper-body-only AnimationMixer clips
  const rig = useMemo(() => {
    const { bones, morphBindings, restDirs } = bindPose;

    // Reset all bones to clean standing bind pose before re-solving
    bones.forEach((info) => {
      info.bone.position.copy(info.localPos);
      info.bone.quaternion.copy(info.localQuat);
    });

    // Uniformly normalize standing height (1.65–1.80 m) * live debug characterScale
    const scale =
      (resolved.targetHeightM / bindPose.rawStandingHeight) *
      resolved.characterScale;
    clonedScene.scale.setScalar(scale);
    clonedScene.position.set(0, 0, 0);
    clonedScene.rotation.set(0, 0, 0);
    clonedScene.updateMatrix();

    const wp = (name: string): THREE.Vector3 => {
      const b = bones.get(name)?.bone;
      return b ? getRootSpacePosition(b, clonedScene) : new THREE.Vector3();
    };

    const h0 = wp("Hips");
    const u0 = wp("LeftUpLeg");
    const k0 = wp("LeftLeg");
    const f0 = wp("LeftFoot");
    const s2_0 = wp("Spine2");

    const thighLen = Math.max(0.28, u0.distanceTo(k0));
    const shinLen = Math.max(0.32, k0.distanceTo(f0));
    const soleBindY = bindPose.rawSoleMinY * scale;
    const ankleAboveSole = Math.max(0.055, f0.y - soleBindY);
    const hipsAboveUpLeg = h0.y - u0.y;
    const torsoBackBindZ = bindPose.rawTorsoBackMinZ * scale;
    const buttBackBindZ = bindPose.rawButtBackMinZ * scale;

    const thighPitchRad = (resolved.thighAngleDeg * Math.PI) / 180;
    const shinPitchRad = (resolved.shinAngleDeg * Math.PI) / 180;
    const splaySin = Math.sin((resolved.thighSplayDeg * Math.PI) / 180);

    // Effective vertical shin span when tilted by shinPitchRad (with soles flat at Y = 0)
    const shinVertSpan = shinLen * Math.cos(shinPitchRad);
    const targetKneeY = ankleAboveSole + shinVertSpan;

    // Place UpLeg so thighs sit on the seat cushion and connect cleanly to knees
    // at targetKneeY (giving horizontal thighs at thighAngle=0 and flat feet at Y=0)
    const minUpLegForSeat = resolved.seatHeight + 0.048;
    const baseUpLegY = Math.max(
      minUpLegForSeat,
      targetKneeY - thighLen * Math.sin(thighPitchRad)
    );
    const targetUpLegY = baseUpLegY + resolved.pelvisHeightOffset;
    const targetHipsY = targetUpLegY + hipsAboveUpLeg;

    // Place character along seat backward axis so upper back sits ~1.5 cm in front of
    // the reclined backrest plane while glutes stay inside the rear seat edge
    const spineLeanRad = (resolved.spineLeanDeg * Math.PI) / 180;
    const spine2SeatedY = targetHipsY + (s2_0.y - h0.y);
    const backrestFrontAtSpine2 = getBackrestFrontZAtY(
      seatingConfig,
      spine2SeatedY,
      resolved.seatHeight
    );
    const leanForwardAtSpine2 = (s2_0.y - h0.y) * Math.sin(spineLeanRad);
    const shiftForUpperBack =
      backrestFrontAtSpine2 + 0.015 - (torsoBackBindZ + leanForwardAtSpine2);
    const shiftForButtMin = -seatingConfig.seatDepth * 0.505 - buttBackBindZ;
    const baseShiftZ = Math.max(shiftForUpperBack, shiftForButtMin);
    const shiftZ = baseShiftZ + resolved.pelvisForwardOffset;

    const hipsInfo = bones.get("Hips");
    if (hipsInfo) {
      hipsInfo.bone.position.y =
        hipsInfo.localPos.y + (targetHipsY - h0.y) / scale;
      hipsInfo.bone.position.z = hipsInfo.localPos.z + shiftZ / scale;
    }

    // Pose thighs: horizontal (modified by thighAngleDeg) + ~6° outward splay
    const thighCos = Math.cos(thighPitchRad);
    const thighSin = Math.sin(thighPitchRad);
    const lu = bones.get("LeftUpLeg");
    const ru = bones.get("RightUpLeg");
    if (lu) {
      lu.bone.quaternion.copy(
        computeAimLocalQuat(
          lu,
          clonedScene,
          restDirs.LeftUpLeg,
          new THREE.Vector3(splaySin, thighSin, thighCos)
        )
      );
    }
    if (ru) {
      ru.bone.quaternion.copy(
        computeAimLocalQuat(
          ru,
          clonedScene,
          restDirs.RightUpLeg,
          new THREE.Vector3(-splaySin, thighSin, thighCos)
        )
      );
    }

    // Pose shins: vertical (with auto-angle adjustment if thigh/hip offset lifts or lowers knee)
    const kNow = wp("LeftLeg");
    const neededCos = (kNow.y - ankleAboveSole) / shinLen;
    let effectiveShinRad = shinPitchRad;
    if (neededCos < 0.999 && Math.abs(resolved.shinAngleDeg) < 0.1) {
      // If knees sit slightly lower than flatFootKneeY, extend shins gently forward so feet stay at Y=0
      effectiveShinRad = Math.acos(Math.max(0.86, Math.min(1, neededCos)));
    }
    const shinDir = new THREE.Vector3(
      0,
      -Math.cos(effectiveShinRad),
      Math.sin(effectiveShinRad)
    );
    const ll = bones.get("LeftLeg");
    const rl = bones.get("RightLeg");
    if (ll) {
      ll.bone.quaternion.copy(
        computeAimLocalQuat(ll, clonedScene, restDirs.LeftLeg, shinDir)
      );
    }
    if (rl) {
      rl.bone.quaternion.copy(
        computeAimLocalQuat(rl, clonedScene, restDirs.RightLeg, shinDir)
      );
    }

    // Level feet flat on the floor (Y = 0)
    const lf = bones.get("LeftFoot");
    const rf = bones.get("RightFoot");
    if (lf) {
      const fy = restDirs.LeftFoot.y;
      const fz = Math.sqrt(Math.max(0.01, 1 - fy * fy));
      lf.bone.quaternion.copy(
        computeAimLocalQuat(
          lf,
          clonedScene,
          restDirs.LeftFoot,
          new THREE.Vector3(splaySin * 0.5, fy, fz)
        )
      );
    }
    if (rf) {
      const fy = restDirs.RightFoot.y;
      const fz = Math.sqrt(Math.max(0.01, 1 - fy * fy));
      rf.bone.quaternion.copy(
        computeAimLocalQuat(
          rf,
          clonedScene,
          restDirs.RightFoot,
          new THREE.Vector3(-splaySin * 0.5, fy, fz)
        )
      );
    }

    // Apply upright torso with subtle lean so we can solve exact resting arm vectors onto tableHeight
    const s1 = bones.get("Spine1");
    const s2 = bones.get("Spine2");
    if (s1) {
      s1.bone.quaternion.copy(
        computeRootDeltaLocalQuat(s1, spineLeanRad * 0.45, 0, 0)
      );
    }
    if (s2) {
      s2.bone.quaternion.copy(
        computeRootDeltaLocalQuat(s2, spineLeanRad * 0.55, 0, 0)
      );
    }

    // Solve natural resting arm & forearm directions so forearms/hands rest cleanly
    // ON TOP of the tabletop (Y ≈ tableHeight + 0.02..0.05, never dipping below tableHeight)
    const laPos = wp("LeftArm");
    const lfaBind = wp("LeftForeArm");
    const lhBind = wp("LeftHand");
    const armLen = Math.max(0.22, laPos.distanceTo(lfaBind));
    const foreArmLen = Math.max(0.2, lfaBind.distanceTo(lhBind));

    const elbowRestY = resolved.tableHeight + 0.055;
    const armDy = Math.max(
      -armLen * 0.86,
      Math.min(-armLen * 0.42, elbowRestY - laPos.y)
    );
    const armHoriz = Math.sqrt(Math.max(0.001, armLen * armLen - armDy * armDy));
    const restArmDirL: Vec3 = [0.05, armDy / armLen, armHoriz / armLen];
    const restArmDirR: Vec3 = [-0.05, armDy / armLen, armHoriz / armLen];

    // Preview elbow world height to aim forearm directly onto tabletop (+0.048m wrist center)
    const laInfo = bones.get("LeftArm");
    if (laInfo) {
      laInfo.bone.quaternion.copy(
        computeAimLocalQuat(
          laInfo,
          clonedScene,
          restDirs.LeftArm,
          new THREE.Vector3(...restArmDirL)
        )
      );
    }
    const elbowNowY = wp("LeftForeArm").y;
    const wristRestY = resolved.tableHeight + 0.048;
    const faDy = Math.max(
      -0.35,
      Math.min(0.35, (wristRestY - elbowNowY) / foreArmLen)
    );
    const restForeArmDirL: Vec3 = [-0.22, faDy, 0.96];
    const restForeArmDirR: Vec3 = [0.22, faDy, 0.96];
    const restHandDirL: Vec3 = [-0.16, 0.04, 0.98];
    const restHandDirR: Vec3 = [0.16, 0.04, 0.98];

    // Apply relaxed finger curl & thumb tuck (persisted across idle/speaking clips)
    applyRelaxedFingerPose(bones);

    const restSpine1 = spineLeanRad * 0.45;
    const restSpine2 = spineLeanRad * 0.55;

    const poseRestA: UpperBodyPoseSpec = {
      spine1Rx: restSpine1,
      spine1Rz: -0.008,
      spine2Rx: restSpine2,
      spine2Ry: 0,
      leftArmDir: restArmDirL,
      leftForeArmDir: restForeArmDirL,
      leftHandDir: restHandDirL,
      rightArmDir: restArmDirR,
      rightForeArmDir: restForeArmDirR,
      rightHandDir: restHandDirR,
    };

    const poseRestB: UpperBodyPoseSpec = {
      spine1Rx: restSpine1 - 0.01,
      spine1Rz: 0.008,
      spine2Rx: restSpine2 - 0.006,
      spine2Ry: 0.014,
      leftArmDir: [restArmDirL[0] + 0.01, restArmDirL[1] - 0.01, restArmDirL[2]],
      leftForeArmDir: [
        restForeArmDirL[0] + 0.02,
        Math.max(faDy, faDy + 0.015),
        restForeArmDirL[2],
      ],
      leftHandDir: restHandDirL,
      rightArmDir: [restArmDirR[0] - 0.01, restArmDirR[1] - 0.01, restArmDirR[2]],
      rightForeArmDir: [
        restForeArmDirR[0] - 0.02,
        Math.max(faDy, faDy + 0.015),
        restForeArmDirR[2],
      ],
      rightHandDir: restHandDirR,
    };

    // Build upper-body-only AnimationClips (strictly masked: NEVER animate Hips or leg bones!)
    const clips: Record<ClipName, THREE.AnimationClip> = {
      idleRest: buildGestureClip("idleRest", 4.6, bones, clonedScene, restDirs, [
        { time: 0, pose: poseRestA },
        { time: 2.3, pose: poseRestB },
        { time: 4.6, pose: poseRestA },
      ]),
      speakA: buildGestureClip("speakA", 3.0, bones, clonedScene, restDirs, [
        {
          time: 0,
          pose: {
            spine1Rx: restSpine1 + 0.035,
            spine1Rz: 0,
            spine2Rx: restSpine2 + 0.025,
            spine2Ry: 0.02,
            leftArmDir: [0.22, Math.max(-0.7, armDy / armLen + 0.12), 0.68],
            leftForeArmDir: [-0.08, 0.22, 0.97],
            leftHandDir: [-0.05, 0.14, 0.98],
            rightArmDir: [-0.22, Math.max(-0.7, armDy / armLen + 0.12), 0.68],
            rightForeArmDir: [0.08, 0.22, 0.97],
            rightHandDir: [0.05, 0.14, 0.98],
          },
        },
        {
          time: 1.5,
          pose: {
            spine1Rx: restSpine1 + 0.045,
            spine1Rz: 0.012,
            spine2Rx: restSpine2 + 0.03,
            spine2Ry: -0.025,
            leftArmDir: [0.32, Math.max(-0.62, armDy / armLen + 0.18), 0.68],
            leftForeArmDir: [0.08, 0.3, 0.94],
            leftHandDir: [0.08, 0.2, 0.96],
            rightArmDir: [-0.32, Math.max(-0.62, armDy / armLen + 0.18), 0.68],
            rightForeArmDir: [-0.08, 0.3, 0.94],
            rightHandDir: [-0.08, 0.2, 0.96],
          },
        },
        {
          time: 3.0,
          pose: {
            spine1Rx: restSpine1 + 0.035,
            spine1Rz: 0,
            spine2Rx: restSpine2 + 0.025,
            spine2Ry: 0.02,
            leftArmDir: [0.22, Math.max(-0.7, armDy / armLen + 0.12), 0.68],
            leftForeArmDir: [-0.08, 0.22, 0.97],
            leftHandDir: [-0.05, 0.14, 0.98],
            rightArmDir: [-0.22, Math.max(-0.7, armDy / armLen + 0.12), 0.68],
            rightForeArmDir: [0.08, 0.22, 0.97],
            rightHandDir: [0.05, 0.14, 0.98],
          },
        },
      ]),
      speakB: buildGestureClip("speakB", 2.6, bones, clonedScene, restDirs, [
        {
          time: 0,
          pose: {
            spine1Rx: restSpine1 + 0.04,
            spine1Rz: -0.015,
            spine2Rx: restSpine2 + 0.025,
            spine2Ry: -0.03,
            leftArmDir: restArmDirL,
            leftForeArmDir: restForeArmDirL,
            leftHandDir: restHandDirL,
            rightArmDir: [-0.26, Math.max(-0.56, armDy / armLen + 0.22), 0.74],
            rightForeArmDir: [0.08, 0.38, 0.92],
            rightHandDir: [0.06, 0.24, 0.96],
          },
        },
        {
          time: 1.3,
          pose: {
            spine1Rx: restSpine1 + 0.05,
            spine1Rz: 0.01,
            spine2Rx: restSpine2 + 0.03,
            spine2Ry: 0.02,
            leftArmDir: restArmDirL,
            leftForeArmDir: restForeArmDirL,
            leftHandDir: restHandDirL,
            rightArmDir: [-0.24, Math.max(-0.66, armDy / armLen + 0.14), 0.7],
            rightForeArmDir: [0.16, 0.22, 0.96],
            rightHandDir: [0.12, 0.14, 0.98],
          },
        },
        {
          time: 2.6,
          pose: {
            spine1Rx: restSpine1 + 0.04,
            spine1Rz: -0.015,
            spine2Rx: restSpine2 + 0.025,
            spine2Ry: -0.03,
            leftArmDir: restArmDirL,
            leftForeArmDir: restForeArmDirL,
            leftHandDir: restHandDirL,
            rightArmDir: [-0.26, Math.max(-0.56, armDy / armLen + 0.22), 0.74],
            rightForeArmDir: [0.08, 0.38, 0.92],
            rightHandDir: [0.06, 0.24, 0.96],
          },
        },
      ]),
      speakC: buildGestureClip("speakC", 2.8, bones, clonedScene, restDirs, [
        {
          time: 0,
          pose: {
            spine1Rx: restSpine1 + 0.04,
            spine1Rz: 0.015,
            spine2Rx: restSpine2 + 0.025,
            spine2Ry: 0.03,
            leftArmDir: [0.26, Math.max(-0.56, armDy / armLen + 0.22), 0.74],
            leftForeArmDir: [-0.08, 0.38, 0.92],
            leftHandDir: [-0.06, 0.24, 0.96],
            rightArmDir: restArmDirR,
            rightForeArmDir: restForeArmDirR,
            rightHandDir: restHandDirR,
          },
        },
        {
          time: 1.4,
          pose: {
            spine1Rx: restSpine1 + 0.045,
            spine1Rz: -0.01,
            spine2Rx: restSpine2 + 0.025,
            spine2Ry: -0.02,
            leftArmDir: [0.24, Math.max(-0.66, armDy / armLen + 0.14), 0.7],
            leftForeArmDir: [-0.16, 0.22, 0.96],
            leftHandDir: [-0.12, 0.14, 0.98],
            rightArmDir: restArmDirR,
            rightForeArmDir: restForeArmDirR,
            rightHandDir: restHandDirR,
          },
        },
        {
          time: 2.8,
          pose: {
            spine1Rx: restSpine1 + 0.04,
            spine1Rz: 0.015,
            spine2Rx: restSpine2 + 0.025,
            spine2Ry: 0.03,
            leftArmDir: [0.26, Math.max(-0.56, armDy / armLen + 0.22), 0.74],
            leftForeArmDir: [-0.08, 0.38, 0.92],
            leftHandDir: [-0.06, 0.24, 0.96],
            rightArmDir: restArmDirR,
            rightForeArmDir: restForeArmDirR,
            rightHandDir: restHandDirR,
          },
        },
      ]),
      speakD: buildGestureClip("speakD", 3.2, bones, clonedScene, restDirs, [
        {
          time: 0,
          pose: {
            spine1Rx: restSpine1 + 0.045,
            spine1Rz: 0,
            spine2Rx: restSpine2 + 0.03,
            spine2Ry: 0,
            leftArmDir: [0.2, Math.max(-0.64, armDy / armLen + 0.16), 0.72],
            leftForeArmDir: [-0.18, 0.28, 0.94],
            leftHandDir: [-0.12, 0.18, 0.97],
            rightArmDir: [-0.2, Math.max(-0.64, armDy / armLen + 0.16), 0.72],
            rightForeArmDir: [0.18, 0.28, 0.94],
            rightHandDir: [0.12, 0.18, 0.97],
          },
        },
        {
          time: 1.6,
          pose: {
            spine1Rx: restSpine1 + 0.03,
            spine1Rz: 0.01,
            spine2Rx: restSpine2 + 0.02,
            spine2Ry: 0.02,
            leftArmDir: [0.28, Math.max(-0.68, armDy / armLen + 0.12), 0.66],
            leftForeArmDir: [0.02, 0.18, 0.98],
            leftHandDir: [0.02, 0.12, 0.99],
            rightArmDir: [-0.28, Math.max(-0.68, armDy / armLen + 0.12), 0.66],
            rightForeArmDir: [-0.02, 0.18, 0.98],
            rightHandDir: [-0.02, 0.12, 0.99],
          },
        },
        {
          time: 3.2,
          pose: {
            spine1Rx: restSpine1 + 0.045,
            spine1Rz: 0,
            spine2Rx: restSpine2 + 0.03,
            spine2Ry: 0,
            leftArmDir: [0.2, Math.max(-0.64, armDy / armLen + 0.16), 0.72],
            leftForeArmDir: [-0.18, 0.28, 0.94],
            leftHandDir: [-0.12, 0.18, 0.97],
            rightArmDir: [-0.2, Math.max(-0.64, armDy / armLen + 0.16), 0.72],
            rightForeArmDir: [0.18, 0.28, 0.94],
            rightHandDir: [0.12, 0.18, 0.97],
          },
        },
      ]),
      raiseHand: buildGestureClip("raiseHand", 2.0, bones, clonedScene, restDirs, [
        {
          time: 0,
          pose: {
            spine1Rx: restSpine1,
            spine1Rz: 0.018,
            spine2Rx: restSpine2,
            spine2Ry: 0,
            leftArmDir: restArmDirL,
            leftForeArmDir: restForeArmDirL,
            leftHandDir: restHandDirL,
            rightArmDir: [-0.32, 0.84, 0.42],
            rightForeArmDir: [-0.08, 0.96, 0.24],
            rightHandDir: [-0.06, 0.98, 0.18],
          },
        },
        {
          time: 1.0,
          pose: {
            spine1Rx: restSpine1 + 0.008,
            spine1Rz: 0.022,
            spine2Rx: restSpine2 + 0.005,
            spine2Ry: 0,
            leftArmDir: restArmDirL,
            leftForeArmDir: restForeArmDirL,
            leftHandDir: restHandDirL,
            rightArmDir: [-0.3, 0.86, 0.4],
            rightForeArmDir: [-0.06, 0.97, 0.22],
            rightHandDir: [-0.04, 0.98, 0.16],
          },
        },
        {
          time: 2.0,
          pose: {
            spine1Rx: restSpine1,
            spine1Rz: 0.018,
            spine2Rx: restSpine2,
            spine2Ry: 0,
            leftArmDir: restArmDirL,
            leftForeArmDir: restForeArmDirL,
            leftHandDir: restHandDirL,
            rightArmDir: [-0.32, 0.84, 0.42],
            rightForeArmDir: [-0.08, 0.96, 0.24],
            rightHandDir: [-0.06, 0.98, 0.18],
          },
        },
      ]),
    };

    // Apply resting upper-body pose cleanly before starting AnimationMixer
    sampleUpperBodyPose(bones, clonedScene, restDirs, poseRestA);

    // Dev-mode collision sanity check (runs once per model + config signature)
    if (process.env.NODE_ENV !== "production") {
      const checkKey = `${modelId}:${resolved.seatHeight.toFixed(3)}:${resolved.pelvisForwardOffset.toFixed(3)}:${resolved.pelvisHeightOffset.toFixed(3)}:${resolved.thighAngleDeg}:${resolved.shinAngleDeg}:${resolved.spineLeanDeg}:${resolved.tableHeight.toFixed(3)}:${resolved.characterScale.toFixed(3)}:${tableRadius.toFixed(2)}`;
      if (!loggedCollisionKeySet.has(checkKey)) {
        loggedCollisionKeySet.add(checkKey);
        const hipsFinal = wp("Hips");
        const kneeFinal = wp("LeftLeg");
        const footFinal = wp("LeftFoot");
        const handLFinal = wp("LeftHand");
        const tipLFinal = wp("LeftHandMiddle3");
        const thumbLFinal = wp("LeftHandThumb3");
        const overTable =
          Math.max(handLFinal.z, tipLFinal.z) >= resolved.tableEdgeLocalZ - 0.02;
        const handMinY = overTable
          ? Math.min(handLFinal.y, tipLFinal.y, thumbLFinal.y)
          : null;

        const warnings = checkSeatedCollisions({
          modelId,
          hipsY: hipsFinal.y,
          hipsZ: hipsFinal.z,
          seatHeight: resolved.seatHeight,
          seatThickness: seatingConfig.seatThickness,
          seatDepth: seatingConfig.seatDepth,
          kneeTopY: kneeFinal.y + 0.09,
          kneeMaxZ: kneeFinal.z + 0.07,
          tableHeight: resolved.tableHeight,
          tableThickness: resolved.tableThickness,
          tableEdgeLocalZ: resolved.tableEdgeLocalZ,
          tablePedestalClearanceZ: tableRadius + resolved.tableEdgeLocalZ - 0.24,
          handOverTableMinY: handMinY,
          soleMinY: footFinal.y - ankleAboveSole,
        });
        if (warnings.length > 0) {
          console.warn(
            `[GDArena Seating Sanity Check] ${modelId}: ${warnings.join("; ")}`
          );
        }
      }
    }

    return {
      bones,
      morphBindings,
      clips,
      headBone: bones.get("Head")?.bone ?? null,
      hipsBone: bones.get("Hips")?.bone ?? null,
      leftFootBone: bones.get("LeftFoot")?.bone ?? null,
      rightFootBone: bones.get("RightFoot")?.bone ?? null,
      resolvedSeatHeight: resolved.seatHeight,
    };
  }, [
    bindPose,
    clonedScene,
    modelId,
    resolved,
    seatingConfig,
    tableRadius,
  ]);

  // Persistent per-character animation state (zero per-frame allocations)
  const animStateRef = useRef({
    activeClip: "idleRest" as ClipName,
    nextGestureSwitchAt: 2.5 + (idlePhase % 2.5),
    nextBlinkAt: 2.0 + ((idlePhase * 1.7) % 3.5),
    blinkElapsed: -1,
    nextGlanceAt: 4.5 + ((idlePhase * 2.3) % 4.0),
    glanceDuration: 0,
    glanceYawOffset: 0,
    glancePitchOffset: 0,
    nextNodAt: 5.5 + ((idlePhase * 1.9) % 5.0),
    nodElapsed: -1,
    nextScanAt: 2.4 + ((idlePhase * 1.3) % 1.6),
    scanIndex: participantId % Math.max(1, groupSeatPositions.length),
    saccadeX: 0,
    saccadeY: 0,
    nextSaccadeAt: 1.2 + (idlePhase % 1.8),
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    eyeYaw: 0,
    eyePitch: 0,
    browLift: 0,
    smile: 0,
    lipSync: { ...ZERO_LIP_SYNC } as LipSyncWeights,
    qScratch: new THREE.Quaternion(),
  });

  // StrictMode-safe AnimationMixer lifecycle: create mixer + actions inside
  // useEffect (never in useMemo) so StrictMode's cleanup -> remount creates a
  // fresh mixer instead of calling .play() on actions whose root was uncached.
  const mixerBundleRef = useRef<{
    mixer: THREE.AnimationMixer;
    actions: Record<ClipName, THREE.AnimationAction>;
  } | null>(null);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(clonedScene);
    const actions: Record<ClipName, THREE.AnimationAction> = {
      idleRest: mixer.clipAction(rig.clips.idleRest),
      speakA: mixer.clipAction(rig.clips.speakA),
      speakB: mixer.clipAction(rig.clips.speakB),
      speakC: mixer.clipAction(rig.clips.speakC),
      speakD: mixer.clipAction(rig.clips.speakD),
      raiseHand: mixer.clipAction(rig.clips.raiseHand),
    };
    Object.values(actions).forEach((action) => {
      action.setLoop(THREE.LoopRepeat, Infinity);
    });
    actions.idleRest.play();
    mixer.update(idlePhase % 4.0);

    mixerBundleRef.current = { mixer, actions };
    animStateRef.current.activeClip = "idleRest";

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedScene);
      if (mixerBundleRef.current?.mixer === mixer) {
        mixerBundleRef.current = null;
      }
    };
  }, [rig, clonedScene, idlePhase]);

  const crossFadeTo = (nextClip: ClipName) => {
    const bundle = mixerBundleRef.current;
    if (!bundle) return;
    const st = animStateRef.current;
    if (st.activeClip === nextClip) return;
    const prevAction = bundle.actions[st.activeClip];
    const nextAction = bundle.actions[nextClip];
    if (!nextAction) return;
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, reducedMotion ? 0.05 : 0.3, false);
    }
    st.activeClip = nextClip;
  };

  useEffect(() => {
    if (isHandRaised) {
      crossFadeTo("raiseHand");
    } else if (isSpeaking && !reducedMotion) {
      const initial = SPEAK_CLIPS[participantId % SPEAK_CLIPS.length];
      crossFadeTo(initial);
    } else {
      crossFadeTo("idleRest");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHandRaised, isSpeaking, reducedMotion, participantId, rig]);

  const frameAccumRef = useRef(0);

  useFrame((state, delta) => {
    const isAnimatedSeat = isSpeaking || isThinking || isHandRaised;
    let dt = Math.min(delta, 0.05);

    // Throttle idle background avatars on mobile & Low/Medium tiers (~12 Hz Low, ~24 Hz Med/compact High)
    if (!isAnimatedSeat) {
      const minStep =
        animationQuality === "low"
          ? 1 / 12
          : animationQuality === "medium" || isCompact
          ? 1 / 24
          : 0;
      if (minStep > 0) {
        frameAccumRef.current += delta;
        if (frameAccumRef.current < minStep) {
          return;
        }
        dt = Math.min(frameAccumRef.current, 0.12);
        frameAccumRef.current = 0;
      } else {
        frameAccumRef.current = 0;
      }
    } else {
      frameAccumRef.current = 0;
    }

    const t = state.clock.getElapsedTime();
    const st = animStateRef.current;

    // 1. Advance upper-body AnimationMixer (never touches Hips or leg bones)
    const bundle = mixerBundleRef.current;
    if (bundle) {
      if (reducedMotion) {
        bundle.mixer.update(dt * 0.15);
      } else {
        bundle.mixer.update(dt * idleSpeed);
      }
    }

    // Periodically swap conversational gesture clips every 2–5 s while speaking
    if (
      isSpeaking &&
      !isHandRaised &&
      !reducedMotion &&
      t >= st.nextGestureSwitchAt
    ) {
      st.nextGestureSwitchAt = t + 2.2 + Math.random() * 2.8;
      const candidates = SPEAK_CLIPS.filter((c) => c !== st.activeClip);
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      if (chosen) {
        crossFadeTo(chosen);
      }
    }

    // 2. Subtle chest breathing on Spine2
    const spine2 = rig.bones.get("Spine2");
    if (spine2) {
      if (reducedMotion) {
        spine2.bone.scale.set(1, 1, 1);
      } else {
        const breath = Math.sin(t * 1.45 * idleSpeed + idlePhase);
        spine2.bone.scale.set(
          1 + breath * 0.006,
          1 + breath * 0.01,
          1 + breath * 0.008
        );
      }
    }

    // 3. Multi-band lip-sync (short-circuit when idle & mouth already closed)
    if (
      isSpeaking ||
      st.lipSync.jawOpen > 0.001 ||
      st.lipSync.visemeAa > 0.001 ||
      st.lipSync.visemeOh > 0.001 ||
      st.lipSync.visemeEe > 0.001
    ) {
      let lipTarget: LipSyncWeights = ZERO_LIP_SYNC;
      if (isSpeaking) {
        if (isAi) {
          const bands = sampleAudioBands("ai");
          lipTarget = bands.available
            ? audioBandsToLipSyncTarget(bands)
            : proceduralLipSyncTarget(t, idlePhase);
        } else if (isYou) {
          if (isHumanRecording) {
            const bands = sampleAudioBands("mic");
            lipTarget = bands.available
              ? audioBandsToLipSyncTarget(bands)
              : proceduralLipSyncTarget(t, idlePhase);
          } else {
            lipTarget = ZERO_LIP_SYNC;
          }
        } else {
          lipTarget = proceduralLipSyncTarget(t, idlePhase);
        }
      }
      st.lipSync = smoothLipSyncWeights(st.lipSync, lipTarget, dt);
    }

    // 4. Blinking (random 2–6 s interval, ~140 ms close/open)
    let blinkWeight = 0;
    if (st.blinkElapsed >= 0) {
      st.blinkElapsed += dt;
      const dur = 0.14;
      if (st.blinkElapsed >= dur) {
        st.blinkElapsed = -1;
        st.nextBlinkAt = t + 2.0 + Math.random() * 4.0;
      } else {
        const p = st.blinkElapsed / dur;
        blinkWeight = p < 0.45 ? p / 0.45 : (1 - p) / 0.55;
      }
    } else if (t >= st.nextBlinkAt) {
      st.blinkElapsed = 0;
    }

    // 5. Gaze target computation (listeners look toward active speaker; speaker scans group)
    let gazeTarget: Vec3 | null = null;
    if (isSpeaking) {
      if (t >= st.nextScanAt && groupSeatPositions.length > 1) {
        st.nextScanAt = t + 2.2 + Math.random() * 1.8;
        st.scanIndex =
          (st.scanIndex + 1 + Math.floor(Math.random() * 2)) %
          groupSeatPositions.length;
      }
      const candidate = groupSeatPositions[st.scanIndex] ?? null;
      if (
        candidate &&
        Math.hypot(
          candidate[0] - seatPosition[0],
          candidate[2] - seatPosition[2]
        ) > 0.4
      ) {
        gazeTarget = candidate;
      }
    } else if (speakerWorldPosition) {
      gazeTarget = speakerWorldPosition;
    }

    // Occasional glances toward table / neighbor while listening
    if (!isSpeaking && !reducedMotion) {
      if (st.glanceDuration > 0) {
        st.glanceDuration -= dt;
      } else if (t >= st.nextGlanceAt) {
        st.nextGlanceAt = t + 5.0 + Math.random() * 5.0;
        st.glanceDuration = 1.0 + Math.random() * 1.1;
        st.glanceYawOffset = (Math.random() - 0.5) * 0.36;
        st.glancePitchOffset = 0.08 + Math.random() * 0.12;
      }
    } else {
      st.glanceDuration = 0;
    }

    // Occasional listener nod
    let listenerNod = 0;
    if (!isSpeaking && speakerWorldPosition && !reducedMotion) {
      if (st.nodElapsed >= 0) {
        st.nodElapsed += dt;
        if (st.nodElapsed >= 0.75) {
          st.nodElapsed = -1;
          st.nextNodAt = t + 4.5 + Math.random() * 5.5;
        } else {
          listenerNod = Math.sin((st.nodElapsed / 0.75) * Math.PI * 2) * 0.09;
        }
      } else if (t >= st.nextNodAt) {
        st.nodElapsed = 0;
      }
    } else {
      st.nodElapsed = -1;
    }

    // Eye saccades
    if (!reducedMotion && t >= st.nextSaccadeAt) {
      st.nextSaccadeAt = t + 0.9 + Math.random() * 1.9;
      st.saccadeX = (Math.random() - 0.5) * 0.07;
      st.saccadeY = (Math.random() - 0.5) * 0.04;
    }

    let desiredYaw = 0;
    let desiredPitch = 0;
    if (gazeTarget) {
      const dx = gazeTarget[0] - seatPosition[0];
      const dz = gazeTarget[2] - seatPosition[2];
      const worldYaw = Math.atan2(dx, dz);
      let relYaw = worldYaw - seatRotationY;
      while (relYaw > Math.PI) relYaw -= Math.PI * 2;
      while (relYaw < -Math.PI) relYaw += Math.PI * 2;
      desiredYaw = THREE.MathUtils.clamp(relYaw, -0.68, 0.68);
    }

    if (st.glanceDuration > 0) {
      desiredYaw = THREE.MathUtils.clamp(
        desiredYaw + st.glanceYawOffset,
        -0.72,
        0.72
      );
      desiredPitch += st.glancePitchOffset;
    }

    let desiredRoll = 0;
    if (!reducedMotion) {
      if (isSpeaking) {
        const energy = 0.35 + st.lipSync.jawOpen * 0.85;
        desiredPitch += -0.02 + Math.sin(t * 2.7 + idlePhase) * 0.065 * energy;
        desiredRoll = Math.sin(t * 1.35 + idlePhase) * 0.045 * energy;
      } else if (isThinking) {
        desiredPitch += -0.06;
        desiredRoll = 0.045;
      } else {
        desiredYaw += Math.sin(t * 0.45 * idleSpeed + idlePhase) * 0.04;
        desiredPitch +=
          listenerNod + Math.sin(t * 0.38 * idleSpeed + idlePhase * 1.4) * 0.025;
        desiredRoll = speakerWorldPosition
          ? Math.sin(t * 0.32 + idlePhase) * 0.04
          : Math.sin(t * 0.35 * idleSpeed + idlePhase) * 0.02;
      }
    }

    // Keep head comfortably level relative to torso forward lean
    const counterLeanPitch = -((resolved.spineLeanDeg * Math.PI) / 180) * 0.55;
    desiredPitch += counterLeanPitch;

    const headDamp = reducedMotion ? 10 : 4.2;
    st.headYaw = THREE.MathUtils.damp(st.headYaw, desiredYaw, headDamp, dt);
    st.headPitch = THREE.MathUtils.damp(st.headPitch, desiredPitch, headDamp, dt);
    st.headRoll = THREE.MathUtils.damp(st.headRoll, desiredRoll, headDamp, dt);

    const neckInfo = rig.bones.get("Neck");
    const headInfo = rig.bones.get("Head");
    if (neckInfo) {
      computeRootDeltaLocalQuat(
        neckInfo,
        st.headPitch * 0.35,
        st.headYaw * 0.35,
        st.headRoll * 0.35,
        st.qScratch
      );
      neckInfo.bone.quaternion.copy(st.qScratch);
    }
    if (headInfo) {
      computeRootDeltaLocalQuat(
        headInfo,
        st.headPitch * 0.65,
        st.headYaw * 0.65,
        st.headRoll * 0.65,
        st.qScratch
      );
      headInfo.bone.quaternion.copy(st.qScratch);
    }

    // Eyes lead gaze slightly + quick saccades
    const targetEyeYaw = THREE.MathUtils.clamp(
      (desiredYaw - st.headYaw) * 0.45 + (reducedMotion ? 0 : st.saccadeX),
      -0.2,
      0.2
    );
    const targetEyePitch = THREE.MathUtils.clamp(
      (desiredPitch - st.headPitch) * 0.45 + (reducedMotion ? 0 : st.saccadeY),
      -0.14,
      0.14
    );
    st.eyeYaw = THREE.MathUtils.damp(st.eyeYaw, targetEyeYaw, 14, dt);
    st.eyePitch = THREE.MathUtils.damp(st.eyePitch, targetEyePitch, 14, dt);

    const leftEye = rig.bones.get("LeftEye");
    const rightEye = rig.bones.get("RightEye");
    if (leftEye) {
      computeRootDeltaLocalQuat(
        leftEye,
        st.eyePitch,
        st.eyeYaw,
        0,
        st.qScratch
      );
      leftEye.bone.quaternion.copy(st.qScratch);
    }
    if (rightEye) {
      computeRootDeltaLocalQuat(
        rightEye,
        st.eyePitch,
        st.eyeYaw,
        0,
        st.qScratch
      );
      rightEye.bone.quaternion.copy(st.qScratch);
    }

    // 6. Eyebrow emphasis & warm listening smile
    const targetBrow = isSpeaking
      ? st.lipSync.emphasis * 0.55
      : isThinking
      ? 0.18
      : 0;
    const targetSmile =
      !isSpeaking && speakerWorldPosition
        ? Math.max(0, Math.sin(t * 0.28 + idlePhase) * 0.24)
        : isSpeaking
        ? 0.08
        : 0.06;

    st.browLift = THREE.MathUtils.damp(st.browLift, targetBrow, 9, dt);
    st.smile = THREE.MathUtils.damp(st.smile, targetSmile, 3.5, dt);

    // 7. Apply morph targets across visible head & synchronized lower teeth
    for (let i = 0; i < rig.morphBindings.length; i += 1) {
      const { mesh, indices } = rig.morphBindings[i];
      if (!mesh.visible) continue;
      const inf = mesh.morphTargetInfluences;
      if (!inf) continue;

      if (indices.mouthOpen >= 0) inf[indices.mouthOpen] = st.lipSync.jawOpen * 0.65;
      if (indices.aa >= 0) inf[indices.aa] = st.lipSync.visemeAa;
      if (indices.ao >= 0) inf[indices.ao] = st.lipSync.visemeAa * 0.4;
      if (indices.oo >= 0) inf[indices.oo] = st.lipSync.visemeOh;
      if (indices.uu >= 0) inf[indices.uu] = st.lipSync.visemeOh * 0.45;
      if (indices.ee >= 0) inf[indices.ee] = st.lipSync.visemeEe;
      if (indices.ss >= 0) inf[indices.ss] = st.lipSync.visemeEe * 0.5;

      if (indices.blinkL >= 0) inf[indices.blinkL] = blinkWeight;
      if (indices.blinkR >= 0) inf[indices.blinkR] = blinkWeight;
      if (indices.browUpL >= 0) inf[indices.browUpL] = st.browLift;
      if (indices.browUpR >= 0) inf[indices.browUpR] = st.browLift;
      if (indices.smileL >= 0) inf[indices.smileL] = st.smile;
      if (indices.smileR >= 0) inf[indices.smileR] = st.smile;
    }
  });

  return {
    headBone: rig.headBone,
    hipsBone: rig.hipsBone,
    leftFootBone: rig.leftFootBone,
    rightFootBone: rig.rightFootBone,
    resolvedSeatHeight: rig.resolvedSeatHeight,
  };
}
