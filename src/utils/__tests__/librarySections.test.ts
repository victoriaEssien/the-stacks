import { describe, expect, it } from 'vitest';
import type { Book, ReadingStatus, Shelf } from '@/models';
import {
  booksOnDesk,
  buildSections,
  CASES_PER_FACE,
  layOutSections,
  sectionForFace,
} from '@/utils/librarySections';
import { DEFAULT_SHELF_CONFIG } from '@/utils/shelfLayout';

let counter = 0;
const book = (status: ReadingStatus, extra: Partial<Book> = {}): Book => {
  counter += 1;
  return {
    id: `b${counter}`,
    title: `Book ${counter}`,
    authors: ['Someone'],
    source: 'test',
    sourceId: `s${counter}`,
    status,
    pageCount: 300,
    createdAt: `2026-01-${String(counter).padStart(2, '0')}T00:00:00Z`,
    updatedAt: '2026-01-01T00:00:00Z',
    ...extra,
  };
};

const shelf = (id: string, name: string, position: number): Shelf => ({
  id,
  name,
  position,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

describe('buildSections', () => {
  it('always has Read, To Be Read and Did Not Finish, even when empty', () => {
    expect(buildSections([], []).map((section) => section.title)).toEqual([
      'Read',
      'To Be Read',
      'Did Not Finish',
    ]);
  });

  it('puts every book in exactly one place', () => {
    const thrillers = shelf('t', 'Thrillers', 0);
    const books = [
      book('read'),
      book('read', { shelfIds: ['t'] }),
      book('want_to_read', { shelfIds: ['t'] }),
      book('dnf'),
      book('reading'),
    ];
    const sections = buildSections(books, [thrillers]);
    const placed = sections.flatMap((section) => section.books.map((item) => item.id));
    expect(new Set(placed).size).toBe(placed.length);
    expect(placed.length + booksOnDesk(books).length).toBe(books.length);
  });

  it('keeps an unread book on the To Be Read shelf even when it is on a custom shelf', () => {
    const waiting = book('want_to_read', { shelfIds: ['t'] });
    const sections = buildSections([waiting], [shelf('t', 'Thrillers', 0)]);
    expect(sections.find((section) => section.kind === 'want_to_read')!.books).toEqual([waiting]);
  });

  it('stands a read book on the first of its shelves, by the shelves own order', () => {
    const both = book('read', { shelfIds: ['b', 'a'] });
    const sections = buildSections([both], [shelf('a', 'Second', 2), shelf('b', 'First', 1)]);
    expect(sections.find((section) => section.title === 'First')!.books).toEqual([both]);
    expect(sections.find((section) => section.title === 'Second')!.books).toEqual([]);
  });

  it('ignores a shelf id whose shelf no longer exists', () => {
    const orphan = book('read', { shelfIds: ['gone'] });
    expect(buildSections([orphan], [])[0]!.books).toEqual([orphan]);
  });

  it('orders the hall Read, To Be Read, the reader own shelves, then Did Not Finish', () => {
    const sections = buildSections([], [shelf('x', 'Comfort reads', 0)]);
    expect(sections.map((section) => section.title)).toEqual([
      'Read',
      'To Be Read',
      'Comfort reads',
      'Did Not Finish',
    ]);
  });
});

describe('layOutSections', () => {
  it('starts every section on a fresh face', () => {
    const sections = buildSections([book('read'), book('want_to_read'), book('dnf')], []);
    const layout = layOutSections(sections);
    expect(layout.sections.map((item) => item.firstFace)).toEqual([0, 1, 2]);
    for (const placed of layout.sections) {
      for (const item of placed.section.books) {
        const caseIndex = layout.byId[item.id]!.caseIndex;
        expect(Math.floor(caseIndex / CASES_PER_FACE)).toBe(placed.firstFace);
      }
    }
  });

  it('gives a section as many faces as its books need', () => {
    const many = Array.from({ length: 140 }, () => book('read'));
    const layout = layOutSections(buildSections(many, []));
    const read = layout.sections[0]!;
    const cases = new Set(many.map((item) => layout.byId[item.id]!.caseIndex));
    expect(read.faceCount).toBe(Math.ceil(cases.size / CASES_PER_FACE));
    expect(layout.sections[1]!.firstFace).toBe(read.faceCount);
  });

  it('names the section under any face', () => {
    const layout = layOutSections(buildSections([], [shelf('x', 'Poetry', 0)]));
    expect(sectionForFace(layout, 2)!.section.title).toBe('Poetry');
    expect(sectionForFace(layout, 99)).toBeUndefined();
  });

  it('places books exactly where a single shelf layout would, offset by case', () => {
    const books = [book('dnf'), book('dnf')];
    const layout = layOutSections(buildSections(books, []));
    const placement = layout.byId[books[0]!.id]!;
    expect(placement.shelfIndex).toBe(DEFAULT_SHELF_CONFIG.shelvesPerCase - 1);
    expect(Math.floor(placement.caseIndex / CASES_PER_FACE)).toBe(2);
  });
});
