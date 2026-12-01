import { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { SkyLook } from '@/models';
import type { LibraryPlan } from '@/utils/roomLayout';
import { PALETTE } from '../materials/palette';

export interface LibraryLightingProps {
  plan: LibraryPlan;
  look: SkyLook;
  /** Unit vector from the room towards the sun or moon. */
  lightDirection: [number, number, number];
  /** Smaller shadow map on a phone. */
  lowPower?: boolean;
}

/**
 * Daylight through the windows, lamplight inside.
 *
 * ONE shadow-casting light, and it is the sky: the sun by day and the moon by
 * night, shining in through the openings in the walls. The walls and ceiling
 * cast its shadows, so what reaches the floor is a pool of light the shape of
 * each window, sliding across the boards as the day goes on. The lamps are
 * point lights without shadows - shadow maps are the most expensive thing in
 * a scene this size, and a second one buys little in a room lit this way.
 *
 * The lamps themselves are counted: a desk lamp, a floor lamp and one light
 * per chandelier, capped by the plan. Bulbs and glowing glass are emissive and
 * cost nothing.
 */
export const LibraryLighting = ({
  plan,
  look,
  lightDirection,
  lowPower = false,
}: LibraryLightingProps) => {
  const { room } = plan;
  const sun = useMemo(() => new THREE.DirectionalLight(), []);

  useLayoutEffect(() => {
    const distance = 30;
    sun.position.set(
      lightDirection[0] * distance,
      lightDirection[1] * distance,
      lightDirection[2] * distance,
    );
    sun.target.position.set(0, 0, 0);
    sun.target.updateMatrixWorld();
  }, [sun, lightDirection]);

  useLayoutEffect(() => {
    const half = Math.max(room.width, room.depth) / 2 + 2;
    const camera = sun.shadow.camera;
    camera.left = -half;
    camera.right = half;
    camera.top = half;
    camera.bottom = -half;
    camera.near = 5;
    camera.far = 60;
    camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }, [sun, room.width, room.depth, lowPower]);

  const lamp = PALETTE.lampWarm;
  const chandelier = 9 * look.lampIntensity;

  return (
    <>
      <ambientLight intensity={look.ambientIntensity} color={look.ambientColor} />
      <hemisphereLight
        args={[look.hemisphereSky, look.hemisphereGround, look.hemisphereIntensity]}
      />

      <primitive object={sun} intensity={look.sunIntensity} color={look.sunColor} castShadow />
      <primitive object={sun.target} />

      {plan.chandeliers.map((position, index) => (
        <pointLight
          key={index}
          position={[position[0], position[1] - 0.3, position[2]]}
          intensity={chandelier}
          distance={11}
          decay={1.6}
          color={lamp}
        />
      ))}

      {/* The reading nook's standard lamp. */}
      <pointLight
        position={[plan.nook.floorLamp.position[0], 1.5, plan.nook.floorLamp.position[2]]}
        intensity={2.6 * look.lampIntensity}
        distance={5}
        decay={2}
        color={lamp}
      />
    </>
  );
};
