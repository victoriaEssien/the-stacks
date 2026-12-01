import type { IsoDate } from './book';

/**
 * A shelf the reader made themselves: "Thrillers", "Comfort reads".
 *
 * Distinct from a book's STATUS. Status is exclusive and describes where the
 * reader is with a book (want to read, reading, read, did not finish); a shelf
 * is a collection, and a book can be on several. In the room each shelf is its
 * own signed section of the stacks.
 */
export interface Shelf {
  id: string;
  name: string;
  /** Sort order among the reader's shelves, ascending. Also the order in the room. */
  position: number;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

/** Longest name a section sign can carry and still be read across an aisle. */
export const SHELF_NAME_MAX = 40;

export const isShelf = (value: unknown): value is Shelf => {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<Shelf>;
  return typeof s.id === 'string' && typeof s.name === 'string' && typeof s.position === 'number';
};

/**
 * A typed name as it is stored: inner runs of whitespace collapsed, trimmed,
 * and cut to what the sign can carry. An empty result means there was no name.
 */
export const normaliseShelfName = (raw: string): string =>
  raw.replace(/\s+/g, ' ').trim().slice(0, SHELF_NAME_MAX).trim();

/**
 * Position order. Two shelves can share a position (two tabs creating at once),
 * so creation time and then id break the tie, and the order never wobbles
 * between loads.
 */
export const compareShelves = (a: Shelf, b: Shelf): number =>
  a.position - b.position ||
  (a.createdAt ?? '').localeCompare(b.createdAt ?? '') ||
  a.id.localeCompare(b.id);

/**
 * The shelves a book is on, in the shelves' own order (`shelves` is expected
 * sorted). An id whose shelf has been deleted is skipped rather than shown.
 */
export const shelvesOf = (
  shelfIds: readonly string[] | undefined,
  shelves: readonly Shelf[],
): Shelf[] => {
  if (!shelfIds || shelfIds.length === 0) return [];
  const wanted = new Set(shelfIds);
  return shelves.filter((shelf) => wanted.has(shelf.id));
};
