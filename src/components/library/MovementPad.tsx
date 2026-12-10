import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { MoveIntent } from '@/three/controls/moveIntent';

/** An extra key the room already listens for, shown on screen so it can be found. */
export interface MovementAction {
  /** `KeyboardEvent.code` of the key that already does this, e.g. `KeyC`. */
  code: string;
  /** What is printed on the cap, e.g. `C`. */
  keyLabel: string;
  /** What it does, e.g. `Kneel`. Also its accessible name. */
  caption: string;
  /** For a toggle: whether it is currently on. */
  active?: boolean;
  onPress: () => void;
}

export interface MovementPadProps {
  /** Written while a keycap or the joystick is held; the controls read it each frame. */
  intent: RefObject<MoveIntent>;
  /** `keys` for a mouse and keyboard, `touch` for a thumb. */
  variant: 'touch' | 'keys';
  actions?: readonly MovementAction[];
  /** Gone entirely, e.g. while a panel is open. Anything held is let go. */
  hidden?: boolean;
}

const NO_ACTIONS: readonly MovementAction[] = [];
const NO_KEYS: ReadonlySet<string> = new Set();

const setIntent = (intent: RefObject<MoveIntent>, x: number, y: number) => {
  intent.current.x = x;
  intent.current.y = y;
};

type Direction = 'forward' | 'left' | 'back' | 'right';

/** In DOM order: forward on its own row, then left, back, right beneath it. */
const DIRECTIONS: readonly {
  id: Direction;
  label: string;
  letter: string;
  codes: readonly string[];
  x: number;
  y: number;
  /** Degrees to turn an up arrow. */
  turn: number;
  cell: string;
}[] = [
  {
    id: 'forward',
    label: 'Walk forward',
    letter: 'W',
    codes: ['KeyW', 'ArrowUp'],
    x: 0,
    y: 1,
    turn: 0,
    cell: 'col-start-2 row-start-1',
  },
  {
    id: 'left',
    label: 'Walk left',
    letter: 'A',
    codes: ['KeyA', 'ArrowLeft'],
    x: -1,
    y: 0,
    turn: -90,
    cell: 'col-start-1 row-start-2',
  },
  {
    id: 'back',
    label: 'Walk back',
    letter: 'S',
    codes: ['KeyS', 'ArrowDown'],
    x: 0,
    y: -1,
    turn: 180,
    cell: 'col-start-2 row-start-2',
  },
  {
    id: 'right',
    label: 'Walk right',
    letter: 'D',
    codes: ['KeyD', 'ArrowRight'],
    x: 1,
    y: 0,
    turn: 90,
    cell: 'col-start-3 row-start-2',
  },
];

const DIRECTION_CODES = DIRECTIONS.flatMap((direction) => direction.codes);

/*
 * Positions. Inline because they mix the safe-area insets with the tab bar's
 * height, which Tailwind's arbitrary values mangle inside `calc`.
 *
 * On touch the HUD stacks, from the bottom: its own 12px padding, the 56px tab
 * bar (together `--tab-bar-height`), an 8px gap and a 4px pad, then the row the
 * Fab sits in - so the Fab spans 80px to 136px up, 16px in from the right. The
 * joystick sits level with it on the left, where the kneel button used to be;
 * the actions stack above the Fab, centred on it, under the same thumb.
 */
const KEYS_POSITION: CSSProperties = {
  left: 'calc(env(safe-area-inset-left) + 1.25rem)',
  bottom: 'calc(env(safe-area-inset-bottom) + 1.25rem)',
};

const JOYSTICK_POSITION: CSSProperties = {
  left: 'calc(env(safe-area-inset-left) + 1rem)',
  bottom: 'calc(env(safe-area-inset-bottom) + var(--tab-bar-height) + 0.75rem)',
};

const TOUCH_ACTIONS_POSITION: CSSProperties = {
  right: 'calc(env(safe-area-inset-right) + 1.125rem)',
  bottom: 'calc(env(safe-area-inset-bottom) + var(--tab-bar-height) + 5rem)',
};

const CAP =
  'pointer-events-auto select-none touch-none rounded-md border backdrop-blur-sm transition-colors shadow-[inset_0_-2px_0_rgb(0_0_0/0.35)]';
const CAP_IDLE = 'border-ink-600/70 bg-ink-800/70 text-parchment-dim hover:text-parchment';
const CAP_LIT = 'border-brass bg-brass text-ink-900';

const Arrow = ({ turn }: { turn: number }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className="h-5 w-5"
    style={{ transform: `rotate(${turn}deg)` }}
  >
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
);

/**
 * WASD drawn on screen. It mostly reports - a cap lights while its key is down,
 * which teaches the keys without a help page - but a cap can also be HELD with
 * the mouse, so someone who has not clicked into the room yet can still walk.
 *
 * The keyboard itself never writes `intent`: `PlayerControls` already reads the
 * keys, and walking at double speed is not a feature. Likewise an action's key
 * only lights its cap; only a click on it calls `onPress`, or one press of C
 * would kneel and stand again in the same instant.
 */
const KeyPad = ({
  intent,
  actions,
}: {
  intent: RefObject<MoveIntent>;
  actions: readonly MovementAction[];
}) => {
  const [keysDown, setKeysDown] = useState<ReadonlySet<string>>(NO_KEYS);
  const [held, setHeld] = useState<Direction | null>(null);
  /** The pointer holding a cap. One at a time; a second is ignored. */
  const holder = useRef<number | null>(null);

  // A string, so a new `actions` array with the same keys does not resubscribe.
  const actionCodes = actions.map((action) => action.code).join(' ');

  const letGo = useCallback(() => {
    holder.current = null;
    setHeld(null);
    setIntent(intent, 0, 0);
  }, [intent]);

  useEffect(() => {
    const watched = new Set<string>(DIRECTION_CODES);
    for (const code of actionCodes.split(' ')) if (code) watched.add(code);

    const onDown = (event: KeyboardEvent) => {
      // Ctrl+C is a copy, not a kneel; do not pretend otherwise.
      if (!watched.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
      setKeysDown((previous) =>
        previous.has(event.code) ? previous : new Set(previous).add(event.code),
      );
    };
    const onUp = (event: KeyboardEvent) => {
      setKeysDown((previous) => {
        if (!previous.has(event.code)) return previous;
        const next = new Set(previous);
        next.delete(event.code);
        return next;
      });
    };
    // Alt-tabbing away swallows the keyup, so nothing held survives losing focus.
    const onBlur = () => {
      setKeysDown(NO_KEYS);
      if (holder.current !== null) letGo();
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [actionCodes, letGo]);

  // Unmounting mid-hold (a panel opening) must not leave the reader walking.
  useEffect(() => () => setIntent(intent, 0, 0), [intent]);

  const press = (
    direction: (typeof DIRECTIONS)[number],
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (holder.current !== null || event.button !== 0) return;
    holder.current = event.pointerId;
    // Keeps the hold alive when the mouse slides off the cap, until it is released.
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setIntent(intent, direction.x, direction.y);
    setHeld(direction.id);
  };

  const release = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerId === holder.current) letGo();
  };

  return (
    <div className="pointer-events-none fixed z-30 flex items-end gap-3" style={KEYS_POSITION}>
      <div role="group" aria-label="Walk" className="grid grid-cols-3 gap-1.5">
        {DIRECTIONS.map((direction) => {
          const lit = held === direction.id || direction.codes.some((code) => keysDown.has(code));
          return (
            <button
              key={direction.id}
              type="button"
              aria-label={direction.label}
              aria-keyshortcuts={`${direction.letter} ${direction.codes[1]}`}
              data-lit={lit || undefined}
              onPointerDown={(event) => press(direction, event)}
              onPointerUp={release}
              onPointerLeave={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
              className={`flex h-11 w-11 flex-col items-center justify-center gap-0.5 ${CAP} ${direction.cell} ${
                lit ? CAP_LIT : CAP_IDLE
              }`}
            >
              <Arrow turn={direction.turn} />
              <span className="text-[10px] font-medium leading-none">{direction.letter}</span>
            </button>
          );
        })}
      </div>

      {actions.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {actions.map((action) => {
            const lit = keysDown.has(action.code);
            return (
              <button
                key={action.code}
                type="button"
                aria-label={action.caption}
                aria-pressed={action.active}
                aria-keyshortcuts={action.keyLabel}
                data-lit={lit || undefined}
                onClick={action.onPress}
                className={`flex h-11 items-center gap-2 pl-1.5 pr-3 ${CAP} ${
                  lit
                    ? CAP_LIT
                    : action.active
                      ? 'border-brass bg-ink-800/80 text-brass-bright'
                      : CAP_IDLE
                }`}
              >
                <kbd className="flex h-7 min-w-7 items-center justify-center rounded border border-current/40 px-1 font-sans text-xs font-medium">
                  {action.keyLabel}
                </kbd>
                <span className="text-xs">{action.caption}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** Ring 120px, knob 52px. The knob may overhang the ring a little at full push. */
const KNOB_TRAVEL = 46;
/** A resting thumb wobbles; this much of the travel does nothing. */
const DEAD_ZONE = 0.15;
/** Overshoots slightly on the way home, so letting go reads as a spring. */
const SPRING_HOME = 'transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1)';

/**
 * A thumbstick, for walking on a phone. Analogue: half a push walks at half
 * pace. Tracks only the finger that started it, so a second finger can look
 * around the room at the same time.
 *
 * The knob is moved by writing its transform directly, as `useSheetDismiss`
 * moves a sheet: it changes on every pointer move, and none of that needs React.
 */
const TouchPad = ({
  intent,
  actions,
}: {
  intent: RefObject<MoveIntent>;
  actions: readonly MovementAction[];
}) => {
  const knob = useRef<HTMLDivElement>(null);
  const finger = useRef<number | null>(null);
  const centre = useRef({ x: 0, y: 0 });
  const [held, setHeld] = useState(false);

  useEffect(() => () => setIntent(intent, 0, 0), [intent]);

  const steer = (clientX: number, clientY: number) => {
    const dx = clientX - centre.current.x;
    const dy = clientY - centre.current.y;
    const length = Math.hypot(dx, dy);
    const clamp = length > KNOB_TRAVEL ? KNOB_TRAVEL / length : 1;
    if (knob.current) knob.current.style.transform = `translate(${dx * clamp}px, ${dy * clamp}px)`;

    const reach = Math.min(1, length / KNOB_TRAVEL);
    if (reach < DEAD_ZONE) {
      setIntent(intent, 0, 0);
      return;
    }
    // Rescaled past the dead zone, so walking starts from a crawl rather than
    // jumping straight to fifteen per cent.
    const strength = (reach - DEAD_ZONE) / (1 - DEAD_ZONE);
    setIntent(intent, (dx / length) * strength, (-dy / length) * strength);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (finger.current !== null) return;
    finger.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const ring = event.currentTarget.getBoundingClientRect();
    centre.current.x = ring.left + ring.width / 2;
    centre.current.y = ring.top + ring.height / 2;
    if (knob.current) knob.current.style.transition = 'none';
    setHeld(true);
    steer(event.clientX, event.clientY);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerId === finger.current) steer(event.clientX, event.clientY);
  };

  const onRelease = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== finger.current) return;
    finger.current = null;
    setIntent(intent, 0, 0);
    setHeld(false);
    if (knob.current) {
      knob.current.style.transition = SPRING_HOME;
      knob.current.style.transform = '';
    }
  };

  return (
    <>
      <div
        role="group"
        aria-roledescription="joystick"
        aria-label="Walk"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onRelease}
        onPointerCancel={onRelease}
        onLostPointerCapture={onRelease}
        onContextMenu={(event) => event.preventDefault()}
        style={JOYSTICK_POSITION}
        className={`pointer-events-auto fixed z-30 h-30 w-30 touch-none select-none rounded-full border backdrop-blur-sm transition-colors ${
          held ? 'border-parchment/40 bg-ink-800/60' : 'border-parchment/15 bg-ink-800/30'
        }`}
      >
        <div
          ref={knob}
          className={`pointer-events-none absolute left-1/2 top-1/2 -ml-6.5 -mt-6.5 h-13 w-13 rounded-full border shadow-lg shadow-black/40 transition-colors ${
            held ? 'border-brass-bright bg-brass/85' : 'border-parchment/20 bg-parchment/20'
          }`}
        />
      </div>

      {actions.length > 0 && (
        // Reversed, so the first action is the one nearest the thumb.
        <div
          className="pointer-events-none fixed z-30 flex flex-col-reverse items-center gap-3"
          style={TOUCH_ACTIONS_POSITION}
        >
          {actions.map((action) => (
            <button
              key={action.code}
              type="button"
              aria-label={action.caption}
              aria-pressed={action.active}
              onClick={action.onPress}
              className={`pointer-events-auto flex h-13 w-13 select-none items-center justify-center rounded-full border text-[11px] font-medium shadow-lg shadow-black/40 backdrop-blur-sm transition-colors active:scale-95 ${
                action.active
                  ? 'border-brass bg-brass text-ink-900'
                  : 'border-ink-600/70 bg-ink-800/75 text-parchment'
              }`}
            >
              {action.caption}
            </button>
          ))}
        </div>
      )}
    </>
  );
};

/**
 * On-screen movement, the way games do it: keycaps for a mouse and keyboard,
 * a thumbstick for touch. Bottom corners only, never the middle of the room.
 */
export const MovementPad = ({
  intent,
  variant,
  actions = NO_ACTIONS,
  hidden = false,
}: MovementPadProps) => {
  // Unmounting rather than hiding, so held keys and fingers are forgotten and
  // come back clean rather than lit by a keyup that happened while away.
  if (hidden) return null;
  return variant === 'keys' ? (
    <KeyPad intent={intent} actions={actions} />
  ) : (
    <TouchPad intent={intent} actions={actions} />
  );
};
