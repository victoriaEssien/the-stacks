/**
 * Walking asked for by an ON-SCREEN control: the touch joystick or the keycaps
 * a mouse can hold down.
 *
 * A plain mutable object shared through a ref, like `TouchNavState`: the HUD
 * writes it during a gesture and the camera reads it on the next frame, and
 * neither should re-render React. The keyboard does not go through here -
 * `PlayerControls` listens for keys itself - so this is purely additive.
 *
 * In the camera's own frame, each axis -1 to 1: `x` is right, `y` is forward.
 * Analogue, so a joystick half pushed walks at half pace.
 */
export interface MoveIntent {
  x: number;
  y: number;
}

export const createMoveIntent = (): MoveIntent => ({ x: 0, y: 0 });
