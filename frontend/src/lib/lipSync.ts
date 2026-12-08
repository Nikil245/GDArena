import type { AudioBandSample } from "./audioLevel";

export interface LipSyncWeights {
  jawOpen: number;
  visemeOh: number;
  visemeAa: number;
  visemeEe: number;
  emphasis: number;
}

export const ZERO_LIP_SYNC: LipSyncWeights = Object.freeze({
  jawOpen: 0,
  visemeOh: 0,
  visemeAa: 0,
  visemeEe: 0,
  emphasis: 0,
});

const ATTACK_SECONDS = 0.04; // ~40 ms crisp mouth open
const RELEASE_SECONDS = 0.09; // ~90 ms natural close without jitter

function smoothValue(current: number, target: number, dt: number): number {
  const tau = target > current ? ATTACK_SECONDS : RELEASE_SECONDS;
  const alpha = 1 - Math.exp(-Math.max(0, dt) / tau);
  const next = current + (target - current) * alpha;
  return next < 0.002 && target === 0 ? 0 : next;
}

/**
 * Procedural talking rhythm fallback when Web Audio AnalyserNode is unavailable
 * (e.g. non-CORS stream or suspended AudioContext before user gesture).
 */
export function proceduralLipSyncTarget(t: number, phase: number): LipSyncWeights {
  // Natural phrase & syllable pause envelope
  const phraseGate = Math.sin(t * 2.1 + phase * 1.7);
  if (phraseGate < -0.28) {
    return ZERO_LIP_SYNC;
  }

  const syll =
    0.4 +
    0.34 * Math.sin(t * 10.2 + phase) +
    0.22 * Math.sin(t * 16.9 + phase * 0.63);
  const level = Math.max(0, Math.min(1, syll));

  // Cycle smoothly between vowel shapes
  const vOh = Math.max(0, Math.sin(t * 3.7 + phase * 1.1));
  const vAa = Math.max(0, Math.sin(t * 4.9 + phase * 2.3 + 1.8));
  const vEe = Math.max(0, Math.sin(t * 6.1 + phase * 0.7 + 3.4));
  const sum = vOh + vAa + vEe + 0.001;

  return {
    jawOpen: level * 0.72,
    visemeOh: (vOh / sum) * level * 0.65,
    visemeAa: (vAa / sum) * level * 0.7,
    visemeEe: (vEe / sum) * level * 0.55,
    emphasis: level > 0.62 ? (level - 0.62) * 2.1 : 0,
  };
}

/**
 * Maps Web Audio RMS + 3 frequency bands to target lip-sync morph weights.
 */
export function audioBandsToLipSyncTarget(sample: AudioBandSample): LipSyncWeights {
  if (!sample.available || sample.level <= 0.01) {
    return ZERO_LIP_SYNC;
  }

  const totalBand = sample.low + sample.mid + sample.high + 0.001;
  const lowShare = sample.low / totalBand;
  const midShare = sample.mid / totalBand;
  const highShare = sample.high / totalBand;

  return {
    jawOpen: Math.min(0.88, sample.level * 0.85),
    visemeOh: Math.min(0.8, lowShare * sample.level * 1.05),
    visemeAa: Math.min(0.85, midShare * sample.level * 1.15),
    visemeEe: Math.min(0.75, highShare * sample.level * 1.0),
    emphasis: sample.level > 0.48 ? Math.min(1, (sample.level - 0.48) * 1.9) : 0,
  };
}

/**
 * Asymmetric attack (40 ms) / release (90 ms) smoother for jitter-free lip-sync.
 */
export function smoothLipSyncWeights(
  current: LipSyncWeights,
  target: LipSyncWeights,
  dt: number
): LipSyncWeights {
  return {
    jawOpen: smoothValue(current.jawOpen, target.jawOpen, dt),
    visemeOh: smoothValue(current.visemeOh, target.visemeOh, dt),
    visemeAa: smoothValue(current.visemeAa, target.visemeAa, dt),
    visemeEe: smoothValue(current.visemeEe, target.visemeEe, dt),
    emphasis: smoothValue(current.emphasis, target.emphasis, dt),
  };
}

