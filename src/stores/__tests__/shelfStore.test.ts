import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHELF_NAME_MAX, type Book, type Shelf } from '@/models';
import { bookRepository, shelfRepository } from '@/services/persistence';
import { appError, err } from '@/utils/result';
import { useLibraryStore } from '../libraryStore';
import { selectShelfById, useShelfStore } from '../shelfStore';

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

const refused = err(appError('forbidden', 'Only the owner of this library can change it.'));

const store = () => useShelfStore.getState();
const names = () => store().shelves.map((item) => item.name);

/** Seeds the repository AND the store, so a test starts from a loaded library. */
const seed = async (shelves: Shelf[], books: Book[] = []) => {
  await shelfRepository.saveMany(shelves);
  await bookRepository.saveMany(books);
  await store().load();
  await useLibraryStore.getState().load();
};

const stored = async () => {
  const result = await shelfRepository.list();
  return result.ok ? result.value : [];
};

beforeEach(() => {
  localStorage.clear();
  useShelfStore.setState({ shelves: [], loadState: 'idle', error: undefined });
  useLibraryStore.setState({ books: [], loadState: 'idle', error: undefined });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('useShelfStore.load', () => {
  it('keeps the shelves in position order, whatever order storage holds them in', async () => {
    await seed([shelf('c', 'Third', 2), shelf('a', 'First', 0), shelf('b', 'Second', 1)]);
    expect(names()).toEqual(['First', 'Second', 'Third']);
    expect(store().loadState).toBe('ready');
  });

  it('reports a failed read as an error rather than throwing', async () => {
    vi.spyOn(shelfRepository, 'list').mockResolvedValueOnce(refused);
    await store().load();
    expect(store().loadState).toBe('error');
    expect(store().error?.message).toMatch(/could not be loaded/);
    expect(store().shelves).toEqual([]);
  });
});

describe('useShelfStore.create', () => {
  it('tidies the name, saves it and hands the shelf back', async () => {
    const created = await store().create('   Comfort    reads  ');
    expect(created?.name).toBe('Comfort reads');
    expect(names()).toEqual(['Comfort reads']);
    expect((await stored()).map((item) => item.name)).toEqual(['Comfort reads']);
  });

  it('puts a new shelf after the last one', async () => {
    await seed([shelf('a', 'First', 0), shelf('b', 'Second', 4)]);
    const created = await store().create('Third');
    expect(created?.position).toBe(5);
    expect(names()).toEqual(['First', 'Second', 'Third']);
  });

  it('refuses an empty name', async () => {
    expect(await store().create('    ')).toBeUndefined();
    expect(store().error?.message).toBe('A shelf needs a name.');
    expect(await stored()).toEqual([]);
  });

  it('cuts a long name to what a sign can carry', async () => {
    const created = await store().create('x'.repeat(SHELF_NAME_MAX + 20));
    expect(created?.name).toHaveLength(SHELF_NAME_MAX);
  });

  it('refuses a second shelf with the same name, however it is capitalised', async () => {
    await seed([shelf('a', 'Thrillers', 0)]);
    expect(await store().create('  THRILLERS ')).toBeUndefined();
    expect(store().error?.message).toBe('You already have a shelf called "Thrillers".');
    expect(names()).toEqual(['Thrillers']);
  });

  it('refuses the name of a status, which already has its own section', async () => {
    expect(await store().create('did not finish')).toBeUndefined();
    expect(store().error?.kind).toBe('duplicate');
  });

  it('clears an earlier complaint once a name is accepted', async () => {
    await store().create('');
    await store().create('Poetry');
    expect(store().error).toBeUndefined();
  });

  it('adds nothing when the save is refused', async () => {
    vi.spyOn(shelfRepository, 'save').mockResolvedValueOnce(refused);
    expect(await store().create('Poetry')).toBeUndefined();
    expect(store().shelves).toEqual([]);
    expect(store().error?.kind).toBe('forbidden');
  });
});

describe('useShelfStore.rename', () => {
  it('renames and saves', async () => {
    await seed([shelf('a', 'Thrilers', 0)]);
    const renamed = await store().rename('a', ' Thrillers ');
    expect(renamed?.name).toBe('Thrillers');
    expect((await stored())[0]?.name).toBe('Thrillers');
  });

  it('lets a shelf change its own capitalisation', async () => {
    await seed([shelf('a', 'poetry', 0)]);
    expect((await store().rename('a', 'Poetry'))?.name).toBe('Poetry');
  });

  it('refuses a name another shelf already has', async () => {
    await seed([shelf('a', 'Poetry', 0), shelf('b', 'Essays', 1)]);
    expect(await store().rename('b', 'poetry')).toBeUndefined();
    expect(names()).toEqual(['Poetry', 'Essays']);
    expect(store().error?.kind).toBe('duplicate');
  });

  it('puts the old name back when the save is refused', async () => {
    await seed([shelf('a', 'Poetry', 0)]);
    vi.spyOn(shelfRepository, 'save').mockResolvedValueOnce(refused);
    expect(await store().rename('a', 'Verse')).toBeUndefined();
    expect(names()).toEqual(['Poetry']);
    expect(store().error?.kind).toBe('forbidden');
  });
});

describe('useShelfStore.remove', () => {
  it('deletes the shelf and takes it off every book, leaving the books', async () => {
    await seed(
      [shelf('a', 'Poetry', 0), shelf('b', 'Essays', 1)],
      [book('b1', ['a', 'b']), book('b2', ['a']), book('b3')],
    );

    await store().remove('a');

    expect(names()).toEqual(['Essays']);
    expect((await stored()).map((item) => item.id)).toEqual(['b']);
    const books = useLibraryStore.getState().books;
    expect(books.map((item) => item.id)).toEqual(['b1', 'b2', 'b3']);
    expect(books.find((item) => item.id === 'b1')?.shelfIds).toEqual(['b']);
    expect(books.find((item) => item.id === 'b2')?.shelfIds).toEqual([]);
  });

  it('leaves the shelf and its books alone when the delete is refused', async () => {
    await seed([shelf('a', 'Poetry', 0)], [book('b1', ['a'])]);
    vi.spyOn(shelfRepository, 'remove').mockResolvedValueOnce(refused);

    await store().remove('a');

    expect(names()).toEqual(['Poetry']);
    expect(store().error?.kind).toBe('forbidden');
    expect(useLibraryStore.getState().books[0]?.shelfIds).toEqual(['a']);
  });
});

describe('useShelfStore.move', () => {
  it('swaps a shelf with its neighbour and saves both', async () => {
    await seed([shelf('a', 'First', 0), shelf('b', 'Second', 1), shelf('c', 'Third', 2)]);
    const saveMany = vi.spyOn(shelfRepository, 'saveMany');

    await store().move('c', -1);

    expect(names()).toEqual(['First', 'Third', 'Second']);
    expect(saveMany.mock.calls[0]?.[0].map((item) => item.id).sort()).toEqual(['b', 'c']);
    const persisted = (await stored()).sort((x, y) => x.position - y.position);
    expect(persisted.map((item) => item.name)).toEqual(['First', 'Third', 'Second']);
  });

  it('does nothing past either end', async () => {
    await seed([shelf('a', 'First', 0), shelf('b', 'Second', 1)]);
    const saveMany = vi.spyOn(shelfRepository, 'saveMany');
    await store().move('a', -1);
    await store().move('b', 1);
    expect(names()).toEqual(['First', 'Second']);
    expect(saveMany).not.toHaveBeenCalled();
  });

  it('still moves two shelves that share a position', async () => {
    // Two tabs creating at once can both pick the same number. Swapping two
    // equal numbers would change nothing, which would look like a dead button.
    await seed([
      { ...shelf('a', 'First', 0), createdAt: '2026-01-01T00:00:00.000Z' },
      { ...shelf('b', 'Second', 0), createdAt: '2026-01-02T00:00:00.000Z' },
    ]);
    await store().move('b', -1);
    expect(names()).toEqual(['Second', 'First']);
  });

  it('puts the order back when the save is refused', async () => {
    await seed([shelf('a', 'First', 0), shelf('b', 'Second', 1)]);
    vi.spyOn(shelfRepository, 'saveMany').mockResolvedValueOnce(refused);
    await store().move('a', 1);
    expect(names()).toEqual(['First', 'Second']);
    expect(store().error?.kind).toBe('forbidden');
  });
});

describe('selectShelfById', () => {
  it('finds a shelf, and nothing for no id', async () => {
    await seed([shelf('a', 'Poetry', 0)]);
    expect(selectShelfById('a')(store())?.name).toBe('Poetry');
    expect(selectShelfById(undefined)(store())).toBeUndefined();
    expect(selectShelfById('gone')(store())).toBeUndefined();
  });
});
