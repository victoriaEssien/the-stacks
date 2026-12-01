import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, Shelf } from '@/models';
import { shelfRepository } from '@/services/persistence';
import { useLibraryStore } from '@/stores/libraryStore';
import { useShelfStore } from '@/stores/shelfStore';
import { appError, err } from '@/utils/result';
import { ShelvesPanel } from '../ShelvesPanel';

const shelf = (id: string, name: string, position: number): Shelf => ({
  id,
  name,
  position,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const book = (id: string, shelfIds?: string[]): Book => ({
  id,
  title: id,
  authors: ['A'],
  status: 'read',
  shelfIds,
  source: 'test',
  sourceId: id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const seed = async (shelves: Shelf[], books: Book[] = []) => {
  await shelfRepository.saveMany(shelves);
  await act(() => useShelfStore.getState().load());
  useLibraryStore.setState({ books, loadState: 'ready' });
};

const renderPanel = () => {
  const onClose = vi.fn();
  render(<ShelvesPanel onClose={onClose} />);
  return { onClose };
};

const rows = () =>
  within(screen.getByRole('list'))
    .getAllByRole('listitem')
    .map((item) => item.querySelector('p.font-serif')?.textContent);

beforeEach(() => {
  localStorage.clear();
  useShelfStore.setState({ shelves: [], loadState: 'idle', error: undefined });
  useLibraryStore.setState({ books: [], loadState: 'idle', error: undefined });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('ShelvesPanel', () => {
  it('explains what a shelf is for', () => {
    renderPanel();
    expect(screen.getByRole('dialog', { name: 'Your shelves' })).toBeTruthy();
    expect(screen.getByText(/own signed bookcase/)).toBeTruthy();
    expect(screen.getByText('No shelves yet')).toBeTruthy();
  });

  it('lists the shelves in order, each with how many books are on it', async () => {
    await seed(
      [shelf('b', 'Essays', 1), shelf('a', 'Poetry', 0)],
      [book('1', ['a']), book('2', ['a', 'b'])],
    );
    renderPanel();
    expect(rows()).toEqual(['Poetry', 'Essays']);
    expect(screen.getByText('2 books')).toBeTruthy();
    expect(screen.getByText('1 book')).toBeTruthy();
  });

  it('makes a new shelf', async () => {
    renderPanel();
    const input = screen.getByRole('textbox', { name: 'New shelf' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Comfort reads' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(rows()).toEqual(['Comfort reads']));
    expect(input.value).toBe('');
  });

  it('says why a new shelf was refused, beside the box', async () => {
    await seed([shelf('a', 'Poetry', 0)]);
    renderPanel();
    fireEvent.change(screen.getByRole('textbox', { name: 'New shelf' }), {
      target: { value: 'POETRY' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect((await screen.findByRole('alert')).textContent).toContain('already have a shelf');
  });

  it('renames a shelf in place', async () => {
    await seed([shelf('a', 'Poetry', 0)]);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Rename Poetry' }));
    const input = screen.getByRole('textbox', { name: 'New name for Poetry' });
    fireEvent.change(input, { target: { value: 'Verse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(rows()).toEqual(['Verse']));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename Verse' }));
  });

  it('backs out of a rename on Escape without closing the panel', async () => {
    await seed([shelf('a', 'Poetry', 0)]);
    const { onClose } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Rename Poetry' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'New name for Poetry' }), {
      key: 'Escape',
    });

    expect(screen.queryByRole('textbox', { name: 'New name for Poetry' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(rows()).toEqual(['Poetry']);
  });

  it('reports a refused rename on the row it belongs to', async () => {
    await seed([shelf('a', 'Poetry', 0), shelf('b', 'Essays', 1)]);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Rename Essays' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'New name for Essays' }), {
      target: { value: 'poetry' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    const alert = await screen.findByRole('alert');
    expect(alert.closest('li')?.textContent).toContain('already have a shelf');
    // Still editing, so the name can be fixed rather than retyped.
    expect(screen.getByRole('textbox', { name: 'New name for Essays' })).toBeTruthy();
  });

  it('moves a shelf, and will not move one past the end', async () => {
    await seed([shelf('a', 'Poetry', 0), shelf('b', 'Essays', 1)]);
    renderPanel();

    const up = screen.getByRole('button', { name: 'Move Poetry up' });
    expect(up.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(up);
    expect(rows()).toEqual(['Poetry', 'Essays']);

    fireEvent.click(screen.getByRole('button', { name: 'Move Essays up' }));
    await waitFor(() => expect(rows()).toEqual(['Essays', 'Poetry']));
  });

  it('asks before deleting, and keeps the shelf if told to', async () => {
    await seed([shelf('a', 'Poetry', 0)]);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Poetry' }));

    expect(screen.getByText('Delete "Poetry"? Its books stay in the library.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(rows()).toEqual(['Poetry']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete Poetry' }));
  });

  it('deletes a shelf and takes it off its books, which stay', async () => {
    await seed([shelf('a', 'Poetry', 0)], [book('1', ['a'])]);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Poetry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.getByText('No shelves yet')).toBeTruthy());
    await waitFor(() => expect(useLibraryStore.getState().books[0]?.shelfIds).toEqual([]));
    expect(useLibraryStore.getState().books).toHaveLength(1);
  });

  it('offers to try again when the shelves could not be loaded', async () => {
    vi.spyOn(shelfRepository, 'list').mockResolvedValueOnce(
      err(appError('persistence', 'That change could not be saved.')),
    );
    await act(() => useShelfStore.getState().load());
    renderPanel();

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Your shelves could not be loaded.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
