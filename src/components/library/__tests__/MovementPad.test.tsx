import type { RefObject } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMoveIntent, type MoveIntent } from '@/three/controls/moveIntent';
import { MovementPad, type MovementAction } from '../MovementPad';

const intentRef = (): RefObject<MoveIntent> => ({ current: createMoveIntent() });

const kneelAction = (onPress = vi.fn()): MovementAction => ({
  code: 'KeyC',
  keyLabel: 'C',
  caption: 'Kneel',
  onPress,
});

const lit = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('data-lit') === 'true';

describe('MovementPad keycaps', () => {
  it('walks while a cap is held with the mouse, and stops on release', () => {
    const intent = intentRef();
    render(<MovementPad intent={intent} variant="keys" />);
    const forward = screen.getByRole('button', { name: 'Walk forward' });

    fireEvent.pointerDown(forward, { pointerId: 1, button: 0 });
    expect(intent.current).toEqual({ x: 0, y: 1 });
    expect(lit('Walk forward')).toBe(true);

    fireEvent.pointerUp(forward, { pointerId: 1 });
    expect(intent.current).toEqual({ x: 0, y: 0 });
    expect(lit('Walk forward')).toBe(false);
  });

  it('lets go when the window loses focus mid-hold', () => {
    const intent = intentRef();
    render(<MovementPad intent={intent} variant="keys" />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Walk right' }), { pointerId: 1 });
    expect(intent.current.x).toBe(1);
    fireEvent.blur(window);
    expect(intent.current.x).toBe(0);
  });

  it('lights a cap while its key is down, without walking itself', () => {
    const intent = intentRef();
    render(<MovementPad intent={intent} variant="keys" />);

    fireEvent.keyDown(window, { code: 'ArrowLeft' });
    expect(lit('Walk left')).toBe(true);
    expect(lit('Walk right')).toBe(false);
    // `PlayerControls` reads the keyboard itself; the pad only reports it.
    expect(intent.current).toEqual({ x: 0, y: 0 });

    fireEvent.keyUp(window, { code: 'ArrowLeft' });
    expect(lit('Walk left')).toBe(false);

    fireEvent.keyDown(window, { code: 'KeyD' });
    expect(lit('Walk right')).toBe(true);
  });

  it('runs an action on a click, but only lights it on its key', () => {
    const onPress = vi.fn();
    render(<MovementPad intent={intentRef()} variant="keys" actions={[kneelAction(onPress)]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Kneel' }));
    expect(onPress).toHaveBeenCalledOnce();

    // The controls already kneel on C; pressing too would stand straight back up.
    fireEvent.keyDown(window, { code: 'KeyC' });
    expect(onPress).toHaveBeenCalledOnce();
    expect(lit('Kneel')).toBe(true);
  });

  it('shows whether a toggle is on', () => {
    render(
      <MovementPad
        intent={intentRef()}
        variant="keys"
        actions={[{ ...kneelAction(), active: true }]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Kneel' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('is gone while hidden, and lets go of anything held on the way out', () => {
    const intent = intentRef();
    const { rerender } = render(<MovementPad intent={intent} variant="keys" />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Walk back' }), { pointerId: 1 });
    expect(intent.current.y).toBe(-1);

    rerender(<MovementPad intent={intent} variant="keys" hidden />);
    expect(screen.queryByRole('button', { name: 'Walk back' })).toBeNull();
    expect(intent.current).toEqual({ x: 0, y: 0 });
  });
});

describe('MovementPad joystick', () => {
  const RING = 120;

  const renderStick = () => {
    const intent = intentRef();
    render(<MovementPad intent={intent} variant="touch" actions={[kneelAction()]} />);
    const stick = screen.getByRole('group', { name: 'Walk' });
    // jsdom lays nothing out, so give the ring a box: centred on (60, 60).
    stick.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: RING, height: RING, right: RING, bottom: RING }) as DOMRect;
    return { intent, stick };
  };

  it('maps a drag to an intent clamped to the unit circle', () => {
    const { intent, stick } = renderStick();

    fireEvent.pointerDown(stick, { pointerId: 7, clientX: 60, clientY: 60 });
    expect(intent.current).toEqual({ x: 0, y: 0 });

    // Far past the rim to the right: full speed right, no more.
    fireEvent.pointerMove(stick, { pointerId: 7, clientX: 400, clientY: 60 });
    expect(intent.current.x).toBeCloseTo(1);
    expect(intent.current.y).toBeCloseTo(0);

    // Up on screen is forward. Diagonals stay on the circle, not the square.
    fireEvent.pointerMove(stick, { pointerId: 7, clientX: 260, clientY: -140 });
    expect(intent.current.x).toBeCloseTo(Math.SQRT1_2);
    expect(intent.current.y).toBeCloseTo(Math.SQRT1_2);
    expect(Math.hypot(intent.current.x, intent.current.y)).toBeCloseTo(1);

    fireEvent.pointerUp(stick, { pointerId: 7 });
    expect(intent.current).toEqual({ x: 0, y: 0 });
  });

  it('is analogue past a small dead zone', () => {
    const { intent, stick } = renderStick();
    fireEvent.pointerDown(stick, { pointerId: 1, clientX: 60, clientY: 60 });

    fireEvent.pointerMove(stick, { pointerId: 1, clientX: 60, clientY: 56 });
    expect(intent.current).toEqual({ x: 0, y: 0 });

    // Half the travel down: walking back at a little under half pace.
    fireEvent.pointerMove(stick, { pointerId: 1, clientX: 60, clientY: 83 });
    expect(intent.current.x).toBeCloseTo(0);
    expect(intent.current.y).toBeCloseTo(-(0.5 - 0.15) / 0.85);
  });

  it('follows only the finger that started it', () => {
    const { intent, stick } = renderStick();
    fireEvent.pointerDown(stick, { pointerId: 1, clientX: 60, clientY: 0 });
    const before = { ...intent.current };

    fireEvent.pointerDown(stick, { pointerId: 2, clientX: 0, clientY: 60 });
    fireEvent.pointerMove(stick, { pointerId: 2, clientX: 200, clientY: 60 });
    fireEvent.pointerUp(stick, { pointerId: 2 });
    expect(intent.current).toEqual(before);
    expect(intent.current.y).toBeGreaterThan(0.9);
  });

  it('has round buttons for the actions', () => {
    const onPress = vi.fn();
    render(<MovementPad intent={intentRef()} variant="touch" actions={[kneelAction(onPress)]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Kneel' }));
    expect(onPress).toHaveBeenCalledOnce();
  });
});
