"use client";

import { useGLTF } from "@react-three/drei";
import { AVATAR_MODELS } from "@/config/avatars";

// Synchronously preload every GLB model URL as soon as the 3D chunk loads
// using the exact same URL constants & Meshopt flags as useGLTF in RiggedParticipantAvatar.
if (typeof window !== "undefined") {
  for (const model of AVATAR_MODELS) {
    useGLTF.preload(model.url, false, true);
  }
}

export {
  AVATAR_MODELS,
  PERSONA_AVATAR_PRESETS,
  getAvatarLoadElapsedMs,
  isAvatarDebugEnabled,
  logAvatarStatus,
  preloadAllAvatarModels,
  preloadAvatarModels,
  selectAvatarModel,
  selectAvatarProfile,
  type AvatarModelSpec,
  type AvatarVisualProfile,
} from "@/config/avatars";
