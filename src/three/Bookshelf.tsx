import type { ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CASE_PANEL } from '@/utils/roomLayout';
import { DEFAULT_SHELF_CONFIG, shelfSurfaceY, type ShelfConfig } from '@/utils/shelfLayout';
import { useSharedMaterials } from './materials/useSharedMaterials';

export interface BookshelfProps {
  config?: ShelfConfig;
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** Books belonging to this case, already positioned in case-local space. */
  children?: ReactNode;
}

interface CaseGeometry {
  /** Side panels, in the dark wood. */
  sides: THREE.BufferGeometry;
  back: THREE.BufferGeometry;
  /** Shelf boards and the top, in the light wood. */
  boards: THREE.BufferGeometry;
}

const GEOMETRY = new Map<string, CaseGeometry>();

const part = (width: number, height: number, depth: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(width, height, depth).translate(x, y, z);

/**
 * One merged geometry per material, shared by every case with the same config.
 *
 * A hall holds dozens of identical bookcases. Built from separate boxes each
 * one cost ten draw calls; merged, it costs three, and the geometry is uploaded
 * to the GPU once for all of them.
 */
const caseGeometry = (config: ShelfConfig): CaseGeometry => {
  const key = JSON.stringify(config);
  const existing = GEOMETRY.get(key);
  if (existing) return existing;

  const outerWidth = config.shelfWidth + CASE_PANEL * 2;
  const outerHeight = shelfSurfaceY(config.shelvesPerCase, config) + 0.06;
  const depth = config.shelfDepth;

  const built: CaseGeometry = {
    sides: mergeGeometries(
      [-1, 1].map((side) =>
        part(
          CASE_PANEL,
          outerHeight,
          depth,
          side * (config.shelfWidth / 2 + CASE_PANEL / 2),
          outerHeight / 2,
          0,
        ),
      ),
    ),
    back: part(outerWidth, outerHeight, 0.02, 0, outerHeight / 2, -depth / 2 + 0.01),
    boards: mergeGeometries([
      part(outerWidth + 0.05, CASE_PANEL, depth + 0.03, 0, outerHeight + CASE_PANEL / 2, 0),
      ...Array.from({ length: config.shelvesPerCase + 1 }, (_, index) =>
        part(
          config.shelfWidth,
          CASE_PANEL,
          depth,
          0,
          shelfSurfaceY(index, config) - CASE_PANEL / 2,
          0,
        ),
      ),
    ]),
  };
  GEOMETRY.set(key, built);
  return built;
};

/**
 * A single bookcase. Its origin is the centre of its footprint, which is what
 * `layOutBooks` produces coordinates against.
 */
export const Bookshelf = ({
  config = DEFAULT_SHELF_CONFIG,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  children,
}: BookshelfProps) => {
  const materials = useSharedMaterials();
  const geometry = caseGeometry(config);

  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={geometry.sides} material={materials.woodDark} castShadow receiveShadow />
      <mesh geometry={geometry.back} material={materials.woodMid} receiveShadow />
      <mesh geometry={geometry.boards} material={materials.woodLight} castShadow receiveShadow />
      {children}
    </group>
  );
};
