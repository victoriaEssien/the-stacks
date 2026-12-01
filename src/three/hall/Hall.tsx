import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LibraryPlan, WallName, WindowPlacement } from '@/utils/roomLayout';
import { WAINSCOT_HEIGHT } from '@/utils/roomLayout';
import { useSharedMaterials, type SharedMaterials } from '../materials/useSharedMaterials';
import { archOutline, windowGeometry } from './windowGeometry';

export interface HallProps {
  plan: LibraryPlan;
  /** The panes. Shared by every window, and owned by the caller (it follows the weather). */
  glass: THREE.Material;
}

const CORNICE_H = 0.34;
const PILASTER_W = 0.34;

interface WallSpec {
  name: WallName;
  span: number;
  position: [number, number, number];
  rotationY: number;
  /** A point along the wall in plan terms, to the wall's own x. */
  toU: (along: number) => number;
}

/** Each wall faces into the hall; its own +x runs left to right as seen from inside. */
const wallSpecs = (width: number, depth: number): WallSpec[] => [
  { name: 'back', span: width, position: [0, 0, -depth / 2], rotationY: 0, toU: (a) => a },
  { name: 'front', span: width, position: [0, 0, depth / 2], rotationY: Math.PI, toU: (a) => -a },
  {
    name: 'left',
    span: depth,
    position: [-width / 2, 0, 0],
    rotationY: Math.PI / 2,
    toU: (a) => -a,
  },
  {
    name: 'right',
    span: depth,
    position: [width / 2, 0, 0],
    rotationY: -Math.PI / 2,
    toU: (a) => a,
  },
];

/** A box whose texture coordinates are stretched so a texture tiles every `tile` metres. */
const tiledBox = (w: number, h: number, d: number, tile: number) => {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * (w / tile));
  return geometry;
};

/** Holes for doors, so the panelling stops either side of them. */
const wainscotRuns = (span: number, gaps: { u: number; width: number }[]) => {
  const runs: { u: number; width: number }[] = [];
  let start = -span / 2;
  for (const gap of [...gaps].sort((a, b) => a.u - b.u)) {
    const end = gap.u - gap.width / 2;
    if (end > start) runs.push({ u: (start + end) / 2, width: end - start });
    start = gap.u + gap.width / 2;
  }
  if (span / 2 > start) runs.push({ u: (start + span / 2) / 2, width: span / 2 - start });
  return runs;
};

const revealArchMaterial = new Map<SharedMaterials, THREE.Material>();
/** The curved head of an opening is seen from INSIDE its cylinder, so it needs both sides. */
const archMaterialFor = (materials: SharedMaterials) => {
  let material = revealArchMaterial.get(materials);
  if (!material) {
    material = materials.wall.clone();
    material.side = THREE.DoubleSide;
    revealArchMaterial.set(materials, material);
  }
  return material;
};

const Window = ({
  spec,
  glass,
}: {
  spec: WindowPlacement & { u: number };
  glass: THREE.Material;
}) => {
  const materials = useSharedMaterials();
  const geometry = windowGeometry(spec.width, spec.rectHeight);
  return (
    <group position={[spec.u, spec.sill, 0]}>
      <mesh geometry={geometry.reveal} material={materials.wall} castShadow receiveShadow />
      <mesh
        geometry={geometry.revealArch}
        material={archMaterialFor(materials)}
        castShadow
        receiveShadow
      />
      <mesh geometry={geometry.sill} material={materials.woodLight} castShadow receiveShadow />
      <mesh geometry={geometry.frame} material={materials.woodDark} castShadow />
      {/* Glass casts no shadow: the light the windows exist for has to get through. */}
      <mesh geometry={geometry.glass} material={glass} renderOrder={2} />
    </group>
  );
};

const Wall = ({
  spec,
  height,
  windows,
  doorWidth,
  glass,
}: {
  spec: WallSpec;
  height: number;
  windows: (WindowPlacement & { u: number })[];
  doorWidth?: number;
  glass: THREE.Material;
}) => {
  const materials = useSharedMaterials();
  const { span } = spec;

  const geometries = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-span / 2, 0);
    shape.lineTo(span / 2, 0);
    shape.lineTo(span / 2, height);
    shape.lineTo(-span / 2, height);
    shape.lineTo(-span / 2, 0);
    for (const item of windows) {
      shape.holes.push(archOutline(item.u, item.sill, item.width, item.rectHeight));
    }
    const wall = new THREE.ShapeGeometry(shape, 28);

    const gaps = doorWidth ? [{ u: 0, width: doorWidth + 0.36 }] : [];
    const runs = wainscotRuns(span, gaps);
    const wainscot = mergeGeometries(
      runs.map((run) =>
        tiledBox(run.width, WAINSCOT_HEIGHT, 0.04, 0.9).translate(run.u, WAINSCOT_HEIGHT / 2, 0.02),
      ),
    );
    const rail = mergeGeometries(
      runs.map((run) =>
        new THREE.BoxGeometry(run.width, 0.07, 0.08).translate(run.u, WAINSCOT_HEIGHT, 0.04),
      ),
    );

    // Pilasters stand between neighbouring windows and frame the big one.
    const sorted = [...windows].sort((a, b) => a.u - b.u);
    const pilasterUs =
      spec.name === 'back' && sorted[0]
        ? [-1, 1].flatMap((side) => [side * (sorted[0]!.width / 2 + 0.9), side * (span / 2 - 0.6)])
        : sorted.slice(1).map((item, index) => (item.u + sorted[index]!.u) / 2);
    const pilasterH = height - CORNICE_H - WAINSCOT_HEIGHT;
    const trim = [
      new THREE.BoxGeometry(span, CORNICE_H, 0.2).translate(0, height - CORNICE_H / 2, 0.1),
      ...pilasterUs.flatMap((u) => [
        new THREE.BoxGeometry(PILASTER_W, pilasterH, 0.08).translate(
          u,
          WAINSCOT_HEIGHT + pilasterH / 2,
          0.04,
        ),
        new THREE.BoxGeometry(PILASTER_W + 0.1, 0.16, 0.12).translate(
          u,
          height - CORNICE_H - 0.08,
          0.06,
        ),
      ]),
    ];
    return { wall, wainscot, rail, trim: mergeGeometries(trim) };
  }, [span, height, windows, doorWidth, spec.name]);

  useEffect(
    () => () => {
      for (const geometry of Object.values(geometries)) geometry.dispose();
    },
    [geometries],
  );

  return (
    <group position={spec.position} rotation={[0, spec.rotationY, 0]}>
      <mesh geometry={geometries.wall} material={materials.wall} castShadow receiveShadow />
      <mesh geometry={geometries.wainscot} material={materials.wainscot} receiveShadow />
      <mesh geometry={geometries.rail} material={materials.woodMid} receiveShadow />
      <mesh geometry={geometries.trim} material={materials.woodDark} castShadow receiveShadow />
      {windows.map((item) => (
        <Window key={`${item.u}:${item.sill}`} spec={item} glass={glass} />
      ))}
    </group>
  );
};

const Doors = ({ width, height }: { width: number; height: number }) => {
  const materials = useSharedMaterials();
  const leaf = width / 2 - 0.04;
  return (
    <group>
      {/* Architrave */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * (width / 2 + 0.08), height / 2, 0.05]}
          castShadow
          material={materials.woodDark}
        >
          <boxGeometry args={[0.16, height + 0.1, 0.1]} />
        </mesh>
      ))}
      <mesh position={[0, height + 0.08, 0.05]} castShadow material={materials.woodDark}>
        <boxGeometry args={[width + 0.5, 0.18, 0.12]} />
      </mesh>
      {/* Two leaves, closed, with raised panels and brass pulls. */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (leaf / 2 + 0.02), 0, 0.03]}>
          <mesh position={[0, height / 2, 0]} receiveShadow material={materials.woodMid}>
            <boxGeometry args={[leaf, height, 0.05]} />
          </mesh>
          {[0.28, 0.62].map((t) => (
            <mesh key={t} position={[0, height * t, 0.03]} material={materials.wainscot}>
              <boxGeometry args={[leaf * 0.72, height * 0.26, 0.02]} />
            </mesh>
          ))}
          <mesh
            position={[-side * (leaf / 2 - 0.1), 1.05, 0.06]}
            rotation={[0, 0, 0]}
            material={materials.brass}
          >
            <cylinderGeometry args={[0.014, 0.014, 0.34, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/**
 * The building: floor, walls with real openings, panelling, pilasters, a
 * coffered ceiling and the front doors.
 *
 * The windows are HOLES in the walls, not pictures on them. The sun and the
 * moon light the hall through them - the walls and the ceiling cast the
 * shadows that make the pools of light on the floor - and what is seen through
 * them is the sky dome and the grounds outside, so the view changes with the
 * weather because it is the same sky.
 */
export const Hall = ({ plan, glass }: HallProps) => {
  const materials = useSharedMaterials();
  const { width, depth, height } = plan.room;

  // The floor's boards keep their size however long the hall grows.
  useEffect(() => {
    const map = materials.floor.map;
    if (!map) return;
    map.repeat.set(width / 2.6, depth / 1.3);
    map.needsUpdate = true;
  }, [materials, width, depth]);

  const specs = useMemo(() => wallSpecs(width, depth), [width, depth]);
  const windowsByWall = useMemo(() => {
    const grouped = new Map<WallName, (WindowPlacement & { u: number })[]>();
    for (const spec of specs) {
      grouped.set(
        spec.name,
        plan.windows
          .filter((item) => item.wall === spec.name)
          .map((item) => ({ ...item, u: spec.toU(item.along) })),
      );
    }
    return grouped;
  }, [plan.windows, specs]);

  const beams = useMemo(() => {
    const across = plan.ranges
      .filter((range) => range.side === -1)
      .map((range) =>
        new THREE.BoxGeometry(width, 0.24, 0.3).translate(0, height - 0.12, range.position[2]),
      );
    const along = [-1, 1].map((side) =>
      new THREE.BoxGeometry(0.26, 0.24, depth).translate(side * 2.7, height - 0.12, 0),
    );
    return mergeGeometries([...across, ...along]);
  }, [plan.ranges, width, depth, height]);

  useEffect(() => () => beams.dispose(), [beams]);

  const runnerLength = depth - 2.2;

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={materials.floor}>
        <planeGeometry args={[width, depth]} />
      </mesh>

      {/* A runner down the aisle, from the doors to the window seat. */}
      <group position={[0, 0, 0.2]}>
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.003, 0]}
          receiveShadow
          material={materials.rugTrim}
        >
          <planeGeometry args={[2.3, runnerLength]} />
        </mesh>
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.004, 0]}
          receiveShadow
          material={materials.runner}
        >
          <planeGeometry args={[2.06, runnerLength - 0.24]} />
        </mesh>
      </group>

      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, height, 0]}
        castShadow
        material={materials.ceiling}
      >
        <planeGeometry args={[width, depth]} />
      </mesh>
      <mesh geometry={beams} material={materials.woodDark} castShadow />

      {specs.map((spec) => (
        <Wall
          key={spec.name}
          spec={spec}
          height={height}
          windows={windowsByWall.get(spec.name) ?? []}
          doorWidth={spec.name === 'front' ? plan.doors.width : undefined}
          glass={glass}
        />
      ))}

      <group position={plan.doors.position} rotation={[0, Math.PI, 0]}>
        <Doors width={plan.doors.width} height={plan.doors.height} />
      </group>
    </group>
  );
};
