import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LibraryHud, type LibraryHudProps } from '../LibraryHud';

const renderHud = (overrides: Partial<LibraryHudProps> = {}) => {
  const onOpenAvatar = vi.fn();
  render(
    <LibraryHud
      bookCount={3}
      suggestionCount={0}
      viewMode="explore"
      pointerLocked={false}
      canUse3D
      compact
      onOpenAvatar={onOpenAvatar}
      onAddBook={vi.fn()}
      onOpenSuggestions={vi.fn()}
      onOpenStats={vi.fn()}
      onOpenHelp={vi.fn()}
      onToggleViewMode={vi.fn()}
      {...overrides}
    />,
  );
  return { onOpenAvatar, avatar: () => screen.queryByRole('button', { name: /avatar/i }) };
};

describe('LibraryHud avatar button', () => {
  it('is offered in the room on touch, and opens the avatar panel', () => {
    const { avatar, onOpenAvatar } = renderHud();
    fireEvent.click(avatar()!);
    expect(onOpenAvatar).toHaveBeenCalledOnce();
  });

  it('is offered on a pointer too', () => {
    const { avatar } = renderHud({ compact: false });
    expect(avatar()).toBeTruthy();
  });

  it('goes away in Shelf view, where there is no avatar to dress', () => {
    const { avatar } = renderHud({ viewMode: 'list' });
    expect(avatar()).toBeNull();
  });
});

/**
 * On touch the bottom of the screen belongs to the joystick, the Kneel and
 * Camera buttons and the tab bar, so the HUD keeps out of it.
 */
describe('LibraryHud on touch', () => {
  it('leaves kneeling to the movement pad rather than drawing its own button', () => {
    renderHud();
    expect(screen.queryByRole('button', { name: 'Kneel' })).toBeNull();
  });

  it('puts the hint up under the header, clear of the joystick', () => {
    renderHud({ hint: 'Drag to look' });
    expect(screen.getByText('Drag to look').parentElement?.className).toContain('mt-3');
  });
});
