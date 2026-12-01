import { eyeHeightFor, STANDING_EYE_HEIGHT } from './posture';
import type { Footprint, RoomDimensions } from './roomLayout';

/**
 * Where the third-person camera hangs: behind the avatar, looking past it.
 *
 * Pure, like the rest of the room's geometry, so "the camera never ends up
 * inside a wall or a bookcase" is a tested property rather than something
 * judged by walking into corners. The rig owns smoothing and the avatar; this
 * only answers where the camera may stand.
 */

/** A piece of furniture as a box from the floor up to `height`. */
export interface Blocker extends Footprint {
  height: number;
}

export interface FollowCameraResult {
  x: number;
  y: number;
  z: number;
  /** How far from the target the camera actually ended up. */
  distance: number;
}

/** How far behind the avatar the camera hangs when nothing is in the way. */
export const FOLLOW_DISTANCE = 2.6;

/**
 * Closer than this the camera is inside the avatar's head. Below it the rig
 * should stop drawing the avatar, and a zoom should never ask for less.
 */
export const FOLLOW_MIN_DISTANCE = 0.5;

/**
 * The point on a standing avatar the camera looks at: the shoulders rather than
 * the eyes, so the head sits a little below the middle of the screen and the
 * shelf the reader is walking towards gets the top half.
 */
export const FOLLOW_TARGET_HEIGHT = 1.45;

/** The camera never goes nearer the floor than this, however far it pitches up. */
const FLOOR_CLEARANCE = 0.3;

const EPSILON = 1e-9;

/**
 * The look-at height for a given posture. Drops by exactly as much as the eye
 * does, so kneeling keeps the same over-the-shoulder framing a metre lower.
 */
export const followTargetHeight = (posture: number): number =>
  FOLLOW_TARGET_HEIGHT - (STANDING_EYE_HEIGHT - eyeHeightFor(posture));

/** How far along `direction` a point starting at `from` can go before leaving [min, max]. */
const exitDistance = (from: number, direction: number, min: number, max: number): number => {
  if (direction > EPSILON) return (max - from) / direction;
  if (direction < -EPSILON) return (min - from) / direction;
  return Infinity;
};

/**
 * The ray's interval inside the box so far, narrowed one axis at a time.
 * Module scope rather than a closure per box, because the rig runs this for
 * every piece of furniture every frame.
 */
let slabNear = -Infinity;
let slabFar = Infinity;

const slab = (origin: number, direction: number, min: number, max: number): boolean => {
  if (Math.abs(direction) < EPSILON) return origin >= min && origin <= max;
  const t1 = (min - origin) / direction;
  const t2 = (max - origin) / direction;
  slabNear = Math.max(slabNear, Math.min(t1, t2));
  slabFar = Math.min(slabFar, Math.max(t1, t2));
  return slabNear <= slabFar;
};

/**
 * Where a ray first enters a box, or Infinity when it misses. A ray that STARTS
 * inside the box is treated as a miss: the avatar can end up overlapping
 * furniture (collision lets a trapped reader walk out), and collapsing the
 * camera into their head for it would be worse than ignoring that one box.
 */
const entryDistance = (
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: Blocker,
  margin: number,
): number => {
  slabNear = -Infinity;
  slabFar = Infinity;
  if (!slab(ox, dx, box.x - box.halfWidth - margin, box.x + box.halfWidth + margin))
    return Infinity;
  if (!slab(oy, dy, 0, box.height + margin)) return Infinity;
  if (!slab(oz, dz, box.z - box.halfDepth - margin, box.z + box.halfDepth + margin))
    return Infinity;
  if (slabFar < 0 || slabNear < 0) return Infinity;
  return slabNear;
};

/**
 * Where the camera stands to look at `target` along `yaw` and `pitch`.
 *
 * The angles follow three.js's YXZ Euler convention, the one a first-person
 * camera already uses: yaw about +y with 0 looking down -z, and positive pitch
 * looking UP - so looking down lifts the camera above the avatar.
 *
 * The wanted spot is `distance` back along the view; the camera is pulled in to
 * the first thing on the way there. Walls and ceiling are inset by `margin` so
 * the near plane does not slice into them, and furniture is grown by it. A box
 * lower than the camera's path does not count: it passes over a low stack.
 *
 * `out` is filled and returned, so a per-frame caller can reuse one object.
 */
export const followCameraPosition = (
  target: { x: number; y: number; z: number },
  yaw: number,
  pitch: number,
  distance: number,
  room: RoomDimensions,
  blockers: readonly Blocker[],
  margin = 0.25,
  out: FollowCameraResult = { x: 0, y: 0, z: 0, distance: 0 },
): FollowCameraResult => {
  // Backwards along the view direction, which is
  // (-sin yaw cos pitch, sin pitch, -cos yaw cos pitch).
  const cosPitch = Math.cos(pitch);
  const dx = Math.sin(yaw) * cosPitch;
  const dy = -Math.sin(pitch);
  const dz = Math.cos(yaw) * cosPitch;

  const halfW = room.width / 2 - margin;
  const halfD = room.depth / 2 - margin;
  const ceiling = room.height - margin;

  let reach = Math.max(0, distance);
  reach = Math.min(reach, exitDistance(target.x, dx, -halfW, halfW));
  reach = Math.min(reach, exitDistance(target.y, dy, FLOOR_CLEARANCE, ceiling));
  reach = Math.min(reach, exitDistance(target.z, dz, -halfD, halfD));

  for (let index = 0; index < blockers.length; index += 1) {
    const box = blockers[index]!;
    reach = Math.min(reach, entryDistance(target.x, target.y, target.z, dx, dy, dz, box, margin));
  }

  // A target already outside the inset room gives a negative exit; stay on it.
  reach = Math.max(0, Math.min(reach, Math.max(0, distance)));

  out.x = target.x + dx * reach;
  out.y = target.y + dy * reach;
  out.z = target.z + dz * reach;
  out.distance = reach;
  return out;
};

/** How quickly the camera drifts back out once a wall stops being in the way, per second. */
const EASE_OUT_RATE = 3;

/**
 * One frame's step for the follow distance.
 *
 * In at once: the moment something comes between the avatar and the camera,
 * easing in would show the inside of a bookcase for a few frames. Out slowly:
 * snapping back the instant a corner clears makes the camera pop every time the
 * reader walks past the end of a shelf.
 */
export const easeFollowDistance = (current: number, wanted: number, delta: number): number => {
  if (wanted <= current) return wanted;
  const next = current + (wanted - current) * (1 - Math.exp(-EASE_OUT_RATE * Math.max(0, delta)));
  return wanted - next < 1e-3 ? wanted : next;
};
