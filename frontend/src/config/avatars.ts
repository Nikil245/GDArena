import type { Participant } from "../lib/types";

export interface AvatarModelSpec {
  id: string;
  url: string;
  gender: "F" | "M";
  label: string;
}

export interface AvatarVisualProfile {
  model: AvatarModelSpec;
  /** RGB multipliers applied to torso/sleeve clothing vertices (linear-friendly). */
  outfitTint: readonly [number, number, number];
  /** RGB multipliers applied to lower-body trouser/skirt vertices. */
  trouserTint: readonly [number, number, number];
  /** Subtle RGB multipliers applied to skin regions (face/neck/hands). */
  skinTint: readonly [number, number, number];
  /** Subtle RGB multipliers applied to hair/crown vertices & wigs. */
  hairTint: readonly [number, number, number];
  /** Human-readable look summary for debug logging. */
  lookLabel: string;
}

/**
 * Single source of truth for all 8 MIT-licensed rigged humanoid GLBs.
 * Both `useGLTF.preload` and `useGLTF` MUST read URLs exclusively from here
 * (and always pass useDraco=false, useMeshopt=true) so cache keys match 100%.
 */
export const AVATAR_MODELS: readonly AvatarModelSpec[] = [
  {
    id: "asian-f",
    url: "/models/avatar-01-asian-f.glb",
    gender: "F",
    label: "Business Female 1",
  },
  {
    id: "asian-m",
    url: "/models/avatar-02-asian-m.glb",
    gender: "M",
    label: "Business Male 1",
  },
  {
    id: "black-f",
    url: "/models/avatar-03-black-f.glb",
    gender: "F",
    label: "Casual Female 2",
  },
  {
    id: "black-m",
    url: "/models/avatar-04-black-m.glb",
    gender: "M",
    label: "Business Male 2",
  },
  {
    id: "hispanic-f",
    url: "/models/avatar-05-hispanic-f.glb",
    gender: "F",
    label: "Business Female 3",
  },
  {
    id: "mena-m",
    url: "/models/avatar-06-mena-m.glb",
    gender: "M",
    label: "Casual Male 3",
  },
  {
    id: "white-f",
    url: "/models/avatar-07-white-f.glb",
    gender: "F",
    label: "Casual Female 4",
  },
  {
    id: "white-m",
    url: "/models/avatar-08-white-m.glb",
    gender: "M",
    label: "Business Male 4",
  },
] as const;

const MODEL_BY_ID: Record<string, AvatarModelSpec> = Object.fromEntries(
  AVATAR_MODELS.map((m) => [m.id, m])
);

const FEMALE_MODELS = AVATAR_MODELS.filter((m) => m.gender === "F");
const MALE_MODELS = AVATAR_MODELS.filter((m) => m.gender === "M");

interface PersonaPreset {
  modelId: string;
  outfitTint: readonly [number, number, number];
  trouserTint: readonly [number, number, number];
  skinTint: readonly [number, number, number];
  hairTint: readonly [number, number, number];
  lookLabel: string;
}

/**
 * Fixed persona-name → rigged model + per-instance outfit/hair/skin variation.
 * Guarantees gender alignment and visually distinct looks across all 10 built-in
 * AI personas (no repeated dark-suit clones) and stays stable even as seats join.
 */
export const PERSONA_AVATAR_PRESETS: Record<string, PersonaPreset> = {
  // 5 Female AI personas
  meera: {
    modelId: "asian-f",
    outfitTint: [1.65, 0.78, 0.72],
    trouserTint: [0.85, 0.85, 0.9],
    skinTint: [0.98, 0.95, 0.92],
    hairTint: [0.75, 0.72, 0.72],
    lookLabel: "Meera · Terracotta Blazer",
  },
  ananya: {
    modelId: "hispanic-f",
    outfitTint: [0.7, 1.55, 1.5],
    trouserTint: [0.82, 0.88, 0.95],
    skinTint: [1.0, 0.96, 0.9],
    hairTint: [0.82, 0.8, 0.8],
    lookLabel: "Ananya · Deep Teal Top",
  },
  kavya: {
    modelId: "white-f",
    outfitTint: [0.68, 0.82, 1.18],
    trouserTint: [0.72, 0.76, 0.88],
    skinTint: [0.9, 0.83, 0.76],
    hairTint: [0.58, 0.5, 0.45],
    lookLabel: "Kavya · Indigo Sweater",
  },
  ishita: {
    modelId: "black-f",
    outfitTint: [1.32, 1.05, 0.68],
    trouserTint: [0.85, 0.85, 0.9],
    skinTint: [1.08, 1.03, 0.96],
    hairTint: [0.85, 0.82, 0.8],
    lookLabel: "Ishita · Warm Ochre Casual",
  },
  nisha: {
    modelId: "asian-f",
    outfitTint: [1.15, 0.88, 1.48],
    trouserTint: [0.88, 0.85, 0.92],
    skinTint: [1.04, 1.01, 0.98],
    hairTint: [0.95, 0.82, 0.76],
    lookLabel: "Nisha · Plum Jacket",
  },

  // 5 Male AI personas (distinct casual & varied-color blazers — never identical dark suits)
  arjun: {
    modelId: "mena-m",
    outfitTint: [0.92, 1.12, 1.38],
    trouserTint: [0.88, 0.9, 0.96],
    skinTint: [0.97, 0.94, 0.9],
    hairTint: [0.82, 0.82, 0.84],
    lookLabel: "Arjun · Slate-Blue Shirt",
  },
  vikram: {
    modelId: "asian-m",
    outfitTint: [1.75, 1.4, 0.95],
    trouserTint: [0.95, 0.92, 0.86],
    skinTint: [0.96, 0.93, 0.88],
    hairTint: [0.85, 0.85, 0.88],
    lookLabel: "Vikram · Warm Camel Jacket",
  },
  rohan: {
    modelId: "white-m",
    outfitTint: [0.78, 1.5, 1.12],
    trouserTint: [0.9, 0.92, 0.88],
    skinTint: [0.94, 0.88, 0.82],
    hairTint: [0.78, 0.72, 0.66],
    lookLabel: "Rohan · Forest-Olive Blazer",
  },
  sameer: {
    modelId: "black-m",
    outfitTint: [1.72, 0.84, 0.92],
    trouserTint: [0.92, 0.9, 0.94],
    skinTint: [1.06, 1.02, 0.96],
    hairTint: [0.88, 0.88, 0.9],
    lookLabel: "Sameer · Burgundy Blazer",
  },
  dev: {
    modelId: "mena-m",
    outfitTint: [1.45, 0.96, 0.72],
    trouserTint: [0.82, 0.82, 0.86],
    skinTint: [1.02, 0.98, 0.93],
    hairTint: [0.92, 0.84, 0.76],
    lookLabel: "Dev · Rust Casual Shirt",
  },
};

const KNOWN_FEMALE_NAMES = new Set([
  "meera",
  "ananya",
  "kavya",
  "ishita",
  "nisha",
  "priya",
  "sneha",
  "divya",
  "aisha",
  "sara",
  "sarah",
  "maya",
  "emma",
  "olivia",
  "sophia",
  "elena",
  "riya",
  "pooja",
  "neha",
  "shreya",
]);

const KNOWN_MALE_NAMES = new Set([
  "arjun",
  "vikram",
  "rohan",
  "sameer",
  "dev",
  "nikil",
  "nikhil",
  "rahul",
  "aditya",
  "kabir",
  "aarav",
  "omar",
  "david",
  "alex",
  "liam",
  "noah",
  "karan",
  "varun",
  "siddharth",
  "amit",
]);

const EXTRA_OUTFIT_PALETTE: ReadonlyArray<{
  outfitTint: readonly [number, number, number];
  trouserTint: readonly [number, number, number];
  label: string;
}> = [
  { outfitTint: [0.82, 1.24, 1.62], trouserTint: [0.88, 0.9, 0.96], label: "Cobalt" },
  { outfitTint: [1.58, 1.18, 0.82], trouserTint: [0.92, 0.9, 0.86], label: "Amber" },
  { outfitTint: [0.76, 1.44, 1.26], trouserTint: [0.86, 0.9, 0.9], label: "Sage" },
  { outfitTint: [1.52, 0.84, 1.02], trouserTint: [0.88, 0.86, 0.9], label: "Berry" },
  { outfitTint: [1.18, 1.02, 1.48], trouserTint: [0.88, 0.86, 0.92], label: "Slate-Violet" },
  { outfitTint: [1.38, 1.28, 1.08], trouserTint: [0.86, 0.86, 0.88], label: "Oatmeal" },
];

const EXTRA_SKIN_TINTS: ReadonlyArray<readonly [number, number, number]> = [
  [1.0, 1.0, 1.0],
  [0.96, 0.93, 0.89],
  [1.04, 1.0, 0.96],
  [0.93, 0.89, 0.84],
];

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministically assigns a fixed model + per-instance visual variation from
 * the participant's persona name (or stable name+id for custom human users).
 * Intentionally NEVER depends on array index so joining/starting never swaps
 * or re-loads an existing seated participant's model.
 */
export function selectAvatarProfile(
  participant: Pick<Participant, "id" | "name">
): AvatarVisualProfile {
  const firstToken =
    participant.name.trim().toLowerCase().split(/\s+/)[0] ?? "";

  const preset = PERSONA_AVATAR_PRESETS[firstToken];
  if (preset && MODEL_BY_ID[preset.modelId]) {
    return {
      model: MODEL_BY_ID[preset.modelId],
      outfitTint: preset.outfitTint,
      trouserTint: preset.trouserTint,
      skinTint: preset.skinTint,
      hairTint: preset.hairTint,
      lookLabel: preset.lookLabel,
    };
  }

  const seed = hashString(`${firstToken}:${participant.id}`);
  let model: AvatarModelSpec;
  if (KNOWN_FEMALE_NAMES.has(firstToken)) {
    model = FEMALE_MODELS[seed % FEMALE_MODELS.length];
  } else if (KNOWN_MALE_NAMES.has(firstToken)) {
    // Prefer casual/varied male models for custom human users so they stand out cleanly
    const orderedMales = [
      MODEL_BY_ID["mena-m"],
      MODEL_BY_ID["asian-m"],
      MODEL_BY_ID["white-m"],
      MODEL_BY_ID["black-m"],
    ].filter(Boolean);
    model = orderedMales[seed % orderedMales.length] ?? MALE_MODELS[0];
  } else {
    model = AVATAR_MODELS[seed % AVATAR_MODELS.length];
  }

  const palette =
    EXTRA_OUTFIT_PALETTE[(seed >>> 3) % EXTRA_OUTFIT_PALETTE.length];
  const skinTint =
    EXTRA_SKIN_TINTS[(seed >>> 7) % EXTRA_SKIN_TINTS.length];

  return {
    model,
    outfitTint: palette.outfitTint,
    trouserTint: palette.trouserTint,
    skinTint,
    hairTint: [0.95, 0.94, 0.94],
    lookLabel: `${participant.name} · ${palette.label}`,
  };
}

/** Convenience accessor returning only the model spec (stable per participant). */
export function selectAvatarModel(
  participant: Pick<Participant, "id" | "name">
): AvatarModelSpec {
  return selectAvatarProfile(participant).model;
}

// ---------------------------------------------------------------------------
// Preloading & Dev Telemetry (`NEXT_PUBLIC_DEBUG_AVATARS=1`)
// ---------------------------------------------------------------------------

export function isAvatarDebugEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_DEBUG_AVATARS === "1") return true;
  if (
    process.env.NODE_ENV !== "production" &&
    typeof window !== "undefined"
  ) {
    return (
      new URLSearchParams(window.location.search).get("debug") === "avatars"
    );
  }
  return false;
}

const preloadStartedAt = new Map<string, number>();
let allPreloaded = false;

export function getAvatarLoadElapsedMs(modelId: string): number {
  const started = preloadStartedAt.get(modelId);
  if (started === undefined) return 0;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  return Math.max(0, Math.round(now - started));
}

export function logAvatarStatus(
  seatLabel: string,
  modelId: string,
  status: "loading" | "ready" | "error",
  detail?: string
): void {
  if (!isAvatarDebugEnabled()) return;
  const elapsed = getAvatarLoadElapsedMs(modelId);
  const suffix = detail ? ` (${detail})` : "";
  console.info(
    `[GDArena Avatars] seat=${seatLabel} model=${modelId} status=${status} elapsed=${elapsed}ms${suffix}`
  );
}

/**
 * Preloads all 8 rigged GLB character models with Three.js's built-in
 * MeshoptDecoder (`useDraco=false, useMeshopt=true` — identical arguments and
 * URL strings to `useGLTF` inside `RiggedParticipantAvatar`).
 *
 * Uses dynamic import of `@react-three/drei` so `RoomPage` can invoke this on
 * mount (even in the lobby) without pulling Three.js into the initial route bundle.
 */
export function preloadAllAvatarModels(): void {
  if (typeof window === "undefined") return;
  if (allPreloaded) return;
  allPreloaded = true;

  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  for (const model of AVATAR_MODELS) {
    if (!preloadStartedAt.has(model.id)) {
      preloadStartedAt.set(model.id, now);
    }
  }
  if (isAvatarDebugEnabled()) {
    console.info(
      `[GDArena Avatars] preloading ${AVATAR_MODELS.length} GLB models`
    );
  }
  void import("@react-three/drei")
    .then(({ useGLTF }) => {
      for (const model of AVATAR_MODELS) {
        useGLTF.preload(model.url, false, true);
      }
    })
    .catch((err) => {
      if (isAvatarDebugEnabled()) {
        console.warn("[GDArena Avatars] preload failed:", err);
      }
    });
}

export function preloadAvatarModels(urls?: readonly string[]): void {
  if (typeof window === "undefined") return;
  if (!urls) {
    preloadAllAvatarModels();
    return;
  }
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  for (const url of urls) {
    const spec = AVATAR_MODELS.find((m) => m.url === url);
    if (spec && !preloadStartedAt.has(spec.id)) {
      preloadStartedAt.set(spec.id, now);
    }
  }
  void import("@react-three/drei")
    .then(({ useGLTF }) => {
      for (const url of urls) {
        useGLTF.preload(url, false, true);
      }
    })
    .catch(() => {
      // Ignore preload errors; useGLTF inside the 3D tree handles error reporting
    });
}
