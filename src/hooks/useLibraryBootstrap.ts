import { useEffect } from 'react';
import { useLibraryStore } from '@/stores/libraryStore';
import { useShelfStore } from '@/stores/shelfStore';
import { useSuggestionStore } from '@/stores/suggestionStore';

/** Reported once: a missing table is a setup problem, not a per-mount one. */
let warnedAboutShelves = false;

/**
 * Loads persisted books, shelves and suggestions once, on mount.
 *
 * Only the books decide when the library is open. Shelves arrive alongside
 * and never hold it up, and if they cannot be read at all (the `shelves` table
 * not migrated yet, say) the library opens without them: every book is still
 * reachable by status, which is worth more than a veil that never lifts.
 */
export const useLibraryBootstrap = () => {
  const loadBooks = useLibraryStore((state) => state.load);
  const loadShelves = useShelfStore((state) => state.load);
  const loadSuggestions = useSuggestionStore((state) => state.load);
  const loadState = useLibraryStore((state) => state.loadState);

  useEffect(() => {
    void loadBooks();
    void loadSuggestions();
    void loadShelves().then(() => {
      const { loadState: shelfState, error } = useShelfStore.getState();
      if (shelfState !== 'error' || warnedAboutShelves) return;
      warnedAboutShelves = true;
      console.warn(
        '[the-stacks] Shelves could not be loaded, so the library opens without them. ' +
          'On Neon, check docs/neon-migrations/001-shelves-and-dnf.sql has been run.',
        error?.cause ?? error,
      );
    });
  }, [loadBooks, loadShelves, loadSuggestions]);

  return loadState;
};
