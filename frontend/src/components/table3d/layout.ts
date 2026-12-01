export type Vec3 = [number, number, number];

export interface SeatTransform {
  index: number;
  angle: number;
  position: Vec3;
  rotationY: number;
}

export interface ModeratorTransform {
  angle: number;
  position: Vec3;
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
}

export function computeTableLayout({
  totalPlayerSeats,
  hasModerator,
  localPlayerIndex,
  isLocalModerator,
  isCompact,
  immersive = false,
}: ComputeTableLayoutOptions): TableLayout {
  const count = Math.max(2, totalPlayerSeats);

  const tableRadius =
    count <= 4 ? 1.28 : count <= 6 ? 1.55 : count <= 8 ? 1.85 : 2.12;
  const seatRadius = tableRadius + 0.68;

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
    return {
      index,
      angle,
      position: [Math.sin(angle) * seatRadius, 0, Math.cos(angle) * seatRadius],
      rotationY: angle + Math.PI,
    };
  });

  let moderatorSeat: ModeratorTransform | null = null;
  if (hasModerator) {
    const modAngle = -anchorRawAngle;
    const modChairRadius = tableRadius + 1.18;
    const modDeskRadius = tableRadius + 0.65;
    moderatorSeat = {
      angle: modAngle,
      position: [
        Math.sin(modAngle) * modChairRadius,
        0,
        Math.cos(modAngle) * modChairRadius,
      ],
      rotationY: modAngle + Math.PI,
      deskPosition: [
        Math.sin(modAngle) * modDeskRadius,
        0,
        Math.cos(modAngle) * modDeskRadius,
      ],
      deskRotationY: modAngle + Math.PI,
    };
  }

  const baseRingRadius =
    isLocalModerator && hasModerator ? tableRadius + 1.18 : seatRadius;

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
    minDistance: Math.max(2.8, seatRadius + 1.05),
    maxDistance: immersive ? seatRadius + 6.6 : seatRadius + 4.4,
  };

  return {
    tableRadius,
    seatRadius,
    playerSeats,
    moderatorSeat,
    cameraConfig,
  };
}

