import { useState } from 'react';
import type { Book, ReadingStatus, Shelf } from '@/models';
import { authorLine, STATUS_LABEL, UNFINISHED_STATUS_LABEL } from '@/models';
import { BookCover } from '@/components/books/BookCover';
import { Button, EmptyState, StarRating } from '@/components/ui';

export interface ListModeLibraryProps {
  books: Book[];
  /** The reader's own shelves, in position order. Each becomes a filter. */
  shelves: Shelf[];
  onSelectBook: (bookId: string) => void;
  /** Owner only. When given, the filter row ends in a way to manage shelves. */
  onManageShelves?: () => void;
}

/** `all`, `status:<status>` or `shelf:<id>`: one string, so one piece of state. */
type Filter = 'all' | `status:${ReadingStatus}` | `shelf:${string}`;

/** Spec order for the row: what is open now, then what is done, then the rest. */
const STATUS_FILTERS: readonly ReadingStatus[] = ['reading', 'read', 'want_to_read', 'dnf'];

/** Plain statements, never a nudge: this is not a productivity tracker. */
const EMPTY_STATUS: Record<ReadingStatus, string> = {
  reading: 'Nothing being read right now.',
  read: 'No finished books yet.',
  want_to_read: 'Nothing waiting to be read.',
  dnf: 'Nothing set aside unfinished.',
};

const FilterChip = ({
  label,
  count,
  selected,
  onSelect,
}: {
  label: string;
  count: number;
  selected: boolean;
  onSelect: () => void;
}) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onSelect}
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors coarse:min-h-11 coarse:px-4 ${
      selected
        ? 'border-brass bg-brass text-ink-900'
        : `border-ink-500 text-parchment hover:border-brass hover:text-brass-bright ${count === 0 ? 'opacity-60' : ''}`
    }`}
  >
    {/* The space is for the accessible name ("Read 12", not "Read12"); the gap
        does the visual spacing, and flex drops a whitespace-only text node. */}
    <span>{label}</span>{' '}
    <span className={`text-xs tabular-nums ${selected ? 'text-ink-900/70' : 'text-parchment-dim'}`}>
      {count}
    </span>
  </button>
);

/**
 * The non-3D way in. Every book stays reachable on touch devices, on a screen
 * reader, and whenever WebGL is unavailable (spec section 16).
 *
 * This lists everything, every status included, so an unfinished book must
 * SAY so: without a label it is indistinguishable from a finished one apart
 * from a missing star rating, and a visitor reads every cover here as a book
 * that was read. The filter row is the list's version of walking to one
 * section of the room.
 */
export const ListModeLibrary = ({
  books,
  shelves,
  onSelectBook,
  onManageShelves,
}: ListModeLibraryProps) => {
  const [chosen, setChosen] = useState<Filter>('all');

  // A shelf deleted while it was the filter falls back to everything, rather
  // than leaving the reader looking at an empty grid under no pressed chip.
  const filter: Filter =
    chosen.startsWith('shelf:') && !shelves.some((shelf) => `shelf:${shelf.id}` === chosen)
      ? 'all'
      : chosen;

  const counts = new Map<Filter, number>();
  const bump = (key: Filter) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const book of books) {
    bump(`status:${book.status}`);
    for (const id of new Set(book.shelfIds)) bump(`shelf:${id}`);
  }

  const visible =
    filter === 'all'
      ? books
      : books.filter((book) =>
          filter.startsWith('status:')
            ? `status:${book.status}` === filter
            : // A shelf shows everything on it, whatever its status.
              (book.shelfIds ?? []).some((id) => `shelf:${id}` === filter),
        );

  const emptyTitle = filter.startsWith('status:')
    ? EMPTY_STATUS[filter.slice('status:'.length) as ReadingStatus]
    : 'Nothing on this shelf yet.';

  return (
    <div className="scroll-warm inset-safe h-full overflow-y-auto bg-ink-900">
      {/* Clears the HUD: its header above, and on touch its action bar below. */}
      <div className="px-4 pb-32 pt-20 sm:px-8 sm:pb-24">
        <div className="mx-auto max-w-4xl">
          {(books.length > 0 || onManageShelves) && (
            // Wraps under a mouse, which cannot swipe; scrolls sideways under a
            // thumb, where a wrapped row of chips would push the books off the
            // first screen. Bled to the screen edge so a chip scrolls out of
            // sight instead of being cut off at the padding.
            <div
              role="group"
              aria-label="Filter the library"
              className="scroll-warm mb-5 flex flex-wrap items-center gap-2 coarse:-mx-4 coarse:flex-nowrap coarse:overflow-x-auto coarse:px-4 coarse:pb-1"
            >
              {books.length > 0 && (
                <>
                  <FilterChip
                    label="All"
                    count={books.length}
                    selected={filter === 'all'}
                    onSelect={() => setChosen('all')}
                  />
                  {STATUS_FILTERS.map((status) => (
                    <FilterChip
                      key={status}
                      label={STATUS_LABEL[status]}
                      count={counts.get(`status:${status}`) ?? 0}
                      selected={filter === `status:${status}`}
                      onSelect={() => setChosen(`status:${status}`)}
                    />
                  ))}
                  {shelves.map((shelf) => (
                    <FilterChip
                      key={shelf.id}
                      label={shelf.name}
                      count={counts.get(`shelf:${shelf.id}`) ?? 0}
                      selected={filter === `shelf:${shelf.id}`}
                      onSelect={() => setChosen(`shelf:${shelf.id}`)}
                    />
                  ))}
                </>
              )}
              {onManageShelves && (
                <Button variant="quiet" className="shrink-0" onClick={onManageShelves}>
                  Manage shelves
                </Button>
              )}
            </div>
          )}

          {books.length === 0 ? (
            <EmptyState
              title="No books yet"
              body="Add the first book you finished and the shelves start to fill."
            />
          ) : visible.length === 0 ? (
            <EmptyState
              title={emptyTitle}
              body={
                filter.startsWith('shelf:') && onManageShelves
                  ? 'Choose shelves for a book when you edit it.'
                  : undefined
              }
            />
          ) : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((book) => (
                <li key={book.id}>
                  <button
                    type="button"
                    onClick={() => onSelectBook(book.id)}
                    className="group w-full text-left"
                  >
                    <BookCover
                      src={book.coverImage}
                      title={book.title}
                      author={book.authors[0]}
                      seed={book.id}
                      className="aspect-2/3 w-full transition-transform group-hover:-translate-y-1"
                    />
                    {UNFINISHED_STATUS_LABEL[book.status] && (
                      <p className="mt-2 inline-block rounded-full border border-brass/40 px-2 py-0.5 text-[11px] leading-none text-brass">
                        {UNFINISHED_STATUS_LABEL[book.status]}
                      </p>
                    )}
                    <p className="mt-2 line-clamp-2 font-serif text-sm text-parchment">
                      {book.title}
                    </p>
                    <p className="line-clamp-1 text-xs text-parchment-dim">{authorLine(book)}</p>
                    {book.rating && (
                      <span className="mt-1 inline-block">
                        <StarRating value={book.rating} readOnly size="sm" />
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
