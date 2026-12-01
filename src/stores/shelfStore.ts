import { create } from 'zustand';
import { compareShelves, normaliseShelfName, STATUS_LABEL, type Shelf } from '@/models';
import { shelfRepository } from '@/services/persistence';
import { createId, nowIso } from '@/utils/id';
import { appError, err, ok, type AppError, type Result } from '@/utils/result';
import { useLibraryStore } from './libraryStore';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

interface ShelfState {
  /** Always in position order: the order of the filter chips and of the room. */
  shelves: Shelf[];
  loadState: LoadState;
  error?: AppError;

  load: () => Promise<void>;
  create: (name: string) => Promise<Shelf | undefined>;
  rename: (id: string, name: string) => Promise<Shelf | undefined>;
  remove: (id: string) => Promise<void>;
  move: (id: string, direction: -1 | 1) => Promise<void>;
  clearError: () => void;
}

const sorted = (shelves: Shelf[]): Shelf[] => [...shelves].sort(compareShelves);

const STATUS_NAMES = new Set(Object.values(STATUS_LABEL).map((label) => label.toLowerCase()));

/**
 * A name is checked against the reader's other shelves and against the
 * statuses, because in the room both become signed sections: a shelf called
 * "Read" would hang a second "Read" sign beside the real one.
 */
const validateName = (raw: string, shelves: Shelf[], exceptId?: string): Result<string> => {
  const name = normaliseShelfName(raw);
  if (!name) return err(appError('unknown', 'A shelf needs a name.'));

  const key = name.toLowerCase();
  if (STATUS_NAMES.has(key)) {
    return err(
      appError('duplicate', `"${name}" is already a section of the library: it is a status.`),
    );
  }
  const clash = shelves.find((shelf) => shelf.id !== exceptId && shelf.name.toLowerCase() === key);
  if (clash) {
    return err(appError('duplicate', `You already have a shelf called "${clash.name}".`));
  }
  return ok(name);
};

export const useShelfStore = create<ShelfState>((set, get) => ({
  shelves: [],
  loadState: 'idle',

  load: async () => {
    set({ loadState: 'loading', error: undefined });
    const result = await shelfRepository.list();
    if (!result.ok) {
      // The repository words every failure as a failed save; this was a read.
      set({
        loadState: 'error',
        error: appError(result.error.kind, 'Your shelves could not be loaded.', result.error),
      });
      return;
    }
    set({ shelves: sorted(result.value), loadState: 'ready' });
  },

  create: async (raw) => {
    const { shelves } = get();
    const name = validateName(raw, shelves);
    if (!name.ok) {
      set({ error: name.error });
      return undefined;
    }

    const timestamp = nowIso();
    const last = shelves.reduce((max, shelf) => Math.max(max, shelf.position), -1);
    const shelf: Shelf = {
      id: createId('shelf'),
      name: name.value,
      position: last + 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    // Not optimistic, unlike the edits below: the caller selects the new shelf
    // straight away, and selecting one that then fails to exist is worse than
    // waiting a moment for it.
    const result = await shelfRepository.save(shelf);
    if (!result.ok) {
      set({ error: result.error });
      return undefined;
    }

    set((state) => ({ shelves: sorted([...state.shelves, shelf]), error: undefined }));
    return shelf;
  },

  rename: async (id, raw) => {
    const current = get().shelves.find((shelf) => shelf.id === id);
    if (!current) return undefined;

    const name = validateName(raw, get().shelves, id);
    if (!name.ok) {
      set({ error: name.error });
      return undefined;
    }
    if (name.value === current.name) {
      set({ error: undefined });
      return current;
    }

    const next: Shelf = { ...current, name: name.value, updatedAt: nowIso() };
    set((state) => ({
      shelves: state.shelves.map((shelf) => (shelf.id === id ? next : shelf)),
      error: undefined,
    }));

    const result = await shelfRepository.save(next);
    if (!result.ok) {
      set((state) => ({
        shelves: state.shelves.map((shelf) => (shelf.id === id ? current : shelf)),
        error: result.error,
      }));
      return undefined;
    }
    return next;
  },

  remove: async (id) => {
    const snapshot = get().shelves;
    if (!snapshot.some((shelf) => shelf.id === id)) return;
    set({ shelves: snapshot.filter((shelf) => shelf.id !== id), error: undefined });

    const result = await shelfRepository.remove(id);
    if (!result.ok) {
      set({ shelves: snapshot, error: result.error });
      return;
    }

    // Only once the shelf is really gone, so a refused delete leaves every book
    // where it was. A book that misses this (a failed save) carries a stale id,
    // which is harmless: every reader of `shelfIds` skips ids with no shelf.
    const library = useLibraryStore.getState();
    await Promise.all(
      library.books
        .filter((book) => book.shelfIds?.includes(id))
        .map((book) =>
          library.updateBook(book.id, {
            shelfIds: book.shelfIds!.filter((shelfId) => shelfId !== id),
          }),
        ),
    );
  },

  move: async (id, direction) => {
    const snapshot = get().shelves;
    const index = snapshot.findIndex((shelf) => shelf.id === id);
    const neighbour = snapshot[index + direction];
    if (index === -1 || !neighbour) return;

    const order = [...snapshot];
    order[index] = neighbour;
    order[index + direction] = snapshot[index]!;

    // Renumbered from the new order rather than swapping the two numbers. On a
    // tidy list that IS a swap of exactly two shelves; it also copes with two
    // shelves sharing a number (where a swap changes nothing) and closes the
    // gap a delete leaves. Saved in one request either way.
    const timestamp = nowIso();
    const next = order.map((shelf, position) =>
      shelf.position === position ? shelf : { ...shelf, position, updatedAt: timestamp },
    );
    const changed = next.filter((shelf, i) => shelf !== order[i]);

    set({ shelves: next, error: undefined });
    const result = await shelfRepository.saveMany(changed);
    if (!result.ok) set({ shelves: snapshot, error: result.error });
  },

  clearError: () => set({ error: undefined }),
}));

export const selectShelfById = (id: string | undefined) => (state: ShelfState) =>
  id ? state.shelves.find((shelf) => shelf.id === id) : undefined;
