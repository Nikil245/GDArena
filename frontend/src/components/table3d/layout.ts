import {
  DEFAULT_SEATING_CONFIG,
  type SeatingConfig,
} from "../../config/seating";

export type Vec3 = [number, number, number];

export interface SeatTransform {
  index: number;
  angle: number;
  /** Floor point directly beneath the seat centre (Y = 0). */
  position: Vec3;
  /** Exact centre of the seat top surface [x, seatHeight, z]. */
  seatPosition: Vec3;
  /** Yaw in radians facing the table centre (identical to rotationY). */
  seatFacing: number;
  rotationY: number;
}

export interface ModeratorTransform {
  angle: number;
  position: Vec3;
  seatPosition: Vec3;
  seatFacing: number;
  rotationY: number;
  deskPosition: Vec3;
  deskRotationY: number;
}

export interface CameraConfig {
  position: Vec3;
  target: Vec3;
  minDistance: number;
  maxDistance: number;
}

export interface TableLayout {
  tableRadius: number;
  seatRadius: number;
  /** Distance from seat anchor centre to the table rim (seatDepth/2 + chairFrontToTableGap). */
  seatRadiusOffset: number;
  playerSeats: SeatTransform[];
  moderatorSeat: ModeratorTransform | null;
  cameraConfig: CameraConfig;
}

export interface ComputeTableLayoutOptions {
  totalPlayerSeats: number;
  hasModerator: boolean;
  localPlayerIndex: number;
  isLocalModerator: boolean;
  isCompact: boolean;
  immersive?: boolean;
  seatingConfig?: SeatingConfig;
}

export function computeTableLayout({
  totalPlayerSeats,
  hasModerator,
  localPlayerIndex,
  isLocalModerator,
  isCompact,
  immersive = false,
  seatingConfig = DEFAULT_SEATING_CONFIG,
}: ComputeTableLayoutOptions): TableLayout {
  const count = Math.max(2, totalPlayerSeats);

  const defaultTableRadius =
    count <= 4 ? 1.32 : count <= 6 ? 1.62 : count <= 8 ? 1.94 : 2.24;
  const tableRadius =
    seatingConfig.tableRadiusOverride !== null
      ? Math.max(0.95, Math.min(3.4, seatingConfig.tableRadiusOverride))
      : defaultTableRadius;

  // Chair front edge (+seatDepth/2) sits chairFrontToTableGap (~0.15 m) from the table rim,
  // so knees fit comfortably under the table while forearms/hands rest naturally on top.
  const seatRadiusOffset =
    seatingConfig.seatDepth * 0.5 + seatingConfig.chairFrontToTableGap;
  const seatRadius = tableRadius + seatRadiusOffset;

  const rawPlayerAngles: number[] = [];
  if (!hasModerator) {
    for (let i = 0; i < count; i += 1) {
      rawPlayerAngles.push((2 * Math.PI * i) / count);
    }
  } else {
    const totalRingSlots = count + 1;
    for (let i = 0; i < count; i += 1) {
      rawPlayerAngles.push((2 * Math.PI * (i + 1)) / totalRingSlots);
    }
  }

  let anchorRawAngle = rawPlayerAngles[0] ?? 0;
  if (isLocalModerator && hasModerator) {
    anchorRawAngle = 0;
  } else if (localPlayerIndex >= 0 && localPlayerIndex < rawPlayerAngles.length) {
    anchorRawAngle = rawPlayerAngles[localPlayerIndex];
  }

  const playerSeats: SeatTransform[] = rawPlayerAngles.map((rawAngle, index) => {
    const angle = rawAngle - anchorRawAngle;
    const x = Math.sin(angle) * seatRadius;
    const z = Math.cos(angle) * seatRadius;
    const facing = angle + Math.PI;
    return {
      index,
      angle,
      position: [x, 0, z],
      seatPosition: [x, seatingConfig.seatHeight, z],
      seatFacing: facing,
      rotationY: facing,
    };
  });

  let moderatorSeat: ModeratorTransform | null = null;
  if (hasModerator) {
    const modAngle = -anchorRawAngle;
    const modDeskDepth = 0.44;
    const modDeskRadius = tableRadius + 0.64;
    // Place moderator seat at identical clearance from moderator desk edge as players from main table
    const modChairRadius = modDeskRadius + modDeskDepth * 0.5 + seatRadiusOffset;
    const mx = Math.sin(modAngle) * modChairRadius;
    const mz = Math.cos(modAngle) * modChairRadius;
    const mFacing = modAngle + Math.PI;
    moderatorSeat = {
      angle: modAngle,
      position: [mx, 0, mz],
      seatPosition: [mx, seatingConfig.seatHeight, mz],
      seatFacing: mFacing,
      rotationY: mFacing,
      deskPosition: [
        Math.sin(modAngle) * modDeskRadius,
        0,
        Math.cos(modAngle) * modDeskRadius,
      ],
      deskRotationY: mFacing,
    };
  }

  const baseRingRadius =
    isLocalModerator && hasModerator
      ? tableRadius + 0.64 + 0.22 + seatRadiusOffset
      : seatRadius;

  let camHeight: number;
  let camBackOffset: number;
  let camX: number;
  let targetY: number;
  let targetZ: number;

  if (immersive) {
    // Elevated full-room framing so all 6..10 seats sit comfortably in the middle band,
    // clear of the top topic card and bottom subtitle/control bars.
    camHeight = isCompact
      ? seatRadius * 0.52 + 2.55
      : seatRadius * 0.46 + 2.25;
    camBackOffset = isCompact ? 5.15 : 3.95;
    camX = 0.0;
    targetY = 0.78;
    targetZ = -0.15;
  } else {
    camHeight = isCompact ? 2.85 : seatRadius * 0.45 + 1.75;
    camBackOffset = isCompact ? 3.25 : 2.55;
    camX = 0.32;
    targetY = 0.86;
    targetZ = -0.1;
  }

  const cameraRadius = baseRingRadius + camBackOffset;

  const cameraConfig: CameraConfig = {
    position: [camX, camHeight, cameraRadius],
    target: [0, targetY, targetZ],
    minDistance: 0.3,
    maxDistance: 60,
  };

  return {
    tableRadius,
    seatRadius,
    seatRadiusOffset,
    playerSeats,
    moderatorSeat,
    cameraConfig,
  };
}

