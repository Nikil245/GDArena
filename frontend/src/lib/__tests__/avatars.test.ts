import assert from "assert/strict";
import fs from "fs";
import path from "path";
import {
  AVATAR_MODELS,
  PERSONA_AVATAR_PRESETS,
  selectAvatarModel,
  selectAvatarProfile,
} from "../../config/avatars";

interface TestCase {
  name: string;
  fn: () => void;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => void) {
  tests.push({ name, fn });
}

it("exposes 8 valid GLB URL constants backed by local files under public/models", () => {
  assert.equal(AVATAR_MODELS.length, 8);
  const publicDir = path.resolve(process.cwd(), "public");
  const urls = new Set<string>();
  for (const model of AVATAR_MODELS) {
    assert.ok(model.url.startsWith("/models/avatar-") && model.url.endsWith(".glb"));
    assert.ok(!urls.has(model.url), `duplicate model url ${model.url}`);
    urls.add(model.url);
    const fullPath = path.join(publicDir, model.url);
    assert.ok(fs.existsSync(fullPath), `missing GLB file ${fullPath}`);
  }
});

it("aligns gender and gives distinct looks for all 10 built-in AI personas", () => {
  const females = ["Meera", "Ananya", "Kavya", "Ishita", "Nisha"];
  const males = ["Arjun", "Vikram", "Rohan", "Sameer", "Dev"];

  const visualSignatures = new Set<string>();

  for (const name of females) {
    const profile = selectAvatarProfile({ id: 10, name });
    assert.equal(
      profile.model.gender,
      "F",
      `expected female model for ${name}, got ${profile.model.id}`
    );
    const sig = `${profile.model.id}:${profile.outfitTint.join(",")}`;
    assert.ok(!visualSignatures.has(sig), `duplicate look for ${name}: ${sig}`);
    visualSignatures.add(sig);
  }

  for (const name of males) {
    const profile = selectAvatarProfile({ id: 20, name });
    assert.equal(
      profile.model.gender,
      "M",
      `expected male model for ${name}, got ${profile.model.id}`
    );
    const sig = `${profile.model.id}:${profile.outfitTint.join(",")}`;
    assert.ok(!visualSignatures.has(sig), `duplicate look for ${name}: ${sig}`);
    visualSignatures.add(sig);
  }

  assert.equal(Object.keys(PERSONA_AVATAR_PRESETS).length, 10);
});

it("keeps model and look assignment fixed per participant regardless of participant id or seat changes", () => {
  // Built-in personas keep the exact same model and outfit even if participant id changes
  const meeraA = selectAvatarProfile({ id: 2, name: "Meera" });
  const meeraB = selectAvatarProfile({ id: 99, name: "Meera" });
  assert.equal(meeraA.model.url, meeraB.model.url);
  assert.deepEqual(meeraA.outfitTint, meeraB.outfitTint);

  // Custom human participant keeps exact same model across re-renders (no seatIndex dependency)
  const human1 = selectAvatarModel({ id: 1, name: "Nikhil S Suvarna" });
  const human2 = selectAvatarModel({ id: 1, name: "Nikhil S Suvarna" });
  assert.equal(human1.gender, "M");
  assert.equal(human1.url, human2.url);
});

it("validates GLB header, required humanoid bones, extensions and facial morph targets for all 8 models", () => {
  const publicDir = path.resolve(process.cwd(), "public");
  const requiredBones = [
    "Hips",
    "Spine",
    "Spine1",
    "Spine2",
    "Neck",
    "Head",
    "LeftUpLeg",
    "LeftLeg",
    "LeftFoot",
    "RightUpLeg",
    "RightLeg",
    "RightFoot",
    "LeftArm",
    "LeftForeArm",
    "LeftHand",
    "RightArm",
    "RightForeArm",
    "RightHand",
  ];
  for (const model of AVATAR_MODELS) {
    const buf = fs.readFileSync(path.join(publicDir, model.url));
    assert.equal(buf.toString("ascii", 0, 4), "glTF", `${model.id} magic`);
    assert.equal(buf.readUInt32LE(4), 2, `${model.id} glTF v2`);
    assert.equal(buf.readUInt32LE(8), buf.length, `${model.id} truncated GLB`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen)) as {
      nodes: Array<{ name?: string }>;
      skins?: Array<{ joints: number[] }>;
      meshes?: Array<{ name?: string; extras?: { targetNames?: string[] } }>;
      extensionsRequired?: string[];
    };
    const jointNames = new Set<string>();
    for (const skin of gltf.skins ?? []) {
      for (const j of skin.joints) {
        const name = gltf.nodes[j]?.name;
        if (name) jointNames.add(name);
      }
    }
    for (const bone of requiredBones) {
      assert.ok(jointNames.has(bone), `${model.id} missing bone ${bone}`);
    }
    const body = gltf.meshes?.find((m) => m.name === "H_DDS_HighRes");
    assert.ok(
      (body?.extras?.targetNames?.length ?? 0) >= 60,
      `${model.id} missing facial morph targets`
    );
    assert.ok(
      !(gltf.extensionsRequired ?? []).includes("KHR_draco_mesh_compression"),
      `${model.id} requires Draco decoder`
    );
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

console.log(`\navatars tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exitCode = 1;
}

