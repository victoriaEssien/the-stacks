import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookDetails, Shelf } from '@/models';
import { useShelfStore } from '@/stores/shelfStore';
import { BookDetailsForm } from '../BookDetailsForm';

const shelf = (id: string, name: string, position: number): Shelf => ({
  id,
  name,
  position,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

beforeEach(() => {
  localStorage.clear();
  useShelfStore.setState({ shelves: [], loadState: 'ready', error: undefined });
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

const BOOK = {
  title: 'A Quiet Inventory',
  authors: ['Someone Else'],
  coverImage: 'https://books.google.com/books/content?id=abc&img=1',
};

const renderForm = (overrides: Partial<Parameters<typeof BookDetailsForm>[0]> = {}) => {
  const onSubmit = vi.fn<(details: BookDetails) => void>();
  render(<BookDetailsForm book={BOOK} onSubmit={onSubmit} onCancel={() => {}} {...overrides} />);
  // `Field` wraps its child in a <label>, so the accessible name carries the
  // hint text as well - hence a pattern rather than the exact label.
  const field = screen.getByLabelText(/cover image url/i) as HTMLInputElement;
  const submit = screen.getByRole('button', { name: /add to library/i });
  return { onSubmit, field, submit };
};

/**
 * The escape hatch for a book no provider has art for. Worth testing because
 * both of its states matter: a pasted URL must reach the store, and an EMPTY
 * box must mean "no cover" rather than "leave whatever the provider guessed".
 */
describe('BookDetailsForm cover field', () => {
  it('starts from the art the book already has, so it can be seen and corrected', () => {
    const { field } = renderForm();
    expect(field.value).toBe(BOOK.coverImage);
  });

  it('hands a pasted cover back on submit', () => {
    const { onSubmit, field, submit } = renderForm();
    fireEvent.change(field, { target: { value: 'https://example.com/my-scan.jpg' } });
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ coverImage: 'https://example.com/my-scan.jpg' }),
    );
  });

  it('previews the pasted art immediately, so a wrong URL is obvious', () => {
    const { field } = renderForm();
    fireEvent.change(field, { target: { value: 'https://example.com/my-scan.jpg' } });
    expect(screen.getByAltText(`Cover of ${BOOK.title}`).getAttribute('src')).toBe(
      'https://example.com/my-scan.jpg',
    );
  });

  it('reads an emptied box as no cover at all', () => {
    const { onSubmit, field, submit } = renderForm();
    fireEvent.change(field, { target: { value: '' } });
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ coverImage: undefined }));
  });

  it('does not store the whitespace someone pasted around a URL', () => {
    const { onSubmit, field, submit } = renderForm();
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ coverImage: undefined }));
  });

  it('prefers an existing edit over the provider, when reopened for editing', () => {
    const { field } = renderForm({
      initial: { status: 'read', coverImage: 'https://example.com/chosen.jpg' },
    });
    expect(field.value).toBe('https://example.com/chosen.jpg');
  });
});

/**
 * A cover from a host the proxy will not fetch still shows in the panel and in
 * Shelf view, because those are plain `<img>` tags. The room cannot show it.
 * That asymmetry has to be visible in the form, or it looks like a bug later.
 */
describe('BookDetailsForm cover host warning', () => {
  it('names the host the room cannot load from', () => {
    const { field } = renderForm();
    fireEvent.change(field, { target: { value: 'https://i.imgur.com/abc.jpg' } });
    expect(screen.getByText(/i\.imgur\.com/)).toBeTruthy();
    expect(screen.getByText(/shelf will draw a cover/i)).toBeTruthy();
  });

  it('says nothing for a host the room can load from', () => {
    const { field } = renderForm();
    fireEvent.change(field, {
      target: { value: 'https://m.media-amazon.com/images/I/abc.jpg' },
    });
    expect(screen.queryByText(/shelf will draw a cover/i)).toBeNull();
  });

  it('does not complain part way through typing a URL', () => {
    const { field } = renderForm();
    for (const partial of ['h', 'https:/', 'https://boo']) {
      fireEvent.change(field, { target: { value: partial } });
      expect(screen.queryByText(/shelf will draw a cover/i), partial).toBeNull();
    }
  });
});

const pressed = (name: string) =>
  screen.getByRole('button', { name, pressed: true }) as HTMLButtonElement;
const finishedField = () => screen.getByLabelText(/^(finished|stopped)$/i) as HTMLInputElement;
const submitted = (onSubmit: ReturnType<typeof renderForm>['onSubmit']) =>
  onSubmit.mock.calls.at(-1)?.[0];

describe('BookDetailsForm status', () => {
  it('offers every status by name, with the current one pressed', () => {
    renderForm({ initial: { status: 'reading' } });
    for (const name of ['Read', 'Reading', 'Want to read', 'Did not finish']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(pressed('Reading')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Read' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('hands the chosen status back', () => {
    const { onSubmit, submit } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Did not finish' }));
    fireEvent.click(submit);
    expect(submitted(onSubmit)?.status).toBe('dnf');
  });

  it('fills in today, in local time, when a book is marked read', () => {
    // Half past midnight on the 2nd. In UTC (and so in `toISOString`) that is
    // still the 1st anywhere east of Greenwich.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 2, 0, 30));

    renderForm({ initial: { status: 'reading' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read' }));
    expect(finishedField().value).toBe('2026-01-02');
  });

  it('leaves a finish date that is already there alone', () => {
    renderForm({ initial: { status: 'reading', dateFinished: '2025-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read' }));
    expect(finishedField().value).toBe('2025-06-01');
  });

  it('does not invent a date for a book that starts out as read', () => {
    // Adding a book defaults to read, and it may have been read years ago.
    const { onSubmit, submit } = renderForm();
    expect(finishedField().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Read' }));
    fireEvent.click(submit);
    expect(submitted(onSubmit)?.dateFinished).toBeUndefined();
  });

  it('calls the date the book was put down "Stopped" when it was not finished', () => {
    renderForm({ initial: { status: 'reading' } });
    expect(screen.getByLabelText('Finished')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Did not finish' }));
    expect(screen.getByLabelText('Stopped')).toBeTruthy();
    expect(screen.queryByLabelText('Finished')).toBeNull();
  });
});

describe('BookDetailsForm shelves', () => {
  beforeEach(() => {
    useShelfStore.setState({
      shelves: [shelf('a', 'Poetry', 0), shelf('b', 'Essays', 1)],
    });
  });

  it('offers each shelf as a toggle, starting from the ones the book is on', () => {
    renderForm({ initial: { status: 'read', shelfIds: ['b'] } });
    expect(screen.getByRole('button', { name: 'Poetry' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(pressed('Essays')).toBeTruthy();
  });

  it('hands back the shelves chosen, and none as no shelves at all', () => {
    const { onSubmit, submit } = renderForm({ initial: { status: 'read', shelfIds: ['b'] } });
    fireEvent.click(screen.getByRole('button', { name: 'Poetry' }));
    fireEvent.click(submit);
    expect(submitted(onSubmit)?.shelfIds).toEqual(['b', 'a']);

    fireEvent.click(screen.getByRole('button', { name: 'Poetry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Essays' }));
    fireEvent.click(submit);
    expect(submitted(onSubmit)?.shelfIds).toBeUndefined();
  });

  it('keeps a shelf id it cannot show, rather than dropping it on save', () => {
    // The shelves may simply have failed to load. Saving must not strip them.
    const { onSubmit, submit } = renderForm({
      initial: { status: 'read', shelfIds: ['not-loaded'] },
    });
    fireEvent.click(submit);
    expect(submitted(onSubmit)?.shelfIds).toEqual(['not-loaded']);
  });

  it('makes a new shelf and puts the book on it', async () => {
    const { onSubmit, submit } = renderForm();
    const input = screen.getByRole('textbox', { name: 'New shelf' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Comfort reads' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create shelf' }));

    expect(
      await screen.findByRole('button', { name: 'Comfort reads', pressed: true }),
    ).toBeTruthy();
    expect(input.value).toBe('');

    fireEvent.click(submit);
    const created = useShelfStore.getState().shelves.find((item) => item.name === 'Comfort reads');
    expect(submitted(onSubmit)?.shelfIds).toEqual([created?.id]);
  });

  it('makes the shelf on Enter instead of submitting the whole book', async () => {
    const { onSubmit } = renderForm();
    const input = screen.getByRole('textbox', { name: 'New shelf' });
    fireEvent.change(input, { target: { value: 'Short stories' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(
      await screen.findByRole('button', { name: 'Short stories', pressed: true }),
    ).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('says why a shelf could not be made', async () => {
    renderForm();
    fireEvent.change(screen.getByRole('textbox', { name: 'New shelf' }), {
      target: { value: 'poetry' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create shelf' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'You already have a shelf called "Poetry".',
    );
  });
});
