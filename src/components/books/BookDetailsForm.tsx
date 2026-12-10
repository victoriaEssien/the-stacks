import { useId, useState, type ReactNode } from 'react';
import {
  SHELF_NAME_MAX,
  STATUS_LABEL,
  type BookDetails,
  type ExternalBook,
  type ReadingStatus,
} from '@/models';
import { proxiedCoverUrl } from '@/services/books';
import { useShelfStore } from '@/stores/shelfStore';
import { Button, ErrorNote, Field, StarRating, TextArea, TextInput } from '@/components/ui';
import { BookCover } from './BookCover';

export interface BookDetailsFormProps {
  book: Pick<ExternalBook, 'title' | 'authors' | 'coverImage'>;
  initial?: Partial<BookDetails>;
  submitLabel?: string;
  busy?: boolean;
  onSubmit: (details: BookDetails) => void;
  onCancel: () => void;
}

/** The order the statuses are offered in: the common case first. */
const STATUS_ORDER: readonly ReadingStatus[] = ['read', 'reading', 'want_to_read', 'dnf'];

/**
 * Today as `YYYY-MM-DD` in the reader's own time zone. Not `toISOString`,
 * which is UTC: just after midnight in Lagos that is still yesterday.
 */
const todayLocal = (now = new Date()): string => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * A labelled row of buttons. Not `Field`: that wraps its child in a <label>,
 * and a label forwards a click on its text to the first button inside it, so
 * clicking the word "Status" would quietly mark the book read.
 */
const ChoiceGroup = ({ label, children }: { label: string; children: ReactNode }) => {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-1.5">
      <span
        id={id}
        className="block text-xs font-medium uppercase tracking-wide text-parchment-dim"
      >
        {label}
      </span>
      {children}
    </div>
  );
};

/** The personal layer: status, shelves, rating, dates, thoughts, quote, cover. */
export const BookDetailsForm = ({
  book,
  initial,
  submitLabel = 'Add to library',
  busy = false,
  onSubmit,
  onCancel,
}: BookDetailsFormProps) => {
  const [record, setRecord] = useState<BookDetails>({
    status: initial?.status ?? 'read',
    coverImage: initial?.coverImage ?? book.coverImage,
    rating: initial?.rating,
    dateStarted: initial?.dateStarted,
    dateFinished: initial?.dateFinished,
    thoughts: initial?.thoughts ?? '',
    favoriteQuote: initial?.favoriteQuote ?? '',
    wouldRecommend: initial?.wouldRecommend,
    shelfIds: initial?.shelfIds,
  });

  const shelves = useShelfStore((state) => state.shelves);
  const createShelf = useShelfStore((state) => state.create);
  const [newShelf, setNewShelf] = useState('');
  const [creatingShelf, setCreatingShelf] = useState(false);
  const [shelfError, setShelfError] = useState<string>();

  const patch = (changes: Partial<BookDetails>) => setRecord((prev) => ({ ...prev, ...changes }));

  const chooseStatus = (status: ReadingStatus) =>
    setRecord((prev) => ({
      ...prev,
      status,
      // A book is usually marked read the day it is finished. Only on a CHANGE
      // to read and only into an empty box: a date already there was typed on
      // purpose, and a book added as read may well have been read years ago.
      dateFinished:
        status === 'read' && prev.status !== 'read' && !prev.dateFinished
          ? todayLocal()
          : prev.dateFinished,
    }));

  // Ids of shelves that no longer exist (or have not loaded) are carried
  // through untouched. Dropping them here would strip a book's shelves on any
  // save made while the shelves failed to load.
  const onShelf = new Set(record.shelfIds ?? []);
  const toggleShelf = (id: string) =>
    setRecord((prev) => {
      const ids = prev.shelfIds ?? [];
      return {
        ...prev,
        shelfIds: ids.includes(id) ? ids.filter((shelfId) => shelfId !== id) : [...ids, id],
      };
    });

  const addShelf = async () => {
    if (!newShelf.trim() || creatingShelf) return;
    setCreatingShelf(true);
    const created = await createShelf(newShelf);
    setCreatingShelf(false);

    if (!created) {
      // Shown here, beside the box it is about, rather than left in the store
      // for whichever panel happens to open next.
      const store = useShelfStore.getState();
      setShelfError(store.error?.message ?? 'That shelf could not be made.');
      store.clearError();
      return;
    }
    setNewShelf('');
    setShelfError(undefined);
    setRecord((prev) => ({ ...prev, shelfIds: [...(prev.shelfIds ?? []), created.id] }));
  };

  /**
   * The 3D room can only texture a cover from a host on `COVER_HOSTS`, so a URL
   * from anywhere else shows in every view except the shelf itself. Say which
   * host and what will happen, rather than letting it be found out later - that
   * silent split is the whole fault the cover proxy was built to remove.
   *
   * Only reported once the value parses as a URL with a real host, so it does
   * not flash a complaint at every keystroke of someone typing one out.
   */
  const unroomableHost = (() => {
    const raw = record.coverImage?.trim();
    if (!raw) return undefined;
    try {
      const { hostname } = new URL(raw);
      if (!hostname.includes('.')) return undefined;
      return proxiedCoverUrl(raw) ? undefined : hostname;
    } catch {
      return undefined;
    }
  })();

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          ...record,
          // An empty box means "no cover", which is a real choice: it falls back
          // to the drawn one rather than keeping whatever the provider guessed.
          coverImage: record.coverImage?.trim() || undefined,
          shelfIds: record.shelfIds?.length ? record.shelfIds : undefined,
        });
      }}
    >
      <div className="flex gap-4">
        <BookCover
          src={record.coverImage}
          title={book.title}
          author={book.authors[0]}
          className="h-32 w-22 shrink-0"
        />
        <div>
          <h3 className="font-serif text-lg leading-tight text-parchment">{book.title}</h3>
          <p className="text-sm text-parchment-dim">
            {book.authors.join(', ') || 'Unknown author'}
          </p>
        </div>
      </div>

      <Field
        label="Cover image URL"
        hint={
          unroomableHost
            ? `The room cannot load from ${unroomableHost}, so the shelf will draw a cover. Every other view shows your image.`
            : 'Paste one to use your own art. Empty means a drawn cover.'
        }
      >
        <TextInput
          type="url"
          inputMode="url"
          placeholder="https://…"
          value={record.coverImage ?? ''}
          onChange={(event) => patch({ coverImage: event.target.value || undefined })}
        />
      </Field>

      <ChoiceGroup label="Status">
        <div className="flex flex-wrap gap-2">
          {STATUS_ORDER.map((status) => (
            <Button
              key={status}
              variant={record.status === status ? 'primary' : 'ghost'}
              aria-pressed={record.status === status}
              onClick={() => chooseStatus(status)}
            >
              {STATUS_LABEL[status]}
            </Button>
          ))}
        </div>
      </ChoiceGroup>

      <ChoiceGroup label="Shelves">
        {shelves.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {shelves.map((shelf) => (
              <Button
                key={shelf.id}
                variant={onShelf.has(shelf.id) ? 'primary' : 'ghost'}
                aria-pressed={onShelf.has(shelf.id)}
                onClick={() => toggleShelf(shelf.id)}
              >
                {shelf.name}
              </Button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <TextInput
            aria-label="New shelf"
            placeholder="New shelf"
            maxLength={SHELF_NAME_MAX}
            value={newShelf}
            className="min-w-0 flex-1"
            onChange={(event) => {
              setNewShelf(event.target.value);
              setShelfError(undefined);
            }}
            onKeyDown={(event) => {
              // Enter here means "make this shelf", not "save the whole book".
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void addShelf();
            }}
          />
          <Button
            className="shrink-0"
            disabled={!newShelf.trim() || creatingShelf}
            onClick={() => void addShelf()}
          >
            {creatingShelf ? 'Creating…' : 'Create shelf'}
          </Button>
        </div>
        {shelfError && <ErrorNote message={shelfError} />}
      </ChoiceGroup>

      <Field label="Rating">
        <StarRating value={record.rating} onChange={(rating) => patch({ rating })} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Started">
          <TextInput
            type="date"
            value={record.dateStarted ?? ''}
            onChange={(event) => patch({ dateStarted: event.target.value || undefined })}
          />
        </Field>
        <Field label={record.status === 'dnf' ? 'Stopped' : 'Finished'}>
          <TextInput
            type="date"
            value={record.dateFinished ?? ''}
            onChange={(event) => patch({ dateFinished: event.target.value || undefined })}
          />
        </Field>
      </div>

      <Field label="Thoughts">
        <TextArea
          value={record.thoughts}
          placeholder="What stayed with you?"
          onChange={(event) => patch({ thoughts: event.target.value })}
        />
      </Field>

      <Field label="Favourite quote">
        <TextArea
          rows={2}
          value={record.favoriteQuote}
          onChange={(event) => patch({ favoriteQuote: event.target.value })}
        />
      </Field>

      <ChoiceGroup label="Would you recommend it?">
        <div className="flex gap-2">
          <Button
            variant={record.wouldRecommend === true ? 'primary' : 'ghost'}
            aria-pressed={record.wouldRecommend === true}
            onClick={() =>
              patch({ wouldRecommend: record.wouldRecommend === true ? undefined : true })
            }
          >
            Yes
          </Button>
          <Button
            variant={record.wouldRecommend === false ? 'primary' : 'ghost'}
            aria-pressed={record.wouldRecommend === false}
            onClick={() =>
              patch({ wouldRecommend: record.wouldRecommend === false ? undefined : false })
            }
          >
            No
          </Button>
        </div>
      </ChoiceGroup>

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
};
