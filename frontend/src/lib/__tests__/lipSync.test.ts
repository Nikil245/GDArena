import assert from "assert/strict";
import {
  audioBandsToLipSyncTarget,
  proceduralLipSyncTarget,
  smoothLipSyncWeights,
  ZERO_LIP_SYNC,
} from "../lipSync";

interface TestCase {
  name: string;
  fn: () => void;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => void) {
  tests.push({ name, fn });
}

it("maps silent audio bands cleanly to zero mouth weights", () => {
  const target = audioBandsToLipSyncTarget({
    level: 0.005,
    low: 0.004,
    mid: 0.003,
    high: 0.002,
    available: true,
  });
  assert.deepEqual(target, ZERO_LIP_SYNC);
});

it("maps low/mid/high frequency dominance to Oh/Aa/Ee viseme targets", () => {
  const lowDom = audioBandsToLipSyncTarget({
    level: 0.55,
    low: 0.72,
    mid: 0.12,
    high: 0.06,
    available: true,
  });
  assert.ok(
    lowDom.visemeOh > lowDom.visemeAa && lowDom.visemeOh > lowDom.visemeEe,
    `expected low band to drive visemeOh (${JSON.stringify(lowDom)})`
  );
  assert.ok(lowDom.jawOpen > 0.25);

  const midDom = audioBandsToLipSyncTarget({
    level: 0.6,
    low: 0.1,
    mid: 0.78,
    high: 0.1,
    available: true,
  });
  assert.ok(
    midDom.visemeAa > midDom.visemeOh && midDom.visemeAa > midDom.visemeEe,
    `expected mid band to drive visemeAa (${JSON.stringify(midDom)})`
  );

  const highDom = audioBandsToLipSyncTarget({
    level: 0.5,
    low: 0.06,
    mid: 0.14,
    high: 0.74,
    available: true,
  });
  assert.ok(
    highDom.visemeEe > highDom.visemeOh && highDom.visemeEe > highDom.visemeAa,
    `expected high band to drive visemeEe (${JSON.stringify(highDom)})`
  );
});

it("smooths mouth movement faster on attack (~40ms) than release (~90ms) and closes cleanly to zero", () => {
  const loudTarget = audioBandsToLipSyncTarget({
    level: 0.8,
    low: 0.3,
    mid: 0.75,
    high: 0.25,
    available: true,
  });

  // Single 40ms attack step from closed should cross >55% of target
  const afterAttack = smoothLipSyncWeights(ZERO_LIP_SYNC, loudTarget, 0.04);
  const attackFraction = afterAttack.jawOpen / loudTarget.jawOpen;
  assert.ok(
    attackFraction > 0.55,
    `expected fast attack fraction > 0.55 at 40ms (got ${attackFraction.toFixed(3)})`
  );

  // Single 40ms release step toward zero should retain >55% (slower ~90ms release)
  const afterRelease = smoothLipSyncWeights(loudTarget, ZERO_LIP_SYNC, 0.04);
  const retainedFraction = afterRelease.jawOpen / loudTarget.jawOpen;
  assert.ok(
    retainedFraction > 0.55,
    `expected slower release retaining > 0.55 at 40ms (got ${retainedFraction.toFixed(3)})`
  );

  // After ~500ms of silence, mouth snaps completely shut to exact 0
  let cur = loudTarget;
  for (let i = 0; i < 30; i += 1) {
    cur = smoothLipSyncWeights(cur, ZERO_LIP_SYNC, 0.02);
  }
  assert.equal(cur.jawOpen, 0);
  assert.equal(cur.visemeAa, 0);
  assert.equal(cur.visemeOh, 0);
  assert.equal(cur.visemeEe, 0);
});

it("generates bounded, non-constant procedural fallback speech rhythm", () => {
  const samples = [0.1, 0.4, 0.8, 1.3, 2.0].map((t) =>
    proceduralLipSyncTarget(t, 0.5)
  );
  const jawValues = samples.map((s) => s.jawOpen);
  assert.ok(Math.max(...jawValues) > 0.25);
  assert.ok(Math.max(...jawValues) <= 1.0);
  assert.ok(Math.min(...jawValues) >= 0);
  assert.ok(
    new Set(jawValues.map((v) => v.toFixed(3))).size >= 3,
    "procedural lip-sync should vary naturally over time"
  );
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

console.log(`\nlipSync tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exitCode = 1;
}

