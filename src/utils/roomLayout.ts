import { CASES_PER_FACE } from './librarySections';
import { DEFAULT_SHELF_CONFIG, shelfSurfaceY, type ShelfConfig } from './shelfLayout';

/**
 * Where everything in the library stands.
 *
 * Like `shelfLayout`, this is COMPUTED rather than hand-authored, so collision,
 * the camera and the renderer all read one plan and cannot drift apart. Pure
 * and deterministic - test it.
 *
 * The building is a library hall, not a room lined with shelves:
 *
 *        back wall: tall arched window over a window seat
 *   +----------------------------------------------+
 *   |  [range]=====|                |=====[range]  |   <- each range is two
 *   |              |  reading table |              |      bookcases wide,
 *   |  [range]=====|   + lamps      |=====[range]  |      standing out from
 *   |   alcove     |                |    alcove    |      the side walls
 *   |  [range]=====|                |=====[range]  |
 *   |                  open floor                  |
 *   |  reading nook      (reader)        front desk|
 *   +-------------------[doors]--------------------+
 *
 * Ranges project from both side walls and make alcoves between them, with an
 * arched window above each. Their FRONT faces look towards the entrance, so a
 * reader walking in sees shelves, not the ends of shelves. Back faces only get
 * shelving once the fronts are spoken for; until then they are a closed,
 * panelled back. The hall grows by one range per side when it runs out.
 */

export interface RoomDimensions {
  width: number;
  depth: number;
  height: number;
}

/** An axis-aligned floor footprint. Used for placement and for collision. */
export interface Footprint {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

/** A footprint with a height, so a camera can tell what it can pass over. */
export interface Blocker extends Footprint {
  height: number;
}

export interface Placement {
  position: [number, number, number];
  rotation: [number, number, number];
  footprint: Footprint;
}

export interface BookcasePlacement {
  caseIndex: number;
  faceIndex: number;
  position: [number, number, number];
  rotation: [number, number, number];
}

export type HallSide = -1 | 1;

/** One side of a range that carries shelving, and the sign over it. */
export interface FacePlacement {
  faceIndex: number;
  side: HallSide;
  rangeIndex: number;
  /** Front faces look towards the entrance (+z); back faces look away. */
  front: boolean;
  /** The two bookcases under this face's sign, aisle end first. */
  caseIndices: [number, number];
  /** Centre of the sign board over the face. */
  signPosition: [number, number, number];
  rotation: [number, number, number];
}

/** A freestanding range of shelving, two bookcases wide and two deep. */
export interface RangePlacement {
  side: HallSide;
  rangeIndex: number;
  /** Centre of its footprint, on the floor. */
  position: [number, number, number];
  /** Along x, from the wall to the aisle end. */
  length: number;
  /** Along z, both faces together. */
  depth: number;
  /** The face index on each side, or undefined where that side is a closed back. */
  frontFace?: number;
  backFace?: number;
  footprint: Footprint;
}

export type WallName = 'left' | 'right' | 'back' | 'front';

/** An arched opening in a wall, with real glass in it. */
export interface WindowPlacement {
  wall: WallName;
  /** Along the wall: z for the side walls, x for the back and front. */
  along: number;
  /** Height of the sill above the floor. */
  sill: number;
  width: number;
  /** Height of the straight sides, below the semicircular head. */
  rectHeight: number;
}

export interface TablePlacement extends Placement {
  chairs: Placement[];
  /** Where its two lamps stand, in the table's own space. */
  lamps: [number, number, number][];
}

export interface LibraryPlan {
  room: RoomDimensions;
  ranges: RangePlacement[];
  faces: FacePlacement[];
  cases: BookcasePlacement[];
  windows: WindowPlacement[];
  tables: TablePlacement[];
  /** The front desk: what is being read, and the suggestion box. */
  desk: Placement;
  deskChair: Placement;
  nook: {
    rug: { position: [number, number, number]; radius: number };
    armchairs: Placement[];
    sideTable: Placement;
    floorLamp: Placement;
  };
  windowSeat: Placement;
  globe: Placement;
  plants: Placement[];
  /** Hanging lights down the aisle, one over each table. */
  chandeliers: [number, number, number][];
  /** The front doors, centred on the front wall. */
  doors: { position: [number, number, number]; width: number; height: number };
  /** Everything the reader cannot walk through. */
  obstacles: Footprint[];
  /** The same, with heights, for the third-person camera. */
  blockers: Blocker[];
}

/** Thickness of a bookcase's side panels. `Bookshelf` builds itself from this. */
export const CASE_PANEL = 0.04;

export const HALL_WIDTH = 12;
export const HALL_HEIGHT = 6;
/** Open floor inside the doors: the desk, the nook, and room to arrive. */
export const ENTRANCE_DEPTH = 5.4;
/** Clear floor in front of a face, to stand back and read it. */
export const ALCOVE_DEPTH = 2.7;
/** Behind the last range: its back faces need an alcove too, and the window seat. */
export const BACK_DEPTH = 3.4;
/** A hall this long or longer reads as a hall; fewer ranges reads as a room. */
export const BASE_RANGES_PER_SIDE = 3;
/** The thick panel that closes the aisle end of a range and carries its sign. */
export const RANGE_END_PANEL = 0.07;
/** Case back to wall. */
const WALL_GAP = 0.08;
/** Top of the wood panelling round the lower walls. Windows start above it. */
export const WAINSCOT_HEIGHT = 1.2;

export const caseOuterWidth = (config: ShelfConfig = DEFAULT_SHELF_CONFIG): number =>
  config.shelfWidth + CASE_PANEL * 2;

export const caseOuterDepth = (config: ShelfConfig = DEFAULT_SHELF_CONFIG): number =>
  config.shelfDepth + 0.03;

/** Top of a bookcase, including its top board. */
export const caseHeight = (config: ShelfConfig = DEFAULT_SHELF_CONFIG): number =>
  shelfSurfaceY(config.shelvesPerCase, config) + 0.06 + CASE_PANEL;

export const rangeLength = (config: ShelfConfig = DEFAULT_SHELF_CONFIG): number =>
  CASES_PER_FACE * caseOuterWidth(config) + RANGE_END_PANEL;

export const rangeDepth = (config: ShelfConfig = DEFAULT_SHELF_CONFIG): number =>
  caseOuterDepth(config) * 2;

export const rangePitch = (config: ShelfConfig = DEFAULT_SHELF_CONFIG): number =>
  rangeDepth(config) + ALCOVE_DEPTH;

/** Front faces the base hall carries: the shelving visible from the doors. */
export const BASE_FACE_COUNT = BASE_RANGES_PER_SIDE * 2;

/**
 * How many faces to build shelving on for a collection that needs `needed`.
 *
 * Every front face of the base hall is shelved whether or not there is
 * anything for it yet, because a library hall with three bare range-ends a
 * side is not a library. Beyond that the hall builds exactly what is needed.
 */
export const furnishedFaceCount = (needed: number): number => Math.max(needed, BASE_FACE_COUNT);

/** Ranges per side needed to carry `faceCount` shelved faces. */
export const rangesPerSide = (faceCount: number): number => {
  const base = BASE_RANGES_PER_SIDE;
  // The base hall offers its fronts, then its backs: 4 faces per range pair.
  const beyond = Math.max(0, faceCount - base * 4);
  return base + Math.ceil(beyond / 4);
};

export const hallDepth = (ranges: number, config: ShelfConfig = DEFAULT_SHELF_CONFIG): number =>
  Number(
    (
      ENTRANCE_DEPTH +
      ranges * rangeDepth(config) +
      Math.max(0, ranges - 1) * ALCOVE_DEPTH +
      BACK_DEPTH
    ).toFixed(3),
  );

/**
 * Which range face each face index lands on.
 *
 * Stable as the hall grows, so adding books never moves a section: the base
 * ranges offer their front faces first (nearest the doors first, left then
 * right), then their backs, and every range added later offers its front and
 * back together after all of those.
 */
export const faceSlot = (
  faceIndex: number,
): { rangeIndex: number; side: HallSide; front: boolean } => {
  const base = BASE_RANGES_PER_SIDE;
  if (faceIndex < base * 2) {
    return {
      rangeIndex: Math.floor(faceIndex / 2),
      side: faceIndex % 2 === 0 ? -1 : 1,
      front: true,
    };
  }
  if (faceIndex < base * 4) {
    const index = faceIndex - base * 2;
    return { rangeIndex: Math.floor(index / 2), side: index % 2 === 0 ? -1 : 1, front: false };
  }
  const index = faceIndex - base * 4;
  const pair = Math.floor(index / 4);
  const within = index % 4;
  return {
    rangeIndex: base + pair,
    side: within % 2 === 0 ? -1 : 1,
    front: within < 2,
  };
};

const box = (x: number, z: number, width: number, depth: number): Footprint => ({
  x,
  z,
  halfWidth: width / 2,
  halfDepth: depth / 2,
});

const place = (
  x: number,
  z: number,
  rotationY: number,
  width: number,
  depth: number,
): Placement => ({
  position: [x, 0, z],
  rotation: [0, rotationY, 0],
  footprint: box(x, z, width, depth),
});

const withHeight = (footprint: Footprint, height: number): Blocker => ({ ...footprint, height });

const WINDOW_WIDTH = 1.6;
const WINDOW_RECT = 2.0;
const WINDOW_SILL = 2.45;

/**
 * Plan the hall for `faceCount` shelved faces. Callers usually pass
 * `furnishedFaceCount(needed)`.
 */
export const planLibrary = (
  faceCount: number,
  config: ShelfConfig = DEFAULT_SHELF_CONFIG,
): LibraryPlan => {
  const faces = Math.max(1, faceCount);
  const ranges = rangesPerSide(faces);
  const depth = hallDepth(ranges, config);
  const room: RoomDimensions = { width: HALL_WIDTH, depth, height: HALL_HEIGHT };
  const halfW = room.width / 2;
  const halfD = room.depth / 2;

  const caseW = caseOuterWidth(config);
  const caseD = caseOuterDepth(config);
  const rDepth = rangeDepth(config);
  const rLength = rangeLength(config);
  const pitch = rangePitch(config);
  const shelfTop = caseHeight(config);

  /** z of range k's front plane, the face nearest the doors. */
  const frontPlane = (k: number) => halfD - ENTRANCE_DEPTH - k * pitch;
  const rangeCentreZ = (k: number) => frontPlane(k) - rDepth / 2;

  const faceByRange = new Map<string, number>();
  for (let face = 0; face < faces; face += 1) {
    const slot = faceSlot(face);
    faceByRange.set(`${slot.side}:${slot.rangeIndex}:${slot.front ? 'f' : 'b'}`, face);
  }

  const rangePlacements: RangePlacement[] = [];
  const facePlacements: FacePlacement[] = [];
  const cases: BookcasePlacement[] = [];

  for (let k = 0; k < ranges; k += 1) {
    for (const side of [-1, 1] as const) {
      const wallX = side * (halfW - WALL_GAP);
      const centreX = side * (halfW - WALL_GAP - rLength / 2);
      const z = rangeCentreZ(k);
      const frontFace = faceByRange.get(`${side}:${k}:f`);
      const backFace = faceByRange.get(`${side}:${k}:b`);

      rangePlacements.push({
        side,
        rangeIndex: k,
        position: [centreX, 0, z],
        length: rLength,
        depth: rDepth,
        frontFace,
        backFace,
        // Runs right to the wall, so nobody slips into the gap behind it.
        footprint: box(side * (halfW - (rLength + WALL_GAP) / 2), z, rLength + WALL_GAP, rDepth),
      });

      for (const [faceIndex, front] of [
        [frontFace, true],
        [backFace, false],
      ] as const) {
        if (faceIndex === undefined) continue;
        const caseZ = z + (front ? caseD / 2 : -caseD / 2);
        const rotation: [number, number, number] = [0, front ? 0 : Math.PI, 0];
        // Aisle end first: it is the case a reader walking the aisle sees.
        const aisleX = wallX - side * (caseW * 1.5);
        const wallSideX = wallX - side * (caseW * 0.5);
        const first = faceIndex * CASES_PER_FACE;
        cases.push(
          { caseIndex: first, faceIndex, position: [aisleX, 0, caseZ], rotation },
          { caseIndex: first + 1, faceIndex, position: [wallSideX, 0, caseZ], rotation },
        );
        facePlacements.push({
          faceIndex,
          side,
          rangeIndex: k,
          front,
          caseIndices: [first, first + 1],
          signPosition: [(aisleX + wallSideX) / 2, shelfTop + 0.17, caseZ + (front ? 0.02 : -0.02)],
          rotation,
        });
      }
    }
  }

  cases.sort((a, b) => a.caseIndex - b.caseIndex);
  facePlacements.sort((a, b) => a.faceIndex - b.faceIndex);

  // --- Windows: one over every alcove, the entrance and the back, both sides.
  const alcoveCentres = Array.from(
    { length: ranges - 1 },
    (_, k) => (frontPlane(k) - rDepth + frontPlane(k + 1)) / 2,
  );
  const entranceWindowZ = halfD - ENTRANCE_DEPTH / 2;
  const backWindowZ = frontPlane(ranges - 1) - rDepth - BACK_DEPTH / 2;
  const sideWindowZ = [entranceWindowZ, ...alcoveCentres, backWindowZ];
  const windows: WindowPlacement[] = [
    ...sideWindowZ.flatMap((along) =>
      (['left', 'right'] as const).map((wall): WindowPlacement => ({
        wall,
        along,
        sill: WINDOW_SILL,
        width: WINDOW_WIDTH,
        rectHeight: WINDOW_RECT,
      })),
    ),
    // The end of the nave: a tall window to walk towards, over the seat.
    { wall: 'back', along: 0, sill: WAINSCOT_HEIGHT + 0.05, width: 2.8, rectHeight: 2.1 },
    // A fanlight over the front doors.
    { wall: 'front', along: 0, sill: 3.6, width: 2.2, rectHeight: 0.3 },
  ];

  // --- Reading tables down the aisle, one per alcove. The back of the hall
  // belongs to the window seat.
  const tables: TablePlacement[] = alcoveCentres.map((z) => {
    const table = place(0, z, 0, 1.1, 2.6);
    const chairs = [-1, 1].flatMap((sideX) =>
      [-0.62, 0.62].map((dz) =>
        place(sideX * 0.88, z + dz, sideX < 0 ? Math.PI / 2 : -Math.PI / 2, 0.5, 0.5),
      ),
    );
    return {
      ...table,
      chairs,
      lamps: [
        [0, 0, -0.68],
        [0, 0, 0.68],
      ],
    };
  });

  // --- The entrance: desk to the right of the doors, a nook to the left.
  const deskZ = halfD - 2.1;
  const desk = place(3.55, deskZ, -Math.PI / 2, 2.4, 0.75);
  // A desk turned a quarter turn: its footprint swaps axes.
  desk.footprint = box(3.55, deskZ, 0.75, 2.4);
  // Behind the desk, facing it: towards -x, which is a quarter turn clockwise.
  const deskChair = place(4.45, deskZ + 0.2, -Math.PI / 2, 0.55, 0.55);

  const nookCentre: [number, number, number] = [-3.55, 0, halfD - 2.2];
  const armchairs = [
    place(nookCentre[0] - 0.75, nookCentre[2] - 0.35, Math.PI / 2 + 0.45, 0.85, 0.85),
    place(nookCentre[0] + 0.85, nookCentre[2] + 0.25, -Math.PI / 2 - 0.35, 0.85, 0.85),
  ];
  const sideTable = place(nookCentre[0] + 0.1, nookCentre[2] - 0.65, 0, 0.5, 0.5);
  const floorLamp = place(nookCentre[0] - 1.35, nookCentre[2] + 0.75, 0, 0.36, 0.36);

  const windowSeat = place(0, -halfD + 0.32, 0, 2.9, 0.62);
  const globe = place(3.9, -halfD + 1.4, -0.5, 0.7, 0.7);

  const plants: Placement[] = [
    place(halfW - 0.55, halfD - 0.55, 0.4, 0.6, 0.6),
    place(-halfW + 0.55, halfD - 0.55, -0.7, 0.55, 0.55),
    place(-halfW + 0.6, -halfD + 0.6, 1.1, 0.6, 0.6),
    place(-2.1, -halfD + 0.45, 0.2, 0.5, 0.5),
    place(2.1, -halfD + 0.45, -0.4, 0.5, 0.5),
  ];

  // Lit pools down the aisle. Capped: each is a real light, and lights are the
  // per-fragment cost that grows with the hall.
  const chandeliers = tables
    .slice(0, 4)
    .map((table): [number, number, number] => [0, HALL_HEIGHT - 1.55, table.position[2]]);

  const obstacles: Footprint[] = [
    ...rangePlacements.map((range) => range.footprint),
    ...tables.flatMap((table) => [
      table.footprint,
      ...table.chairs.map((chair) => chair.footprint),
    ]),
    desk.footprint,
    deskChair.footprint,
    ...armchairs.map((chair) => chair.footprint),
    sideTable.footprint,
    floorLamp.footprint,
    windowSeat.footprint,
    globe.footprint,
    ...plants.map((plant) => plant.footprint),
  ];

  const blockers: Blocker[] = [
    ...rangePlacements.map((range) => withHeight(range.footprint, shelfTop + 0.35)),
    ...tables.map((table) => withHeight(table.footprint, 0.82)),
    withHeight(desk.footprint, 1.15),
    withHeight(floorLamp.footprint, 1.7),
    withHeight(globe.footprint, 1.25),
    ...plants.map((plant) => withHeight(plant.footprint, 1.3)),
  ];

  return {
    room,
    ranges: rangePlacements,
    faces: facePlacements,
    cases,
    windows,
    tables,
    desk,
    deskChair,
    nook: { rug: { position: nookCentre, radius: 1.7 }, armchairs, sideTable, floorLamp },
    windowSeat,
    globe,
    plants,
    chandeliers,
    doors: { position: [0, 0, halfD], width: 2.2, height: 3.4 },
    obstacles,
    blockers,
  };
};

/** Where the reader stands and looks on arrival. */
export interface SpawnPose {
  x: number;
  z: number;
  /** Radians about +y; 0 looks down the hall towards the back wall. */
  yaw: number;
  /** Radians; slightly negative looks a touch down. */
  pitch: number;
}

/** Half the horizontal field of view, from three's vertical `fov`. */
export const halfHorizontalFov = (fovDegrees: number, aspect: number): number =>
  Math.atan(Math.tan((fovDegrees * Math.PI) / 360) * Math.max(aspect, 0.01));

/**
 * Where the reader arrives: just inside the doors, turned towards the first
 * section of the stacks.
 *
 * Not dead ahead, and not straight at the books either. Facing straight down
 * the aisle puts the first shelves at the very edge of a laptop's view and off
 * a phone's altogether; facing the shelves squarely loses the hall. Turning
 * part of the way puts the first books on screen with the hall running away
 * beside them, and the narrower the screen, the further the turn, because
 * less fits across - `fov` is VERTICAL in three.js.
 */
export const spawnPose = (plan: LibraryPlan, fovDegrees: number, aspect: number): SpawnPose => {
  const x = 0;
  // Far enough in that a camera following the avatar has room behind it.
  const z = plan.room.depth / 2 - 2.4;
  const face = plan.faces[0];
  if (!face) return { x, z, yaw: 0, pitch: -0.05 };

  const toFace = Math.atan2(-(face.signPosition[0] - x), -(face.signPosition[2] - z));
  const half = halfHorizontalFov(fovDegrees, aspect);
  const yaw = Math.sign(toFace) * Math.max(0, Math.abs(toFace) - half * 0.5);
  return { x, z, yaw, pitch: -0.06 };
};
