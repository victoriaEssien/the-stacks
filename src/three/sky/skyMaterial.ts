import * as THREE from 'three';
import type { SkyLook, SkyState } from '@/models';
import { TWILIGHT_DIP } from '@/utils/daylight';

/**
 * The sky, drawn in one shader on the inside of a sphere around the camera.
 *
 * Everything is procedural - gradient, sun, moon, stars, clouds, weather and a
 * low line of distant land - so the repo stays asset-free and the sky is one
 * draw call. It is only ever seen through the hall's windows, which look out
 * level, so most of the care goes into the few degrees either side of the
 * horizon.
 *
 * Kept apart from `SkyDome` so the material can be constructed in a test
 * without a renderer.
 */

/**
 * The fast effects (rain, snow, twinkling) run on a clock that wraps hourly. A
 * float32 clock that has run all day can no longer place a raindrop precisely,
 * and a reshuffle of random streaks once an hour is invisible. Clouds drift on
 * their own offset, accumulated on the CPU, because a jump in THEM would show.
 */
export const SKY_CLOCK_WRAP_SECONDS = 3600;

/** How fast the cloud deck drifts, in noise units per second. */
const CLOUD_DRIFT: readonly [number, number] = [0.006, 0.0022];

const vertexShader = /* glsl */ `
varying vec3 vDirection;

void main() {
  // The sphere is centred on the camera, so a vertex's own position IS the
  // direction it is seen in. Interpolated across a flat facet and normalised
  // per fragment, that is exact, so the sphere can be coarse.
  vDirection = position;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform vec2 uCloudOffset;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uHaze;
uniform vec3 uSunColor;
uniform vec3 uSunDirection;
uniform vec2 uSunHorizontal;
uniform float uSunVisible;
uniform float uMoonVisible;
uniform float uGlow;
uniform float uDaylight;
uniform float uCloudCover;
uniform float uStars;
uniform float uFog;
uniform float uRain;
uniform float uSnow;

varying vec3 vDirection;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float TAU = 6.28318530718;

// Dave Hoskins' sine-free hashes: stable across GPUs, unlike fract(sin()).
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amplitude * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    amplitude *= 0.5;
  }
  return sum;
}

// Thin streaks in one depth of rain. 'u' runs once round the horizon.
float rainLayer(float u, float up, float columns, float speed, float density) {
  float x = u * columns + up * 5.0;
  float column = floor(x);
  // Hashed modulo the column count, so the seam behind the viewer matches up.
  float seed = hash12(vec2(mod(column, columns), columns));
  if (seed > density) return 0.0;
  float fx = fract(x) - 0.5;
  float y = fract(up * 7.0 + uTime * speed * (0.8 + 0.4 * seed) + seed * 9.0);
  return (1.0 - smoothstep(0.0, 0.09, abs(fx))) * smoothstep(0.0, 0.08, y) *
    (1.0 - smoothstep(0.1, 0.45, y));
}

// Flakes in one depth of snow, swaying as they fall.
float snowLayer(float u, float up, float columns, float rows, float speed) {
  vec2 p = vec2(u * columns, up * rows + uTime * speed);
  p.x += sin(p.y * 0.6 + uTime * 0.5) * 0.3;
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  cell.x = mod(cell.x, columns);
  float seed = hash12(cell + rows);
  if (seed > 0.35 + 0.4 * uSnow) return 0.0;
  vec2 centre = (vec2(seed, hash12(cell + 7.7)) - 0.5) * 0.6;
  return 1.0 - smoothstep(0.03, 0.13, length(f - centre));
}

void main() {
  vec3 dir = normalize(vDirection);
  float up = dir.y;
  // Round the horizon. (Not "flat": that is a reserved word in GLSL ES 3.00.)
  vec2 ring = dir.xz / max(length(dir.xz), 1e-4);

  // --- The clear sky: a broad horizon band giving way to the zenith colour.
  vec3 color = mix(uSkyHorizon, uSkyTop, pow(smoothstep(0.0, 0.7, max(up, 0.0)), 0.8));

  // Dawn and dusk light the horizon on the sun's side most.
  float facing = 0.5 + 0.5 * dot(ring, uSunHorizontal);
  color += uSunColor * uGlow * exp(-max(up, 0.0) * 7.0) * pow(facing, 3.0) * 0.45;

  // --- Stars, on a grid of cells around the sphere: one star in a few.
  vec3 starCell = floor(dir * 220.0);
  vec3 starLocal = fract(dir * 220.0) - 0.5;
  float starSeed = hash13(starCell);
  float star = step(0.986, starSeed) *
    (1.0 - smoothstep(0.0, 0.24, length(starLocal - (hash33(starCell) - 0.5) * 0.6)));
  float twinkle = 0.72 + 0.28 * sin(uTime * (1.3 + starSeed * 2.7) + starSeed * 61.0);
  float magnitude = 0.35 + 0.65 * (starSeed - 0.986) / 0.014;
  vec3 sky = color;
  float starLight = star * twinkle * magnitude * uStars * smoothstep(0.02, 0.2, up);

  // --- Sun and moon. At night the direction uniform is the moon's.
  float toward = dot(dir, uSunDirection);
  float sunDisc = smoothstep(0.99972, 0.99984, toward);
  // White-hot overhead, but low enough near the horizon to stay orange.
  float sunHeat = mix(1.2, 6.0, smoothstep(0.05, 0.35, uSunDirection.y));
  float sunHalo = pow(max(toward, 0.0), 80.0) * 0.4 + pow(max(toward, 0.0), 8.0) * 0.1;
  float moonDisc = smoothstep(0.99978, 0.99987, toward);
  // The moon's face, in its own plane, so the maria do not smear into stripes
  // when it stands due east or west. Never vertical, so the cross is safe.
  vec3 moonRight = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDirection));
  vec3 moonUp = cross(uSunDirection, moonRight);
  vec2 moonFace = vec2(dot(dir, moonRight), dot(dir, moonUp)) * 120.0;
  float moonMaria = 0.8 + 0.2 * noise(moonFace + 3.0);
  float moonHalo = pow(max(toward, 0.0), 300.0) * 0.12;

  // --- Clouds, projected onto a flat deck overhead so they crowd together
  // towards the horizon the way real ones do.
  vec2 deck = dir.xz / (max(up, 0.0) + 0.08);
  float density = fbm(deck * 0.9 + uCloudOffset);
  float threshold = mix(0.72, 0.12, uCloudCover);
  float cloud = smoothstep(threshold, threshold + 0.22, density) * smoothstep(-0.02, 0.2, up);
  float body = fbm(deck * 1.9 + uCloudOffset * 1.6 + 7.3);

  float skyLuma = dot(uSkyHorizon, LUMA);
  vec3 cloudLit = vec3(skyLuma * 1.35 + 0.015);
  cloudLit = mix(cloudLit, uSunColor * (skyLuma * 1.5 + 0.04), uGlow * 0.6);
  vec3 cloudColor = cloudLit * mix(1.0, mix(0.55, 0.8, uDaylight), smoothstep(0.35, 0.75, body));
  // A silver edge on the side towards the sun, and a faint one for the moon.
  cloudColor += uSunColor * pow(max(toward, 0.0), 10.0) * (0.3 * uSunVisible + 0.04 * uMoonVisible);

  // Through cloud the sun is a bright smudge, not a disc.
  sky += starLight * (1.0 - cloud) * vec3(0.9, 0.93, 1.0);
  sky += uSunColor * (sunDisc * sunHeat * (1.0 - cloud * 0.95) + sunHalo * (1.0 - cloud * 0.6)) *
    uSunVisible;
  sky += (vec3(0.86, 0.88, 0.94) * moonDisc * moonMaria + vec3(0.5, 0.6, 0.8) * moonHalo) *
    uMoonVisible * (1.0 - cloud * 0.95);
  color = mix(sky, cloudColor, cloud * 0.92);

  // --- Distant land: a low ridge with trees along it, so a window at eye
  // level looks out at a landscape rather than at a coloured gradient.
  // Sampled on the horizon's own circle, so it has no seam.
  float ridge = 0.008 + 0.05 * fbm(ring * 2.6 + 4.0) + 0.012 * noise(ring * 70.0);
  float land = 1.0 - smoothstep(ridge - 0.0025, ridge + 0.0025, up);
  // Dark and faintly green: any lighter and it reads as a sea of haze.
  vec3 landColor = mix(uSkyHorizon * 0.12, uHaze, 0.18) * vec3(0.85, 1.0, 0.8);
  landColor = mix(landColor, vec3(dot(uHaze, LUMA) * 1.05), uSnow * 0.55);
  landColor *= 1.0 - 0.25 * smoothstep(0.0, 0.3, -up);
  color = mix(color, landColor, land);

  // --- Haze: always a little on the horizon, so the land's edge is soft, and
  // as much as the fog says everywhere else.
  color = mix(color, uHaze, 0.22 * exp(-abs(up) * 16.0));
  color = mix(color, uHaze, uFog * (1.0 - 0.45 * smoothstep(0.0, 0.7, up)));

  // --- Weather falling past the window, lit by whatever the sky is.
  float fallingLight = 0.25 + 0.75 * uDaylight;
  float overhead = 1.0 - smoothstep(0.45, 0.85, up);
  float u = atan(dir.z, dir.x) / TAU + 0.5;
  if (uRain > 0.0) {
    float streaks = rainLayer(u, up, 520.0, 5.5, 0.25 + 0.5 * uRain) * 0.6 +
      rainLayer(u, up, 260.0, 7.5, 0.15 + 0.4 * uRain);
    color += vec3(0.55, 0.6, 0.66) * streaks * overhead * uRain * 0.09 * fallingLight;
  }
  if (uSnow > 0.0) {
    float flakes = snowLayer(u, up, 260.0, 36.0, 0.5) * 0.6 + snowLayer(u, up, 130.0, 18.0, 0.8);
    color = mix(color, vec3(0.92, 0.94, 0.97) * (0.2 + 0.8 * uDaylight), flakes * overhead * uSnow * 0.8);
  }

  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
  // Dither, or a dusk gradient bands visibly in eight bits.
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;

const skyUniforms = () => ({
  uTime: { value: 0 },
  uCloudOffset: { value: new THREE.Vector2() },
  uSkyTop: { value: new THREE.Color() },
  uSkyHorizon: { value: new THREE.Color() },
  uHaze: { value: new THREE.Color() },
  uSunColor: { value: new THREE.Color() },
  uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
  uSunHorizontal: { value: new THREE.Vector2(1, 0) },
  uSunVisible: { value: 0 },
  uMoonVisible: { value: 0 },
  uGlow: { value: 0 },
  uDaylight: { value: 0 },
  uCloudCover: { value: 0 },
  uStars: { value: 0 },
  uFog: { value: 0 },
  uRain: { value: 0 },
  uSnow: { value: 0 },
});

export type SkyUniforms = ReturnType<typeof skyUniforms>;
export type SkyMaterial = THREE.ShaderMaterial & { uniforms: SkyUniforms };

export const createSkyMaterial = (): SkyMaterial =>
  new THREE.ShaderMaterial({
    uniforms: skyUniforms(),
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    // The colours were chosen as the colours to show. Tone mapping would grey
    // a noon sky into the same flat tone as the walls around the window.
    toneMapped: false,
  }) as SkyMaterial;

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Points the material at a new sky. Cheap, but meant for when the sky changes, not per frame. */
export const applySkyState = (
  material: SkyMaterial,
  state: SkyState,
  look: SkyLook,
  sunDirection: readonly [number, number, number],
): void => {
  const u = material.uniforms;
  u.uSkyTop.value.set(look.skyTop);
  u.uSkyHorizon.value.set(look.skyHorizon);
  u.uHaze.value.set(look.hazeColor);
  u.uSunColor.value.set(look.sunColor);

  const [x, y, z] = sunDirection;
  u.uSunDirection.value.set(x, y, z).normalize();
  const flat = Math.hypot(x, z);
  if (flat > 1e-4) u.uSunHorizontal.value.set(x / flat, z / flat);

  const daylight = Math.min(1, Math.max(0, state.daylight));
  // The disc sinks out of sight as the sun reaches the horizon.
  u.uSunVisible.value = state.phase === 'night' ? 0 : smoothstep(0, 0.06, state.sunElevation);
  // The moon takes over the direction as night begins (see `skyLightDirection`)
  // and fades in from nothing there, so the hand-over cannot be seen.
  u.uMoonVisible.value =
    state.phase === 'night'
      ? smoothstep(TWILIGHT_DIP, TWILIGHT_DIP + 0.12, -state.sunElevation)
      : 0;
  u.uGlow.value = 4 * daylight * (1 - daylight);
  u.uDaylight.value = daylight;
  u.uCloudCover.value = state.cloudCover;
  u.uStars.value = look.starVisibility;
  u.uFog.value = state.fog;
  u.uRain.value = state.precipitation === 'rain' ? state.precipitationIntensity : 0;
  u.uSnow.value = state.precipitation === 'snow' ? state.precipitationIntensity : 0;
};

/** One frame of motion. Allocates nothing. */
export const advanceSky = (material: SkyMaterial, delta: number): void => {
  const u = material.uniforms;
  u.uTime.value = (u.uTime.value + delta) % SKY_CLOCK_WRAP_SECONDS;
  u.uCloudOffset.value.x += CLOUD_DRIFT[0] * delta;
  u.uCloudOffset.value.y += CLOUD_DRIFT[1] * delta;
};
