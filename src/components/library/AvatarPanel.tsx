import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { HAIR_STYLES, type HairStyle } from '@/models/avatar';
import { useIsCoarsePointer } from '@/hooks/useIsCoarsePointer';
import {
  HAIR_COLOURS,
  OUTFIT_COLOURS,
  SKIN_TONES,
  useAvatarStore,
  type Swatch,
} from '@/stores/avatarStore';
import { Panel, type PanelPlacement } from '@/components/ui';

export interface AvatarPanelProps {
  /**
   * Defaults to `side` on a pointer and a bottom sheet on touch: both leave
   * part of the room showing, so a third-person reader watches the change land.
   */
  placement?: PanelPlacement;
  onClose: () => void;
}

const HAIR_STYLE_LABELS: Record<HairStyle, string> = {
  short: 'Short',
  long: 'Long',
  bun: 'Bun',
  afro: 'Afro',
  braids: 'Braids',
};

const HAIR_STYLE_OPTIONS = HAIR_STYLES.map((style) => ({
  label: HAIR_STYLE_LABELS[style],
  value: style,
}));

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown']);
const PREVIOUS_KEYS = new Set(['ArrowLeft', 'ArrowUp']);

/**
 * One row of choices with radio semantics: a single tab stop, arrows move AND
 * choose (wrapping), Home and End jump to the ends. Focus is moved through the
 * DOM rather than a ref per option, because the row only ever needs its own
 * siblings.
 */
const ChoiceRow = <T extends string>({
  label,
  options,
  value,
  onChange,
  renderOption,
}: {
  label: string;
  options: readonly { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
  renderOption: (option: { label: string; value: T }, checked: boolean) => ReactNode;
}) => {
  const labelId = useId();
  const selected = options.findIndex((option) => option.value === value);
  // A stored colour that is not on the palette leaves nothing checked; the row
  // must still be reachable with Tab.
  const tabStop = selected === -1 ? 0 : selected;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1;
    const from = selected === -1 ? 0 : selected;
    let next: number;
    if (NEXT_KEYS.has(event.key)) next = from === last ? 0 : from + 1;
    else if (PREVIOUS_KEYS.has(event.key)) next = from === 0 ? last : from - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else return;

    event.preventDefault();
    onChange(options[next]!.value);
    const radios = event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]');
    radios[next]?.focus();
  };

  return (
    <section className="py-3">
      <h3 id={labelId} className="mb-2 text-xs uppercase tracking-wide text-parchment-dim">
        {label}
      </h3>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKeyDown}
        className="flex flex-wrap gap-2"
      >
        {options.map((option, index) => {
          const checked = index === selected;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={option.label}
              tabIndex={index === tabStop ? 0 : -1}
              onClick={() => onChange(option.value)}
              className="rounded-full"
            >
              {renderOption(option, checked)}
            </button>
          );
        })}
      </div>
    </section>
  );
};

/**
 * A colour chip. The chosen one wears a parchment ring with a gap, which reads
 * on every swatch from cream to near black, and stays distinct from the brass
 * focus outline so "chosen" and "focused" are never confused.
 */
const swatch = (option: Swatch, checked: boolean) => (
  <span
    aria-hidden="true"
    title={option.label}
    style={{ backgroundColor: option.value }}
    className={`block h-8 w-8 rounded-full border border-black/30 coarse:h-11 coarse:w-11 ${
      checked ? 'ring-2 ring-parchment ring-offset-2 ring-offset-ink-800' : ''
    }`}
  />
);

const pill = (option: { label: string }, checked: boolean) => (
  <span
    className={`flex min-h-9 items-center rounded-full border px-3.5 text-sm transition-colors coarse:min-h-11 coarse:px-4 ${
      checked
        ? 'border-brass bg-brass text-ink-900'
        : 'border-ink-500 text-parchment-dim hover:border-brass hover:text-parchment'
    }`}
  >
    {option.label}
  </span>
);

/**
 * Choosing how you look. Every change applies at once through the store, so
 * there is nothing to save and nothing to lose by closing.
 */
export const AvatarPanel = ({ placement, onClose }: AvatarPanelProps) => {
  const compact = useIsCoarsePointer();
  const look = useAvatarStore((state) => state.look);
  const setLook = useAvatarStore((state) => state.setLook);

  return (
    <Panel
      title="Your avatar"
      subtitle="How you look when the camera follows you."
      placement={placement ?? (compact ? 'center' : 'side')}
      onClose={onClose}
    >
      <div className="divide-y divide-ink-600">
        <ChoiceRow
          label="Skin"
          options={SKIN_TONES}
          value={look.skin}
          onChange={(skin) => setLook({ skin })}
          renderOption={swatch}
        />
        <ChoiceRow
          label="Hair colour"
          options={HAIR_COLOURS}
          value={look.hair}
          onChange={(hair) => setLook({ hair })}
          renderOption={swatch}
        />
        <ChoiceRow
          label="Hair style"
          options={HAIR_STYLE_OPTIONS}
          value={look.hairStyle}
          onChange={(hairStyle) => setLook({ hairStyle })}
          renderOption={pill}
        />
        <ChoiceRow
          label="Top"
          options={OUTFIT_COLOURS}
          value={look.top}
          onChange={(top) => setLook({ top })}
          renderOption={swatch}
        />
        <ChoiceRow
          label="Bottom"
          options={OUTFIT_COLOURS}
          value={look.bottom}
          onChange={(bottom) => setLook({ bottom })}
          renderOption={swatch}
        />
      </div>
    </Panel>
  );
};
