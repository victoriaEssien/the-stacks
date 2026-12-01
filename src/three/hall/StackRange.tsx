import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  caseHeight,
  caseOuterWidth,
  RANGE_END_PANEL,
  type FacePlacement,
  type RangePlacement,
} from '@/utils/roomLayout';
import { plaqueTexture } from '../materials/textTexture';
import { useSharedMaterials } from '../materials/useSharedMaterials';

/** A sign's lettering is lit a little from within, so it reads in a dim alcove. */
const useSignMaterial = (texture: THREE.Texture) => {
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: texture,
        emissiveMap: texture,
        emissive: '#ffffff',
        emissiveIntensity: 0.32,
        roughness: 0.5,
        metalness: 0.15,
      }),
    [texture],
  );
  useEffect(() => () => material.dispose(), [material]);
  return material;
};

const SIGN_HEIGHT = 0.3;

/** The board over a face of shelving, naming the section beneath it. */
export const SectionSign = ({ face, title }: { face: FacePlacement; title: string }) => {
  const materials = useSharedMaterials();
  const width = caseOuterWidth() * 2 - 0.16;
  const texture = plaqueTexture('sign', title, width / SIGN_HEIGHT);
  const material = useSignMaterial(texture);

  return (
    <group position={face.signPosition} rotation={face.rotation}>
      <mesh castShadow material={materials.woodDark}>
        <boxGeometry args={[width + 0.06, SIGN_HEIGHT + 0.06, 0.05]} />
      </mesh>
      <mesh position={[0, 0, 0.026]} material={material}>
        <planeGeometry args={[width, SIGN_HEIGHT]} />
      </mesh>
      {/* Two brass brackets holding it to the top of the case. */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * width * 0.36, -SIGN_HEIGHT / 2 - 0.06, -0.02]}
          material={materials.brass}
        >
          <boxGeometry args={[0.03, 0.1, 0.03]} />
        </mesh>
      ))}
    </group>
  );
};

export interface StackRangeProps {
  range: RangePlacement;
  /** What stands on each face, for the plaque on the aisle end. */
  frontTitle?: string;
  backTitle?: string;
}

/**
 * Everything about a range that is not a bookcase: the cornice along the top,
 * the thick end panel that faces the aisle and carries a brass plaque, and a
 * closed, panelled back on any side with no shelving yet.
 */
export const StackRange = ({ range, frontTitle, backTitle }: StackRangeProps) => {
  const materials = useSharedMaterials();
  const top = caseHeight();
  const [cx, , cz] = range.position;
  const aisleEnd = cx - range.side * (range.length / 2);
  const shelvesCentre = cx + range.side * (RANGE_END_PANEL / 2);
  const shelvesLength = range.length - RANGE_END_PANEL;

  const titles = [frontTitle, backTitle].filter((title): title is string => Boolean(title));
  const plaque =
    titles.length > 0 ? plaqueTexture('brass', titles[0]!, 0.42 / 0.3, titles[1]) : undefined;

  return (
    <group>
      <mesh position={[cx, top + 0.035, cz]} castShadow receiveShadow material={materials.woodDark}>
        <boxGeometry args={[range.length + 0.06, 0.07, range.depth + 0.06]} />
      </mesh>

      <mesh
        position={[aisleEnd + range.side * (RANGE_END_PANEL / 2), (top + 0.07) / 2, cz]}
        castShadow
        receiveShadow
        material={materials.woodDark}
      >
        <boxGeometry args={[RANGE_END_PANEL, top + 0.07, range.depth + 0.04]} />
      </mesh>

      {plaque && (
        <mesh
          position={[aisleEnd - range.side * 0.004, 1.2, cz]}
          rotation={[0, range.side < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
        >
          <planeGeometry args={[0.42, 0.3]} />
          <meshStandardMaterial map={plaque} roughness={0.35} metalness={0.55} />
        </mesh>
      )}

      {range.frontFace === undefined && (
        <mesh
          position={[shelvesCentre, top / 2, cz + range.depth / 2 - 0.01]}
          receiveShadow
          material={materials.wainscot}
        >
          <boxGeometry args={[shelvesLength, top, 0.02]} />
        </mesh>
      )}
      {range.backFace === undefined && (
        <mesh
          position={[shelvesCentre, top / 2, cz - range.depth / 2 + 0.01]}
          receiveShadow
          material={materials.wainscot}
        >
          <boxGeometry args={[shelvesLength, top, 0.02]} />
        </mesh>
      )}
    </group>
  );
};
