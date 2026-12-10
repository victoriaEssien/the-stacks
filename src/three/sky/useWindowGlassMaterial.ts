import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SkyState } from '@/models';
import { SKY_CLOCK_WRAP_SECONDS } from './skyMaterial';

/**
 * Window glass that shows the weather on it: beads of rain and drops running
 * down, frost creeping in from the edges in snow, condensation in fog.
 *
 * Drops are placed in WORLD space, so a bead is the same size on a narrow pane
 * as a wide one and a drop crossing a glazing bar carries on in the next pane.
 * Panes are vertical, in either the XY or the ZY plane, so `x + z` runs across
 * both kinds and `y` runs down them.
 *
 * Built for one-segment planes (`<planeGeometry args={[w, h]} />`): every
 * vertex of one is a corner, which is how the shader learns the pane's size and
 * so how far the frost has crept in, in metres rather than in fractions of a
 * pane.
 */

const vertexShader = /* glsl */ `
varying vec3 vWorldPos;
varying vec2 vLocal;
varying vec2 vHalfSize;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vec2 scale = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  vLocal = position.xy * scale;
  // Every vertex of a one-segment plane is a corner, so this is the same at all
  // four and interpolates to the pane's half size.
  vHalfSize = abs(position.xy) * scale;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uRain;
uniform float uSnow;
uniform float uFog;
uniform float uNight;
uniform vec3 uTint;

varying vec3 vWorldPos;
varying vec2 vLocal;
varying vec2 vHalfSize;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Beads sitting on the glass. x: how much of a bead is here, y: its highlight.
vec2 beads(vec2 p, float cellSize, float density, float seed) {
  vec2 q = p / cellSize;
  vec2 cell = floor(q);
  vec3 r = hash32(cell + seed);
  if (r.z > density) return vec2(0.0);
  vec2 d = (fract(q) - 0.5 - (r.xy - 0.5) * 0.5) / mix(0.14, 0.3, fract(r.z * 37.0));
  d.y *= 1.15;
  float drop = 1.0 - smoothstep(0.75, 1.0, length(d));
  // Lit from above: a bright crescent at the top, the lower rim in shadow.
  return vec2(drop, drop * clamp(0.5 + 0.6 * d.y, 0.0, 1.0));
}

// At most one drop per column, sliding down and wiping a path behind it.
// x: the drop's head, y: its wet trail, z: where it has cleared the beads.
vec3 runner(vec2 p, float density) {
  float width = 0.06;
  float column = floor(p.x / width);
  float seed = hash12(vec2(column, 11.0));
  if (seed > density) return vec3(0.0);
  float speed = (0.05 + 0.12 * hash12(vec2(column, 23.0))) * (1.0 + uRain);
  float period = 0.9 + 1.2 * hash12(vec2(column, 37.0));
  // 0 at the head, rising up the trail. Increases with time, so drops fall.
  float along = mod(p.y + uTime * speed + seed * 13.0, period);
  float across = (fract(p.x / width) - 0.5) * width + sin(p.y * 31.0 + seed * 40.0) * 0.004;
  float head = 1.0 - smoothstep(0.004, 0.007, length(vec2(across, (along - 0.007) * 0.7)));
  float trailLength = 0.12 + 0.25 * seed;
  float trail = (1.0 - smoothstep(0.0008, 0.002, abs(across))) *
    (1.0 - smoothstep(0.0, trailLength, along)) * step(0.006, along);
  float wipe = (1.0 - smoothstep(0.003, 0.008, abs(across))) *
    (1.0 - smoothstep(0.0, trailLength * 1.6, along));
  return vec3(head, trail, wipe);
}

void main() {
  vec2 p = vec2(vWorldPos.x + vWorldPos.z, vWorldPos.y);
  vec2 edge = vHalfSize - abs(vLocal);
  float fromBottom = vLocal.y + vHalfSize.y;

  // Clean glass: a cool tint and a faint sheen, both stronger at night when
  // the room is brighter than outside and the glass reflects it.
  vec3 sheenColor = mix(vec3(0.85, 0.92, 1.0), vec3(1.0, 0.82, 0.62), uNight);
  float sheen = pow(0.5 + 0.5 * sin((p.x * 0.8 + p.y * 1.3) * 2.2), 6.0);
  vec3 color = mix(uTint, sheenColor, sheen);
  float alpha = 0.05 + 0.05 * uNight + sheen * (0.035 + 0.045 * uNight);

  // Condensation: patchy, and heaviest low on the pane where it gathers.
  float mist = smoothstep(0.1, 0.9, uFog) * (0.55 + 0.45 * noise(p * 6.0)) *
    mix(1.0, 1.4, 1.0 - smoothstep(0.0, 0.35, fromBottom));
  color = mix(color, vec3(0.86, 0.89, 0.92), clamp(mist, 0.0, 1.0));
  alpha += mist * 0.35;

  if (uRain > 0.0) {
    vec3 run = runner(p, 0.05 + 0.5 * uRain);
    vec2 small = beads(p, 0.018, 0.15 + 0.55 * uRain, 0.0);
    vec2 large = beads(p, 0.04, 0.08 + 0.3 * uRain, 5.3);
    float bead = max(small.x, large.x) * (1.0 - run.z);
    float highlight = max(small.y, large.y) * (1.0 - run.z);
    float water = max(bead, max(run.x, run.y * 0.6));
    // A drop is a tiny lens: darker at its rim, a spark of light on top.
    color = mix(color, vec3(0.22, 0.26, 0.3), water * 0.5);
    color = mix(color, vec3(1.0), max(highlight, run.x * 0.6) * 0.8);
    alpha += water * 0.28 + highlight * 0.2;
  }

  if (uSnow > 0.0) {
    // Frost from the edges, ragged where it crystallises, thickest in the
    // corners and along the bottom where snow sits against the frame.
    float reach = 0.03 + 0.09 * uSnow;
    float ragged = (noise(p * 40.0) + noise(p * 110.0) * 0.5 - 0.75) * 0.04;
    float sides = 1.0 - smoothstep(0.0, reach, edge.x + ragged);
    float ends = 1.0 - smoothstep(0.0, reach * 1.4, edge.y + ragged);
    float frost = clamp(max(sides, ends) + sides * ends * 0.5, 0.0, 1.0);
    // A few flakes caught on the glass, six-armed.
    vec2 q = p / 0.05;
    vec2 cell = floor(q);
    vec3 r = hash32(cell + 19.0);
    vec2 d = fract(q) - 0.5 - (r.xy - 0.5) * 0.5;
    float arms = abs(cos(3.0 * atan(d.y, d.x)));
    float flake = step(r.z, 0.08 * uSnow) *
      (1.0 - smoothstep(0.03, 0.05, length(d) / (0.55 + 0.45 * arms)));
    float ice = max(frost * (0.65 + 0.35 * noise(p * 70.0)), flake);
    color = mix(color, vec3(0.9, 0.95, 1.0), ice);
    alpha += ice * 0.55;
  }

  gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.9));
  #include <colorspace_fragment>
}
`;

const glassUniforms = () => ({
  uTime: { value: 0 },
  uRain: { value: 0 },
  uSnow: { value: 0 },
  uFog: { value: 0 },
  uNight: { value: 0 },
  uTint: { value: new THREE.Color('#dbe9f2') },
});

export type GlassUniforms = ReturnType<typeof glassUniforms>;
export type WindowGlassMaterial = THREE.ShaderMaterial & { uniforms: GlassUniforms };

export const createWindowGlassMaterial = (): WindowGlassMaterial =>
  new THREE.ShaderMaterial({
    uniforms: glassUniforms(),
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  }) as WindowGlassMaterial;

/** Sets the weather on the glass. For when the sky changes, not per frame. */
export const applyGlassState = (material: WindowGlassMaterial, state: SkyState): void => {
  const u = material.uniforms;
  u.uRain.value = state.precipitation === 'rain' ? state.precipitationIntensity : 0;
  u.uSnow.value = state.precipitation === 'snow' ? state.precipitationIntensity : 0;
  u.uFog.value = state.fog;
  u.uNight.value = 1 - Math.min(1, Math.max(0, state.daylight));
};

/**
 * ONE material for every pane in the room: call it once and hand the result to
 * each pane's mesh. Must be called inside the Canvas, since it animates itself.
 */
export const useWindowGlassMaterial = (state: SkyState, reducedMotion = false): THREE.Material => {
  const material = useMemo(() => createWindowGlassMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => {
    applyGlassState(material, state);
  }, [material, state]);

  useFrame((_, delta) => {
    // Still under reduced motion: the drops stay where they are.
    if (reducedMotion) return;
    material.uniforms.uTime.value =
      (material.uniforms.uTime.value + delta) % SKY_CLOCK_WRAP_SECONDS;
  });

  return material;
};
