import { describe, expect, it } from 'vitest';
import { isBlocked } from '@/utils/collision';
import { CASES_PER_FACE } from '@/utils/librarySections';
import {
  BASE_FACE_COUNT,
  BASE_RANGES_PER_SIDE,
  caseHeight,
  faceSlot,
  furnishedFaceCount,
  hallDepth,
  halfHorizontalFov,
  planLibrary,
  rangesPerSide,
  spawnPose,
  type Footprint,
} from '@/utils/roomLayout';

const overlaps = (a: Footprint, b: Footprint) =>
  Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth &&
  Math.abs(a.z - b.z) < a.halfDepth + b.halfDepth;

const inside = (fp: Footprint, room: { width: number; depth: number }) =>
  fp.x - fp.halfWidth >= -room.width / 2 - 1e-9 &&
  fp.x + fp.halfWidth <= room.width / 2 + 1e-9 &&
  fp.z - fp.halfDepth >= -room.depth / 2 - 1e-9 &&
  fp.z + fp.halfDepth <= room.depth / 2 + 1e-9;

describe('planLibrary', () => {
  it('builds two bookcases under every shelved face', () => {
    for (const faces of [1, 6, 9, 12, 13, 30]) {
      const plan = planLibrary(faces);
      expect(plan.faces).toHaveLength(faces);
      expect(plan.cases).toHaveLength(faces * CASES_PER_FACE);
      expect(plan.cases.map((item) => item.caseIndex)).toEqual(
        Array.from({ length: faces * CASES_PER_FACE }, (_, index) => index),
      );
    }
  });

  it('stands the base hall three ranges a side, whatever the collection', () => {
    expect(planLibrary(1).ranges).toHaveLength(BASE_RANGES_PER_SIDE * 2);
    expect(planLibrary(BASE_FACE_COUNT).ranges).toHaveLength(BASE_RANGES_PER_SIDE * 2);
  });

  it('shelves the front faces, the ones seen from the doors, before any back', () => {
    const plan = planLibrary(BASE_FACE_COUNT);
    expect(plan.faces.every((face) => face.front)).toBe(true);
    // Front faces look towards the entrance at +z.
    expect(plan.cases.every((item) => item.rotation[1] === 0)).toBe(true);
  });

  it('opens the backs of the ranges before it adds a range', () => {
    expect(rangesPerSide(BASE_RANGES_PER_SIDE * 4)).toBe(BASE_RANGES_PER_SIDE);
    expect(rangesPerSide(BASE_RANGES_PER_SIDE * 4 + 1)).toBe(BASE_RANGES_PER_SIDE + 1);
    const plan = planLibrary(BASE_FACE_COUNT + 1);
    const back = plan.faces.at(-1)!;
    expect(back.front).toBe(false);
    expect(plan.cases.filter((item) => item.faceIndex === back.faceIndex)[0]!.rotation[1]).toBe(
      Math.PI,
    );
  });

  it('keeps a face where it is as the hall grows, so no section ever moves', () => {
    for (let face = 0; face < 20; face += 1) {
      const small = planLibrary(Math.max(face + 1, 6)).faces[face]!;
      const large = planLibrary(40).faces[face]!;
      expect([large.side, large.rangeIndex, large.front]).toEqual([
        small.side,
        small.rangeIndex,
        small.front,
      ]);
    }
  });

  it('alternates the first faces left and right, nearest the doors first', () => {
    expect([0, 1, 2, 3].map((face) => faceSlot(face))).toEqual([
      { rangeIndex: 0, side: -1, front: true },
      { rangeIndex: 0, side: 1, front: true },
      { rangeIndex: 1, side: -1, front: true },
      { rangeIndex: 1, side: 1, front: true },
    ]);
  });

  it('deepens the hall only when it needs another range', () => {
    expect(planLibrary(1).room.depth).toBe(hallDepth(BASE_RANGES_PER_SIDE));
    expect(planLibrary(12).room.depth).toBe(hallDepth(BASE_RANGES_PER_SIDE));
    expect(planLibrary(13).room.depth).toBeGreaterThan(hallDepth(BASE_RANGES_PER_SIDE));
  });

  it('keeps every obstacle inside the walls', () => {
    for (const faces of [6, 13, 40]) {
      const plan = planLibrary(faces);
      for (const obstacle of plan.obstacles) expect(inside(obstacle, plan.room)).toBe(true);
    }
  });

  it('never stands one piece of furniture inside another', () => {
    const plan = planLibrary(furnishedFaceCount(3));
    const pieces = [
      ...plan.ranges.map((range) => range.footprint),
      ...plan.tables.flatMap((table) => [table.footprint, ...table.chairs.map((c) => c.footprint)]),
      plan.desk.footprint,
      plan.deskChair.footprint,
      ...plan.nook.armchairs.map((chair) => chair.footprint),
      plan.nook.sideTable.footprint,
      plan.nook.floorLamp.footprint,
      plan.windowSeat.footprint,
      plan.globe.footprint,
      ...plan.plants.map((plant) => plant.footprint),
    ];
    for (let a = 0; a < pieces.length; a += 1) {
      for (let b = a + 1; b < pieces.length; b += 1) {
        expect(overlaps(pieces[a]!, pieces[b]!), `${a} overlaps ${b}`).toBe(false);
      }
    }
  });

  it('leaves the aisle wide enough to walk down beside the tables', () => {
    const plan = planLibrary(BASE_FACE_COUNT);
    const aisleEnd = Math.min(
      ...plan.ranges.map((range) => Math.abs(range.position[0]) - range.length / 2),
    );
    const chairsReach = Math.max(
      ...plan.tables.flatMap((table) =>
        table.chairs.map((chair) => Math.abs(chair.position[0]) + chair.footprint.halfWidth),
      ),
    );
    // A reader is about 0.7 m across with collision; leave a metre either side.
    expect(aisleEnd - chairsReach).toBeGreaterThan(1);
  });

  it('leaves room to stand back from every shelved face and read it', () => {
    const plan = planLibrary(BASE_FACE_COUNT * 2);
    for (const face of plan.faces) {
      const step = face.front ? 1.1 : -1.1;
      const spot = { x: face.signPosition[0], z: face.signPosition[2] + step };
      expect(isBlocked(spot, plan.obstacles, 0.34), `face ${face.faceIndex}`).toBe(false);
    }
  });

  it('hangs every sign above its shelves', () => {
    const plan = planLibrary(BASE_FACE_COUNT);
    for (const face of plan.faces) expect(face.signPosition[1]).toBeGreaterThan(caseHeight());
  });

  it('puts a window over every alcove on both sides, and a big one at the end', () => {
    const plan = planLibrary(BASE_FACE_COUNT);
    const sides = plan.windows.filter((item) => item.wall === 'left' || item.wall === 'right');
    // Entrance, the alcoves between three ranges, and the back: four a side.
    expect(sides).toHaveLength((BASE_RANGES_PER_SIDE + 1) * 2);
    expect(plan.windows.filter((item) => item.wall === 'back')).toHaveLength(1);
    for (const item of plan.windows) {
      expect(item.sill + item.rectHeight + item.width / 2).toBeLessThan(plan.room.height);
    }
  });

  it('sets the side windows above the shelving, so the stacks never block the light', () => {
    const plan = planLibrary(BASE_FACE_COUNT);
    for (const item of plan.windows.filter((w) => w.wall !== 'back')) {
      expect(item.sill).toBeGreaterThan(caseHeight() + 0.4);
    }
  });
});

describe('spawnPose', () => {
  const plan = planLibrary(furnishedFaceCount(3));
  const shapes = [16 / 9, 4 / 3, 1, 390 / 844, 844 / 390];

  it('arrives inside the doors, clear of every piece of furniture', () => {
    for (const aspect of shapes) {
      const pose = spawnPose(plan, 62, aspect);
      expect(isBlocked(pose, plan.obstacles, 0.34)).toBe(false);
      expect(pose.z).toBeLessThan(plan.room.depth / 2);
      expect(pose.z).toBeGreaterThan(plan.room.depth / 2 - 3);
    }
  });

  it('turns towards the first section, which stands on the left', () => {
    expect(spawnPose(plan, 62, 16 / 9).yaw).toBeGreaterThan(0);
  });

  it('turns further on a narrow screen, where less of the hall fits across', () => {
    expect(spawnPose(plan, 62, 390 / 844).yaw).toBeGreaterThan(spawnPose(plan, 62, 16 / 9).yaw);
  });

  it('keeps the first face of books inside the view on every screen', () => {
    const face = plan.faces[0]!;
    for (const aspect of shapes) {
      const pose = spawnPose(plan, 62, aspect);
      const toFace = Math.atan2(-(face.signPosition[0] - pose.x), -(face.signPosition[2] - pose.z));
      expect(Math.abs(toFace - pose.yaw)).toBeLessThan(halfHorizontalFov(62, aspect));
    }
  });

  it('looks almost level, not at the floorboards', () => {
    const pose = spawnPose(plan, 62, 16 / 9);
    expect(pose.pitch).toBeLessThan(0);
    expect(pose.pitch).toBeGreaterThan(-0.15);
  });
});
