/**
 * Centralized real-world seating, chair, table, and per-model avatar rig
 * configuration (all linear units in metres, Y = 0 is floor, angles in degrees).
 *
 * Tuned against skinned-vertex measurements of all 8 VALID GLB models in
 * `public/models/` and editable live via `?debug=seat` in development mode.
 */

export interface ModelSeatingOffset {
  /** Normalized standing height in metres (1.65–1.80 m with natural variation). */
  targetHeightM: number;
  /** Per-character chair seat top height in metres (0.44–0.48 m so soles sit flat at Y=0). */
  seatHeight: number;
  /** Fine pelvis forward (+Z) / backward (-Z) offset in metres. */
  pelvisForwardOffset: number;
  /** Fine pelvis vertical (+Y) / downward (-Y) offset in metres. */
  pelvisHeightOffset: number;
  /** Fine thigh pitch adjustment in degrees (0 = horizontal). */
  thighAngle: number;
  /** Fine shin angle adjustment in degrees (0 = vertical). */
  shinAngle: number;
  /** Fine torso lean adjustment in degrees. */
  spineLean: number;
}

export interface SeatingConfig {
  /** Default chair seat top height from floor (m). Target: 0.46 m. */
  seatHeight: number;
  /** Chair seat depth front-to-back (m). Target: 0.42 m. */
  seatDepth: number;
  /** Chair seat width left-to-right (m). Target: 0.44 m. */
  seatWidth: number;
  /** Chair seat cushion slab thickness (m). */
  seatThickness: number;
  /** Chair backrest top height from floor (m). Target: ~0.90 m. */
  chairBackTopY: number;
  /** Chair backrest backward recline angle (degrees). Target: ~8°. */
  chairBackReclineDeg: number;
  /** Backrest centerline Z at seat level relative to seat anchor center (m). */
  chairBackAnchorZ: number;
  /** Backrest pad thickness (m). */
  chairBackThickness: number;
  /** Distance from chair front edge to table rim (m). Target: ~0.15 m. */
  chairFrontToTableGap: number;
  /** Table top surface height from floor (m). Target: 0.74–0.76 m. */
  tableHeight: number;
  /** Table top slab thickness (m). Target: ~0.04 m. */
  tableThickness: number;
  /** Optional debug override for table radius (m); null uses seat-count formula. */
  tableRadiusOverride: number | null;
  /** Global pelvis forward/backward debug tweak (m). */
  pelvisForwardOffset: number;
  /** Global pelvis height debug tweak (m). */
  pelvisHeightOffset: number;
  /** Global thigh pitch tweak in degrees (0° = horizontal, + raises knees). */
  thighAngle: number;
  /** Global shin pitch tweak in degrees (0° = vertical, + swings feet forward). */
  shinAngle: number;
  /** Slight outward thigh splay in degrees (~6°). */
  thighSplayDeg: number;
  /** Upright torso lean toward table in degrees (5–8°). */
  spineLean: number;
  /** Global uniform character scale multiplier (1.0 = normalized heights). */
  characterScale: number;
  /** Per-model calibration offsets keyed by AvatarModelSpec.id. */
  seatOffsets: Record<string, ModelSeatingOffset>;
}

/**
 * Per-model offsets calibrated against all 8 VALID rigged models so every
 * character has:
 * - Standing height in 1.66–1.79 m (±4% around 1.72 m)
 * - Chair seat height in 0.44–0.47 m matching leg length
 * - Horizontal thighs, vertical shins, flat soles at Y = 0
 * - Upper back resting ~1–2 cm from the 8°-reclined backrest
 * - Forearms and lightly curled hands resting cleanly on top of the 0.75 m table
 */
export const DEFAULT_MODEL_SEAT_OFFSETS: Record<string, ModelSeatingOffset> = {
  "asian-f": {
    targetHeightM: 1.67,
    seatHeight: 0.445,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
  "asian-m": {
    targetHeightM: 1.76,
    seatHeight: 0.46,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
  "black-f": {
    targetHeightM: 1.7,
    seatHeight: 0.45,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
  "black-m": {
    targetHeightM: 1.77,
    seatHeight: 0.46,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
  "hispanic-f": {
    targetHeightM: 1.66,
    seatHeight: 0.44,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
  "mena-m": {
    targetHeightM: 1.78,
    seatHeight: 0.46,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
  "white-f": {
    targetHeightM: 1.69,
    seatHeight: 0.45,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
  "white-m": {
    targetHeightM: 1.79,
    seatHeight: 0.465,
    pelvisForwardOffset: 0,
    pelvisHeightOffset: 0,
    thighAngle: 0,
    shinAngle: 0,
    spineLean: 0,
  },
};

export const DEFAULT_SEATING_CONFIG: SeatingConfig = {
  seatHeight: 0.46,
  seatDepth: 0.42,
  seatWidth: 0.44,
  seatThickness: 0.045,
  chairBackTopY: 0.9,
  chairBackReclineDeg: 8,
  chairBackAnchorZ: -0.195,
  chairBackThickness: 0.038,
  chairFrontToTableGap: 0.15,
  tableHeight: 0.75,
  tableThickness: 0.04,
  tableRadiusOverride: null,
  pelvisForwardOffset: 0,
  pelvisHeightOffset: 0,
  thighAngle: 0,
  shinAngle: 0,
  thighSplayDeg: 6,
  spineLean: 5,
  characterScale: 1.0,
  seatOffsets: DEFAULT_MODEL_SEAT_OFFSETS,
};

export interface ResolvedModelSeating {
  targetHeightM: number;
  seatHeight: number;
  pelvisForwardOffset: number;
  pelvisHeightOffset: number;
  thighAngleDeg: number;
  shinAngleDeg: number;
  thighSplayDeg: number;
  spineLeanDeg: number;
  characterScale: number;
  tableHeight: number;
  tableThickness: number;
  tableEdgeLocalZ: number;
}

/**
 * Resolves effective seating parameters for a specific model ID by combining
 * the base SeatingConfig (including any live `?debug=seat` tweaks) with the
 * model's per-rig calibration offset.
 */
export function resolveSeatingForModel(
  config: SeatingConfig,
  modelId: string | null | undefined,
  seatRadiusOffset?: number
): ResolvedModelSeating {
  const perModel = modelId ? config.seatOffsets[modelId] : undefined;
  const globalSeatDelta = config.seatHeight - DEFAULT_SEATING_CONFIG.seatHeight;
  const rawSeatHeight =
    (perModel ? perModel.seatHeight : config.seatHeight) + globalSeatDelta;
  const seatHeight = Math.max(0.4, Math.min(0.52, rawSeatHeight));
  const tableEdgeLocalZ =
    seatRadiusOffset ?? config.seatDepth * 0.5 + config.chairFrontToTableGap;

  return {
    targetHeightM: perModel?.targetHeightM ?? 1.72,
    seatHeight,
    pelvisForwardOffset:
      config.pelvisForwardOffset + (perModel?.pelvisForwardOffset ?? 0),
    pelvisHeightOffset:
      config.pelvisHeightOffset + (perModel?.pelvisHeightOffset ?? 0),
    thighAngleDeg: config.thighAngle + (perModel?.thighAngle ?? 0),
    shinAngleDeg: config.shinAngle + (perModel?.shinAngle ?? 0),
    thighSplayDeg: config.thighSplayDeg,
    spineLeanDeg: config.spineLean + (perModel?.spineLean ?? 0),
    characterScale: config.characterScale,
    tableHeight: config.tableHeight,
    tableThickness: config.tableThickness,
    tableEdgeLocalZ,
  };
}

/**
 * Returns the Z coordinate (in seat-local space) of the front face of the
 * reclined chair backrest at world height `y`.
 */
export function getBackrestFrontZAtY(
  config: SeatingConfig,
  y: number,
  seatHeight: number
): number {
  const reclineRad = (config.chairBackReclineDeg * Math.PI) / 180;
  const heightAboveSeat = Math.max(0, y - seatHeight);
  return (
    config.chairBackAnchorZ +
    config.chairBackThickness * 0.5 -
    heightAboveSeat * Math.sin(reclineRad)
  );
}

export interface SeatedCollisionMetrics {
  modelId: string;
  hipsY: number;
  hipsZ: number;
  seatHeight: number;
  seatThickness: number;
  seatDepth: number;
  kneeTopY: number;
  kneeMaxZ: number;
  tableHeight: number;
  tableThickness: number;
  tableEdgeLocalZ: number;
  tablePedestalClearanceZ: number;
  handOverTableMinY: number | null;
  soleMinY: number;
}

/**
 * Dev-mode geometric collision & contact sanity checker.
 * Returns human-readable warnings when any anatomical constraint is violated.
 */
export function checkSeatedCollisions(m: SeatedCollisionMetrics): string[] {
  const warnings: string[] = [];
  const seatBottomY = m.seatHeight - m.seatThickness;
  const tableUndersideY = m.tableHeight - m.tableThickness;

  // 1. Pelvis inside seat volume or hanging off front edge
  if (m.hipsY < m.seatHeight + 0.04) {
    warnings.push(
      `pelvis too low / inside seat volume (hipsY=${m.hipsY.toFixed(3)}m, seatTop=${m.seatHeight.toFixed(3)}m, seatBottom=${seatBottomY.toFixed(3)}m)`
    );
  }
  if (m.hipsZ > m.seatDepth * 0.35 || m.hipsZ < -m.seatDepth * 0.55) {
    warnings.push(
      `pelvis misaligned on seat depth (hipsZ=${m.hipsZ.toFixed(3)}m, seat=[-${(m.seatDepth * 0.5).toFixed(2)}, +${(m.seatDepth * 0.5).toFixed(2)}])`
    );
  }

  // 2. Knees colliding with tabletop underside or central pedestal
  if (m.kneeMaxZ >= m.tableEdgeLocalZ - 0.02 && m.kneeTopY > tableUndersideY - 0.005) {
    warnings.push(
      `knees colliding with table underside (kneeTopY=${m.kneeTopY.toFixed(3)}m > underside=${tableUndersideY.toFixed(3)}m)`
    );
  }
  if (m.kneeMaxZ > m.tablePedestalClearanceZ) {
    warnings.push(
      `knees colliding with table pedestal (kneeMaxZ=${m.kneeMaxZ.toFixed(3)}m > clearance=${m.tablePedestalClearanceZ.toFixed(3)}m)`
    );
  }

  // 3. Hands below the tabletop
  if (m.handOverTableMinY !== null && m.handOverTableMinY < m.tableHeight - 0.008) {
    warnings.push(
      `hands below tabletop (handMinY=${m.handOverTableMinY.toFixed(3)}m < tableTop=${m.tableHeight.toFixed(3)}m)`
    );
  }

  // 4. Feet sinking below the floor or floating noticeably off the floor
  if (m.soleMinY < -0.015) {
    warnings.push(`feet below floor (soleMinY=${m.soleMinY.toFixed(3)}m)`);
  } else if (m.soleMinY > 0.025) {
    warnings.push(`feet hovering above floor (soleMinY=${m.soleMinY.toFixed(3)}m)`);
  }

  return warnings;
}

