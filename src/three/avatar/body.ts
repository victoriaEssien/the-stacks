/**
 * The reader's body in the room: where they stand and which way they face.
 *
 * Written by whichever controls are driving (`PlayerControls`, `TouchControls`)
 * and read by the camera rig and the `Avatar`. A ref rather than state, because
 * it changes every frame and nothing about it should re-render React.
 *
 * Separate from the camera on purpose. In first person the camera sits at the
 * body's eyes; in third person it hangs back behind it. Collision only ever
 * applies to the body.
 */
export interface BodyState {
  x: number;
  z: number;
  /** Facing, in radians about +y. 0 faces -z, the way an unrotated camera looks. */
  heading: number;
  /** Ground speed this frame, metres per second. Drives the walk cycle. */
  speed: number;
  /** 0 standing, 1 kneeling. See `utils/posture.ts`. */
  posture: number;
}

export const createBodyState = (x = 0, z = 0): BodyState => ({
  x,
  z,
  heading: 0,
  speed: 0,
  posture: 0,
});
