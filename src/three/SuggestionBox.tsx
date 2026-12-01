import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { seededUnit } from '@/utils/hash';
import { plaqueTexture } from './materials/textTexture';
import { useSharedMaterials } from './materials/useSharedMaterials';

export interface SuggestionBoxProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** How many notes are in the box. Visitors cannot read them, but they can see the pile. */
  suggestionCount?: number;
  /**
   * Changes whenever a suggestion is submitted. Watching a token rather than
   * the count means the note still drops if one is added and another removed.
   */
  noteToken?: number;
  reducedMotion?: boolean;
  onOpen?: () => void;
}

const W = 0.34;
const H = 0.26;
const D = 0.24;
const WALL = 0.018;
/** More than this and the pile would rise past the glass. */
const MAX_VISIBLE_NOTES = 16;
const DROP_FROM = 0.4;

const glass = new THREE.MeshPhysicalMaterial({
  color: '#dfe9ee',
  transparent: true,
  opacity: 0.18,
  roughness: 0.05,
  metalness: 0,
  depthWrite: false,
});

/**
 * A ballot box on the front desk, the way a real library takes requests.
 *
 * Wood, with a brass slot in the lid and a glass front, so the notes people
 * have posted can be SEEN piling up inside without being readable: the box is a
 * slot, not a wall (only the owner can open it). A tent card beside it says
 * what it is for, and a note visibly drops through the slot when someone posts
 * one.
 */
export const SuggestionBox = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  suggestionCount = 0,
  noteToken = 0,
  reducedMotion = false,
  onOpen,
}: SuggestionBoxProps) => {
  const materials = useSharedMaterials();
  const groupRef = useRef<THREE.Group>(null);
  const noteRef = useRef<THREE.Mesh>(null);
  const drop = useRef(1);
  const [hovered, setHovered] = useState(false);

  const label = plaqueTexture('brass', 'Suggestions', 0.22 / 0.05);
  const tent = plaqueTexture('card', 'Suggest a book', 0.16 / 0.1, 'Notes go in the slot');

  // The pile is deterministic: the same notes lie the same way every visit.
  const notes = useMemo(
    () =>
      Array.from({ length: Math.min(suggestionCount, MAX_VISIBLE_NOTES) }, (_, index) => ({
        x: (seededUnit(`note:${index}`, 'x') - 0.5) * 0.12,
        z: (seededUnit(`note:${index}`, 'z') - 0.5) * 0.08,
        y: WALL + 0.003 + index * 0.0045,
        turn: (seededUnit(`note:${index}`, 'turn') - 0.5) * 1.4,
      })),
    [suggestionCount],
  );

  useEffect(() => {
    if (noteToken === 0 || reducedMotion) return;
    drop.current = 0;
  }, [noteToken, reducedMotion]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (group) {
      const target = hovered ? 1.04 : 1;
      group.scale.setScalar(
        reducedMotion ? target : THREE.MathUtils.damp(group.scale.x, target, 8, delta),
      );
    }
    const note = noteRef.current;
    if (!note) return;
    if (drop.current < 1) {
      drop.current = Math.min(1, drop.current + delta * 1.2);
      const eased = drop.current * drop.current;
      note.visible = true;
      note.position.y = H + 0.03 + (1 - eased) * DROP_FROM;
      note.rotation.y = (1 - eased) * 0.8;
    } else {
      note.visible = false;
    }
  });

  return (
    <group position={position} rotation={rotation}>
      <group
        ref={groupRef}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={(event) => {
          event.stopPropagation();
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
        onClick={(event) => {
          event.stopPropagation();
          onOpen?.();
        }}
      >
        {/* A hollow box: floor, back and sides, so the pile shows through the glass. */}
        <mesh position={[0, WALL / 2, 0]} receiveShadow material={materials.woodDark}>
          <boxGeometry args={[W, WALL, D]} />
        </mesh>
        <mesh position={[0, H / 2, -D / 2 + WALL / 2]} castShadow material={materials.woodDark}>
          <boxGeometry args={[W, H, WALL]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * (W / 2 - WALL / 2), H / 2, 0]}
            castShadow
            material={materials.woodDark}
          >
            <boxGeometry args={[WALL, H, D]} />
          </mesh>
        ))}
        {/* The front: a rail below the glass carrying the plate. */}
        <mesh position={[0, 0.04, D / 2 - WALL / 2]} castShadow material={materials.woodDark}>
          <boxGeometry args={[W, 0.08, WALL]} />
        </mesh>
        <mesh position={[0, 0.04, D / 2 + 0.001]}>
          <planeGeometry args={[0.22, 0.05]} />
          <meshStandardMaterial map={label} roughness={0.35} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0.08 + (H - 0.08) / 2, D / 2 - WALL / 2]} material={glass}>
          <planeGeometry args={[W - WALL * 2, H - 0.08]} />
        </mesh>
        {/* Lid, with the slot in a brass plate. */}
        <mesh position={[0, H + 0.015, 0]} castShadow material={materials.woodMid}>
          <boxGeometry args={[W + 0.03, 0.03, D + 0.03]} />
        </mesh>
        <mesh position={[0, H + 0.032, 0]} material={materials.brass}>
          <boxGeometry args={[0.2, 0.004, 0.05]} />
        </mesh>
        <mesh position={[0, H + 0.0345, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.15, 0.012]} />
          <meshBasicMaterial color="#120d09" />
        </mesh>

        {notes.map((note, index) => (
          <mesh
            key={index}
            position={[note.x, note.y, note.z]}
            rotation={[0, note.turn, 0]}
            material={materials.paper}
          >
            <boxGeometry args={[0.12, 0.003, 0.08]} />
          </mesh>
        ))}

        <mesh
          ref={noteRef}
          position={[0, H + DROP_FROM, 0]}
          visible={false}
          material={materials.paper}
        >
          <boxGeometry args={[0.11, 0.003, 0.075]} />
        </mesh>

        {hovered && (
          <mesh position={[0, H / 2, D / 2 + 0.004]}>
            <planeGeometry args={[W, H]} />
            <meshBasicMaterial color="#ffd9a0" transparent opacity={0.1} depthWrite={false} />
          </mesh>
        )}
      </group>

      {/* Blank cards and a pencil, so it is obvious what the box is for. */}
      <group position={[W / 2 + 0.12, 0, 0.04]} rotation={[0, -0.25, 0]}>
        <mesh position={[0, 0.012, 0]} castShadow material={materials.paper}>
          <boxGeometry args={[0.1, 0.024, 0.07]} />
        </mesh>
        <mesh position={[0, 0.028, 0]} rotation={[0, 0.6, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.004, 0.004, 0.14, 6]} />
          <meshStandardMaterial color="#d9a531" roughness={0.6} />
        </mesh>
      </group>
      <group position={[-W / 2 - 0.1, 0, 0.06]} rotation={[0, 0.3, 0]}>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[0, 0.045, side * 0.022]}
            rotation={[side * 0.45, 0, 0]}
            castShadow
          >
            <planeGeometry args={[0.16, 0.1]} />
            <meshStandardMaterial map={tent} roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>
    </group>
  );
};
