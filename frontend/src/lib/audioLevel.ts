/**
 * Web Audio API AnalyserNode helpers for driving real-time 3D multi-band lip-sync
 * without causing React re-renders. Browser-only & strictly SSR-safe.
 */

export interface AudioBandSample {
  /** Normalized RMS speech loudness [0..1]. */
  level: number;
  /** Low speech band (~120-550 Hz) -> "oh / u" viseme energy [0..1]. */
  low: number;
  /** Mid speech band (~550-1800 Hz) -> "aa" viseme energy [0..1]. */
  mid: number;
  /** High speech band (~1800-6000 Hz) -> "ee / ss" viseme energy [0..1]. */
  high: number;
  /** True when the Web Audio analyser is actively reading real samples. */
  available: boolean;
}

const EMPTY_BANDS: AudioBandSample = Object.freeze({
  level: 0,
  low: 0,
  mid: 0,
  high: 0,
  available: false,
});

let sharedCtx: AudioContext | null = null;
let aiAnalyser: AnalyserNode | null = null;
let aiTimeBuf: Uint8Array<ArrayBuffer> | null = null;
let aiFreqBuf: Uint8Array<ArrayBuffer> | null = null;
let aiSourceNode: MediaElementAudioSourceNode | null = null;
let aiActive = false;

let micAnalyser: AnalyserNode | null = null;
let micTimeBuf: Uint8Array<ArrayBuffer> | null = null;
let micFreqBuf: Uint8Array<ArrayBuffer> | null = null;
let micSourceNode: MediaStreamAudioSourceNode | null = null;
let micActive = false;

function ensureAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedCtx) return sharedCtx;

  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtxCtor) return null;

  try {
    sharedCtx = new AudioCtxCtor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function resumeAudioAnalyserContext(): void {
  const ctx = ensureAudioContext();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {
      // Autoplay policies may still defer until the next user gesture
    });
  }
}

export function connectAiAudioElement(audio: HTMLAudioElement): () => void {
  const src = audio.src || audio.currentSrc || "";
  const safeOrigin =
    src.startsWith("blob:") ||
    src.startsWith("data:") ||
    audio.crossOrigin === "anonymous";
  if (!safeOrigin) {
    return () => {};
  }

  const ctx = ensureAudioContext();
  if (!ctx) {
    return () => {};
  }

  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {
      // Autoplay policies may keep context suspended until user gesture
    });
  }

  if (ctx.state !== "running") {
    // Do not hijack HTMLAudioElement output with MediaElementAudioSourceNode
    // while AudioContext is suspended; procedural fallback drives lip-sync safely.
    return () => {};
  }

  if (!aiAnalyser) {
    aiAnalyser = ctx.createAnalyser();
    aiAnalyser.fftSize = 512;
    aiAnalyser.smoothingTimeConstant = 0.5;
    aiTimeBuf = new Uint8Array(aiAnalyser.fftSize);
    aiFreqBuf = new Uint8Array(aiAnalyser.frequencyBinCount);
    aiAnalyser.connect(ctx.destination);
  }

  if (aiSourceNode) {
    try {
      aiSourceNode.disconnect();
    } catch {
      // Ignore disconnect errors on stale nodes
    }
    aiSourceNode = null;
  }

  let createdSource: MediaElementAudioSourceNode;
  try {
    createdSource = ctx.createMediaElementSource(audio);
    createdSource.connect(aiAnalyser);
    aiSourceNode = createdSource;
    aiActive = true;
    resumeAudioAnalyserContext();
  } catch {
    aiActive = false;
    return () => {};
  }

  return () => {
    try {
      createdSource.disconnect();
    } catch {
      // Ignore
    }
    if (aiSourceNode === createdSource) {
      aiSourceNode = null;
      aiActive = false;
    }
  };
}

export function connectMicStream(stream: MediaStream): () => void {
  const ctx = ensureAudioContext();
  if (!ctx) {
    return () => {};
  }

  if (!micAnalyser) {
    micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 512;
    micAnalyser.smoothingTimeConstant = 0.5;
    micTimeBuf = new Uint8Array(micAnalyser.fftSize);
    micFreqBuf = new Uint8Array(micAnalyser.frequencyBinCount);
    // Intentionally NOT connected to ctx.destination to avoid microphone feedback.
  }

  if (micSourceNode) {
    try {
      micSourceNode.disconnect();
    } catch {
      // Ignore
    }
    micSourceNode = null;
  }

  let createdSource: MediaStreamAudioSourceNode;
  try {
    createdSource = ctx.createMediaStreamSource(stream);
    createdSource.connect(micAnalyser);
    micSourceNode = createdSource;
    micActive = true;
    resumeAudioAnalyserContext();
  } catch {
    micActive = false;
    return () => {};
  }

  return () => {
    try {
      createdSource.disconnect();
    } catch {
      // Ignore
    }
    if (micSourceNode === createdSource) {
      micSourceNode = null;
      micActive = false;
    }
  };
}

function bandAverage(
  freqBuf: Uint8Array,
  sampleRate: number,
  fftSize: number,
  minHz: number,
  maxHz: number
): number {
  const binHz = sampleRate / fftSize;
  const start = Math.max(1, Math.floor(minHz / binHz));
  const end = Math.min(freqBuf.length - 1, Math.ceil(maxHz / binHz));
  if (end < start) return 0;
  let sum = 0;
  for (let i = start; i <= end; i += 1) {
    sum += freqBuf[i];
  }
  return sum / ((end - start + 1) * 255);
}

export function sampleAudioBands(kind: "ai" | "mic"): AudioBandSample {
  if (!sharedCtx || sharedCtx.state !== "running") {
    return EMPTY_BANDS;
  }

  const active = kind === "ai" ? aiActive : micActive;
  const analyser = kind === "ai" ? aiAnalyser : micAnalyser;
  const timeBuf = kind === "ai" ? aiTimeBuf : micTimeBuf;
  const freqBuf = kind === "ai" ? aiFreqBuf : micFreqBuf;

  if (!active || !analyser || !timeBuf || !freqBuf) {
    return EMPTY_BANDS;
  }

  analyser.getByteTimeDomainData(timeBuf);
  let sumSq = 0;
  for (let i = 0; i < timeBuf.length; i += 1) {
    const sample = (timeBuf[i] - 128) / 128;
    sumSq += sample * sample;
  }
  const rms = Math.sqrt(sumSq / timeBuf.length);
  const gated = Math.max(0, rms - 0.012);
  const level = Math.min(1, gated / 0.15);

  if (level <= 0.01) {
    return { level: 0, low: 0, mid: 0, high: 0, available: true };
  }

  analyser.getByteFrequencyData(freqBuf);
  const sr = sharedCtx.sampleRate || 48000;
  const fft = analyser.fftSize;

  const rawLow = bandAverage(freqBuf, sr, fft, 120, 550);
  const rawMid = bandAverage(freqBuf, sr, fft, 550, 1800);
  const rawHigh = bandAverage(freqBuf, sr, fft, 1800, 6000);

  // Normalize bands relative to speech formant prominence so vowels differentiate clearly
  const low = Math.min(1, Math.max(0, (rawLow - 0.08) / 0.55));
  const mid = Math.min(1, Math.max(0, (rawMid - 0.06) / 0.48));
  const high = Math.min(1, Math.max(0, (rawHigh - 0.04) / 0.36));

  return { level, low, mid, high, available: true };
}

export function sampleAudioLevel(kind: "ai" | "mic"): {
  level: number;
  available: boolean;
} {
  const sample = sampleAudioBands(kind);
  return { level: sample.level, available: sample.available };
}
