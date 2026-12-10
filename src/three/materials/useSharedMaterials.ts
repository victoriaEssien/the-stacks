import * as THREE from 'three';
import { PALETTE } from './palette';
import {
  floorboardTexture,
  globeTexture,
  panelTexture,
  plasterTexture,
  woodTexture,
} from './proceduralTextures';

/**
 * Shared materials. Creating one material per mesh is the fastest way to make
 * a three.js scene slow - everything structural pulls from here instead.
 *
 * The maps are drawn once on a canvas (see `proceduralTextures`) and shared the
 * same way, so grain costs one texture per surface type rather than per mesh.
 *
 * Built once per module, not per hook call: every component asks for these, and
 * a material made per caller is exactly the per-mesh material this exists to
 * avoid.
 */
let shared: ReturnType<typeof build> | undefined;

const build = () => {
  const wood = (color: string, repeat: number, roughness = 0.75) =>
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: woodTexture(color, repeat),
      // The colour map doubles as a bump map: the grain that reads darker is
      // the grain that sits lower.
      bumpMap: woodTexture(color, repeat),
      bumpScale: 0.22,
      roughness,
      metalness: 0.02,
    });

  // Walls are built as shapes measured in metres, so their UVs are metres too:
  // one plaster tile every two metres, and one wainscot panel every 0.9.
  const plaster = plasterTexture(PALETTE.wall).clone();
  plaster.repeat.set(0.5, 0.5);
  plaster.needsUpdate = true;

  const floor = floorboardTexture(PALETTE.floor, 8, 1).clone();
  floor.needsUpdate = true;

  return {
    woodDark: wood(PALETTE.woodDark, 1),
    woodMid: wood(PALETTE.woodMid, 1),
    woodLight: wood(PALETTE.woodLight, 1, 0.62),
    /** Repeat is set per floor by `Hall`, which knows how big the floor is. */
    floor: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: floor,
      bumpMap: floor,
      bumpScale: 0.5,
      roughness: 0.7,
    }),
    rug: new THREE.MeshStandardMaterial({ color: PALETTE.rug, roughness: 1 }),
    rugTrim: new THREE.MeshStandardMaterial({ color: PALETTE.rugTrim, roughness: 1 }),
    runner: new THREE.MeshStandardMaterial({ color: PALETTE.runner, roughness: 1 }),
    wall: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: plaster,
      bumpMap: plaster,
      bumpScale: 0.2,
      roughness: 0.95,
      // The walls are the only thing between the sun and the room, so their
      // back faces have to block it as well as their fronts.
      shadowSide: THREE.DoubleSide,
    }),
    wainscot: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: panelTexture(PALETTE.woodDark),
      roughness: 0.6,
    }),
    ceiling: new THREE.MeshStandardMaterial({
      color: PALETTE.ceiling,
      roughness: 1,
      shadowSide: THREE.DoubleSide,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: PALETTE.brass,
      roughness: 0.28,
      metalness: 0.9,
    }),
    iron: new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.5, metalness: 0.6 }),
    paper: new THREE.MeshStandardMaterial({ color: PALETTE.paper, roughness: 0.95 }),
    leather: new THREE.MeshStandardMaterial({ color: PALETTE.leather, roughness: 0.55 }),
    velvet: new THREE.MeshStandardMaterial({ color: PALETTE.velvet, roughness: 0.9 }),
    cushion: new THREE.MeshStandardMaterial({ color: PALETTE.cushion, roughness: 0.95 }),
    terracotta: new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, roughness: 0.85 }),
    foliage: new THREE.MeshStandardMaterial({ color: PALETTE.foliage, roughness: 0.8 }),
    foliageDeep: new THREE.MeshStandardMaterial({ color: PALETTE.foliageDeep, roughness: 0.8 }),
    /** Banker's-lamp glass: green outside, lit from within. */
    lampGlass: new THREE.MeshStandardMaterial({
      color: PALETTE.bankerGreen,
      emissive: '#3f9a63',
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.1,
      side: THREE.DoubleSide,
    }),
    /** A lit bulb or flame. Not a light: the lights are counted, these are free. */
    bulb: new THREE.MeshBasicMaterial({ color: '#ffe2b0', toneMapped: false }),
    lampShade: new THREE.MeshStandardMaterial({
      color: '#e9d6ae',
      emissive: '#ffcf8a',
      emissiveIntensity: 0.45,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    globe: new THREE.MeshStandardMaterial({ map: globeTexture(), roughness: 0.45 }),
  };
};

const sharedMaterials = () => {
  shared ??= build();
  return shared;
};

/** A hook in name only: the materials are module-wide, so every caller gets the same ones. */
export const useSharedMaterials = () => sharedMaterials();

export type SharedMaterials = ReturnType<typeof build>;
