import * as THREE from 'three';
import type { CameraMode } from '@/stores/uiStore';
import {
  easeFollowDistance,
  FOLLOW_DISTANCE,
  followCameraPosition,
  followTargetHeight,
  type Blocker,
  type FollowCameraResult,
} from '@/utils/followCamera';
import { eyeHeightFor } from '@/utils/posture';
import type { RoomDimensions } from '@/utils/roomLayout';
import type { BodyState } from '../avatar/body';

/**
 * Where the camera goes, given where the body is. Shared by both control
 * schemes, which only decide how the body moves and which way the head turns.
 *
 * First person puts the camera at the body's eyes. Third person hangs it back
 * along the view, behind the avatar, pulled in by anything in the way. The arm
 * between the two eases, so switching modes is a smooth pull back (or in)
 * rather than a cut.
 */

export interface RigState {
  /** Current distance behind the body. 0 in first person. */
  arm: number;
}

export const createRigState = (): RigState => ({ arm: 0 });

const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const target = { x: 0, y: 0, z: 0 };
const allowed: FollowCameraResult = { x: 0, y: 0, z: 0, distance: 0 };
const placed: FollowCameraResult = { x: 0, y: 0, z: 0, distance: 0 };

/** How fast the arm folds away when going back to first person. */
const FOLD_RATE = 9;

/**
 * Over the right shoulder, the way third-person games frame it. Dead behind the
 * head puts the head exactly where the crosshair is, so the reader cannot see
 * the book they are about to click.
 */
const SHOULDER_OFFSET = 0.45;

export const placeCamera = (
  camera: THREE.Camera,
  body: BodyState,
  mode: CameraMode,
  rig: RigState,
  room: RoomDimensions,
  blockers: readonly Blocker[],
  delta: number,
  eyeHeight: number,
): void => {
  euler.setFromQuaternion(camera.quaternion, 'YXZ');
  const yaw = euler.y;
  const pitch = euler.x;

  const share = Math.min(1, rig.arm / FOLLOW_DISTANCE);
  const eye = eyeHeightFor(body.posture, eyeHeight);
  // Right of the view direction, which is (cos yaw, -sin yaw) on the floor.
  target.x = body.x + Math.cos(yaw) * SHOULDER_OFFSET * share;
  target.z = body.z - Math.sin(yaw) * SHOULDER_OFFSET * share;
  target.y = eye + (followTargetHeight(body.posture) - eye) * share;

  if (mode === 'third') {
    followCameraPosition(target, yaw, pitch, FOLLOW_DISTANCE, room, blockers, 0.25, allowed);
    rig.arm = easeFollowDistance(rig.arm, allowed.distance, delta);
  } else {
    rig.arm = rig.arm < 1e-3 ? 0 : rig.arm * Math.exp(-FOLD_RATE * delta);
  }

  followCameraPosition(target, yaw, pitch, rig.arm, room, blockers, 0.25, placed);
  camera.position.set(placed.x, placed.y, placed.z);
};

/** Shortest signed angle from `from` to `to`. */
const angleBetween = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * Which way the body faces. In first person it is wherever the head looks, so
 * switching to third person shows the avatar facing the way the reader was. In
 * third person it turns towards where it is walking, and holds when still.
 */
export const turnBody = (
  body: BodyState,
  mode: CameraMode,
  cameraYaw: number,
  moveX: number,
  moveZ: number,
  delta: number,
): void => {
  if (mode === 'first') {
    body.heading = cameraYaw;
    return;
  }
  if (Math.hypot(moveX, moveZ) < 1e-4) return;
  // Heading 0 faces -z, so the direction of travel maps to atan2(-x, -z).
  const wanted = Math.atan2(-moveX, -moveZ);
  body.heading += angleBetween(body.heading, wanted) * (1 - Math.exp(-12 * delta));
};

/** Yaw of the camera, for movement relative to where it looks. */
export const cameraYaw = (camera: THREE.Camera): number =>
  euler.setFromQuaternion(camera.quaternion, 'YXZ').y;
