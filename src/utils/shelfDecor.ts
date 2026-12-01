import { hashString } from './hash';
import {
  DEFAULT_SHELF_CONFIG,
  shelfSurfaceY,
  type BookPlacement,
  type ShelfConfig,
} from './shelfLayout';

/**
 * What stands on a shelf that has no books on it yet.
 *
 * A library is built with room to grow, so most of its shelving is waiting for
 * books, and rows of bare boards read as a warehouse rather than as a room
 * someone lives in. People style the shelves they have not filled: a plant, a
 * vase, a framed print, a pair of candlesticks. This does the same, sparsely,
 * and only on shelves with NO books, so a book arriving always displaces the
 * ornament rather than squeezing in beside it.
 *
 * Deterministic: the same shelf carries the same ornament on every visit.
 */

export const DECOR_KINDS = ['plant', 'vase', 'candles', 'frame', 'jar'] as const;
export type DecorKind = (typeof DECOR_KINDS)[number];

export interface DecorItem {
  caseIndex: number;
  shelfIndex: number;
  kind: DecorKind;
  /** In the bookcase's own space, standing on the shelf board. */
  position: [number, number, number];
  rotationY: number;
  scale: number;
  /** Picks a colour from a small palette, so a row of vases is not a row of clones. */
  tint: number;
}

const unit = (seed: string) => (hashString(seed) % 10000) / 10000;

/** Roughly half of the empty shelves carry something; a few carry two. */
const FIRST_CHANCE = 0.55;
const SECOND_CHANCE = 0.18;

export const shelfDecor = (
  caseIndices: readonly number[],
  placements: readonly BookPlacement[],
  config: ShelfConfig = DEFAULT_SHELF_CONFIG,
): DecorItem[] => {
  const occupied = new Set(placements.map((item) => `${item.caseIndex}:${item.shelfIndex}`));
  const items: DecorItem[] = [];
  const span = config.shelfWidth / 2 - 0.22;

  for (const caseIndex of caseIndices) {
    for (let shelfIndex = 0; shelfIndex < config.shelvesPerCase; shelfIndex += 1) {
      if (occupied.has(`${caseIndex}:${shelfIndex}`)) continue;
      const seed = `decor:${caseIndex}:${shelfIndex}`;
      if (unit(`${seed}:any`) >= FIRST_CHANCE) continue;

      const count = unit(`${seed}:two`) < SECOND_CHANCE / FIRST_CHANCE ? 2 : 1;
      // Two ornaments go to opposite halves of the shelf, never on top of each other.
      const firstSide = unit(`${seed}:side`) < 0.5 ? -1 : 1;
      for (let n = 0; n < count; n += 1) {
        const side = count === 1 ? 0 : n === 0 ? firstSide : -firstSide;
        const jitter = (unit(`${seed}:x:${n}`) - 0.5) * (count === 1 ? span * 2 : span * 0.6);
        const x = count === 1 ? jitter : side * span * 0.6 + jitter;
        items.push({
          caseIndex,
          shelfIndex,
          kind: DECOR_KINDS[hashString(`${seed}:kind:${n}`) % DECOR_KINDS.length]!,
          position: [x, shelfSurfaceY(shelfIndex, config), 0.01],
          rotationY: (unit(`${seed}:yaw:${n}`) - 0.5) * 0.9,
          scale: 0.85 + unit(`${seed}:size:${n}`) * 0.3,
          tint: hashString(`${seed}:tint:${n}`) % 4,
        });
      }
    }
  }
  return items;
};
