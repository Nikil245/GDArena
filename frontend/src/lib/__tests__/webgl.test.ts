import assert from "assert/strict";
import {
  isSoftwareRendererString,
  probeWebGLCapability,
  type ProbeCanvas,
  type ProbeGLContext,
} from "../../components/table3d/webgl";
import { detectDefaultGraphicsQuality } from "../storage";

interface TestCase {
  name: string;
  fn: () => void;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => void) {
  tests.push({ name, fn });
}

const UNMASKED_RENDERER = 0x9246;
const UNMASKED_VENDOR = 0x9245;

function createMockContext(opts: {
  renderer: string;
  vendor?: string;
  onLoseContext?: () => void;
}): ProbeGLContext {
  return {
    RENDERER: 0x1f01,
    VENDOR: 0x1f00,
    getExtension(name: string) {
      if (name === "WEBGL_debug_renderer_info") {
        return {
          UNMASKED_RENDERER_WEBGL: UNMASKED_RENDERER,
          UNMASKED_VENDOR_WEBGL: UNMASKED_VENDOR,
        };
      }
      if (name === "WEBGL_lose_context") {
        return {
          loseContext: () => opts.onLoseContext?.(),
        };
      }
      return null;
    },
    getParameter(pname: number) {
      if (pname === UNMASKED_RENDERER || pname === 0x1f01) return opts.renderer;
      if (pname === UNMASKED_VENDOR || pname === 0x1f00) {
        return opts.vendor ?? "MockVendor";
      }
      return null;
    },
  };
}

it("classifies software vs hardware WebGL renderer strings accurately", () => {
  for (const sw of [
    "Google SwiftShader",
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
    "llvmpipe (LLVM 15.0.7, 256 bits)",
    "Mesa X11 softpipe",
    "Microsoft Basic Render Driver",
  ]) {
    assert.equal(
      isSoftwareRendererString(sw),
      true,
      `expected software classification for: ${sw}`
    );
  }

  for (const hw of [
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU Direct3D11 vs_5_0 ps_5_0)",
    "ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3050/PCIe/SSE2, OpenGL 4.5.0)",
    "ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL 4.6)",
    "Apple M2",
  ]) {
    assert.equal(
      isSoftwareRendererString(hw),
      false,
      `expected hardware classification for: ${hw}`
    );
  }
});

it("prefers hardware WebGL2, inspects renderer info, and releases the probe context", () => {
  let lostCount = 0;
  let canvasCount = 0;
  const warnings: string[] = [];

  const result = probeWebGLCapability({
    createCanvas(): ProbeCanvas {
      canvasCount += 1;
      return {
        getContext(contextId, options) {
          if (
            contextId === "webgl2" &&
            options?.failIfMajorPerformanceCaveat === true
          ) {
            return createMockContext({
              renderer: "ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3050)",
              vendor: "Google Inc. (NVIDIA)",
              onLoseContext: () => {
                lostCount += 1;
              },
            });
          }
          return null;
        },
      };
    },
    hasWebGLGlobals: () => true,
    logWarn: (msg) => warnings.push(msg),
  });

  assert.equal(result.supported, true);
  assert.equal(result.version, "webgl2");
  assert.equal(result.isSoftwareRenderer, false);
  assert.equal(
    result.renderer,
    "ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3050)"
  );
  assert.equal(result.failureCode, null);
  assert.equal(lostCount, 1);
  assert.equal(canvasCount, 1);
  assert.equal(warnings.length, 0);
});

it("falls back to WebGL1 when WebGL2 returns null", () => {
  const result = probeWebGLCapability({
    createCanvas(): ProbeCanvas {
      return {
        getContext(contextId, options) {
          if (
            contextId === "webgl" &&
            options?.failIfMajorPerformanceCaveat === true
          ) {
            return createMockContext({
              renderer: "NVIDIA GeForce RTX 3050",
            });
          }
          return null;
        },
      };
    },
    hasWebGLGlobals: () => true,
    logWarn: () => {},
  });

  assert.equal(result.supported, true);
  assert.equal(result.version, "webgl");
  assert.equal(result.isSoftwareRenderer, false);
});

it("accepts software WebGL (failIfMajorPerformanceCaveat: false) instead of disabling 3D", () => {
  let lostCount = 0;
  const warnings: string[] = [];

  const result = probeWebGLCapability({
    createCanvas(): ProbeCanvas {
      return {
        getContext(contextId, options) {
          if (
            contextId === "webgl2" &&
            options?.failIfMajorPerformanceCaveat === false
          ) {
            return createMockContext({
              renderer: "Google SwiftShader",
              onLoseContext: () => {
                lostCount += 1;
              },
            });
          }
          return null;
        },
      };
    },
    hasWebGLGlobals: () => true,
    logWarn: (msg) => warnings.push(msg),
  });

  assert.equal(result.supported, true);
  assert.equal(result.version, "webgl2");
  assert.equal(result.isSoftwareRenderer, true);
  assert.equal(result.renderer, "Google SwiftShader");
  assert.equal(result.failureCode, null);
  assert.equal(lostCount, 1);
  assert.ok(warnings.length >= 1);
});

it("reports specific failure codes when all WebGL probes return null", () => {
  const hwOff = probeWebGLCapability({
    createCanvas: () => ({ getContext: () => null }),
    hasWebGLGlobals: () => true,
    logWarn: () => {},
  });
  assert.equal(hwOff.supported, false);
  assert.equal(hwOff.failureCode, "hardware_acceleration_off");
  assert.ok(hwOff.reason?.includes("Hardware acceleration off"));

  const noWebgl = probeWebGLCapability({
    createCanvas: () => ({ getContext: () => null }),
    hasWebGLGlobals: () => false,
    logWarn: () => {},
  });
  assert.equal(noWebgl.supported, false);
  assert.equal(noWebgl.failureCode, "no_webgl");
  assert.ok(noWebgl.reason?.includes("not supported"));
});

it("defaults software renderer devices to Low quality while never blocking low-core/memory devices", () => {
  assert.equal(detectDefaultGraphicsQuality(false, 2, 2, false), "medium");
  assert.equal(detectDefaultGraphicsQuality(false, 16, 12, false), "high");
  assert.equal(detectDefaultGraphicsQuality(false, 16, 12, true), "low");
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

console.log(`\nwebgl tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exitCode = 1;
}

