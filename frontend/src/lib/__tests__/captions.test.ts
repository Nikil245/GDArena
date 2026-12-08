import assert from "assert/strict";
import {
  computeChunkTimeline,
  estimateSpeechDurationMs,
  pickActiveCaptionChunk,
  splitCaptionChunks,
} from "../subtitles";

interface TestCase {
  name: string;
  fn: () => void;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => void) {
  tests.push({ name, fn });
}

it("splits 500+ char multi-sentence text into bounded chunks and advances start -> middle -> end with progress", () => {
  const longSpeech =
    "Alright everyone, let us examine whether reservations should be extended to private sector jobs in India today. " +
    "Proponents argue that private companies benefit from public infrastructure, tax incentives, and subsidized land, so affirmative action promotes inclusive growth across society. " +
    "However, critics emphasize that merit-based hiring, global competitiveness, and operational agility could suffer if rigid quotas are mandated without adequate skill development. " +
    "Therefore, targeted scholarships, mentorship programs, and transparent diversity reporting may strike a healthier balance for both employers and underrepresented candidates.";

  assert.ok(longSpeech.length > 500);

  const chunks = splitCaptionChunks(longSpeech, { maxChunkChars: 120 });
  assert.ok(chunks.length >= 5, `expected >= 5 chunks, got ${chunks.length}`);
  for (const chunk of chunks) {
    assert.ok(
      chunk.text.length <= 120,
      `chunk exceeded maxChunkChars: ${chunk.text.length}`
    );
  }

  // Every original word must be preserved across chunks in order
  assert.equal(
    chunks.map((c) => c.text).join(" "),
    longSpeech
  );

  const totalDurationMs = estimateSpeechDurationMs(longSpeech);
  const start = pickActiveCaptionChunk({
    chunks,
    progress: 0.01,
    elapsedMs: 0,
    totalDurationMs,
  });
  const middle = pickActiveCaptionChunk({
    chunks,
    progress: 0.5,
    elapsedMs: 0,
    totalDurationMs,
  });
  const end = pickActiveCaptionChunk({
    chunks,
    progress: 0.99,
    elapsedMs: 0,
    totalDurationMs,
  });

  assert.ok(start && middle && end);
  assert.equal(start.index, 0);
  assert.ok(
    middle.index > 0 && middle.index < chunks.length - 1,
    `expected middle chunk index, got ${middle.index} of ${chunks.length}`
  );
  assert.equal(end.index, chunks.length - 1);
  assert.ok(end.text.includes("underrepresented candidates."));
});

it("splits long unpunctuated text cleanly on word boundaries without splitting words", () => {
  const unpunctuated =
    "When evaluating economic policy outcomes we should look carefully at empirical evidence across multiple regions over decades rather than relying solely on short term political slogans or anecdotal impressions from social media discussions";

  assert.ok(unpunctuated.length > 200);
  const chunks = splitCaptionChunks(unpunctuated, { maxChunkChars: 90 });

  assert.ok(chunks.length >= 3);
  for (const chunk of chunks) {
    assert.ok(chunk.text.length <= 90);
    assert.ok(
      !chunk.text.startsWith(" ") && !chunk.text.endsWith(" "),
      "chunks must be trimmed"
    );
  }
  assert.equal(
    chunks.map((c) => c.text).join(" "),
    unpunctuated,
    "no words may be lost or sliced mid-word"
  );
});

it("keeps a single short sentence as a single chunk", () => {
  const short = "I agree with Arjun on that point.";
  const chunks = splitCaptionChunks(short, { maxChunkChars: 95 });
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].text, short);
  assert.equal(chunks[0].startChar, 0);
  assert.equal(chunks[0].endChar, short.length);
});

it("preserves abbreviations and decimals instead of creating false sentence breaks", () => {
  const text =
    "Dr. Sharma noted a 3.5 percent increase in U.S. output, etc. vs. earlier forecasts for Q4.";
  const chunks = splitCaptionChunks(text, { maxChunkChars: 120 });
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].text, text);
});

it("merges tiny exclamations cleanly with the adjacent sentence when under maxChunkChars", () => {
  const text = "Yes! Expanding early vocational training directly improves employability.";
  const chunks = splitCaptionChunks(text, {
    maxChunkChars: 95,
    minMergeChars: 28,
  });
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].text, text);
});

it("splits an unbroken mega-token safely without hanging", () => {
  const mega = "a".repeat(150);
  const chunks = splitCaptionChunks(mega, { maxChunkChars: 60 });
  assert.equal(chunks.length, 3);
  assert.equal(chunks.map((c) => c.text).join(""), mega);
});

it("follows newly appended text while streaming when followTail is enabled", () => {
  const part1 =
    "First, let us consider infrastructure investment in tier two cities.";
  const part2 = `${part1} Second, digital literacy programs can bridge the urban-rural divide rapidly.`;

  const chunks1 = splitCaptionChunks(part1, { maxChunkChars: 85 });
  const chunks2 = splitCaptionChunks(part2, { maxChunkChars: 85 });
  assert.ok(chunks2.length > chunks1.length);

  const active = pickActiveCaptionChunk({
    chunks: chunks2,
    progress: null,
    elapsedMs: 500,
    totalDurationMs: estimateSpeechDurationMs(part2),
    followTail: true,
  });

  assert.ok(active);
  assert.equal(active.index, chunks2.length - 1);
  assert.ok(active.text.includes("urban-rural divide"));
});

it("uses TTS boundary charIndex when provided and falls back to estimated timing when progress is null", () => {
  const speech =
    "First sentence covers market efficiency. Second sentence addresses equitable access for graduates. Third sentence proposes measurable quarterly milestones.";
  const chunks = splitCaptionChunks(speech, { maxChunkChars: 80 });
  assert.equal(chunks.length, 3);

  const secondStart = chunks[1].startChar + 5;
  const byBoundary = pickActiveCaptionChunk({
    chunks,
    progress: null,
    elapsedMs: 0,
    totalDurationMs: 10_000,
    boundaryCharIndex: secondStart,
  });
  assert.ok(byBoundary);
  assert.equal(byBoundary.index, 1);
  assert.equal(byBoundary.text, chunks[1].text);

  // When audio progress is null (muted / failed / paused), elapsedMs advances proportionally
  const durationMs = estimateSpeechDurationMs(speech);
  const timeline = computeChunkTimeline(chunks, durationMs);
  assert.equal(timeline.length, 3);
  assert.equal(timeline[0].startMs, 0);
  assert.equal(timeline[2].endMs, durationMs);

  const midElapsed = Math.round(durationMs * 0.55);
  const byElapsed = pickActiveCaptionChunk({
    chunks,
    progress: null,
    elapsedMs: midElapsed,
    totalDurationMs: durationMs,
  });
  assert.ok(byElapsed);
  assert.equal(byElapsed.index, 1);

  const endElapsed = pickActiveCaptionChunk({
    chunks,
    progress: null,
    elapsedMs: durationMs,
    totalDurationMs: durationMs,
  });
  assert.ok(endElapsed);
  assert.equal(endElapsed.index, 2);
});

let passed = 0;
let failed = 0;

for (const tc of tests) {
  try {
    tc.fn();
    passed += 1;
    console.log(`PASS  ${tc.name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${tc.name}`);
    console.error(err);
  }
}

console.log(`\ncaptions tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exitCode = 1;
}

