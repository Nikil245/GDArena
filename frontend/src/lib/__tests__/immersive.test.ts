import assert from "assert/strict";
import { computeTableLayout } from "../../components/table3d/layout";
import { computeMobileViewport } from "../../hooks/useIsMobile";
import { revealSubtitleText } from "../subtitles";
import {
  detectDefaultGraphicsQuality,
  loadGraphicsQuality,
  loadRoomLayoutMode,
  saveGraphicsQuality,
  saveRoomLayoutMode,
} from "../storage";

interface TestCase {
  name: string;
  fn: () => void;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => void) {
  tests.push({ name, fn });
}

it("reveals AI subtitles progressively as audio progresses and falls back to full text when timing is unknown", () => {
  const sample =
    "Personally, I think starting in a corporate job builds structured habits while startups accelerate learning.";

  const start = revealSubtitleText(sample, 0, false);
  const mid = revealSubtitleText(sample, 0.5, false);
  const end = revealSubtitleText(sample, 0.98, false);
  const unknown = revealSubtitleText(sample, null, false);
  const reduced = revealSubtitleText(sample, 0.2, true);

  assert.ok(start.split(/\s+/).length >= 1 && start.length < mid.length);
  assert.ok(mid.length < sample.length);
  assert.equal(end, sample);
  assert.equal(unknown, sample, "unknown timing must fall back to full text");
  assert.equal(
    reduced,
    sample,
    "prefers-reduced-motion must show full text immediately"
  );
});

it("frames 6-seat and 10-seat immersive rooms with non-overlapping seats and valid camera orbit bounds", () => {
  for (const seats of [6, 10]) {
    for (const isCompact of [false, true]) {
      const layout = computeTableLayout({
        totalPlayerSeats: seats,
        hasModerator: false,
        localPlayerIndex: 0,
        isLocalModerator: false,
        isCompact,
        immersive: true,
      });

      assert.equal(layout.playerSeats.length, seats);

      // Verify minimum separation between adjacent seats around the round table
      for (let i = 0; i < seats; i += 1) {
        const a = layout.playerSeats[i].position;
        const b = layout.playerSeats[(i + 1) % seats].position;
        const dist = Math.hypot(a[0] - b[0], a[2] - b[2]);
        assert.ok(
          dist > 1.3,
          `adjacent seats (${seats} total) must be clearly separated (got ${dist.toFixed(2)}m)`
        );
      }

      // Verify elevated camera sits cleanly within minDistance..maxDistance
      const cam = layout.cameraConfig;
      const dist = Math.hypot(
        cam.position[0] - cam.target[0],
        cam.position[1] - cam.target[1],
        cam.position[2] - cam.target[2]
      );
      assert.ok(cam.position[1] > 2.8, "camera must be elevated above table");
      assert.ok(
        cam.minDistance <= 0.35 && cam.maxDistance >= 60,
        `free camera distance bounds must allow close-ups and full zoom-out (got [${cam.minDistance}, ${cam.maxDistance}])`
      );
      assert.ok(
        dist > cam.minDistance && dist < cam.maxDistance,
        `camera distance (${dist.toFixed(2)}) must lie within [${cam.minDistance}, ${cam.maxDistance}]`
      );
    }
  }
});

it("defaults room layout mode to immersive safely when window/localStorage is unavailable", () => {
  assert.equal(loadRoomLayoutMode(), "immersive");
  // Must not throw outside browser
  saveRoomLayoutMode("dashboard");
  assert.equal(loadRoomLayoutMode(), "immersive");
});

it("defaults graphics quality to low on compact devices and high on desktop safely without localStorage", () => {
  assert.equal(loadGraphicsQuality(true), "low");
  assert.equal(loadGraphicsQuality(false), "high");
  saveGraphicsQuality("medium");
  assert.equal(loadGraphicsQuality(false), "high");
});

it("detects default quality tier from device capabilities", () => {
  assert.equal(detectDefaultGraphicsQuality(true, 8, 8), "low");
  assert.equal(detectDefaultGraphicsQuality(false, 4, 8), "medium");
  assert.equal(detectDefaultGraphicsQuality(false, 8, 4), "medium");
  assert.equal(detectDefaultGraphicsQuality(false, 8, 8), "high");
});

it("classifies portrait mobile, landscape mobile, and desktop viewports accurately", () => {
  const portrait = computeMobileViewport(390, 844);
  assert.equal(portrait.isMobile, true);
  assert.equal(portrait.isPortraitMobile, true);
  assert.equal(portrait.isLandscapeMobile, false);

  const landscape = computeMobileViewport(844, 390);
  assert.equal(landscape.isMobile, true);
  assert.equal(landscape.isPortraitMobile, false);
  assert.equal(landscape.isLandscapeMobile, true);

  for (const [w, h] of [
    [768, 1024],
    [1366, 768],
    [1920, 1080],
  ]) {
    const desktop = computeMobileViewport(w, h);
    assert.equal(desktop.isMobile, false, `${w}x${h} should use desktop HUD`);
  }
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

console.log(`\nimmersive tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exitCode = 1;
}

