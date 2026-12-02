import assert from "assert/strict";
import { computeTableLayout } from "../../components/table3d/layout";
import {
  checkSeatedCollisions,
  DEFAULT_MODEL_SEAT_OFFSETS,
  DEFAULT_SEATING_CONFIG,
  getBackrestFrontZAtY,
  resolveSeatingForModel,
} from "../../config/seating";

interface TestCase {
  name: string;
  fn: () => void;
}

const tests: TestCase[] = [];

function it(name: string, fn: () => void) {
  tests.push({ name, fn });
}

it("places every seat anchor facing table centre with ~0.15 m chair-to-table gap and zero neighbour overlap for seat counts 2, 4, 6, 8, 10", () => {
  for (const count of [2, 4, 6, 8, 10]) {
    for (const hasModerator of [false, true]) {
      const layout = computeTableLayout({
        totalPlayerSeats: count,
        hasModerator,
        localPlayerIndex: 0,
        isLocalModerator: false,
        isCompact: false,
        immersive: true,
        seatingConfig: DEFAULT_SEATING_CONFIG,
      });

      assert.equal(layout.playerSeats.length, count);

      // Chair front edge clearance from table rim must match configured gap (~0.15m)
      const chairFrontGap =
        layout.seatRadius -
        layout.tableRadius -
        DEFAULT_SEATING_CONFIG.seatDepth * 0.5;
      assert.ok(
        Math.abs(chairFrontGap - DEFAULT_SEATING_CONFIG.chairFrontToTableGap) <
          0.001,
        `expected chair front gap ${DEFAULT_SEATING_CONFIG.chairFrontToTableGap}m, got ${chairFrontGap.toFixed(4)}m`
      );

      for (let i = 0; i < count; i += 1) {
        const seat = layout.playerSeats[i];
        // seatPosition sits directly above floor position at seatHeight
        assert.equal(seat.seatPosition[0], seat.position[0]);
        assert.equal(seat.seatPosition[1], DEFAULT_SEATING_CONFIG.seatHeight);
        assert.equal(seat.seatPosition[2], seat.position[2]);
        assert.equal(seat.seatFacing, seat.rotationY);

        // Facing vector (+Z rotated by seatFacing) must point directly at (0, 0)
        const fwdX = Math.sin(seat.seatFacing);
        const fwdZ = Math.cos(seat.seatFacing);
        const toCenterX = -seat.position[0] / layout.seatRadius;
        const toCenterZ = -seat.position[2] / layout.seatRadius;
        const dot = fwdX * toCenterX + fwdZ * toCenterZ;
        assert.ok(
          dot > 0.9999,
          `seat ${i} (n=${count}) must face table centre (dot=${dot})`
        );

        // Adjacent seats must never overlap (chair width 0.44m, shoulder width ~0.50m)
        const nextSeat = layout.playerSeats[(i + 1) % count];
        const dist = Math.hypot(
          seat.position[0] - nextSeat.position[0],
          seat.position[2] - nextSeat.position[2]
        );
        assert.ok(
          dist > 1.35,
          `adjacent seats at n=${count} (mod=${hasModerator}) too close (${dist.toFixed(2)}m)`
        );
      }

      // Knees/feet must stay clear of the central pedestal (base radius 0.60m)
      assert.ok(
        layout.seatRadius - 0.52 > 0.65,
        `pedestal clearance too tight at n=${count} (seatRadius=${layout.seatRadius})`
      );
    }
  }
});

it("stores valid real-world standing height (1.65–1.80 m) and seat height (0.44–0.48 m) for all 8 models", () => {
  const entries = Object.entries(DEFAULT_MODEL_SEAT_OFFSETS);
  assert.equal(entries.length, 8);

  for (const [modelId, offset] of entries) {
    assert.ok(
      offset.targetHeightM >= 1.65 && offset.targetHeightM <= 1.8,
      `${modelId} height ${offset.targetHeightM}m outside 1.65..1.80m`
    );
    assert.ok(
      offset.seatHeight >= 0.44 && offset.seatHeight <= 0.48,
      `${modelId} seatHeight ${offset.seatHeight}m outside 0.44..0.48m`
    );

    const resolved = resolveSeatingForModel(DEFAULT_SEATING_CONFIG, modelId);
    assert.equal(resolved.seatHeight, offset.seatHeight);
    assert.equal(resolved.tableHeight, DEFAULT_SEATING_CONFIG.tableHeight);
  }

  // Global debug seatHeight tweak shifts per-model seatHeight cleanly
  const tweaked = resolveSeatingForModel(
    { ...DEFAULT_SEATING_CONFIG, seatHeight: 0.48, pelvisForwardOffset: 0.02 },
    "asian-f"
  );
  assert.ok(Math.abs(tweaked.seatHeight - 0.465) < 0.0001);
  assert.equal(tweaked.pelvisForwardOffset, 0.02);

  // Backrest front plane reclines backward (-Z) as height increases
  const lowerZ = getBackrestFrontZAtY(DEFAULT_SEATING_CONFIG, 0.56, 0.46);
  const upperZ = getBackrestFrontZAtY(DEFAULT_SEATING_CONFIG, 0.88, 0.46);
  assert.ok(upperZ < lowerZ, "reclined backrest should slope backward (-Z) upward");
});

it("detects pelvis, knee, hand, and foot collisions in dev sanity checker", () => {
  const valid = checkSeatedCollisions({
    modelId: "white-m",
    hipsY: 0.59,
    hipsZ: -0.14,
    seatHeight: 0.465,
    seatThickness: 0.045,
    seatDepth: 0.42,
    kneeTopY: 0.62,
    kneeMaxZ: 0.42,
    tableHeight: 0.75,
    tableThickness: 0.04,
    tableEdgeLocalZ: 0.36,
    tablePedestalClearanceZ: 1.8,
    handOverTableMinY: 0.76,
    soleMinY: 0.0,
  });
  assert.deepEqual(valid, []);

  const broken = checkSeatedCollisions({
    modelId: "broken-test",
    hipsY: 0.44, // inside seat volume
    hipsZ: 0.25, // hanging off front edge
    seatHeight: 0.46,
    seatThickness: 0.045,
    seatDepth: 0.42,
    kneeTopY: 0.73, // above table underside 0.71
    kneeMaxZ: 0.4,
    tableHeight: 0.75,
    tableThickness: 0.04,
    tableEdgeLocalZ: 0.36,
    tablePedestalClearanceZ: 1.8,
    handOverTableMinY: 0.7, // below tabletop 0.75
    soleMinY: -0.04, // below floor
  });

  assert.equal(broken.length, 5);
  assert.ok(broken.some((w) => w.includes("pelvis too low")));
  assert.ok(broken.some((w) => w.includes("pelvis misaligned")));
  assert.ok(broken.some((w) => w.includes("knees colliding")));
  assert.ok(broken.some((w) => w.includes("hands below tabletop")));
  assert.ok(broken.some((w) => w.includes("feet below floor")));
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

console.log(`\nseating tests: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exitCode = 1;
}

