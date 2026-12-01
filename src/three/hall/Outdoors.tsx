import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { SkyLook } from '@/models';
import { hashString } from '@/utils/hash';

export interface OutdoorsProps {
  look: SkyLook;
  /** 0 at night, 1 in full day. */
  daylight: number;
}

const TREES = 70;
const unit = (seed: string) => (hashString(seed) % 10000) / 10000;

const ground = new THREE.MeshBasicMaterial({ color: '#2a3324', fog: false });
const trees = new THREE.MeshBasicMaterial({ color: '#1d2a1e', fog: false });
const treeGeometry = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
const scratch = new THREE.Object3D();
const colour = new THREE.Color();

/**
 * What the windows look out on: lawn running out to a ring of trees, under the
 * sky dome. Unlit on purpose - it is only ever seen through glass and from a
 * distance, and lighting it would mean letting the sun light everything
 * outside, shadows and all, for a strip of green at the bottom of a window.
 * Its colour follows the sky instead.
 */
export const Outdoors = ({ look, daylight }: OutdoorsProps) => {
  const ref = useRef<THREE.InstancedMesh>(null);

  const placements = useMemo(
    () =>
      Array.from({ length: TREES }, (_, index) => {
        const angle = (index / TREES) * Math.PI * 2 + unit(`tree:${index}:a`) * 0.08;
        const radius = 24 + unit(`tree:${index}:r`) * 10;
        return {
          x: Math.cos(angle) * radius,
          z: Math.sin(angle) * radius,
          height: 5 + unit(`tree:${index}:h`) * 7,
          width: 1.6 + unit(`tree:${index}:w`) * 1.4,
        };
      }),
    [],
  );

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    placements.forEach((tree, index) => {
      scratch.position.set(tree.x, -0.1, tree.z);
      scratch.scale.set(tree.width, tree.height, tree.width);
      scratch.updateMatrix();
      mesh.setMatrixAt(index, scratch.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [placements]);

  // Grass and trees go grey with the haze and dark with the night.
  useLayoutEffect(() => {
    const light = 0.12 + daylight * 0.88;
    ground.color.set('#56704a').multiplyScalar(light).lerp(colour.set(look.hazeColor), 0.35);
    trees.color.set('#2f4a33').multiplyScalar(light).lerp(colour.set(look.hazeColor), 0.45);
  }, [look.hazeColor, daylight]);

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} material={ground}>
        <ringGeometry args={[3, 60, 48]} />
      </mesh>
      <instancedMesh ref={ref} args={[treeGeometry, trees, TREES]} />
    </group>
  );
};
