import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BookcasePlacement } from '@/utils/roomLayout';
import type { DecorItem, DecorKind } from '@/utils/shelfDecor';
import { useSharedMaterials, type SharedMaterials } from '../materials/useSharedMaterials';

export interface ShelfDecorProps {
  items: readonly DecorItem[];
  cases: readonly BookcasePlacement[];
}

/** Glazes and prints, so a row of vases is not a row of clones. */
const TINTS = ['#2f5d62', '#9c4f3a', '#d8cfb8', '#4a4566'].map((hex) => new THREE.Color(hex));

interface Part {
  geometry: THREE.BufferGeometry;
  material: (materials: SharedMaterials) => THREE.Material;
  /** Takes the item's tint through instance colour. */
  tinted?: boolean;
}

const tintedCeramic = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 });

const vaseProfile = [
  [0, 0],
  [0.045, 0],
  [0.06, 0.05],
  [0.065, 0.1],
  [0.04, 0.16],
  [0.03, 0.2],
  [0.038, 0.22],
].map(([x, y]) => new THREE.Vector2(x, y));

/**
 * Each ornament as one or two parts, every part one geometry. Instanced, so the
 * whole hall's ornaments cost about ten draw calls however many there are.
 */
const PARTS: Record<DecorKind, Part[]> = {
  plant: [
    {
      geometry: new THREE.CylinderGeometry(0.06, 0.045, 0.1, 10).translate(0, 0.05, 0),
      material: (m) => m.terracotta,
    },
    {
      geometry: new THREE.IcosahedronGeometry(0.1, 0).scale(1, 0.9, 0.8).translate(0, 0.17, 0),
      material: (m) => m.foliage,
    },
  ],
  vase: [
    {
      geometry: new THREE.LatheGeometry(vaseProfile, 14),
      material: () => tintedCeramic,
      tinted: true,
    },
  ],
  candles: [
    {
      geometry: mergeGeometries(
        [-0.055, 0.055].flatMap((x) => [
          new THREE.CylinderGeometry(0.035, 0.042, 0.02, 12).translate(x, 0.01, 0),
          new THREE.CylinderGeometry(0.01, 0.014, 0.13, 8).translate(x, 0.085, 0),
          new THREE.CylinderGeometry(0.022, 0.016, 0.02, 10).translate(x, 0.16, 0),
        ]),
      ),
      material: (m) => m.brass,
    },
    {
      geometry: mergeGeometries(
        [-0.055, 0.055].map((x) =>
          new THREE.CylinderGeometry(0.011, 0.011, 0.1, 8).translate(x, 0.22, 0),
        ),
      ),
      material: (m) => m.paper,
    },
  ],
  frame: [
    {
      geometry: new THREE.BoxGeometry(0.2, 0.26, 0.018).rotateX(-0.16).translate(0, 0.13, -0.02),
      material: (m) => m.woodDark,
    },
    {
      geometry: new THREE.PlaneGeometry(0.15, 0.2).rotateX(-0.16).translate(0, 0.13, -0.008),
      material: () => tintedCeramic,
      tinted: true,
    },
  ],
  jar: [
    {
      geometry: mergeGeometries([
        new THREE.CylinderGeometry(0.05, 0.046, 0.12, 14).translate(0, 0.06, 0),
        new THREE.SphereGeometry(0.03, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.12, 0),
      ]),
      material: () => tintedCeramic,
      tinted: true,
    },
  ],
};

const scratch = new THREE.Matrix4();
const local = new THREE.Matrix4();
const caseMatrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const scale = new THREE.Vector3();
const euler = new THREE.Euler();

const InstancedPart = ({
  part,
  items,
  cases,
}: {
  part: Part;
  items: readonly DecorItem[];
  cases: ReadonlyMap<number, BookcasePlacement>;
}) => {
  const materials = useSharedMaterials();
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((item, index) => {
      const bookcase = cases.get(item.caseIndex);
      if (!bookcase) return;
      caseMatrix.compose(
        position.set(...bookcase.position),
        rotation.setFromEuler(euler.set(...bookcase.rotation)),
        scale.set(1, 1, 1),
      );
      local.compose(
        position.set(...item.position),
        rotation.setFromEuler(euler.set(0, item.rotationY, 0)),
        scale.setScalar(item.scale),
      );
      mesh.setMatrixAt(index, scratch.multiplyMatrices(caseMatrix, local));
      if (part.tinted) mesh.setColorAt(index, TINTS[item.tint % TINTS.length]!);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, cases, part]);

  if (items.length === 0) return null;
  return (
    <instancedMesh
      // Re-created when the count changes: an InstancedMesh cannot grow.
      key={items.length}
      ref={ref}
      args={[part.geometry, part.material(materials), items.length]}
      // Ornaments small enough that their shadows would never be seen, and
      // casting them would put every one of them through the shadow pass.
      receiveShadow
    />
  );
};

/** The ornaments on the shelves that have no books yet. See `utils/shelfDecor.ts`. */
export const ShelfDecor = ({ items, cases }: ShelfDecorProps) => {
  const byCase = useMemo(() => new Map(cases.map((item) => [item.caseIndex, item])), [cases]);
  const byKind = useMemo(() => {
    const grouped = new Map<DecorKind, DecorItem[]>();
    for (const item of items) {
      const list = grouped.get(item.kind) ?? [];
      list.push(item);
      grouped.set(item.kind, list);
    }
    return grouped;
  }, [items]);

  return (
    <group>
      {[...byKind.entries()].flatMap(([kind, list]) =>
        PARTS[kind].map((part, index) => (
          <InstancedPart key={`${kind}:${index}`} part={part} items={list} cases={byCase} />
        )),
      )}
    </group>
  );
};
