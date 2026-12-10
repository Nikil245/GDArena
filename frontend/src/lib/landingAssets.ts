import manifest from "../components/landing/landing-manifest.json";

interface ManifestEntry {
  v: string;
  width?: number;
  height?: number;
}

const FILES = (manifest as { files: Record<string, ManifestEntry> }).files;

/** Public URL with a content-hash version, e.g. `/landing/screens/03-x.webp?v=ab12cd34ef`. */
export function landingSrc(path: string): string {
  const entry = FILES[path];
  if (!entry) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(`[landing] "${path}" is missing from landing-manifest.json (run npm run sync:landing)`);
    }
    return path;
  }
  return `${path}?v=${entry.v}`;
}

/** Versioned src plus the real pixel size of the image (falls back to the given size). */
export function landingImage(
  path: string,
  fallback: { width: number; height: number } = { width: 1920, height: 1080 }
): { src: string; width: number; height: number } {
  const entry = FILES[path];
  return {
    src: landingSrc(path),
    width: entry?.width ?? fallback.width,
    height: entry?.height ?? fallback.height,
  };
}

export function landingManifestPaths(): string[] {
  return Object.keys(FILES);
}
