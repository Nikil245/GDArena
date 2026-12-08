import * as THREE from "three";

export interface SceneGeometries {
  chairSeat: THREE.BoxGeometry;
  chairApron: THREE.BoxGeometry;
  chairBack: THREE.BoxGeometry;
  modChairBack: THREE.BoxGeometry;
  chairLeg: THREE.CylinderGeometry;
  chairStile: THREE.BoxGeometry;
  chairSpine: THREE.BoxGeometry;
  floorRing: THREE.RingGeometry;
  torso: THREE.CylinderGeometry;
  shoulders: THREE.CapsuleGeometry;
  collar: THREE.CylinderGeometry;
  neck: THREE.CylinderGeometry;
  head: THREE.SphereGeometry;
  ear: THREE.SphereGeometry;
  eye: THREE.SphereGeometry;
  eyebrow: THREE.BoxGeometry;
  nose: THREE.SphereGeometry;
  mouth: THREE.SphereGeometry;
  pelvis: THREE.BoxGeometry;
  thigh: THREE.CapsuleGeometry;
  shin: THREE.CapsuleGeometry;
  shoe: THREE.BoxGeometry;
  upperArm: THREE.CapsuleGeometry;
  forearm: THREE.CapsuleGeometry;
  hand: THREE.SphereGeometry;
  hairCap: THREE.SphereGeometry;
  hairPartedTuft: THREE.BoxGeometry;
  hairBobSide: THREE.BoxGeometry;
  hairBobBack: THREE.BoxGeometry;
  hairBun: THREE.SphereGeometry;
  hairCurl: THREE.SphereGeometry;
  modDeskTop: THREE.BoxGeometry;
  modDeskLeg: THREE.BoxGeometry;
  modNotepad: THREE.BoxGeometry;
}

export type SceneSurfaceMaterial =
  | THREE.MeshStandardMaterial
  | THREE.MeshLambertMaterial;

export interface StaticSceneMaterials {
  floor: SceneSurfaceMaterial;
  rug: SceneSurfaceMaterial;
  warmWoodFloor: SceneSurfaceMaterial;
  warmRug: SceneSurfaceMaterial;
  warmTableTop: SceneSurfaceMaterial;
  wallWood: SceneSurfaceMaterial;
  wallTrim: SceneSurfaceMaterial;
  ceiling: SceneSurfaceMaterial;
  windowFrame: SceneSurfaceMaterial;
  windowPane: SceneSurfaceMaterial;
  cabinetWood: SceneSurfaceMaterial;
  lampBrass: SceneSurfaceMaterial;
  lampShade: SceneSurfaceMaterial;
  bookAccentA: SceneSurfaceMaterial;
  bookAccentB: SceneSurfaceMaterial;
  tableTop: SceneSurfaceMaterial;
  tableFrame: SceneSurfaceMaterial;
  chairFrame: SceneSurfaceMaterial;
  chairWood: SceneSurfaceMaterial;
  chairCushion: SceneSurfaceMaterial;
  modChairCushion: SceneSurfaceMaterial;
  modDeskTop: SceneSurfaceMaterial;
  notepadPaper: SceneSurfaceMaterial;
  collar: SceneSurfaceMaterial;
  eye: SceneSurfaceMaterial;
  mouth: SceneSurfaceMaterial;
  shoe: SceneSurfaceMaterial;
  speakingRing: THREE.MeshBasicMaterial;
  thinkingRing: THREE.MeshBasicMaterial;
}

export interface SceneAssets {
  geometries: SceneGeometries;
  materials: StaticSceneMaterials;
  getMat: (color: string, roughness?: number) => SceneSurfaceMaterial;
  dispose: () => void;
}

export function createSceneAssets(simplified = false): SceneAssets {
  const geometries: SceneGeometries = {
    // Real-world conference chair proportions (width 0.44m, depth 0.42m, cushion 0.045m)
    chairSeat: new THREE.BoxGeometry(0.44, 0.045, 0.42),
    chairApron: new THREE.BoxGeometry(0.4, 0.032, 0.38),
    // Refined upholstered lumbar/upper backrest (top reaches ~0.90m, no oversized dark slab)
    chairBack: new THREE.BoxGeometry(0.41, 0.31, 0.038),
    modChairBack: new THREE.BoxGeometry(0.43, 0.35, 0.04),
    // Unit-height tapered wooden leg scaled dynamically to exact seatHeight
    chairLeg: new THREE.CylinderGeometry(0.019, 0.013, 1.0, 10),
    // Slim vertical wooden backrest uprights (left & right stiles)
    chairStile: new THREE.BoxGeometry(0.026, 0.38, 0.024),
    chairSpine: new THREE.BoxGeometry(0.042, 0.28, 0.024),
    floorRing: new THREE.RingGeometry(0.42, 0.52, 32),

    torso: new THREE.CylinderGeometry(0.16, 0.145, 0.42, 12),
    shoulders: new THREE.CapsuleGeometry(0.065, 0.28, 4, 8),
    collar: new THREE.CylinderGeometry(0.088, 0.098, 0.05, 10),
    neck: new THREE.CylinderGeometry(0.045, 0.052, 0.09, 10),
    head: new THREE.SphereGeometry(0.135, 16, 14),
    ear: new THREE.SphereGeometry(0.026, 8, 8),
    eye: new THREE.SphereGeometry(0.015, 8, 8),
    eyebrow: new THREE.BoxGeometry(0.036, 0.009, 0.012),
    nose: new THREE.SphereGeometry(0.018, 8, 8),
    mouth: new THREE.SphereGeometry(0.022, 10, 8),

    pelvis: new THREE.BoxGeometry(0.27, 0.09, 0.19),
    thigh: new THREE.CapsuleGeometry(0.056, 0.24, 4, 8),
    shin: new THREE.CapsuleGeometry(0.045, 0.26, 4, 8),
    shoe: new THREE.BoxGeometry(0.085, 0.048, 0.145),

    upperArm: new THREE.CapsuleGeometry(0.043, 0.18, 4, 8),
    forearm: new THREE.CapsuleGeometry(0.036, 0.17, 4, 8),
    hand: new THREE.SphereGeometry(0.036, 8, 8),

    hairCap: new THREE.SphereGeometry(
      0.142,
      14,
      10,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.58
    ),
    hairPartedTuft: new THREE.BoxGeometry(0.17, 0.05, 0.18),
    hairBobSide: new THREE.BoxGeometry(0.045, 0.18, 0.18),
    hairBobBack: new THREE.BoxGeometry(0.25, 0.2, 0.07),
    hairBun: new THREE.SphereGeometry(0.056, 10, 10),
    hairCurl: new THREE.SphereGeometry(0.052, 8, 8),

    modDeskTop: new THREE.BoxGeometry(0.84, 0.04, 0.44),
    modDeskLeg: new THREE.BoxGeometry(0.04, 0.7, 0.04),
    modNotepad: new THREE.BoxGeometry(0.22, 0.012, 0.28),
  };

  const makeMat = (params: {
    color: string;
    roughness: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
  }): SceneSurfaceMaterial => {
    const emissiveProps =
      params.emissive !== undefined
        ? {
            emissive: params.emissive,
            ...(params.emissiveIntensity !== undefined
              ? { emissiveIntensity: params.emissiveIntensity }
              : {}),
          }
        : {};
    if (simplified) {
      return new THREE.MeshLambertMaterial({
        color: params.color,
        ...emissiveProps,
      });
    }
    return new THREE.MeshStandardMaterial({
      color: params.color,
      roughness: params.roughness,
      metalness: params.metalness ?? 0,
      ...emissiveProps,
    });
  };

  const materials: StaticSceneMaterials = {
    floor: makeMat({
      color: "#E6EBF1",
      roughness: 0.94,
      metalness: 0.0,
    }),
    rug: makeMat({
      color: "#DDE4EC",
      roughness: 0.96,
      metalness: 0.0,
    }),
    warmWoodFloor: makeMat({
      color: "#8D633E",
      roughness: 0.86,
      metalness: 0.04,
    }),
    warmRug: makeMat({
      color: "#765031",
      roughness: 0.95,
      metalness: 0.0,
    }),
    warmTableTop: makeMat({
      color: "#D8C4A8",
      roughness: 0.72,
      metalness: 0.04,
    }),
    wallWood: makeMat({
      color: "#5C4736",
      roughness: 0.9,
      metalness: 0.02,
    }),
    wallTrim: makeMat({
      color: "#433326",
      roughness: 0.86,
      metalness: 0.04,
    }),
    ceiling: makeMat({
      color: "#463B31",
      roughness: 0.96,
      metalness: 0.0,
    }),
    windowFrame: makeMat({
      color: "#222831",
      roughness: 0.65,
      metalness: 0.18,
    }),
    windowPane: makeMat({
      color: "#C4DCF2",
      emissive: "#A7CBEB",
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.05,
    }),
    cabinetWood: makeMat({
      color: "#4B3829",
      roughness: 0.82,
      metalness: 0.05,
    }),
    lampBrass: makeMat({
      color: "#8C6F47",
      roughness: 0.45,
      metalness: 0.5,
    }),
    lampShade: makeMat({
      color: "#FFF2D6",
      emissive: "#FFDCA0",
      emissiveIntensity: 0.85,
      roughness: 0.6,
      metalness: 0.0,
    }),
    bookAccentA: makeMat({
      color: "#1E3A8A",
      roughness: 0.85,
      metalness: 0.02,
    }),
    bookAccentB: makeMat({
      color: "#7C2D12",
      roughness: 0.85,
      metalness: 0.02,
    }),
    tableTop: makeMat({
      color: "#C9B59C",
      roughness: 0.78,
      metalness: 0.04,
    }),
    tableFrame: makeMat({
      color: "#64748B",
      roughness: 0.72,
      metalness: 0.12,
    }),
    chairFrame: makeMat({
      color: "#475569",
      roughness: 0.72,
      metalness: 0.15,
    }),
    // Warm walnut wood frame/legs that contrast cleanly with floor & fabric upholstery
    chairWood: makeMat({
      color: "#4A3423",
      roughness: 0.76,
      metalness: 0.04,
    }),
    // Soft slate-blue upholstered fabric clearly visible against warm wood floor & room
    chairCushion: makeMat({
      color: "#5A7188",
      roughness: 0.9,
      metalness: 0.0,
    }),
    modChairCushion: makeMat({
      color: "#3F536B",
      roughness: 0.88,
      metalness: 0.0,
    }),
    modDeskTop: makeMat({
      color: "#B8A287",
      roughness: 0.8,
      metalness: 0.04,
    }),
    notepadPaper: makeMat({
      color: "#F8FAFC",
      roughness: 0.95,
      metalness: 0.0,
    }),
    collar: makeMat({
      color: "#F8FAFC",
      roughness: 0.88,
      metalness: 0.0,
    }),
    eye: makeMat({
      color: "#1E293B",
      roughness: 0.5,
      metalness: 0.0,
    }),
    mouth: makeMat({
      color: "#5C2B2B",
      roughness: 0.85,
      metalness: 0.0,
    }),
    shoe: makeMat({
      color: "#1E293B",
      roughness: 0.82,
      metalness: 0.05,
    }),
    speakingRing: new THREE.MeshBasicMaterial({
      color: "#1E40AF",
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
    thinkingRing: new THREE.MeshBasicMaterial({
      color: "#64748B",
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  };

  const pooledMaterials = new Map<string, SceneSurfaceMaterial>();

  const getMat = (
    color: string,
    roughness = 0.84
  ): SceneSurfaceMaterial => {
    const key = `${simplified ? "lambert" : "std"}:${color}:${roughness.toFixed(2)}`;
    const existing = pooledMaterials.get(key);
    if (existing) return existing;
    const mat = makeMat({
      color,
      roughness,
      metalness: 0.02,
    });
    pooledMaterials.set(key, mat);
    return mat;
  };

  const dispose = () => {
    Object.values(geometries).forEach((geo: THREE.BufferGeometry) => {
      geo.dispose();
    });
    Object.values(materials).forEach((mat: THREE.Material) => {
      mat.dispose();
    });
    pooledMaterials.forEach((mat) => {
      mat.dispose();
    });
    pooledMaterials.clear();
  };

  return {
    geometries,
    materials,
    getMat,
    dispose,
  };
}

