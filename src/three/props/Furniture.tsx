import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { useSharedMaterials } from '../materials/useSharedMaterials';

/**
 * The hall's furniture, built from primitives in the same low-poly key as the
 * plants and chairs. None of it is interactive, so none of it needs to stop
 * pointer events: a tap on a table walks the reader towards it.
 */

type Vec3 = [number, number, number];

interface Placed {
  position?: Vec3;
  rotation?: Vec3;
}

const TABLE_H = 0.76;

/** The green-shaded lamp of every reading room there has ever been. Its light is the table's. */
export const BankersLamp = ({ position = [0, 0, 0], rotation = [0, 0, 0] }: Placed) => {
  const materials = useSharedMaterials();
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.012, 0]} material={materials.brass}>
        <cylinderGeometry args={[0.07, 0.08, 0.024, 16]} />
      </mesh>
      <mesh position={[0, 0.17, 0]} material={materials.brass}>
        <cylinderGeometry args={[0.008, 0.008, 0.3, 8]} />
      </mesh>
      {/* The shade: half a cylinder, turned to hang over the page. */}
      <mesh
        position={[0, 0.33, 0.02]}
        rotation={[0, 0, Math.PI / 2]}
        material={materials.lampGlass}
      >
        <cylinderGeometry args={[0.07, 0.07, 0.3, 16, 1, true, 0, Math.PI]} />
      </mesh>
      <mesh position={[0, 0.3, 0.02]} material={materials.bulb}>
        <boxGeometry args={[0.24, 0.012, 0.03]} />
      </mesh>
    </group>
  );
};

export const ReadingTableTop = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  width = 1.1,
  length = 2.6,
}: Placed & { width?: number; length?: number }) => {
  const materials = useSharedMaterials();
  const legs = useMemo(
    () =>
      mergeGeometries(
        [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].map(([sx, sz]) =>
          new THREE.CylinderGeometry(0.045, 0.035, TABLE_H - 0.06, 10).translate(
            sx! * (width / 2 - 0.1),
            (TABLE_H - 0.06) / 2,
            sz! * (length / 2 - 0.12),
          ),
        ),
      ),
    [width, length],
  );
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, TABLE_H - 0.03, 0]} castShadow receiveShadow material={materials.woodMid}>
        <boxGeometry args={[width, 0.06, length]} />
      </mesh>
      <mesh position={[0, TABLE_H - 0.1, 0]} castShadow material={materials.woodDark}>
        <boxGeometry args={[width - 0.14, 0.08, length - 0.16]} />
      </mesh>
      <mesh geometry={legs} castShadow material={materials.woodDark} />
    </group>
  );
};

export const TABLE_HEIGHT = TABLE_H;

const armchairGeometry = (() => {
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const velvet = mergeGeometries([
    box(0.78, 0.26, 0.66).translate(0, 0.3, 0.04),
    box(0.78, 0.9, 0.16).rotateX(-0.1).translate(0, 0.72, -0.3),
    ...[-1, 1].flatMap((side) => [
      // Arm, with a roll along the top, and a wing at the shoulder.
      box(0.1, 0.22, 0.62).translate(side * 0.35, 0.5, 0.06),
      new THREE.CylinderGeometry(0.07, 0.07, 0.62, 10)
        .rotateX(Math.PI / 2)
        .translate(side * 0.35, 0.62, 0.06),
      box(0.08, 0.42, 0.26)
        .rotateY(side * 0.35)
        .translate(side * 0.36, 0.96, -0.2),
    ]),
  ]);
  const legs = mergeGeometries(
    [-1, 1].flatMap((side) =>
      [-1, 1].map((front) =>
        new THREE.CylinderGeometry(0.025, 0.02, 0.16, 8).translate(side * 0.32, 0.08, front * 0.24),
      ),
    ),
  );
  const cushion = box(0.56, 0.1, 0.56).translate(0, 0.48, 0.06);
  return { velvet, legs, cushion };
})();

/**
 * A deep wingback, its seat facing +z. Velvet, because the room needed one more
 * colour that was not brown. Merged, like the chairs: three draw calls, not
 * fifteen.
 */
export const Armchair = ({ position = [0, 0, 0], rotation = [0, 0, 0] }: Placed) => {
  const materials = useSharedMaterials();
  return (
    <group position={position} rotation={rotation}>
      <mesh
        geometry={armchairGeometry.velvet}
        material={materials.velvet}
        castShadow
        receiveShadow
      />
      <mesh geometry={armchairGeometry.cushion} material={materials.cushion} castShadow />
      <mesh geometry={armchairGeometry.legs} material={materials.woodDark} />
    </group>
  );
};

/** A tall brass standard lamp with a fabric shade. The caller decides whether it is a light. */
export const FloorLamp = ({ position = [0, 0, 0] }: Placed) => {
  const materials = useSharedMaterials();
  return (
    <group position={position}>
      <mesh position={[0, 0.015, 0]} castShadow material={materials.brass}>
        <cylinderGeometry args={[0.16, 0.18, 0.03, 18]} />
      </mesh>
      <mesh position={[0, 0.8, 0]} castShadow material={materials.brass}>
        <cylinderGeometry args={[0.014, 0.014, 1.56, 8]} />
      </mesh>
      <mesh position={[0, 1.55, 0]} castShadow material={materials.lampShade}>
        <cylinderGeometry args={[0.15, 0.24, 0.3, 20, 1, true]} />
      </mesh>
      <mesh position={[0, 1.5, 0]} material={materials.bulb}>
        <sphereGeometry args={[0.04, 10, 8]} />
      </mesh>
    </group>
  );
};

/** A small round table on a pedestal, with a cup on it. */
export const SideTable = ({ position = [0, 0, 0] }: Placed) => {
  const materials = useSharedMaterials();
  return (
    <group position={position}>
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow material={materials.woodMid}>
        <cylinderGeometry args={[0.25, 0.25, 0.03, 24]} />
      </mesh>
      <mesh position={[0, 0.28, 0]} castShadow material={materials.woodDark}>
        <cylinderGeometry args={[0.03, 0.05, 0.54, 10]} />
      </mesh>
      <mesh position={[0, 0.02, 0]} castShadow material={materials.woodDark}>
        <cylinderGeometry args={[0.15, 0.17, 0.04, 16]} />
      </mesh>
      <group position={[0.06, 0.6, 0.04]}>
        <mesh castShadow material={materials.paper}>
          <cylinderGeometry args={[0.035, 0.028, 0.06, 14]} />
        </mesh>
        <mesh position={[0, -0.028, 0]} material={materials.paper}>
          <cylinderGeometry args={[0.065, 0.06, 0.008, 18]} />
        </mesh>
      </group>
    </group>
  );
};

/** A library globe on a three-legged stand, tilted the way the Earth is. */
export const Globe = ({ position = [0, 0, 0], rotation = [0, 0, 0] }: Placed) => {
  const materials = useSharedMaterials();
  return (
    <group position={position} rotation={rotation}>
      {[0, 1, 2].map((leg) => (
        <mesh
          key={leg}
          position={[
            Math.sin((leg * Math.PI * 2) / 3) * 0.17,
            0.36,
            Math.cos((leg * Math.PI * 2) / 3) * 0.17,
          ]}
          rotation={[
            Math.cos((leg * Math.PI * 2) / 3) * 0.28,
            0,
            -Math.sin((leg * Math.PI * 2) / 3) * 0.28,
          ]}
          castShadow
          material={materials.woodDark}
        >
          <cylinderGeometry args={[0.022, 0.016, 0.76, 8]} />
        </mesh>
      ))}
      <mesh position={[0, 0.74, 0]} castShadow material={materials.woodDark}>
        <torusGeometry args={[0.31, 0.025, 8, 32]} />
      </mesh>
      <group position={[0, 0.96, 0]} rotation={[0, 0, 0.41]}>
        <mesh castShadow material={materials.globe}>
          <sphereGeometry args={[0.27, 32, 20]} />
        </mesh>
        <mesh material={materials.brass}>
          <torusGeometry args={[0.3, 0.008, 6, 48]} />
        </mesh>
      </group>
    </group>
  );
};

/** A long seat under the end window, cushioned, with a few pillows thrown on it. */
export const WindowSeat = ({ position = [0, 0, 0], width = 2.9 }: Placed & { width?: number }) => {
  const materials = useSharedMaterials();
  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow material={materials.wainscot}>
        <boxGeometry args={[width, 0.4, 0.6]} />
      </mesh>
      <mesh position={[0, 0.45, 0.01]} castShadow receiveShadow material={materials.velvet}>
        <boxGeometry args={[width - 0.08, 0.1, 0.56]} />
      </mesh>
      {[
        [-0.95, 0.12, 0.25],
        [-0.55, -0.2, 0.38],
        [1.0, 0.18, 0.3],
      ].map(([x, tilt, size], index) => (
        <mesh
          key={index}
          position={[x!, 0.5 + size! / 2, -0.15]}
          rotation={[-0.25, tilt!, tilt! * 0.5]}
          castShadow
          material={index === 1 ? materials.velvet : materials.cushion}
        >
          <boxGeometry args={[size!, size!, 0.12]} />
        </mesh>
      ))}
    </group>
  );
};

const chandelierParts = (() => {
  const arms = 8;
  const brass: THREE.BufferGeometry[] = [
    new THREE.TorusGeometry(0.42, 0.018, 8, 40).rotateX(Math.PI / 2),
    new THREE.TorusGeometry(0.2, 0.014, 8, 28).rotateX(Math.PI / 2).translate(0, 0.28, 0),
    new THREE.SphereGeometry(0.07, 14, 10).translate(0, -0.06, 0),
    new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6).translate(0, 0.22, 0),
  ];
  const bulbs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < arms; i += 1) {
    const angle = (i / arms) * Math.PI * 2;
    const x = Math.cos(angle) * 0.42;
    const z = Math.sin(angle) * 0.42;
    brass.push(new THREE.CylinderGeometry(0.025, 0.02, 0.05, 8).translate(x, 0.03, z));
    bulbs.push(new THREE.SphereGeometry(0.03, 8, 6).scale(1, 1.5, 1).translate(x, 0.09, z));
  }
  return { brass: mergeGeometries(brass), bulbs: mergeGeometries(bulbs) };
})();

/** A brass ring of candle bulbs on a chain from the ceiling. The light itself is the caller's. */
export const Chandelier = ({ position, ceiling }: { position: Vec3; ceiling: number }) => {
  const materials = useSharedMaterials();
  const chain = ceiling - position[1] - 0.45;
  return (
    <group position={position}>
      <mesh geometry={chandelierParts.brass} material={materials.brass} />
      <mesh geometry={chandelierParts.bulbs} material={materials.bulb} />
      <mesh position={[0, 0.47 + chain / 2, 0]} material={materials.iron}>
        <cylinderGeometry args={[0.008, 0.008, chain, 5]} />
      </mesh>
    </group>
  );
};
