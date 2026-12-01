import type { SkyState } from '@/models';

/**
 * Which way the light comes in through the windows.
 *
 * The hall is oriented so the sun crosses its LEFT side: morning light comes in
 * low from the front-left and reaches far across the floor, noon light drops
 * steeply into the left-hand alcoves, and evening light slants in from the
 * back-left. At night the same windows let in the moon. Between the two the
 * direction eases across rather than jumping, because the light is dim then and
 * a patch of it hopping across the floor would be the only thing anyone saw.
 *
 * Returns a unit vector pointing FROM the room TOWARDS the light. Pure.
 */

const MOON: [number, number, number] = normalise([-0.62, 0.66, -0.42]);

function normalise(v: [number, number, number]): [number, number, number] {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** The sun's own direction, ignoring whether it is up. */
export const sunVector = (
  sky: Pick<SkyState, 'sunElevation' | 'sunProgress'>,
): [number, number, number] => {
  // Never quite on the horizon: a light skimming the floor through a window
  // two metres up would land nowhere visible.
  const elevation = Math.max(0.12, sky.sunElevation);
  const sweep = 0.75 * (1 - 2 * sky.sunProgress);
  const flat = Math.cos(elevation);
  return normalise([-0.85 * flat, Math.sin(elevation), sweep * flat]);
};

export const lightDirection = (
  sky: Pick<SkyState, 'sunElevation' | 'sunProgress' | 'daylight'>,
): [number, number, number] => {
  const sun = sunVector(sky);
  const t = smoothstep(0.05, 0.4, sky.daylight);
  return normalise([
    MOON[0] + (sun[0] - MOON[0]) * t,
    MOON[1] + (sun[1] - MOON[1]) * t,
    MOON[2] + (sun[2] - MOON[2]) * t,
  ]);
};
