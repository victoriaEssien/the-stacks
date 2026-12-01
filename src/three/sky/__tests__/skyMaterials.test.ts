import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { skyLightDirection, skyLook, skyState } from '@/utils/daylight';
import {
  applySkyState,
  advanceSky,
  createSkyMaterial,
  SKY_CLOCK_WRAP_SECONDS,
} from '../skyMaterial';
import { applyGlassState, createWindowGlassMaterial } from '../useWindowGlassMaterial';

/**
 * jsdom has no WebGL, so these cannot compile the shaders. They pin what can be
 * checked without a GPU: the materials build, every `#include` names a chunk
 * three actually has, and no identifier is a GLSL ES 3.00 reserved word, which
 * is the mistake that compiles in your head and fails on the device.
 */
const RESERVED = [
  'flat',
  'half',
  'sample',
  'filter',
  'input',
  'output',
  'active',
  'common',
  'smooth',
  'patch',
  'fixed',
];

const checkShader = (source: string) => {
  for (const [, chunk] of source.matchAll(/#include <(\w+)>/g)) {
    expect(THREE.ShaderChunk, chunk).toHaveProperty(chunk ?? '');
  }
  for (const word of RESERVED) {
    expect(source, word).not.toMatch(new RegExp(`\\b(float|vec[234]|int)\\s+${word}\\b`));
  }
  expect(source).toContain('void main()');
};

describe('sky material', () => {
  it('builds, and draws first and behind everything', () => {
    const material = createSkyMaterial();
    checkShader(material.vertexShader);
    checkShader(material.fragmentShader);
    expect(material.side).toBe(THREE.BackSide);
    expect(material.depthWrite).toBe(false);
    expect(material.fog).toBe(false);
    material.dispose();
  });

  it('takes a sky without allocating, and only shows the moon at night', () => {
    const material = createSkyMaterial();
    const colour = material.uniforms.uSkyTop.value;

    const noon = skyState(12.5);
    applySkyState(material, noon, skyLook(noon), skyLightDirection(noon));
    expect(material.uniforms.uSkyTop.value).toBe(colour);
    expect(material.uniforms.uSunVisible.value).toBeGreaterThan(0.9);
    expect(material.uniforms.uMoonVisible.value).toBe(0);

    const night = skyState(1);
    applySkyState(material, night, skyLook(night), skyLightDirection(night));
    expect(material.uniforms.uSunVisible.value).toBe(0);
    expect(material.uniforms.uMoonVisible.value).toBeGreaterThan(0.9);
    expect(material.uniforms.uSunDirection.value.length()).toBeCloseTo(1);

    // The moon is fading in from nothing at the moment it takes over.
    const nightfall = skyState(19.25 + 1e-6);
    applySkyState(material, nightfall, skyLook(nightfall), skyLightDirection(nightfall));
    expect(material.uniforms.uMoonVisible.value).toBeLessThan(0.01);
  });

  it('wraps its fast clock and drifts its clouds', () => {
    const material = createSkyMaterial();
    advanceSky(material, SKY_CLOCK_WRAP_SECONDS - 1);
    advanceSky(material, 2);
    expect(material.uniforms.uTime.value).toBeCloseTo(1);
    expect(material.uniforms.uCloudOffset.value.x).toBeGreaterThan(0);
  });
});

describe('window glass material', () => {
  it('builds as see-through glass', () => {
    const material = createWindowGlassMaterial();
    checkShader(material.vertexShader);
    checkShader(material.fragmentShader);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(THREE.DoubleSide);
    material.dispose();
  });

  it('puts the weather on the glass', () => {
    const material = createWindowGlassMaterial();
    applyGlassState(material, skyState(12, undefined, { condition: 'storm' }));
    expect(material.uniforms.uRain.value).toBe(1);
    expect(material.uniforms.uSnow.value).toBe(0);

    applyGlassState(material, skyState(1, undefined, { condition: 'snow' }));
    expect(material.uniforms.uRain.value).toBe(0);
    expect(material.uniforms.uSnow.value).toBeGreaterThan(0);
    expect(material.uniforms.uNight.value).toBe(1);
  });
});
