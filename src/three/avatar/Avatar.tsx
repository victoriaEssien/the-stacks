import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { AvatarLook, HairStyle } from '@/models/avatar';
import type { BodyState } from './body';

export interface AvatarProps {
  /** Where the reader stands and how they hold themselves. Read every frame. */
  body: RefObject<BodyState>;
  look: AvatarLook;
  /** False in first person: the camera is inside the head. */
  visible: boolean;
  /** No limb swing, bob or breath. The figure glides, and still turns. */
  reducedMotion?: boolean;
}

/*
 * Proportions, in metres. The figure is built from the hips outwards, so
 * kneeling is a matter of lowering one group and bending the joints under it.
 * Head centre lands at 1.62, the standing eye height, so first and third person
 * agree about how tall the reader is.
 */
const HIP_HEIGHT = 0.86;
const HIP_SPREAD = 0.09;
const THIGH = 0.42;
const SHIN = 0.38;
/** Ankle to sole. */
const SOLE = 0.06;
const KNEE_RADIUS = 0.065;
const SHOULDER_X = 0.215;
const SHOULDER_Y = 0.56;
const NECK_Y = 0.68;
const UPPER_ARM = 0.29;
const FOREARM = 0.29;

/** Metres covered by one full cycle of both legs. */
const STRIDE_LENGTH = 1.5;
/** Ground speed at which the swing reaches full amplitude. */
const FULL_STRIDE_SPEED = 1.4;
/** How quickly the swing grows and dies away, per second. Stops a stop from snapping. */
const STRIDE_EASE = 8;
const LEG_SWING = 0.42;
const KNEE_LIFT = 0.7;
const ARM_SWING = 0.38;
const WALK_LEAN = 0.06;
/** One breath every four seconds or so. */
const BREATH_RATE = (Math.PI * 2) / 4.2;
const BREATH_LIFT = 0.006;

/*
 * The kneeling pose: down on both knees, sat back towards the heels, bent
 * forward over a low shelf with the face tipped back up to read it. That puts
 * the eyes near KNEELING_EYE_HEIGHT, which a straight-backed kneel cannot.
 */
const KNEEL_THIGH = 0.99;
const KNEEL_KNEE = -2.56;
const KNEEL_ANKLE = -1.4;
const KNEEL_LEAN = -1.05;
const KNEEL_NOD = 0.75;
const KNEEL_ARM = 1.25;
const KNEEL_ELBOW = 0.5;
const REST_ELBOW = 0.15;

const TAU = Math.PI * 2;

/** Never in the way of a click: a book behind the avatar must still be pickable. */
const NO_RAYCAST = () => null;

/**
 * Shared by every avatar and every look. Built on first use rather than at
 * import, so a page that never shows the avatar never pays for it.
 */
const buildGeometries = () => ({
  thigh: new THREE.CapsuleGeometry(0.075, THIGH - 0.15, 3, 8),
  shin: new THREE.CapsuleGeometry(KNEE_RADIUS, SHIN - KNEE_RADIUS * 2, 3, 8),
  shoe: new THREE.BoxGeometry(0.11, 0.08, 0.25),
  pelvis: new THREE.CylinderGeometry(0.155, 0.14, 0.2, 10),
  torso: new THREE.CapsuleGeometry(0.16, 0.34, 4, 10),
  upperArm: new THREE.CapsuleGeometry(0.055, UPPER_ARM - 0.11, 3, 8),
  forearm: new THREE.CapsuleGeometry(0.05, FOREARM - 0.16, 3, 8),
  hand: new THREE.SphereGeometry(0.055, 10, 8),
  neck: new THREE.CylinderGeometry(0.05, 0.055, 0.12, 8),
  head: new THREE.SphereGeometry(0.11, 16, 12),
  eye: new THREE.SphereGeometry(0.014, 8, 6),
  /** The top of a sphere, tipped back so it sits high on the forehead and low at the nape. */
  hairCap: new THREE.SphereGeometry(0.118, 16, 8, 0, TAU, 0, Math.PI * 0.47),
  longHair: new THREE.CapsuleGeometry(0.1, 0.24, 4, 10),
  bun: new THREE.SphereGeometry(0.062, 12, 8),
  afro: new THREE.IcosahedronGeometry(0.17, 1),
  braid: new THREE.CapsuleGeometry(0.022, 0.3, 3, 6),
});

type AvatarGeometries = ReturnType<typeof buildGeometries>;
let sharedGeometries: AvatarGeometries | undefined;
const avatarGeometries = (): AvatarGeometries => (sharedGeometries ??= buildGeometries());

const buildMaterials = (skin: string, hair: string, top: string, bottom: string) => ({
  skin: new THREE.MeshStandardMaterial({ color: skin, roughness: 0.72 }),
  hair: new THREE.MeshStandardMaterial({ color: hair, roughness: 0.9 }),
  top: new THREE.MeshStandardMaterial({ color: top, roughness: 0.92 }),
  bottom: new THREE.MeshStandardMaterial({ color: bottom, roughness: 0.88 }),
  shoe: new THREE.MeshStandardMaterial({ color: '#2a211b', roughness: 0.6 }),
  eye: new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.4 }),
});

type AvatarMaterials = ReturnType<typeof buildMaterials>;

/** Smoothstep, matching `utils/posture`: the body starts and stops gently. */
const eased = (progress: number): number => {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
};

/**
 * How far below the hip a leg reaches at these joint angles: to the sole, or to
 * the knee once the shin is folded back along the floor. The longer of the two
 * legs sets the hip height, which keeps a foot planted through every stride and
 * the knees on the floor through a kneel - the walking bob falls out of it.
 */
const legReach = (thigh: number, knee: number): number => {
  const kneeDrop = THIGH * Math.cos(thigh);
  return Math.max(kneeDrop + (SHIN + SOLE) * Math.cos(thigh + knee), kneeDrop + KNEE_RADIUS);
};

/**
 * Every part casts a shadow and ignores the raycaster. One shadow-casting light
 * means the avatar costs one extra pass over a couple of dozen small meshes.
 */
const Part = ({
  geometry,
  material,
  position,
  rotation,
  scale,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}) => (
  <mesh
    geometry={geometry}
    material={material}
    position={position}
    rotation={rotation}
    scale={scale}
    castShadow
    raycast={NO_RAYCAST}
  />
);

const Leg = ({
  side,
  geometries,
  materials,
  hipRef,
  kneeRef,
  ankleRef,
}: {
  side: -1 | 1;
  geometries: AvatarGeometries;
  materials: AvatarMaterials;
  hipRef: RefObject<THREE.Group | null>;
  kneeRef: RefObject<THREE.Group | null>;
  ankleRef: RefObject<THREE.Group | null>;
}) => (
  <group ref={hipRef} position={[side * HIP_SPREAD, 0, 0]}>
    <Part geometry={geometries.thigh} material={materials.bottom} position={[0, -THIGH / 2, 0]} />
    <group ref={kneeRef} position={[0, -THIGH, 0]}>
      <Part geometry={geometries.shin} material={materials.bottom} position={[0, -SHIN / 2, 0]} />
      <group ref={ankleRef} position={[0, -SHIN, 0]}>
        {/* Toes forward, which is -z. */}
        <Part geometry={geometries.shoe} material={materials.shoe} position={[0, -0.02, -0.05]} />
      </group>
    </group>
  </group>
);

const Arm = ({
  side,
  geometries,
  materials,
  shoulderRef,
  elbowRef,
}: {
  side: -1 | 1;
  geometries: AvatarGeometries;
  materials: AvatarMaterials;
  shoulderRef: RefObject<THREE.Group | null>;
  elbowRef: RefObject<THREE.Group | null>;
}) => (
  // The outer group holds the arm a little away from the body; the inner one
  // swings. Facing -z, the figure's right is +x.
  <group position={[side * SHOULDER_X, SHOULDER_Y, 0]} rotation={[0, 0, side * 0.1]}>
    <group ref={shoulderRef}>
      <Part
        geometry={geometries.upperArm}
        material={materials.top}
        position={[0, -UPPER_ARM / 2, 0]}
      />
      <group ref={elbowRef} position={[0, -UPPER_ARM, 0]}>
        <Part
          geometry={geometries.forearm}
          material={materials.top}
          position={[0, -FOREARM / 2 + 0.02, 0]}
        />
        <Part geometry={geometries.hand} material={materials.skin} position={[0, -FOREARM, 0]} />
      </group>
    </group>
  </group>
);

/** Braids fan round the back of the head and hang down it, clear of the shoulders. */
const BRAID_ANGLES = [-0.9, -0.45, 0, 0.45, 0.9] as const;

const Hair = ({
  style,
  geometries,
  material,
}: {
  style: HairStyle;
  geometries: AvatarGeometries;
  material: THREE.Material;
}) => {
  // Relative to the head group; the skull's centre is 0.08 above it.
  const cap = (
    <Part
      geometry={geometries.hairCap}
      material={material}
      position={[0, 0.08, 0.004]}
      rotation={[0.61, 0, 0]}
      scale={[1, 1.1, 1.02]}
    />
  );

  switch (style) {
    case 'short':
      return cap;
    case 'long':
      return (
        <>
          {cap}
          <Part
            geometry={geometries.longHair}
            material={material}
            position={[0, -0.05, 0.085]}
            rotation={[-0.12, 0, 0]}
            scale={[1.05, 1, 0.5]}
          />
        </>
      );
    case 'bun':
      return (
        <>
          {cap}
          <Part geometry={geometries.bun} material={material} position={[0, 0.2, 0.075]} />
        </>
      );
    case 'afro':
      // Up and back from the skull's centre, so the face stays clear of it.
      return (
        <Part
          geometry={geometries.afro}
          material={material}
          position={[0, 0.18, 0.05]}
          scale={[1, 0.92, 0.95]}
        />
      );
    case 'braids':
      return (
        <>
          {cap}
          {BRAID_ANGLES.map((angle) => (
            <group
              key={angle}
              position={[Math.sin(angle) * 0.1, 0.06, Math.cos(angle) * 0.1]}
              rotation={[-0.25 * Math.cos(angle) - 0.1, 0, 0.25 * Math.sin(angle)]}
            >
              <Part geometry={geometries.braid} material={material} position={[0, -0.17, 0]} />
            </group>
          ))}
        </>
      );
  }
};

/**
 * The reader, seen from behind in the third-person camera. Built from a few
 * dozen primitives in the same low-poly key as the chair and the plants, so it
 * reads as a person at a glance without pretending to be a character model.
 *
 * Presentational: it reads `body` and draws. Nothing here moves the reader.
 */
export const Avatar = ({ body, look, visible, reducedMotion = false }: AvatarProps) => {
  const { skin, hair, hairStyle, top, bottom } = look;
  const geometries = avatarGeometries();

  // One set per look, not per mesh. A colour change replaces the set and
  // frees the old one; a new hairstyle reuses it.
  const materials = useMemo(
    () => buildMaterials(skin, hair, top, bottom),
    [skin, hair, top, bottom],
  );
  useEffect(
    () => () => {
      for (const material of Object.values(materials)) material.dispose();
    },
    [materials],
  );

  const root = useRef<THREE.Group>(null);
  const hips = useRef<THREE.Group>(null);
  const spine = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const leftHip = useRef<THREE.Group>(null);
  const rightHip = useRef<THREE.Group>(null);
  const leftKnee = useRef<THREE.Group>(null);
  const rightKnee = useRef<THREE.Group>(null);
  const leftAnkle = useRef<THREE.Group>(null);
  const rightAnkle = useRef<THREE.Group>(null);
  const leftShoulder = useRef<THREE.Group>(null);
  const rightShoulder = useRef<THREE.Group>(null);
  const leftElbow = useRef<THREE.Group>(null);
  const rightElbow = useRef<THREE.Group>(null);

  /** Per-frame values live here, never in state. */
  const motion = useRef({ phase: 0, stride: 0, breath: 0 });

  useFrame((_, frameDelta) => {
    const group = root.current;
    const state = body.current;
    if (!visible || !group || !state) return;
    if (
      !hips.current ||
      !spine.current ||
      !head.current ||
      !leftHip.current ||
      !rightHip.current ||
      !leftKnee.current ||
      !rightKnee.current ||
      !leftAnkle.current ||
      !rightAnkle.current ||
      !leftShoulder.current ||
      !rightShoulder.current ||
      !leftElbow.current ||
      !rightElbow.current
    ) {
      return;
    }

    // A tab coming back from the background hands over seconds at once.
    const delta = Math.min(frameDelta, 0.1);
    group.position.set(state.x, 0, state.z);
    group.rotation.y = state.heading;

    const kneel = eased(state.posture);
    const m = motion.current;

    // The swing follows speed but eases, so stopping lets the legs come
    // together rather than snapping straight. Kneeling, the reader shuffles.
    const wanted = reducedMotion ? 0 : Math.min(1, state.speed / FULL_STRIDE_SPEED) * (1 - kneel);
    m.stride = reducedMotion
      ? 0
      : m.stride + (wanted - m.stride) * (1 - Math.exp(-STRIDE_EASE * delta));
    // Phase advances with distance, not time, so feet do not skate.
    m.phase = (m.phase + ((Math.abs(state.speed) * delta) / STRIDE_LENGTH) * TAU) % TAU;
    m.breath = reducedMotion ? 0 : (m.breath + delta * BREATH_RATE) % TAU;

    const swing = Math.sin(m.phase) * m.stride;
    const lift = Math.cos(m.phase) * m.stride;

    // Legs. Positive x-rotation swings a hanging limb forward, towards -z; the
    // leg swinging forward bends its knee to clear the floor.
    const thigh = KNEEL_THIGH * kneel;
    const knee = KNEEL_KNEE * kneel;
    const leftThigh = thigh + LEG_SWING * swing;
    const rightThigh = thigh - LEG_SWING * swing;
    const leftKneeBend = knee - KNEE_LIFT * Math.max(0, lift);
    const rightKneeBend = knee - KNEE_LIFT * Math.max(0, -lift);
    leftHip.current.rotation.x = leftThigh;
    rightHip.current.rotation.x = rightThigh;
    leftKnee.current.rotation.x = leftKneeBend;
    rightKnee.current.rotation.x = rightKneeBend;
    leftAnkle.current.rotation.x = KNEEL_ANKLE * kneel;
    rightAnkle.current.rotation.x = KNEEL_ANKLE * kneel;

    hips.current.position.y = Math.max(
      legReach(leftThigh, leftKneeBend),
      legReach(rightThigh, rightKneeBend),
    );

    // Upper body. Negative x-rotation leans it forward; the head tips back up
    // against the lean so a kneeling reader is looking at the shelf, not the floor.
    spine.current.rotation.x = KNEEL_LEAN * kneel - WALK_LEAN * m.stride;
    spine.current.position.y = BREATH_LIFT * Math.sin(m.breath) * (1 - m.stride);
    head.current.rotation.x = KNEEL_NOD * kneel;

    // Arms swing against the legs on the same side.
    const arm = KNEEL_ARM * kneel;
    leftShoulder.current.rotation.x = arm - ARM_SWING * swing;
    rightShoulder.current.rotation.x = arm + ARM_SWING * swing;
    const elbow = REST_ELBOW + KNEEL_ELBOW * kneel + 0.25 * m.stride;
    leftElbow.current.rotation.x = elbow;
    rightElbow.current.rotation.x = elbow;
  });

  return (
    // `dispose={null}`: the geometries are shared, so unmounting one avatar
    // (or one hairstyle) must not free buffers another is drawing.
    <group ref={root} visible={visible} dispose={null}>
      <group ref={hips} position={[0, HIP_HEIGHT, 0]}>
        <Part
          geometry={geometries.pelvis}
          material={materials.bottom}
          position={[0, 0.02, 0]}
          scale={[1, 1, 0.75]}
        />
        <Leg
          side={-1}
          geometries={geometries}
          materials={materials}
          hipRef={leftHip}
          kneeRef={leftKnee}
          ankleRef={leftAnkle}
        />
        <Leg
          side={1}
          geometries={geometries}
          materials={materials}
          hipRef={rightHip}
          kneeRef={rightKnee}
          ankleRef={rightAnkle}
        />

        <group ref={spine}>
          <Part
            geometry={geometries.torso}
            material={materials.top}
            position={[0, 0.34, 0]}
            scale={[1.15, 1, 0.75]}
          />
          <Arm
            side={-1}
            geometries={geometries}
            materials={materials}
            shoulderRef={leftShoulder}
            elbowRef={leftElbow}
          />
          <Arm
            side={1}
            geometries={geometries}
            materials={materials}
            shoulderRef={rightShoulder}
            elbowRef={rightElbow}
          />
          <Part geometry={geometries.neck} material={materials.skin} position={[0, 0.66, 0]} />

          <group ref={head} position={[0, NECK_Y, 0]}>
            <Part
              geometry={geometries.head}
              material={materials.skin}
              position={[0, 0.08, 0]}
              scale={[1, 1.1, 1.02]}
            />
            {/* Eyes on the -z face, so which way the figure faces is never in doubt. */}
            <Part
              geometry={geometries.eye}
              material={materials.eye}
              position={[-0.038, 0.09, -0.098]}
            />
            <Part
              geometry={geometries.eye}
              material={materials.eye}
              position={[0.038, 0.09, -0.098]}
            />
            <Hair style={hairStyle} geometries={geometries} material={materials.hair} />
          </group>
        </group>
      </group>
    </group>
  );
};
