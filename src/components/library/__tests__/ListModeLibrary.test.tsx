import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Book, Shelf } from '@/models';
import { ListModeLibrary, type ListModeLibraryProps } from '../ListModeLibrary';

const book = (id: string, status: Book['status'], shelfIds?: string[]): Book => ({
  id,
  title: `Title ${id}`,
  authors: ['An Author'],
  status,
  shelfIds,
  source: 'test',
  sourceId: id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const shelf = (id: string, name: string, position: number): Shelf => ({
  id,
  name,
  position,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const BOOKS = [
  book('1', 'read', ['poetry']),
  book('2', 'read'),
  book('3', 'reading', ['poetry']),
  book('4', 'want_to_read', ['poetry', 'essays']),
];
const SHELVES = [shelf('poetry', 'Poetry', 0), shelf('essays', 'Essays', 1)];

const renderList = (overrides: Partial<ListModeLibraryProps> = {}) => {
  const props: ListModeLibraryProps = {
    books: BOOKS,
    shelves: SHELVES,
    onSelectBook: () => {},
    ...overrides,
  };
  const view = render(<ListModeLibrary {...props} />);
  return { ...view, props };
};

/** A filter chip by its label; its accessible name also carries the count. */
const chip = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label} \\d+$`) });
const shown = () =>
  within(screen.getByRole('list'))
    .getAllByRole('button')
    .map((button) => button.querySelector('p.font-serif')?.textContent);

describe('ListModeLibrary filter', () => {
  it('offers everything, each status and each shelf in order, with counts', () => {
    renderList();
    const names = within(screen.getByRole('group', { name: 'Filter the library' }))
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names).toEqual([
      'All 4',
      'Reading 1',
      'Read 2',
      'Want to read 1',
      'Did not finish 0',
      'Poetry 3',
      'Essays 1',
    ]);
    expect(chip('All').getAttribute('aria-pressed')).toBe('true');
  });

  it('narrows the grid to one status', () => {
    renderList();
    fireEvent.click(chip('Read'));
    expect(chip('Read').getAttribute('aria-pressed')).toBe('true');
    expect(chip('All').getAttribute('aria-pressed')).toBe('false');
    expect(shown()).toEqual(['Title 1', 'Title 2']);
  });

  it('shows everything on a shelf, whatever its status', () => {
    renderList();
    fireEvent.click(chip('Poetry'));
    expect(shown()).toEqual(['Title 1', 'Title 3', 'Title 4']);
  });

  it('says so plainly when a status has nothing in it', () => {
    renderList();
    fireEvent.click(chip('Did not finish'));
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText('Nothing set aside unfinished.')).toBeTruthy();
  });

  it('says so when a shelf is empty', () => {
    renderList({ shelves: [...SHELVES, shelf('empty', 'Someday', 2)] });
    fireEvent.click(chip('Someday'));
    expect(screen.getByText('Nothing on this shelf yet.')).toBeTruthy();
  });

  it('falls back to everything when the chosen shelf is deleted', () => {
    const { rerender, props } = renderList();
    fireEvent.click(chip('Essays'));
    rerender(<ListModeLibrary {...props} shelves={[SHELVES[0]!]} />);
    expect(chip('All').getAttribute('aria-pressed')).toBe('true');
    expect(shown()).toHaveLength(4);
  });

  it('keeps the badge that marks a book as not finished', () => {
    renderList();
    const card = screen.getByRole('button', { name: /Title 3/ });
    expect(within(card).getByText('Reading')).toBeTruthy();
    expect(within(screen.getByRole('button', { name: /Title 1/ })).queryByText('Read')).toBeNull();
  });

  it('offers shelf management only when asked to', () => {
    renderList();
    expect(screen.queryByRole('button', { name: 'Manage shelves' })).toBeNull();

    const onManageShelves = vi.fn();
    renderList({ onManageShelves });
    fireEvent.click(screen.getByRole('button', { name: 'Manage shelves' }));
    expect(onManageShelves).toHaveBeenCalledOnce();
  });

  it('keeps the first-book empty state, and no filters, for an empty library', () => {
    renderList({ books: [], onManageShelves: () => {} });
    expect(screen.getByText('No books yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^All/ })).toBeNull();
    // The owner can still set shelves up before the first book arrives.
    expect(screen.getByRole('button', { name: 'Manage shelves' })).toBeTruthy();
  });
});
