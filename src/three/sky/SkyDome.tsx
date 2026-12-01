import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { SkyLook, SkyState } from '@/models';
import { advanceSky, applySkyState, createSkyMaterial } from './skyMaterial';

/**
 * The sky is scenery. Without this a tap through a window would hit the inside
 * of the sphere, and tap-to-walk would set off towards the horizon.
 */
const ignoreRaycast = () => undefined;

export interface SkyDomeProps {
  state: SkyState;
  look: SkyLook;
  /**
   * Unit vector from the room towards the sun, or the moon at night - what
   * `skyLightDirection` returns. The dome draws a moon there whenever
   * `state.phase` is `night`, and a sun otherwise.
   */
  sunDirection: [number, number, number];
  /** Holds the clouds, the falling weather and the stars' twinkle still. */
  reducedMotion?: boolean;
  /** Must stay inside the camera's far plane. */
  radius?: number;
}

/**
 * Everything outside the windows, on the inside of one sphere.
 *
 * It follows the camera, so the sky has no parallax however far the reader
 * walks, and it is drawn first and writes no depth, so whatever is in the room
 * simply covers it. Only the openings in the walls let it show.
 */
export const SkyDome = ({
  state,
  look,
  sunDirection,
  reducedMotion = false,
  radius = 45,
}: SkyDomeProps) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const material = useMemo(() => createSkyMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);

  // Unpacked so a fresh array with the same numbers in it is not a change.
  const [x, y, z] = sunDirection;
  // Layout, not passive: the first frame must already show this sky, not a
  // black one that corrects itself a frame later.
  useLayoutEffect(() => {
    applySkyState(material, state, look, [x, y, z]);
  }, [material, state, look, x, y, z]);

  useFrame(({ camera }, delta) => {
    meshRef.current?.position.copy(camera.position);
    if (!reducedMotion) advanceSky(material, delta);
  });

  return (
    <mesh
      ref={meshRef}
      material={material}
      renderOrder={-1000}
      frustumCulled={false}
      raycast={ignoreRaycast}
    >
      {/* Coarse is fine: the shader normalises per fragment, see skyMaterial. */}
      <sphereGeometry args={[radius, 32, 16]} />
    </mesh>
  );
};
