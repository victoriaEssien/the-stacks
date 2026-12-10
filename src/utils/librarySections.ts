import { compareShelves, type Book, type Shelf } from '@/models';
import {
  DEFAULT_SHELF_CONFIG,
  layOutBooks,
  type BookPlacement,
  type ShelfConfig,
} from './shelfLayout';

/**
 * Which part of the library each book physically stands in.
 *
 * A real book is in one place, so this is a partition, not a set of filters:
 * every book is in exactly one section, or on the desk. The list view is where
 * a book on several shelves shows up on all of them.
 *
 *   reading         on the desk, not in the stacks
 *   want to read    To Be Read
 *   did not finish  Did Not Finish
 *   read            the first of its own shelves (by the shelves' order), else Read
 *
 * Unread books stay in To Be Read even when they are on a custom shelf: a
 * "Thrillers" section is a collection of thrillers the reader has read, and the
 * one waiting on the pile has not earned its place there yet.
 *
 * Pure and deterministic, so the room and its tests agree.
 */

export type SectionKind = 'read' | 'want_to_read' | 'dnf' | 'shelf';

export interface LibrarySection {
  /** Stable across renders: `status:read`, `shelf:<id>`. */
  key: string;
  kind: SectionKind;
  /** What the sign over the section says. */
  title: string;
  shelfId?: string;
  /** Oldest first, the order they were added. */
  books: Book[];
}

/** The signs, in the library's own voice. */
export const SECTION_TITLE: Record<Exclude<SectionKind, 'shelf'>, string> = {
  read: 'Read',
  want_to_read: 'To Be Read',
  dnf: 'Did Not Finish',
};

const byAdded = (a: Book, b: Book) => a.createdAt.localeCompare(b.createdAt);

/**
 * Split the library into its sections, in the order they stand in the hall:
 * Read first, To Be Read next, the reader's own shelves after that, and Did Not
 * Finish at the back. Every section is returned even when empty, because an
 * empty section is still a place in the library - the sign says what will go
 * there.
 */
export const buildSections = (
  books: readonly Book[],
  shelves: readonly Shelf[],
): LibrarySection[] => {
  const ordered = [...shelves].sort(compareShelves);
  const shelfRank = new Map(ordered.map((shelf, index) => [shelf.id, index]));

  const read: Book[] = [];
  const toRead: Book[] = [];
  const dnf: Book[] = [];
  const onShelf = new Map<string, Book[]>(ordered.map((shelf) => [shelf.id, []]));

  for (const book of [...books].sort(byAdded)) {
    if (book.status === 'reading') continue;
    if (book.status === 'want_to_read') {
      toRead.push(book);
      continue;
    }
    if (book.status === 'dnf') {
      dnf.push(book);
      continue;
    }

    // Unknown ids (a shelf deleted on another device) are skipped, not trusted.
    const first = (book.shelfIds ?? [])
      .filter((id) => shelfRank.has(id))
      .sort((a, b) => shelfRank.get(a)! - shelfRank.get(b)!)[0];
    if (first) onShelf.get(first)!.push(book);
    else read.push(book);
  }

  return [
    { key: 'status:read', kind: 'read', title: SECTION_TITLE.read, books: read },
    {
      key: 'status:want_to_read',
      kind: 'want_to_read',
      title: SECTION_TITLE.want_to_read,
      books: toRead,
    },
    ...ordered.map((shelf): LibrarySection => ({
      key: `shelf:${shelf.id}`,
      kind: 'shelf',
      title: shelf.name,
      shelfId: shelf.id,
      books: onShelf.get(shelf.id) ?? [],
    })),
    { key: 'status:dnf', kind: 'dnf', title: SECTION_TITLE.dnf, books: dnf },
  ];
};

/** Books being read right now, oldest first. They live on the desk. */
export const booksOnDesk = (books: readonly Book[]): Book[] =>
  books.filter((book) => book.status === 'reading').sort(byAdded);

/** Bookcases that stand side by side and share one sign: one face of a range. */
export const CASES_PER_FACE = 2;

export interface PlacedSection {
  section: LibrarySection;
  /** The first range face (see `LibraryPlan.faces`) this section occupies. */
  firstFace: number;
  faceCount: number;
}

export interface SectionLayout {
  /** Every book's place, with `caseIndex` counted across the whole library. */
  placements: BookPlacement[];
  sections: PlacedSection[];
  /** Range faces the library needs, at least one per section. */
  faceCount: number;
  byId: Record<string, BookPlacement>;
}

/**
 * Lay every section out on its own range faces.
 *
 * A section starts on a fresh face and owns every face it needs, so a sign over
 * a face always names everything beneath it. The spare room on a section's
 * last face is that section's room to grow, which is how real stacks are
 * shelved.
 */
export const layOutSections = (
  sections: readonly LibrarySection[],
  config: ShelfConfig = DEFAULT_SHELF_CONFIG,
): SectionLayout => {
  const placements: BookPlacement[] = [];
  const placed: PlacedSection[] = [];
  let face = 0;

  for (const section of sections) {
    const local = layOutBooks(section.books, config);
    const faceCount = Math.max(1, Math.ceil(local.caseCount / CASES_PER_FACE));
    const caseOffset = face * CASES_PER_FACE;
    for (const placement of local.placements) {
      placements.push({ ...placement, caseIndex: placement.caseIndex + caseOffset });
    }
    placed.push({ section, firstFace: face, faceCount });
    face += faceCount;
  }

  const byId: Record<string, BookPlacement> = {};
  for (const placement of placements) byId[placement.bookId] = placement;

  return { placements, sections: placed, faceCount: Math.max(1, face), byId };
};

/** The section whose sign hangs over `faceIndex`, if any. */
export const sectionForFace = (
  layout: SectionLayout,
  faceIndex: number,
): PlacedSection | undefined =>
  layout.sections.find(
    (item) => faceIndex >= item.firstFace && faceIndex < item.firstFace + item.faceCount,
  );
