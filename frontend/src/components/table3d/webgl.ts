export type WebGLContextVersion = "webgl2" | "webgl" | "experimental-webgl" | null;

export type WebGLFailureCode =
  | "ssr"
  | "no_webgl"
  | "hardware_acceleration_off"
  | "context_lost"
  | "scene_error"
  | "probe_exception";

export interface WebGLRendererInfo {
  renderer: string | null;
  vendor: string | null;
  isSoftwareRenderer: boolean;
}

export interface WebGLCapabilityResult {
  supported: boolean;
  version: WebGLContextVersion;
  isSoftwareRenderer: boolean;
  renderer: string | null;
  vendor: string | null;
  failureCode: WebGLFailureCode | null;
  reason: string | null;
}

export interface ProbeGLContext {
  RENDERER?: number;
  VENDOR?: number;
  getExtension?: (name: string) => unknown;
  getParameter?: (pname: number) => unknown;
}

export interface ProbeCanvas {
  getContext: (
    contextId: "webgl2" | "webgl" | "experimental-webgl",
    options?: WebGLContextAttributes
  ) => ProbeGLContext | null;
}

export interface WebGLProbeDeps {
  createCanvas: () => ProbeCanvas;
  hasWebGLGlobals: () => boolean;
  logWarn?: (message: string, details?: unknown) => void;
}

const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|softpipe|software|microsoft basic render|mesa offscreen|lavapipe/i;

const GL_VENDOR_ENUM = 0x1f00;
const GL_RENDERER_ENUM = 0x1f01;

export function isSoftwareRendererString(renderer: string | null): boolean {
  if (!renderer) return false;
  return SOFTWARE_RENDERER_RE.test(renderer);
}

export function formatWebGLFailureReason(
  code: WebGLFailureCode,
  detail?: string | null
): string {
  switch (code) {
    case "ssr":
      return "Browser environment unavailable";
    case "no_webgl":
      return "WebGL is not supported by this browser";
    case "hardware_acceleration_off":
      return "Hardware acceleration off or WebGL context limit reached";
    case "context_lost":
      return "WebGL context lost";
    case "scene_error":
      return detail ? `3D scene error: ${detail}` : "3D scene error";
    case "probe_exception":
      return detail ? `WebGL error: ${detail}` : "WebGL initialization failed";
  }
}

export function inspectWebGLRenderer(
  gl: ProbeGLContext | WebGLRenderingContext | WebGL2RenderingContext | null
): WebGLRendererInfo {
  if (!gl) {
    return { renderer: null, vendor: null, isSoftwareRenderer: false };
  }

  let renderer: string | null = null;
  let vendor: string | null = null;

  try {
    const debugExt = gl.getExtension?.("WEBGL_debug_renderer_info") as
      | { UNMASKED_RENDERER_WEBGL?: number; UNMASKED_VENDOR_WEBGL?: number }
      | null
      | undefined;
    if (debugExt) {
      if (typeof debugExt.UNMASKED_RENDERER_WEBGL === "number") {
        const rawRenderer = gl.getParameter?.(debugExt.UNMASKED_RENDERER_WEBGL);
        if (typeof rawRenderer === "string" && rawRenderer.trim()) {
          renderer = rawRenderer.trim();
        }
      }
      if (typeof debugExt.UNMASKED_VENDOR_WEBGL === "number") {
        const rawVendor = gl.getParameter?.(debugExt.UNMASKED_VENDOR_WEBGL);
        if (typeof rawVendor === "string" && rawVendor.trim()) {
          vendor = rawVendor.trim();
        }
      }
    }

    if (!renderer) {
      const fallbackRenderer = gl.getParameter?.(gl.RENDERER ?? GL_RENDERER_ENUM);
      if (typeof fallbackRenderer === "string" && fallbackRenderer.trim()) {
        renderer = fallbackRenderer.trim();
      }
    }
    if (!vendor) {
      const fallbackVendor = gl.getParameter?.(gl.VENDOR ?? GL_VENDOR_ENUM);
      if (typeof fallbackVendor === "string" && fallbackVendor.trim()) {
        vendor = fallbackVendor.trim();
      }
    }
  } catch {
    // Ignore restricted debug extension queries
  }

  return {
    renderer,
    vendor,
    isSoftwareRenderer: isSoftwareRendererString(renderer),
  };
}

function releaseProbeContext(gl: ProbeGLContext | null): void {
  if (!gl) return;
  try {
    const loseExt = gl.getExtension?.("WEBGL_lose_context") as
      | { loseContext?: () => void }
      | null
      | undefined;
    loseExt?.loseContext?.();
  } catch {
    // Ignore context release error
  }
}

function tryCreateProbeContext(
  deps: WebGLProbeDeps,
  version: Exclude<WebGLContextVersion, null>,
  failIfMajorPerformanceCaveat: boolean
): ProbeGLContext | null {
  try {
    // Use a fresh canvas per probe attempt so Chromium doesn't lock a canvas to a failed mode.
    const canvas = deps.createCanvas();
    return canvas.getContext(version, { failIfMajorPerformanceCaveat });
  } catch {
    return null;
  }
}

export function probeWebGLCapability(
  deps: WebGLProbeDeps
): WebGLCapabilityResult {
  const warn =
    deps.logWarn ??
    ((msg: string, details?: unknown) => {
      if (typeof console !== "undefined") {
        console.warn(msg, details);
      }
    });

  try {
    // Pass 1: Prefer hardware-accelerated WebGL2, then WebGL1
    for (const version of ["webgl2", "webgl"] as const) {
      const gl = tryCreateProbeContext(deps, version, true);
      if (gl) {
        const info = inspectWebGLRenderer(gl);
        releaseProbeContext(gl);
        if (info.isSoftwareRenderer) {
          warn(
            "[GDArena 3D] Software WebGL renderer detected; defaulting to Low quality",
            { version, renderer: info.renderer, vendor: info.vendor }
          );
        }
        return {
          supported: true,
          version,
          isSoftwareRenderer: info.isSoftwareRenderer,
          renderer: info.renderer,
          vendor: info.vendor,
          failureCode: null,
          reason: info.isSoftwareRenderer
            ? "Hardware acceleration off (software 3D)"
            : null,
        };
      }
    }

    // Pass 2: Allow software/caveated WebGL2 -> WebGL1 -> experimental-webgl, defaulting to Low quality
    for (const version of ["webgl2", "webgl", "experimental-webgl"] as const) {
      const gl = tryCreateProbeContext(deps, version, false);
      if (gl) {
        const info = inspectWebGLRenderer(gl);
        releaseProbeContext(gl);
        warn(
          "[GDArena 3D] Hardware-accelerated WebGL unavailable; using software renderer at Low quality",
          { version, renderer: info.renderer, vendor: info.vendor }
        );
        return {
          supported: true,
          version,
          isSoftwareRenderer: true,
          renderer: info.renderer,
          vendor: info.vendor,
          failureCode: null,
          reason: "Hardware acceleration off (software 3D)",
        };
      }
    }

    // Pass 3: All context creations failed
    const failureCode: WebGLFailureCode = deps.hasWebGLGlobals()
      ? "hardware_acceleration_off"
      : "no_webgl";
    const reason = formatWebGLFailureReason(failureCode);
    warn("[GDArena 3D] WebGL unavailable:", {
      failureCode,
      reason,
      renderer: null,
    });
    return {
      supported: false,
      version: null,
      isSoftwareRenderer: false,
      renderer: null,
      vendor: null,
      failureCode,
      reason,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : null;
    const reason = formatWebGLFailureReason("probe_exception", detail);
    warn("[GDArena 3D] WebGL probe error:", {
      failureCode: "probe_exception",
      reason,
      error: err,
    });
    return {
      supported: false,
      version: null,
      isSoftwareRenderer: false,
      renderer: null,
      vendor: null,
      failureCode: "probe_exception",
      reason,
    };
  }
}

export function detectWebGLCapability(): WebGLCapabilityResult {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      supported: false,
      version: null,
      isSoftwareRenderer: false,
      renderer: null,
      vendor: null,
      failureCode: "ssr",
      reason: formatWebGLFailureReason("ssr"),
    };
  }

  return probeWebGLCapability({
    createCanvas: () => {
      const canvas = document.createElement("canvas");
      return {
        getContext: (id, options) =>
          canvas.getContext(id, options) as ProbeGLContext | null,
      };
    },
    hasWebGLGlobals: () =>
      typeof WebGLRenderingContext !== "undefined" ||
      typeof WebGL2RenderingContext !== "undefined",
  });
}

export function isWebGLAvailable(): boolean {
  return detectWebGLCapability().supported;
}
