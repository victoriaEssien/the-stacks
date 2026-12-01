import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_AVATAR_LOOK,
  OUTFIT_COLOURS,
  SKIN_TONES,
  useAvatarStore,
} from '@/stores/avatarStore';
import { AvatarPanel } from '../AvatarPanel';

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  localStorage.clear();
  useAvatarStore.setState({ look: DEFAULT_AVATAR_LOOK });
});

const group = (name: string) => screen.getByRole('radiogroup', { name });

describe('AvatarPanel', () => {
  it('offers every part of the look as its own choice', () => {
    render(<AvatarPanel onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Your avatar' })).toBeTruthy();
    for (const name of ['Skin', 'Hair colour', 'Hair style', 'Top', 'Bottom']) {
      expect(group(name)).toBeTruthy();
    }
  });

  it('shows the current look as chosen', () => {
    render(<AvatarPanel onClose={() => {}} />);
    const chosen = within(group('Hair style')).getByRole('radio', { checked: true });
    expect(chosen.textContent).toBe('Bun');
  });

  it('applies a choice straight away', () => {
    render(<AvatarPanel onClose={() => {}} />);
    fireEvent.click(within(group('Hair style')).getByRole('radio', { name: 'Afro' }));
    expect(useAvatarStore.getState().look.hairStyle).toBe('afro');
    expect(
      within(group('Hair style')).getByRole('radio', { name: 'Afro' }).getAttribute('aria-checked'),
    ).toBe('true');

    // Top and Bottom share a palette; choosing one must not touch the other.
    fireEvent.click(within(group('Top')).getByRole('radio', { name: 'Oxblood' }));
    expect(useAvatarStore.getState().look.top).toBe(OUTFIT_COLOURS[1]!.value);
    expect(useAvatarStore.getState().look.bottom).toBe(DEFAULT_AVATAR_LOOK.bottom);
  });

  it('is one tab stop per row, and the arrows move and choose', () => {
    render(<AvatarPanel onClose={() => {}} />);
    const skin = within(group('Skin')).getAllByRole('radio');
    const current = SKIN_TONES.findIndex((tone) => tone.value === DEFAULT_AVATAR_LOOK.skin);

    expect(skin.filter((radio) => radio.tabIndex === 0)).toEqual([skin[current]]);

    skin[current]!.focus();
    fireEvent.keyDown(skin[current]!, { key: 'ArrowRight' });
    expect(useAvatarStore.getState().look.skin).toBe(SKIN_TONES[current + 1]!.value);
    expect(document.activeElement).toBe(skin[current + 1]);

    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(useAvatarStore.getState().look.skin).toBe(SKIN_TONES.at(-1)!.value);

    // Wraps round rather than stopping dead at the end.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(useAvatarStore.getState().look.skin).toBe(SKIN_TONES[0]!.value);
  });

  it('closes from its close button', () => {
    const onClose = vi.fn();
    render(<AvatarPanel onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
