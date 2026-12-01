import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The geometry of an arched window, in the window's own space: x along the
 * wall, y up from the sill, z out of the wall into the room. The opening is cut
 * into the wall by `Hall`; this is everything that lives in the opening.
 *
 * Built once per window size and shared, because a hall has a dozen identical
 * windows and each would otherwise be a dozen draw calls.
 */

/** How deep the opening is: the wall has a thickness only here, where it shows. */
export const REVEAL_DEPTH = 0.32;
const FRAME = 0.06;
const BAR = 0.035;
/** Where the glass sits within the depth of the wall. */
export const GLASS_Z = -REVEAL_DEPTH * 0.55;

export interface WindowGeometry {
  /** Jambs and the head of the opening, plastered like the wall. */
  reveal: THREE.BufferGeometry;
  /** The arched soffit, seen from inside a half cylinder. */
  revealArch: THREE.BufferGeometry;
  /** The deep inner sill, in light wood. */
  sill: THREE.BufferGeometry;
  /** Frame, mullion, transoms and the arched head, in dark wood. */
  frame: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
}

/**
 * The outline of the opening: straight sides and a semicircular head, centred
 * on `x`, starting at `y`. Used both for the glass and for the hole in the wall,
 * so the two always agree.
 */
export const archOutline = (
  x: number,
  y: number,
  width: number,
  rectHeight: number,
  path: THREE.Path = new THREE.Path(),
): THREE.Path => {
  const r = width / 2;
  path.moveTo(x - r, y);
  path.lineTo(x + r, y);
  path.lineTo(x + r, y + rectHeight);
  path.absarc(x, y + rectHeight, r, 0, Math.PI, false);
  path.lineTo(x - r, y);
  return path;
};

const CACHE = new Map<string, WindowGeometry>();

const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export const windowGeometry = (width: number, rectHeight: number): WindowGeometry => {
  const key = `${width}:${rectHeight}`;
  const cached = CACHE.get(key);
  if (cached) return cached;

  const r = width / 2;
  const T = REVEAL_DEPTH;

  const reveal = mergeGeometries([
    boxAt(0.05, rectHeight, T, -r - 0.025, rectHeight / 2, -T / 2),
    boxAt(0.05, rectHeight, T, r + 0.025, rectHeight / 2, -T / 2),
    boxAt(width + 0.1, 0.05, T, 0, -0.025, -T / 2),
  ]);

  // A half cylinder about the z axis, open at both ends: the curved head of the
  // opening. Turned so theta runs over the top - see CylinderGeometry's layout.
  const revealArch = new THREE.CylinderGeometry(r, r, T, 28, 1, true, Math.PI / 2, Math.PI)
    .rotateX(Math.PI / 2)
    .translate(0, rectHeight, -T / 2);

  const sill = boxAt(width + 0.26, 0.05, 0.2, 0, -0.025, 0.09);

  const frameZ = GLASS_Z;
  const head = new THREE.TorusGeometry(r - FRAME / 2, FRAME / 2, 6, 28, Math.PI).translate(
    0,
    rectHeight,
    frameZ,
  );
  const innerArch = new THREE.TorusGeometry(r * 0.5, BAR / 2, 6, 20, Math.PI).translate(
    0,
    rectHeight,
    frameZ,
  );
  const frame = mergeGeometries([
    boxAt(FRAME, rectHeight, FRAME, -r + FRAME / 2, rectHeight / 2, frameZ),
    boxAt(FRAME, rectHeight, FRAME, r - FRAME / 2, rectHeight / 2, frameZ),
    boxAt(width, FRAME, FRAME, 0, FRAME / 2, frameZ),
    // Glazing bars: one mullion up the middle, three transoms, a smaller arc in
    // the head. Enough to read as a real sash window from across the hall.
    boxAt(BAR, rectHeight + r, BAR, 0, (rectHeight + r) / 2, frameZ),
    ...[1 / 3, 2 / 3, 1].map((t) => boxAt(width, BAR, BAR, 0, rectHeight * t, frameZ)),
    head,
    innerArch,
  ]);

  const glassShape = new THREE.Shape();
  archOutline(0, 0, width, rectHeight, glassShape);
  const glass = new THREE.ShapeGeometry(glassShape, 24).translate(0, 0, frameZ - 0.005);

  const built = { reveal, revealArch, sill, frame, glass };
  CACHE.set(key, built);
  return built;
};
