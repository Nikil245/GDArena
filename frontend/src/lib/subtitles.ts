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

export interface CaptionChunk {
  text: string;
  startChar: number;
  endChar: number;
}

export interface CaptionChunkWindow {
  index: number;
  text: string;
  startChar: number;
  endChar: number;
  startRatio: number;
  endRatio: number;
  startMs: number;
  endMs: number;
}

export interface SplitCaptionOptions {
  maxChunkChars?: number;
  minMergeChars?: number;
}

export interface PickCaptionChunkInput {
  chunks: readonly CaptionChunk[];
  progress: number | null;
  elapsedMs: number;
  totalDurationMs: number;
  boundaryCharIndex?: number | null;
  followTail?: boolean;
}

export interface ActiveCaptionChunk {
  index: number;
  total: number;
  text: string;
  progress: number;
}

const DEFAULT_MAX_CHUNK_CHARS = 95;
const DEFAULT_MIN_MERGE_CHARS = 28;
const DEFAULT_CHARS_PER_SECOND = 15;
const MIN_SPEECH_DURATION_MS = 1_800;
const MIN_CHUNK_WEIGHT = 12;

const ABBREVIATION_RE =
  /(?:^|[\s(['"“])(?:dr|mr|mrs|ms|prof|sr|jr|vs|etc|e\.g|i\.e|u\.s|u\.k)\.$/i;

function splitParagraphIntoSentences(paragraph: string): string[] {
  const normalized = paragraph.trim().replace(/\s+/g, " ");
  if (!normalized) return [];

  const sentences: string[] = [];
  const boundaryRe = /([.!?]+|;)(['")\]”’]*)(?=\s+|$)/g;
  let sentenceStart = 0;
  let match: RegExpExecArray | null;

  while ((match = boundaryRe.exec(normalized)) !== null) {
    const punct = match[1];
    const matchEnd = match.index + match[0].length;

    if (punct === ".") {
      const beforePunct = normalized.slice(sentenceStart, match.index + 1);
      if (ABBREVIATION_RE.test(beforePunct)) {
        continue;
      }
    }

    const slice = normalized.slice(sentenceStart, matchEnd).trim();
    if (slice) {
      sentences.push(slice);
    }
    sentenceStart = matchEnd;
    while (sentenceStart < normalized.length && normalized[sentenceStart] === " ") {
      sentenceStart += 1;
    }
  }

  const remainder = normalized.slice(sentenceStart).trim();
  if (remainder) {
    sentences.push(remainder);
  }

  return sentences;
}

function findClauseSplitIndex(windowText: string, minClausePos: number, maxChunkChars: number): number {
  let bestCut = -1;
  const clauseRe = /([,:;]|(?:\s[—-]))(?=\s)/g;
  let match: RegExpExecArray | null;

  while ((match = clauseRe.exec(windowText)) !== null) {
    const cut = match.index + match[0].length;
    if (cut >= minClausePos && cut <= maxChunkChars) {
      bestCut = cut;
    }
  }

  return bestCut;
}

function splitLongSentence(sentence: string, maxChunkChars: number): string[] {
  const parts: string[] = [];
  let remaining = sentence.trim();
  const minClausePos = Math.floor(maxChunkChars * 0.45);

  while (remaining.length > maxChunkChars) {
    const windowText = remaining.slice(0, maxChunkChars + 1);
    let splitAt = findClauseSplitIndex(windowText, minClausePos, maxChunkChars);

    if (splitAt <= 0) {
      const lastSpace = windowText.lastIndexOf(" ");
      if (lastSpace > 0 && lastSpace <= maxChunkChars) {
        splitAt = lastSpace;
      } else {
        splitAt = maxChunkChars;
      }
    }

    const head = remaining.slice(0, splitAt).trim();
    if (head) {
      parts.push(head);
    }
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (remaining.trim()) {
    parts.push(remaining.trim());
  }

  return parts;
}

/**
 * Splits text into readable sentence/clause-sized chunks for caption display.
 * Long or unpunctuated sentences are split cleanly on word boundaries.
 */
export function splitCaptionChunks(
  rawText: string,
  options?: SplitCaptionOptions
): CaptionChunk[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const maxChunkChars = Math.max(
    24,
    Math.floor(options?.maxChunkChars ?? DEFAULT_MAX_CHUNK_CHARS)
  );
  const minMergeChars = Math.max(
    0,
    Math.floor(options?.minMergeChars ?? DEFAULT_MIN_MERGE_CHARS)
  );

  const paragraphs = trimmed
    .split(/\r?\n+/)
    .map((p) => p.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const rawParts: string[] = [];
  for (const para of paragraphs) {
    const sentences = splitParagraphIntoSentences(para);
    for (const sentence of sentences) {
      if (sentence.length <= maxChunkChars) {
        rawParts.push(sentence);
      } else {
        rawParts.push(...splitLongSentence(sentence, maxChunkChars));
      }
    }
  }

  const mergedParts: string[] = [];
  for (const part of rawParts) {
    if (mergedParts.length > 0) {
      const prev = mergedParts[mergedParts.length - 1];
      if (
        (prev.length < minMergeChars || part.length < minMergeChars) &&
        prev.length + 1 + part.length <= maxChunkChars
      ) {
        mergedParts[mergedParts.length - 1] = `${prev} ${part}`;
        continue;
      }
    }
    mergedParts.push(part);
  }

  const normalizedSource = paragraphs.join(" ");
  let cursor = 0;

  return mergedParts.map((text) => {
    const foundAt = normalizedSource.indexOf(text, cursor);
    const startChar = foundAt !== -1 ? foundAt : cursor;
    const endChar = startChar + text.length;
    cursor = endChar + (normalizedSource[endChar] === " " ? 1 : 0);
    return { text, startChar, endChar };
  });
}

/**
 * Estimates speech duration in ms when exact audio duration is unavailable or muted.
 */
export function estimateSpeechDurationMs(
  text: string,
  charsPerSecond = DEFAULT_CHARS_PER_SECOND
): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const safeRate =
    Number.isFinite(charsPerSecond) && charsPerSecond > 0
      ? charsPerSecond
      : DEFAULT_CHARS_PER_SECOND;
  return Math.max(
    MIN_SPEECH_DURATION_MS,
    Math.round((trimmed.length / safeRate) * 1000)
  );
}

/**
 * Distributes totalDurationMs proportionally across chunks by character length.
 */
export function computeChunkTimeline(
  chunks: readonly CaptionChunk[],
  totalDurationMs: number
): CaptionChunkWindow[] {
  if (chunks.length === 0) return [];

  const safeDuration =
    Number.isFinite(totalDurationMs) && totalDurationMs > 0
      ? totalDurationMs
      : 0;
  const weights = chunks.map((chunk) =>
    Math.max(MIN_CHUNK_WEIGHT, chunk.text.length)
  );
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let ratioCursor = 0;
  return chunks.map((chunk, index) => {
    const startRatio = ratioCursor;
    const endRatio =
      index === chunks.length - 1
        ? 1
        : Math.min(1, ratioCursor + weights[index] / totalWeight);
    ratioCursor = endRatio;

    return {
      index,
      text: chunk.text,
      startChar: chunk.startChar,
      endChar: chunk.endChar,
      startRatio,
      endRatio,
      startMs: Math.round(startRatio * safeDuration),
      endMs: Math.round(endRatio * safeDuration),
    };
  });
}

/**
 * Picks the currently spoken caption chunk using TTS boundary charIndex,
 * playback progress [0..1], or elapsed/estimated duration fallback.
 */
export function pickActiveCaptionChunk({
  chunks,
  progress,
  elapsedMs,
  totalDurationMs,
  boundaryCharIndex,
  followTail = false,
}: PickCaptionChunkInput): ActiveCaptionChunk | null {
  if (chunks.length === 0) return null;

  const hasValidProgress =
    progress !== null && Number.isFinite(progress);

  if (chunks.length === 1) {
    const ratio = hasValidProgress
      ? Math.max(0, Math.min(1, progress))
      : totalDurationMs > 0
      ? Math.max(0, Math.min(1, elapsedMs / totalDurationMs))
      : 1;
    return {
      index: 0,
      total: 1,
      text: chunks[0].text,
      progress: ratio,
    };
  }

  if (
    boundaryCharIndex !== null &&
    boundaryCharIndex !== undefined &&
    Number.isFinite(boundaryCharIndex) &&
    boundaryCharIndex >= 0
  ) {
    let matchedIndex = 0;
    for (let i = 0; i < chunks.length; i += 1) {
      if (
        boundaryCharIndex >= chunks[i].startChar &&
        boundaryCharIndex < chunks[i].endChar
      ) {
        matchedIndex = i;
        break;
      }
      if (chunks[i].startChar <= boundaryCharIndex) {
        matchedIndex = i;
      }
    }
    const lastChunk = chunks[chunks.length - 1];
    const ratio =
      lastChunk.endChar > 0
        ? Math.max(0, Math.min(1, boundaryCharIndex / lastChunk.endChar))
        : matchedIndex / (chunks.length - 1);
    return {
      index: matchedIndex,
      total: chunks.length,
      text: chunks[matchedIndex].text,
      progress: ratio,
    };
  }

  if (followTail && !hasValidProgress) {
    const lastIdx = chunks.length - 1;
    return {
      index: lastIdx,
      total: chunks.length,
      text: chunks[lastIdx].text,
      progress: 1,
    };
  }

  const rawRatio = hasValidProgress
    ? Math.max(0, Math.min(1, progress + 0.015))
    : totalDurationMs > 0
    ? Math.max(0, Math.min(1, elapsedMs / totalDurationMs))
    : 0;

  const timeline = computeChunkTimeline(chunks, Math.max(1, totalDurationMs));
  let selected = timeline[timeline.length - 1];
  for (const win of timeline) {
    if (rawRatio < win.endRatio || rawRatio >= 1) {
      if (rawRatio < win.endRatio) {
        selected = win;
        break;
      }
    }
  }

  return {
    index: selected.index,
    total: chunks.length,
    text: selected.text,
    progress: rawRatio,
  };
}

