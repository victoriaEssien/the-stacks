import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Book } from '@/models';
import { authorLine } from '@/models';
import { textureCoverCandidates } from '@/services/books';
import { PALETTE } from '../materials/palette';
import { plaqueTexture } from '../materials/textTexture';
import { useCoverTexture } from '../materials/useCoverTexture';
import { useSharedMaterials } from '../materials/useSharedMaterials';
import { BankersLamp } from '../props/Furniture';
import { SuggestionBox } from '../SuggestionBox';

const TOP = 1.0;
const LENGTH = 2.4;
const DEPTH = 0.75;

export interface FrontDeskProps {
  position: [number, number, number];
  rotation: [number, number, number];
  /** Everything being read right now. The first lies open; the rest wait in a pile. */
  books: Book[];
  suggestionCount: number;
  suggestionToken?: number;
  /** Multiplier for the lamp, from the time of day. */
  lampIntensity?: number;
  reducedMotion?: boolean;
  onSelectBook: (bookId: string) => void;
  onOpenSuggestions: () => void;
}

/** A book lying cover-up on the desk, with its real cover. Click to open it. */
const DeskBook = ({
  book,
  position,
  rotationY,
  bookmark,
  onSelect,
}: {
  book: Book;
  position: [number, number, number];
  rotationY: number;
  bookmark?: boolean;
  onSelect: (id: string) => void;
}) => {
  const [hovered, setHovered] = useState(false);
  const cover = useCoverTexture(
    textureCoverCandidates(book),
    book.title,
    authorLine(book),
    book.id,
  );

  const materials = useMemo(() => {
    const front = new THREE.MeshStandardMaterial({
      color: cover ? '#ffffff' : PALETTE.leather,
      map: cover ?? null,
      roughness: 0.68,
    });
    const edge = new THREE.MeshStandardMaterial({ color: '#e7dcc2', roughness: 0.95 });
    // Box faces are [+x, -x, +y, -y, +z, -z]: the cover goes on top.
    return { unique: [front, edge], faces: [edge, edge, front, edge, edge, edge] };
  }, [cover]);

  // The cached texture outlives this component; the materials do not.
  useEffect(() => {
    const { unique } = materials;
    return () => {
      for (const material of unique) material.dispose();
    };
  }, [materials]);

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(book.id);
      }}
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
    >
      <mesh castShadow receiveShadow material={materials.faces}>
        <boxGeometry args={[0.17, 0.04, 0.25]} />
      </mesh>
      {bookmark && (
        // Ribbon hanging out of the pages, because someone is part-way through.
        <mesh position={[0.03, 0.021, 0.14]} rotation={[-Math.PI / 2, 0, 0.08]}>
          <planeGeometry args={[0.016, 0.07]} />
          <meshStandardMaterial color="#b8623f" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      )}
      {hovered && (
        <mesh position={[0, 0.021, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.18, 0.26]} />
          <meshBasicMaterial color="#ffd9a0" transparent opacity={0.16} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
};

/**
 * The desk inside the doors: the owner's, with what they are reading right now
 * on it, a banker's lamp, and the suggestion box at the end nearest the door,
 * which is where a visitor would look for one.
 *
 * Its public face (+z) looks into the hall; whoever sits at it sits on -z.
 */
export const FrontDesk = ({
  position,
  rotation,
  books,
  suggestionCount,
  suggestionToken,
  lampIntensity = 1,
  reducedMotion = false,
  onSelectBook,
  onOpenSuggestions,
}: FrontDeskProps) => {
  const materials = useSharedMaterials();
  const lampRef = useRef<THREE.PointLight>(null);
  const emptyCard = plaqueTexture(
    'card',
    'Nothing on the desk',
    0.3 / 0.2,
    'Nothing being read just now',
  );

  // A filament lamp is never perfectly steady. Two out-of-phase sine waves
  // suggest it without ever reading as a fault.
  useFrame((state) => {
    const lamp = lampRef.current;
    if (!lamp) return;
    const base = 3.2 * lampIntensity;
    if (reducedMotion) {
      lamp.intensity = base;
      return;
    }
    const t = state.clock.elapsedTime;
    lamp.intensity = base * (1 + Math.sin(t * 2.3) * 0.04 + Math.sin(t * 7.1) * 0.015);
  });

  const [first, ...rest] = books;

  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, TOP - 0.025, 0]} castShadow receiveShadow material={materials.woodLight}>
        <boxGeometry args={[LENGTH, 0.05, DEPTH]} />
      </mesh>
      {/* Panelled front facing the hall, plain sides, a shelf behind. */}
      <mesh
        position={[0, (TOP - 0.05) / 2, DEPTH / 2 - 0.03]}
        castShadow
        receiveShadow
        material={materials.wainscot}
      >
        <boxGeometry args={[LENGTH - 0.04, TOP - 0.05, 0.04]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * (LENGTH / 2 - 0.03), (TOP - 0.05) / 2, 0]}
          castShadow
          material={materials.woodDark}
        >
          <boxGeometry args={[0.06, TOP - 0.05, DEPTH]} />
        </mesh>
      ))}
      <mesh position={[0, 0.45, -0.05]} receiveShadow material={materials.woodMid}>
        <boxGeometry args={[LENGTH - 0.1, 0.03, DEPTH - 0.2]} />
      </mesh>
      <mesh position={[0, 0.04, 0.02]} receiveShadow material={materials.woodDark}>
        <boxGeometry args={[LENGTH - 0.04, 0.08, DEPTH - 0.1]} />
      </mesh>

      <BankersLamp position={[-0.85, TOP, -0.12]} rotation={[0, 0, 0]} />
      <pointLight
        ref={lampRef}
        position={[-0.85, TOP + 0.3, 0.05]}
        intensity={3.2 * lampIntensity}
        distance={4}
        decay={2}
        color="#ffd9a3"
      />

      {/* Mug */}
      <group position={[-0.45, TOP + 0.045, -0.2]}>
        <mesh castShadow material={materials.paper}>
          <cylinderGeometry args={[0.042, 0.036, 0.09, 16]} />
        </mesh>
        <mesh position={[0.05, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.paper}>
          <torusGeometry args={[0.025, 0.007, 8, 16]} />
        </mesh>
      </group>

      {first ? (
        <DeskBook
          book={first}
          position={[-0.1, TOP + 0.02, 0.02]}
          rotationY={0.28}
          bookmark
          onSelect={onSelectBook}
        />
      ) : (
        <mesh position={[-0.1, TOP + 0.002, 0.02]} rotation={[-Math.PI / 2, 0, 0.28]}>
          <planeGeometry args={[0.3, 0.2]} />
          <meshStandardMaterial map={emptyCard} roughness={0.9} />
        </mesh>
      )}
      {rest.slice(0, 4).map((book, index) => (
        <DeskBook
          key={book.id}
          book={book}
          position={[0.3, TOP + 0.02 + index * 0.042, -0.12]}
          rotationY={-0.12 + index * 0.17}
          onSelect={onSelectBook}
        />
      ))}

      <SuggestionBox
        position={[0.78, TOP, 0.05]}
        rotation={[0, -0.18, 0]}
        suggestionCount={suggestionCount}
        noteToken={suggestionToken}
        reducedMotion={reducedMotion}
        onOpen={onOpenSuggestions}
      />
    </group>
  );
};
