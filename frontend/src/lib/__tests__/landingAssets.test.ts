import assert from "assert/strict";
import fs from "fs";
import path from "path";
import { createHash } from "crypto";
import {
  landingImage,
  landingManifestPaths,
  landingSrc,
} from "../landingAssets";

interface TestCase {
  name: string;
  fn: () => void;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => void) {
  tests.push({ name, fn });
}

const publicDir = path.resolve(__dirname, "../../../public");

it("every manifest entry exists in public/landing and its version matches the file content hash", () => {
  const paths = landingManifestPaths();
  assert.ok(paths.length > 0, "manifest must not be empty");
  for (const p of paths) {
    const file = path.join(publicDir, p);
    assert.ok(fs.existsSync(file), `missing served file for ${p}`);
    const hash = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    const src = landingSrc(p);
    assert.equal(src, `${p}?v=${hash.slice(0, 10)}`, `stale manifest hash for ${p}`);
  }
});

it("landingImage returns versioned src with real dimensions for screenshots", () => {
  const img = landingImage("/landing/screens/01-room-3d.webp");
  assert.match(img.src, /^\/landing\/screens\/01-room-3d\.webp\?v=[0-9a-f]{10}$/);
  assert.ok(img.width > 300 && img.height > 300);
});

it("every landing path referenced by the landing components exists in the manifest", () => {
  const dir = path.resolve(__dirname, "../../components/landing");
  const known = new Set(landingManifestPaths());
  for (const name of fs.readdirSync(dir)) {
    if (!/\.(tsx?|css)$/.test(name)) continue;
    const text = fs.readFileSync(path.join(dir, name), "utf8");
    for (const m of text.matchAll(/["'`](\/landing\/[A-Za-z0-9_./-]+)["'`]/g)) {
      assert.ok(known.has(m[1]), `${name} references ${m[1]} which is not in landing-manifest.json`);
    }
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

console.log(`\nlandingAssets tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exitCode = 1;
}

