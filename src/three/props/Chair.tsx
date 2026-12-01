import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { useSharedMaterials } from '../materials/useSharedMaterials';

export interface ChairProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
}

const SEAT_H = 0.42;
const SEAT_W = 0.56;
const SEAT_D = 0.52;

/**
 * Merged once for every chair in the hall: the leather in one geometry, the
 * legs in another. A hall seats a dozen of these, and drawn as separate boxes
 * each one cost seven draw calls (fourteen with its shadow).
 */
const GEOMETRY = (() => {
  const leather = mergeGeometries([
    new THREE.BoxGeometry(SEAT_W, 0.13, SEAT_D).translate(0, SEAT_H, 0),
    new THREE.BoxGeometry(SEAT_W, 0.62, 0.11)
      .rotateX(-0.12)
      .translate(0, SEAT_H + 0.34, -SEAT_D / 2 + 0.06),
    ...[-1, 1].map((side) =>
      new THREE.BoxGeometry(0.09, 0.19, SEAT_D * 0.82).translate(
        side * (SEAT_W / 2 - 0.03),
        SEAT_H + 0.16,
        0.02,
      ),
    ),
  ]);
  const legs = mergeGeometries(
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].map(([sx, sz]) =>
      new THREE.BoxGeometry(0.05, SEAT_H - 0.06, 0.05).translate(
        sx! * (SEAT_W / 2 - 0.07),
        SEAT_H / 2 - 0.03,
        sz! * (SEAT_D / 2 - 0.07),
      ),
    ),
  );
  return { leather, legs };
})();

/**
 * A low leather reading chair. Its seat faces +z, so a rotation turns it to
 * face whatever it is drawn up to.
 */
export const Chair = ({ position = [0, 0, 0], rotation = [0, 0, 0] }: ChairProps) => {
  const materials = useSharedMaterials();
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={GEOMETRY.leather} material={materials.leather} castShadow receiveShadow />
      <mesh geometry={GEOMETRY.legs} material={materials.woodDark} castShadow />
    </group>
  );
};
