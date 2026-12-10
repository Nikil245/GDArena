#!/usr/bin/env node
/**
 * Syncs ../landing-assets/** (source of truth for editors) into public/landing/**
 * (what Next.js serves) and writes src/components/landing/landing-manifest.json,
 * which maps every served file to a content-hash version + image dimensions.
 *
 *   screens/*, mobile/*  .png/.jpg/.jpeg/.webp -> converted to .webp (sharp)
 *   brand/*.svg, video/*, audio/*              -> copied as-is
 *
 * Usage:  node scripts/sync-landing.mjs [--watch] [--quiet]
 * Runs automatically via `predev` and `prebuild`. Never deletes files in public/landing
 * (some derived files such as hero-loop.mp4 only exist there).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(here, "..");
const sourceDir = path.resolve(frontendDir, "../landing-assets");
const destDir = path.join(frontendDir, "public/landing");
const manifestPath = path.join(
  frontendDir,
  "src/components/landing/landing-manifest.json"
);
const stateDir = path.join(frontendDir, "node_modules/.cache");
const statePath = path.join(stateDir, "landing-sync-state.json");

const args = new Set(process.argv.slice(2));
const quiet = args.has("--quiet");
const log = (...m) => {
  if (!quiet) console.log("[sync:landing]", ...m);
};

const RASTER_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const RASTER_DIRS = new Set(["screens", "mobile"]);
const COPY_EXT = new Set([".svg", ".mp4", ".webm", ".mp3", ".ogg", ".wav"]);
const WEBP_QUALITY = 88;

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return {};
  }
}

function saveState(state) {
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify(state));
  } catch {
    // cache only; ignore
  }
}

async function loadSharp() {
  try {
    const mod = await import("sharp");
    const sharp = mod.default ?? mod;
    sharp.cache(false);
    sharp.concurrency(1);
    return sharp;
  } catch {
    return null;
  }
}

async function syncOnce() {
  const updated = [];
  const warnings = [];
  const state = loadState();
  const nextState = {};
  const sharp = await loadSharp();

  if (!fs.existsSync(sourceDir)) {
    log(`source folder not found (${sourceDir}); using existing public/landing files.`);
  } else {
    const seenTargets = new Map();
    for (const file of walk(sourceDir)) {
      const rel = path.relative(sourceDir, file).split(path.sep).join("/");
      const [topDir] = rel.split("/");
      const ext = path.extname(file).toLowerCase();
      const isRaster = RASTER_DIRS.has(topDir) && RASTER_EXT.has(ext);
      const isCopy =
        !isRaster &&
        (COPY_EXT.has(ext) || (topDir === "video" && RASTER_EXT.has(ext)));
      if (!isRaster && !isCopy) continue;

      // Case matters on Linux/Render: normalise extension to lowercase.
      const baseRel = rel.slice(0, rel.length - path.extname(rel).length);
      const targetRel = isRaster ? `${baseRel}.webp` : `${baseRel}${ext}`;
      if (seenTargets.has(targetRel.toLowerCase())) {
        warnings.push(
          `${rel} and ${seenTargets.get(targetRel.toLowerCase())} map to the same output (${targetRel}); last one wins`
        );
      }
      seenTargets.set(targetRel.toLowerCase(), rel);

      const dest = path.join(destDir, targetRel);
      const srcBuf = fs.readFileSync(file);
      const srcHash = sha256(srcBuf);
      const stateKey = `${rel}:${isRaster ? `webp${WEBP_QUALITY}` : "copy"}`;
      nextState[stateKey] = srcHash;

      const destExists = fs.existsSync(dest);
      if (isCopy) {
        if (destExists && sha256(fs.readFileSync(dest)) === srcHash) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, srcBuf);
        updated.push(`${rel} -> public/landing/${targetRel}`);
        continue;
      }

      if (ext === ".webp") {
        if (destExists && sha256(fs.readFileSync(dest)) === srcHash) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, srcBuf);
        updated.push(`${rel} -> public/landing/${targetRel}`);
        continue;
      }

      if (destExists && state[stateKey] === srcHash) continue;
      if (!sharp) {
        warnings.push(
          `sharp is not installed; cannot convert ${rel}. Run "npm install" (served image may be stale).`
        );
        continue;
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const out = await sharp(srcBuf)
        .webp({ quality: WEBP_QUALITY, effort: 4 })
        .toBuffer();
      if (!destExists || sha256(fs.readFileSync(dest)) !== sha256(out)) {
        fs.writeFileSync(dest, out);
        updated.push(`${rel} -> public/landing/${targetRel}`);
      }
    }
    saveState({ ...state, ...nextState });
  }

  // Manifest is built from what is actually served, so derived-only files are included.
  const files = {};
  for (const file of walk(destDir)) {
    const rel = path.relative(destDir, file).split(path.sep).join("/");
    const buf = fs.readFileSync(file);
    const entry = { v: sha256(buf).slice(0, 10) };
    if (RASTER_EXT.has(path.extname(file).toLowerCase()) && sharp) {
      try {
        const meta = await sharp(buf).metadata();
        if (meta.width && meta.height) {
          entry.width = meta.width;
          entry.height = meta.height;
        }
      } catch {
        // dimensions optional
      }
    }
    files[`/landing/${rel}`] = entry;
  }

  // Keep previously recorded dimensions if sharp is unavailable.
  if (!sharp && fs.existsSync(manifestPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(manifestPath, "utf8")).files ?? {};
      for (const [key, value] of Object.entries(files)) {
        if (prev[key]?.width && !value.width) {
          value.width = prev[key].width;
          value.height = prev[key].height;
        }
      }
    } catch {
      // ignore
    }
  }

  const manifestJson = `${JSON.stringify({ files }, null, 2)}\n`;
  const previousManifest = fs.existsSync(manifestPath)
    ? fs.readFileSync(manifestPath, "utf8")
    : "";
  if (manifestJson !== previousManifest) {
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, manifestJson);
    updated.push("landing-manifest.json");
  }

  for (const w of warnings) console.warn("[sync:landing] WARN", w);
  if (updated.length === 0) {
    log("everything up to date.");
  } else {
    log(`updated ${updated.length} file(s):`);
    for (const item of updated) log(`  - ${item}`);
  }
}

await syncOnce();

if (args.has("--watch") && fs.existsSync(sourceDir)) {
  log(`watching ${sourceDir} for changes (Ctrl+C to stop)...`);
  let timer = null;
  let running = false;
  const trigger = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (running) return trigger();
      running = true;
      try {
        await syncOnce();
      } finally {
        running = false;
      }
    }, 300);
  };
  fs.watch(sourceDir, { recursive: true }, trigger);
}

