import { describe, expect, it } from 'vitest';
import type { Book } from '@/models';
import { computeStats } from '../stats';

const book = (overrides: Partial<Book>): Book => ({
  id: overrides.id ?? 'id',
  title: 'A Book',
  authors: ['An Author'],
  status: 'read',
  source: 'test',
  sourceId: 'test',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('computeStats', () => {
  it('counts only read books on the shelf tally', () => {
    const stats = computeStats([
      book({ id: '1' }),
      book({ id: '2', status: 'reading' }),
      book({ id: '3', status: 'want_to_read' }),
    ]);
    expect(stats.booksRead).toBe(1);
    expect(stats.currentlyReading).toHaveLength(1);
    expect(stats.wantToRead).toBe(1);
  });

  it('averages ratings only across rated books', () => {
    const stats = computeStats([
      book({ id: '1', rating: 5 }),
      book({ id: '2', rating: 4 }),
      book({ id: '3' }),
    ]);
    expect(stats.averageRating).toBe(4.5);
  });

  it('leaves the average undefined when nothing is rated', () => {
    expect(computeStats([book({ id: '1' })]).averageRating).toBeUndefined();
  });

  it('counts books finished in the current year', () => {
    const stats = computeStats(
      [
        book({ id: '1', dateFinished: '2026-03-04' }),
        book({ id: '2', dateFinished: '2024-03-04' }),
      ],
      new Date('2026-09-01'),
    );
    expect(stats.booksThisYear).toBe(1);
  });

  it('says how many read books the year count could not place', () => {
    // The real library: 25 read, one with a date. "This year: 1" is only
    // honest beside "24 have no finish date".
    const stats = computeStats(
      [
        book({ id: '1', dateFinished: '2026-03-04' }),
        book({ id: '2' }),
        book({ id: '3', dateFinished: 'not a date' }),
        book({ id: '4', status: 'reading' }),
      ],
      new Date('2026-09-01'),
    );
    expect(stats.booksThisYear).toBe(1);
    expect(stats.undatedRead).toBe(2);
  });

  it('counts books set aside unfinished apart from the ones read', () => {
    const stats = computeStats([
      book({ id: '1' }),
      book({ id: '2', status: 'dnf', pageCount: 300, rating: 1 }),
    ]);
    expect(stats.didNotFinish).toBe(1);
    expect(stats.booksRead).toBe(1);
    // A book put down is not a book read: its pages and rating stay out.
    expect(stats.pagesRead).toBe(0);
    expect(stats.averageRating).toBeUndefined();
  });
});
