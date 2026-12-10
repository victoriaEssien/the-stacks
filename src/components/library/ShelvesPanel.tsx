import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { SHELF_NAME_MAX, type Shelf } from '@/models';
import { useLibraryStore } from '@/stores/libraryStore';
import { useShelfStore } from '@/stores/shelfStore';
import {
  Button,
  EmptyState,
  ErrorNote,
  Panel,
  TextInput,
  type PanelPlacement,
} from '@/components/ui';

export interface ShelvesPanelProps {
  placement?: PanelPlacement;
  onClose: () => void;
}

/** Same box, stroke and colour rules as `components/ui/icons`. */
const Glyph = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className="h-4.5 w-4.5"
  >
    {children}
  </svg>
);

const UpIcon = () => (
  <Glyph>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Glyph>
);
const DownIcon = () => (
  <Glyph>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </Glyph>
);
const PencilIcon = () => (
  <Glyph>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
    <path d="M13.5 6.5l4 4" />
  </Glyph>
);
const TrashIcon = () => (
  <Glyph>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Glyph>
);

/**
 * `aria-disabled` rather than `disabled` on the move buttons: moving a shelf to
 * the top disables the very button that has focus, and a disabled button drops
 * it, so a keyboard reader would be thrown back to the start of the page.
 */
const ICON_BUTTON = 'px-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-35';

interface ShelfRowProps {
  shelf: Shelf;
  count: number;
  isFirst: boolean;
  isLast: boolean;
  error?: string;
  onRename: (name: string) => Promise<boolean>;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
}

const ShelfRow = ({
  shelf,
  count,
  isFirst,
  isLast,
  error,
  onRename,
  onMove,
  onDelete,
}: ShelfRowProps) => {
  const [mode, setMode] = useState<'view' | 'rename' | 'confirm'>('view');
  const [draft, setDraft] = useState(shelf.name);
  const [saving, setSaving] = useState(false);
  // By id rather than ref: `Button` does not take one.
  const renameId = useId();
  const deleteId = useId();
  const returnFocusTo = useRef<string | undefined>(undefined);

  // Leaving a rename or a confirmation puts focus back on the button that
  // opened it, rather than losing it with the element that just unmounted.
  useEffect(() => {
    if (mode !== 'view' || !returnFocusTo.current) return;
    document.getElementById(returnFocusTo.current)?.focus();
    returnFocusTo.current = undefined;
  }, [mode]);

  const back = (to: 'rename' | 'delete') => {
    returnFocusTo.current = to === 'rename' ? renameId : deleteId;
    setMode('view');
  };

  /** Escape backs out of this row only. Left to bubble, it would close the panel. */
  const escapeTo = (event: KeyboardEvent, to: 'rename' | 'delete') => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    back(to);
  };

  const save = async () => {
    setSaving(true);
    const renamed = await onRename(draft);
    setSaving(false);
    if (renamed) back('rename');
  };

  return (
    <li className="rounded-md border border-ink-600 px-3 py-2.5">
      {mode === 'rename' ? (
        <form
          className="flex gap-2"
          onKeyDown={(event) => escapeTo(event, 'rename')}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <TextInput
            autoFocus
            aria-label={`New name for ${shelf.name}`}
            maxLength={SHELF_NAME_MAX}
            value={draft}
            className="min-w-0 flex-1"
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="submit"
            variant="primary"
            className="shrink-0"
            disabled={!draft.trim() || saving}
          >
            Save
          </Button>
          <Button variant="quiet" className="shrink-0" onClick={() => back('rename')}>
            Cancel
          </Button>
        </form>
      ) : mode === 'confirm' ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2"
          onKeyDown={(event) => escapeTo(event, 'delete')}
        >
          <p className="text-sm text-parchment">
            Delete "{shelf.name}"? Its books stay in the library.
          </p>
          <div className="flex shrink-0 gap-2">
            <Button variant="quiet" autoFocus onClick={() => back('delete')}>
              Keep
            </Button>
            <Button variant="danger" onClick={onDelete}>
              Delete
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-serif text-parchment">{shelf.name}</p>
            <p className="text-xs text-parchment-dim">
              {count === 0 ? 'Empty' : `${count} ${count === 1 ? 'book' : 'books'}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center">
            <Button
              variant="quiet"
              className={ICON_BUTTON}
              aria-label={`Move ${shelf.name} up`}
              title="Move up"
              aria-disabled={isFirst}
              onClick={() => !isFirst && onMove(-1)}
            >
              <UpIcon />
            </Button>
            <Button
              variant="quiet"
              className={ICON_BUTTON}
              aria-label={`Move ${shelf.name} down`}
              title="Move down"
              aria-disabled={isLast}
              onClick={() => !isLast && onMove(1)}
            >
              <DownIcon />
            </Button>
            <Button
              id={renameId}
              variant="quiet"
              className={ICON_BUTTON}
              aria-label={`Rename ${shelf.name}`}
              title="Rename"
              onClick={() => {
                setDraft(shelf.name);
                setMode('rename');
              }}
            >
              <PencilIcon />
            </Button>
            <Button
              id={deleteId}
              variant="quiet"
              className={`${ICON_BUTTON} hover:text-ember`}
              aria-label={`Delete ${shelf.name}`}
              title="Delete"
              onClick={() => setMode('confirm')}
            >
              <TrashIcon />
            </Button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-2">
          <ErrorNote message={error} />
        </div>
      )}
    </li>
  );
};

/** The owner's own shelves: make, rename, reorder and delete them. */
export const ShelvesPanel = ({ placement, onClose }: ShelvesPanelProps) => {
  const shelves = useShelfStore((state) => state.shelves);
  const loadState = useShelfStore((state) => state.loadState);
  const error = useShelfStore((state) => state.error);
  const load = useShelfStore((state) => state.load);
  const create = useShelfStore((state) => state.create);
  const rename = useShelfStore((state) => state.rename);
  const move = useShelfStore((state) => state.move);
  const remove = useShelfStore((state) => state.remove);
  const clearError = useShelfStore((state) => state.clearError);
  const books = useLibraryStore((state) => state.books);

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  /**
   * Where the last failure belongs: `create`, or the id of the row it came
   * from. The store holds one error; this says which box it is about, so a
   * refused rename is reported on that row and not at the top of a long list.
   */
  const [errorAt, setErrorAt] = useState<string>();
  const newShelfInputId = useId();

  // Not left behind for the next time the panel, or the book form, opens.
  useEffect(() => () => clearError(), [clearError]);

  const counts = new Map<string, number>();
  for (const book of books) {
    for (const id of new Set(book.shelfIds)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const located = errorAt === 'create' || shelves.some((shelf) => shelf.id === errorAt);
  const topError =
    loadState === 'error'
      ? 'Your shelves could not be loaded.'
      : error && !located
        ? error.message
        : undefined;

  const submit = async () => {
    if (!newName.trim() || creating) return;
    setErrorAt('create');
    setCreating(true);
    const created = await create(newName);
    setCreating(false);
    if (created) setNewName('');
  };

  return (
    <Panel
      title="Your shelves"
      subtitle="Each shelf gets its own signed bookcase in the library, and a book on several shelves stands on the first."
      placement={placement}
      onClose={onClose}
    >
      {topError && (
        <div className="mb-4">
          <ErrorNote
            message={topError}
            onRetry={loadState === 'error' ? () => void load() : undefined}
          />
        </div>
      )}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextInput
          id={newShelfInputId}
          aria-label="New shelf"
          placeholder="New shelf, like Comfort reads"
          maxLength={SHELF_NAME_MAX}
          value={newName}
          className="min-w-0 flex-1"
          onChange={(event) => setNewName(event.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          className="shrink-0"
          disabled={!newName.trim() || creating}
        >
          {creating ? 'Creating…' : 'Create'}
        </Button>
      </form>
      {error && errorAt === 'create' && (
        <div className="mt-2">
          <ErrorNote message={error.message} />
        </div>
      )}

      <div className="mt-5">
        {shelves.length === 0 ? (
          loadState !== 'error' && (
            <EmptyState
              title="No shelves yet"
              body="Make one for a genre, a mood, or anything worth keeping together."
            />
          )
        ) : (
          <ul className="space-y-2">
            {shelves.map((shelf, index) => (
              <ShelfRow
                key={shelf.id}
                shelf={shelf}
                count={counts.get(shelf.id) ?? 0}
                isFirst={index === 0}
                isLast={index === shelves.length - 1}
                error={error && errorAt === shelf.id ? error.message : undefined}
                onRename={async (name) => {
                  setErrorAt(shelf.id);
                  return (await rename(shelf.id, name)) !== undefined;
                }}
                onMove={(direction) => {
                  setErrorAt(shelf.id);
                  void move(shelf.id, direction);
                }}
                onDelete={() => {
                  setErrorAt(shelf.id);
                  // The row is about to vanish with the focus in it.
                  document.getElementById(newShelfInputId)?.focus();
                  void remove(shelf.id);
                }}
              />
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
};
