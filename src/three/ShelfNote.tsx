import { plaqueTexture } from './materials/textTexture';
import { useSharedMaterials } from './materials/useSharedMaterials';

export interface ShelfNoteProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
  title: string;
  body: string;
}

const W = 0.42;
const H = 0.28;

/**
 * A small card propped on an empty shelf. The 3D equivalent of an empty state -
 * a first-time visitor should never be looking at bare wood with no idea what
 * to do (spec section 17, agent instruction 12).
 */
export const ShelfNote = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  title,
  body,
}: ShelfNoteProps) => {
  const materials = useSharedMaterials();
  const card = plaqueTexture('card', title, W / H, body);

  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow receiveShadow material={materials.paper}>
        <boxGeometry args={[W, H, 0.008]} />
      </mesh>
      <mesh position={[0, 0, 0.0045]}>
        <planeGeometry args={[W, H]} />
        <meshStandardMaterial map={card} roughness={0.9} />
      </mesh>
    </group>
  );
};
