import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  type Blocker,
  easeFollowDistance,
  FOLLOW_DISTANCE,
  FOLLOW_TARGET_HEIGHT,
  followCameraPosition,
  followTargetHeight,
} from '../followCamera';
import { KNEELING_EYE_HEIGHT, STANDING_EYE_HEIGHT } from '../posture';
import { planLibrary, type RoomDimensions } from '../roomLayout';

const ROOM: RoomDimensions = { width: 9, depth: 9, height: 3.4 };
const MARGIN = 0.25;
const centre = { x: 0, y: FOLLOW_TARGET_HEIGHT, z: 0 };

describe('followCameraPosition', () => {
  it('hangs the full distance straight back in an open room', () => {
    const at = followCameraPosition(centre, 0, 0, FOLLOW_DISTANCE, ROOM, []);
    expect(at.distance).toBeCloseTo(FOLLOW_DISTANCE);
    expect(at.x).toBeCloseTo(0);
    expect(at.y).toBeCloseTo(FOLLOW_TARGET_HEIGHT);
    // Yaw 0 looks down -z, so the camera stands on the +z side of the avatar.
    expect(at.z).toBeCloseTo(FOLLOW_DISTANCE);
  });

  it('uses the same yaw and pitch convention as a three.js camera', () => {
    // Whatever angles the rig hands over, a camera rotated by them at the
    // returned spot must be looking straight at the target.
    const camera = new THREE.PerspectiveCamera();
    const looking = new THREE.Vector3();
    const toTarget = new THREE.Vector3();

    for (const [yaw, pitch] of [
      [0.7, -0.3],
      [-2.1, 0.25],
      [Math.PI, -0.9],
    ] as const) {
      const at = followCameraPosition(centre, yaw, pitch, 1.5, ROOM, []);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      camera.updateMatrixWorld();
      camera.getWorldDirection(looking);
      toTarget.set(centre.x - at.x, centre.y - at.y, centre.z - at.z).normalize();
      expect(toTarget.distanceTo(looking)).toBeLessThan(1e-9);
    }
  });

  it('turns with yaw: a quarter turn left puts the camera on the +x side', () => {
    const at = followCameraPosition(centre, Math.PI / 2, 0, 2, ROOM, []);
    expect(at.x).toBeCloseTo(2);
    expect(at.z).toBeCloseTo(0);
  });

  it('rises when looking down and sinks when looking up', () => {
    const down = followCameraPosition(centre, 0, -0.5, 2.6, ROOM, []);
    expect(down.y).toBeCloseTo(FOLLOW_TARGET_HEIGHT + Math.sin(0.5) * 2.6);
    expect(down.z).toBeCloseTo(Math.cos(0.5) * 2.6);
    expect(down.distance).toBeCloseTo(2.6);

    const up = followCameraPosition(centre, 0, 0.3, 2.6, ROOM, []);
    expect(up.y).toBeCloseTo(FOLLOW_TARGET_HEIGHT - Math.sin(0.3) * 2.6);
  });

  it('stops short of the floor when looking up steeply', () => {
    const at = followCameraPosition(centre, 0, 0.5, 2.6, ROOM, []);
    expect(at.y).toBeCloseTo(0.3);
    expect(at.distance).toBeCloseTo((FOLLOW_TARGET_HEIGHT - 0.3) / Math.sin(0.5));
  });

  it('stops short of the ceiling when looking down steeply', () => {
    const at = followCameraPosition(centre, 0, -1.2, 2.6, ROOM, []);
    expect(at.y).toBeCloseTo(ROOM.height - MARGIN);
    expect(at.distance).toBeLessThan(2.6);
  });

  it('pulls in to a wall behind the avatar', () => {
    const nearWall = { x: 0, y: FOLLOW_TARGET_HEIGHT, z: 3.5 };
    const at = followCameraPosition(nearWall, 0, 0, 2.6, ROOM, []);
    expect(at.z).toBeCloseTo(ROOM.depth / 2 - MARGIN);
    expect(at.distance).toBeCloseTo(0.75);
  });

  it('pulls in to a side wall when looking along it at an angle', () => {
    const nearSide = { x: -4, y: FOLLOW_TARGET_HEIGHT, z: 0 };
    // Looking towards +x and a little -z, so the camera backs towards the -x wall.
    const at = followCameraPosition(nearSide, -Math.PI / 2 + 0.2, 0, 2.6, ROOM, []);
    expect(at.x).toBeCloseTo(-ROOM.width / 2 + MARGIN);
    expect(at.distance).toBeLessThan(0.5);
  });

  it('pulls in to a tall piece of furniture between the camera and the avatar', () => {
    const bookcase: Blocker = { x: 0, z: 1.5, halfWidth: 0.5, halfDepth: 0.2, height: 2 };
    const at = followCameraPosition(centre, 0, 0, 2.6, ROOM, [bookcase]);
    expect(at.z).toBeCloseTo(1.5 - 0.2 - MARGIN);
    expect(at.distance).toBeCloseTo(1.05);
  });

  it('passes over furniture lower than its path', () => {
    const lowStack: Blocker = { x: 0, z: 1.5, halfWidth: 0.5, halfDepth: 0.2, height: 0.6 };
    const at = followCameraPosition(centre, 0, 0, 2.6, ROOM, [lowStack]);
    expect(at.distance).toBeCloseTo(2.6);
  });

  it('is still stopped by a low box when it pitches down onto it', () => {
    const lowStack: Blocker = { x: 0, z: 1.5, halfWidth: 0.5, halfDepth: 0.2, height: 0.6 };
    // Looking up from behind: the camera sinks towards the box on the way back.
    const at = followCameraPosition(centre, 0, 0.45, 2.6, ROOM, [lowStack]);
    expect(at.distance).toBeLessThan(2.6);
    expect(at.y).toBeGreaterThan(0.6);
  });

  it('ignores furniture off to the side of its path', () => {
    const aside: Blocker = { x: 2, z: 1.5, halfWidth: 0.5, halfDepth: 0.2, height: 2 };
    expect(followCameraPosition(centre, 0, 0, 2.6, ROOM, [aside]).distance).toBeCloseTo(2.6);
  });

  it('ignores a box the avatar is already standing in, rather than collapsing into its head', () => {
    const around: Blocker = { x: 0, z: 0, halfWidth: 0.3, halfDepth: 0.3, height: 2 };
    expect(followCameraPosition(centre, 0, 0, 2.6, ROOM, [around]).distance).toBeCloseTo(2.6);
  });

  it('never goes negative or past the distance asked for', () => {
    const outside = { x: 0, y: FOLLOW_TARGET_HEIGHT, z: 4.4 };
    expect(followCameraPosition(outside, 0, 0, 2.6, ROOM, []).distance).toBe(0);
    expect(followCameraPosition(centre, 0, 0, -1, ROOM, []).distance).toBe(0);
    expect(followCameraPosition(centre, 0, 0, 1, ROOM, []).distance).toBeCloseTo(1);
  });

  it('fills the object it is handed, so a frame loop allocates nothing', () => {
    const out = { x: 0, y: 0, z: 0, distance: 0 };
    expect(followCameraPosition(centre, 0, 0, 2, ROOM, [], MARGIN, out)).toBe(out);
    expect(out.z).toBeCloseTo(2);
  });

  it('never leaves the camera inside the real furniture, wherever the reader turns', () => {
    const plan = planLibrary(10);
    const blockers: Blocker[] = plan.obstacles.map((box) => ({ ...box, height: 2 }));
    const inside = (x: number, y: number, z: number) =>
      blockers.some(
        (box) =>
          Math.abs(x - box.x) < box.halfWidth &&
          Math.abs(z - box.z) < box.halfDepth &&
          y < box.height,
      );

    const standing = { x: 0, y: FOLLOW_TARGET_HEIGHT, z: plan.room.depth / 2 - 3 };
    for (let step = 0; step < 72; step += 1) {
      const at = followCameraPosition(
        standing,
        (step / 72) * Math.PI * 2,
        -0.25,
        6,
        plan.room,
        blockers,
      );
      expect(inside(at.x, at.y, at.z)).toBe(false);
      expect(Math.abs(at.x)).toBeLessThanOrEqual(plan.room.width / 2 - MARGIN + 1e-9);
      expect(Math.abs(at.z)).toBeLessThanOrEqual(plan.room.depth / 2 - MARGIN + 1e-9);
    }
  });
});

describe('followTargetHeight', () => {
  it('looks at the shoulders standing and drops with the eye when kneeling', () => {
    expect(followTargetHeight(0)).toBeCloseTo(FOLLOW_TARGET_HEIGHT);
    expect(followTargetHeight(1)).toBeCloseTo(
      FOLLOW_TARGET_HEIGHT - (STANDING_EYE_HEIGHT - KNEELING_EYE_HEIGHT),
    );
    expect(followTargetHeight(1)).toBeGreaterThan(0.3);
  });
});

describe('easeFollowDistance', () => {
  it('pulls in at once when something comes between', () => {
    expect(easeFollowDistance(2.6, 0.8, 1 / 60)).toBe(0.8);
  });

  it('drifts back out slowly once it clears', () => {
    const afterOneFrame = easeFollowDistance(0.8, 2.6, 1 / 60);
    expect(afterOneFrame).toBeGreaterThan(0.8);
    // Under a tenth of the way in one frame: no visible pop.
    expect(afterOneFrame - 0.8).toBeLessThan(0.18);

    let current = 0.8;
    for (let frame = 0; frame < 120; frame += 1) current = easeFollowDistance(current, 2.6, 1 / 60);
    expect(current).toBeLessThanOrEqual(2.6);
    expect(current).toBeGreaterThan(2.5);
  });

  it('settles exactly on the wanted distance rather than creeping forever', () => {
    let current = 0.8;
    for (let frame = 0; frame < 600; frame += 1) current = easeFollowDistance(current, 2.6, 1 / 60);
    expect(current).toBe(2.6);
  });

  it('holds still when no time has passed', () => {
    expect(easeFollowDistance(1.2, 2.6, 0)).toBe(1.2);
  });
});
