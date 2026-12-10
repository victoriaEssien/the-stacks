import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { PointerLockControls } from '@react-three/drei';
import { useFrame, useThree, type EventManager } from '@react-three/fiber';
import * as THREE from 'three';
import { clampToRoom, moveWithCollisions } from '@/utils/collision';
import type { CameraMode } from '@/stores/uiStore';
import type { Blocker } from '@/utils/followCamera';
import { paceFor, STANDING_EYE_HEIGHT, stepPosture } from '@/utils/posture';
import type { Footprint, RoomDimensions, SpawnPose } from '@/utils/roomLayout';
import type { BodyState } from '../avatar/body';
import { cameraYaw, placeCamera, turnBody, type RigState } from './cameraRig';
import type { MoveIntent } from './moveIntent';

export interface PlayerControlsProps {
  /** Controls stand down while a 2D overlay is open. */
  enabled?: boolean;
  speed?: number;
  /** Standing eye level. Kneeling goes to `KNEELING_EYE_HEIGHT` whatever this is. */
  eyeHeight?: number;
  /** Down at the lower shelves. The camera eases there rather than cutting. */
  kneeling?: boolean;
  /** The reader pressed the kneel key. Whoever owns `kneeling` flips it. */
  onToggleKneel?: () => void;
  reducedMotion?: boolean;
  /** The walls the player is kept inside. */
  room: RoomDimensions;
  /** Furniture the player cannot walk through. */
  obstacles?: readonly Footprint[];
  /** How wide the player is, for collision purposes. */
  radius?: number;
  /** Where the player starts and which way they look. Applied once, on mount. */
  spawn?: SpawnPose;
  /** Where the reader is. Written here every frame; read by the avatar. */
  body: RefObject<BodyState>;
  rig: RefObject<RigState>;
  cameraMode?: CameraMode;
  /** What the third-person camera cannot pass through. */
  blockers?: readonly Blocker[];
  /** Walking asked for by the on-screen keys, added to the keyboard's. */
  moveIntent?: RefObject<MoveIntent>;
  /** The reader pressed the camera key. Whoever owns `cameraMode` flips it. */
  onToggleCamera?: () => void;
  onLockChange?: (locked: boolean) => void;
  /** The browser refused to hand over the mouse. */
  onLockError?: () => void;
}

/**
 * Module-scoped scratch vectors. Allocating inside useFrame would churn the GC
 * 60 times a second; keeping them out of hooks also keeps the React Compiler
 * immutability rules happy.
 */
const direction = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();

const NO_KEYS = { forward: false, back: false, left: false, right: false };

const KEY_MAP: Record<string, keyof typeof NO_KEYS> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

/**
 * Not Ctrl, the other key games crouch on: W is how the reader walks, and
 * Ctrl+W closes the tab.
 */
const KNEEL_KEY = 'KeyC';
/** V for view, the key most games switch cameras on. */
const CAMERA_KEY = 'KeyV';

/**
 * WASD + pointer-lock navigation, in first or third person. Movement is
 * frame-rate independent, damped so the reader glides rather than snaps, and
 * resolved against the furniture so nobody walks through a bookcase. The body
 * moves; `placeCamera` decides where the camera goes relative to it.
 */
export const PlayerControls = ({
  enabled = true,
  speed = 2.6,
  eyeHeight = STANDING_EYE_HEIGHT,
  kneeling = false,
  onToggleKneel,
  reducedMotion = false,
  room,
  obstacles = [],
  radius = 0.34,
  spawn,
  body,
  rig,
  cameraMode = 'first',
  blockers = [],
  moveIntent,
  onToggleCamera,
  onLockChange,
  onLockError,
}: PlayerControlsProps) => {
  const { camera } = useThree();
  const setEvents = useThree((state) => state.setEvents);
  const get = useThree((state) => state.get);
  const keys = useRef({ ...NO_KEYS });
  const velocity = useRef(new THREE.Vector3());
  const spawned = useRef(false);
  /** 0 standing, 1 kneeling - see `stepPosture`. */
  const posture = useRef(0);

  // Drop the player on a clear patch of floor, facing the way the plan says.
  // Only ever on the first frame - the hall growing as books are added must
  // not teleport anyone.
  //
  // The facing matters: a camera nobody has rotated has been pointed at the
  // origin by r3f, which from the doors is 27 degrees down at the floorboards.
  useEffect(() => {
    if (!spawn || spawned.current) return;
    spawned.current = true;
    body.current.x = spawn.x;
    body.current.z = spawn.z;
    body.current.heading = spawn.yaw;
    camera.quaternion.setFromEuler(new THREE.Euler(spawn.pitch, spawn.yaw, 0, 'YXZ'));
    camera.position.set(spawn.x, eyeHeight, spawn.z);
  }, [body, camera, eyeHeight, spawn]);

  useEffect(() => {
    const setKey = (event: KeyboardEvent, value: boolean) => {
      const action = KEY_MAP[event.code];
      if (!action) return;
      keys.current[action] = value;
    };
    const onDown = (event: KeyboardEvent) => setKey(event, true);
    const onUp = (event: KeyboardEvent) => setKey(event, false);
    const onBlur = () => {
      keys.current = { ...NO_KEYS };
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  /**
   * C to kneel, and C again to stand. A toggle rather than a key held down,
   * because the point of kneeling is to stay down there while walking along a
   * shelf and clicking the books on it.
   *
   * Only while no panel is open, so typing a title with a C in it does not drop
   * the reader to the floor behind the dialog.
   */
  useEffect(() => {
    if (!enabled) return;
    const onDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === KNEEL_KEY) onToggleKneel?.();
      else if (event.code === CAMERA_KEY) onToggleCamera?.();
    };
    window.addEventListener('keydown', onDown);
    return () => window.removeEventListener('keydown', onDown);
  }, [enabled, onToggleKneel, onToggleCamera]);

  /**
   * Hand the cursor back the moment a panel opens, and KEEP handing it back
   * until the panel closes.
   *
   * Releasing once is not enough. The very click that opens a panel is also the
   * click `PointerLockControls` locks on, and `requestPointerLock` resolves
   * asynchronously - so the lock lands a moment AFTER this effect has already
   * called `exitPointerLock`. The panel then sits there with the pointer
   * captured: there is no cursor to press its buttons with, and because a
   * locked canvas raycasts from the crosshair, every further click re-picks
   * whatever is at the centre of the screen - which is still the book that
   * opened the panel in the first place, so it opens again and again.
   *
   * Listening for the lock instead of assuming it is gone fixes that whatever
   * order the browser resolves things in.
   */
  useEffect(() => {
    if (enabled) return;
    keys.current = { ...NO_KEYS };
    velocity.current.set(0, 0, 0);

    const release = () => {
      if (document.pointerLockElement) document.exitPointerLock();
    };
    release();
    document.addEventListener('pointerlockchange', release);

    // The controls are unmounted below, so their own unlock event may never
    // arrive. Say so ourselves, or the HUD keeps drawing a crosshair.
    onLockChange?.(false);
    return () => document.removeEventListener('pointerlockchange', release);
  }, [enabled, onLockChange]);

  /**
   * Aim picking at whatever the reader is actually pointing at.
   *
   * `PointerLockControls` forces every raycast through the centre of the
   * screen. That is right while the pointer is locked and wrong the rest of the
   * time: the cursor is visible then, and clicking a book would open whichever
   * book happened to be under the crosshair instead.
   */
  const compute = useCallback<NonNullable<EventManager<HTMLElement>['compute']>>((event, state) => {
    if (document.pointerLockElement) {
      state.pointer.set(0, 0);
    } else {
      state.pointer.set(
        (event.offsetX / state.size.width) * 2 - 1,
        -(event.offsetY / state.size.height) * 2 + 1,
      );
    }
    state.raycaster.setFromCamera(state.pointer, state.camera);
  }, []);

  /**
   * Chrome refuses a lock requested too soon after the last one was released -
   * press Escape, click straight away, and nothing happens. Say so rather than
   * leaving the reader clicking a room that ignores them.
   */
  useEffect(() => {
    if (!onLockError) return;
    const onError = () => onLockError();
    document.addEventListener('pointerlockerror', onError);
    return () => document.removeEventListener('pointerlockerror', onError);
  }, [onLockError]);

  useFrame((_, rawDelta) => {
    /**
     * Keep our picking installed, rather than installing it once and hoping.
     *
     * `PointerLockControls` writes its own centre-screen `compute` from an
     * effect every time it connects, and restores whatever it found at mount
     * when it disconnects - so which of the two survives a panel opening and
     * closing comes down to the order React happens to run a parent's effect
     * and a remounting child's in. Betting on that was what left clicks landing
     * on the wrong book after a dialog closed. A reference comparison per frame
     * costs nothing and cannot be raced.
     */
    if (get().events.compute !== compute) setEvents({ compute });

    const delta = Math.min(rawDelta, 0.1);
    const { forward: f, back: b, left: l, right: r } = keys.current;
    posture.current = stepPosture(posture.current, kneeling, delta, reducedMotion);

    const intent = moveIntent?.current;
    direction.set(
      Number(r) - Number(l) + (intent?.x ?? 0),
      0,
      Number(b) - Number(f) - (intent?.y ?? 0),
    );
    const moving = enabled && direction.lengthSq() > 1e-4;
    // Never faster than full pace, but a joystick or keycap pushed halfway
    // walks at half pace.
    if (direction.lengthSq() > 1) direction.normalize();

    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, camera.up).normalize();

    const acceleration = moving ? speed * paceFor(posture.current) * 10 : 0;
    velocity.current.x += (right.x * direction.x - forward.x * direction.z) * acceleration * delta;
    velocity.current.z += (right.z * direction.x - forward.z * direction.z) * acceleration * delta;
    velocity.current.multiplyScalar(Math.exp(-9 * delta));

    const self = body.current;
    const from = { x: self.x, z: self.z };
    const wanted = clampToRoom(
      { x: from.x + velocity.current.x * delta, z: from.z + velocity.current.z * delta },
      room,
      radius,
    );
    const next = moveWithCollisions(from, wanted, obstacles, radius);

    // Kill the velocity on any axis that was refused, so momentum does not
    // build up against a shelf and fling the camera when the player turns away.
    if (next.x !== wanted.x) velocity.current.x = 0;
    if (next.z !== wanted.z) velocity.current.z = 0;

    self.speed = Math.hypot(next.x - from.x, next.z - from.z) / Math.max(delta, 1e-4);
    self.x = next.x;
    self.z = next.z;
    self.posture = posture.current;
    turnBody(self, cameraMode, cameraYaw(camera), next.x - from.x, next.z - from.z, delta);
    placeCamera(camera, self, cameraMode, rig.current, room, blockers, delta, eyeHeight);
  });

  /**
   * Unmounted, not merely disabled, whenever a panel is open.
   *
   * `PointerLockControls` registers a click-to-lock handler whose effect does
   * not depend on `enabled`, so leaving it mounted means every click inside a
   * dialog - into a text field, onto a star - takes the mouse away again. The
   * reader's only way back is Escape, which also closes the dialog and loses
   * what they typed.
   *
   * `selector` narrows that handler to the canvas as well, so clicking the HUD
   * does not grab the mouse either. Clicking the room still does, which is what
   * the on-screen hint promises.
   */
  return enabled ? (
    <PointerLockControls
      selector="canvas"
      onLock={() => onLockChange?.(true)}
      onUnlock={() => onLockChange?.(false)}
    />
  ) : null;
};
