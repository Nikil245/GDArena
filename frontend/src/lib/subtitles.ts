/**
 * Pure helper for progressive word-by-word subtitle reveal synced to audio playback.
 * - Returns full text immediately when reducedMotion is true or progress is unknown (null).
 * - Clamps progress to [0, 1] and reveals at least 1 word once playback starts.
 */
export function revealSubtitleText(
  fullText: string,
  progress: number | null,
  reducedMotion: boolean
): string {
  const trimmed = fullText.trim();
  if (!trimmed) return "";
  if (reducedMotion || progress === null || !Number.isFinite(progress)) {
    return trimmed;
  }

  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped >= 0.96) {
    return trimmed;
  }

  const words = trimmed.split(/\s+/);
  if (words.length <= 1) {
    return trimmed;
  }

  // Slight lead (+0.04) so the spoken word appears right as it's articulated, never lagging behind.
  const count = Math.max(
    1,
    Math.min(words.length, Math.ceil(words.length * Math.min(1, clamped + 0.04)))
  );
  return words.slice(0, count).join(" ");
}

