import { create } from 'zustand';
import { HAIR_STYLES, type AvatarLook, type HairStyle } from '@/models/avatar';
import { storageKey } from '@/services/persistence/keys';

/** One choosable colour, named so a screen reader can say which it is. */
export interface Swatch {
  label: string;
  value: string;
}

/** Light to deep, in even-ish steps, so nobody is left choosing the nearest wrong one. */
export const SKIN_TONES: readonly Swatch[] = [
  { label: 'Fair', value: '#f3d7c3' },
  { label: 'Light', value: '#e8bf9f' },
  { label: 'Light medium', value: '#d6a47e' },
  { label: 'Medium', value: '#c08a62' },
  { label: 'Tan', value: '#a26e48' },
  { label: 'Brown', value: '#86573a' },
  { label: 'Dark brown', value: '#6a412a' },
  { label: 'Deep', value: '#4a2c1d' },
];

export const HAIR_COLOURS: readonly Swatch[] = [
  { label: 'Black', value: '#1d1714' },
  { label: 'Dark brown', value: '#3b2619' },
  { label: 'Auburn', value: '#7b3a22' },
  { label: 'Blonde', value: '#c9a15c' },
  { label: 'Grey', value: '#9a958d' },
  { label: 'Rose', value: '#c26f8a' },
];

/** Cloth that sits well against dark wood and lamplight. Nothing neon. */
export const OUTFIT_COLOURS: readonly Swatch[] = [
  { label: 'Forest green', value: '#3f5f45' },
  { label: 'Oxblood', value: '#6e2a2a' },
  { label: 'Mustard', value: '#c08f2e' },
  { label: 'Navy', value: '#2b3a55' },
  { label: 'Cream', value: '#e6dcc4' },
  { label: 'Plum', value: '#5e3a5c' },
  { label: 'Teal', value: '#2f6a6a' },
  { label: 'Charcoal', value: '#3a3a3c' },
];

/** A green cardigan and charcoal trousers: someone who belongs in a library. */
export const DEFAULT_AVATAR_LOOK: AvatarLook = {
  skin: SKIN_TONES[3]!.value,
  hair: HAIR_COLOURS[1]!.value,
  hairStyle: 'bun',
  top: OUTFIT_COLOURS[0]!.value,
  bottom: OUTFIT_COLOURS[7]!.value,
};

const STORAGE_KEY = storageKey('avatar');

const HEX = /^#[0-9a-f]{6}$/i;

/** A colour as stored and compared: `#rrggbb`, lower case, or nothing. */
const colour = (value: unknown): string | undefined =>
  typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : undefined;

const hairStyle = (value: unknown): HairStyle | undefined =>
  HAIR_STYLES.find((style) => style === value);

/**
 * Every field checked on its own, so one bad value costs that field and not the
 * whole look. Anything could be in localStorage: an older shape, a hand edit,
 * another tab mid-write.
 */
const sanitise = (candidate: unknown, fallback: AvatarLook): AvatarLook => {
  const value = (typeof candidate === 'object' && candidate !== null ? candidate : {}) as Partial<
    Record<keyof AvatarLook, unknown>
  >;
  return {
    skin: colour(value.skin) ?? fallback.skin,
    hair: colour(value.hair) ?? fallback.hair,
    hairStyle: hairStyle(value.hairStyle) ?? fallback.hairStyle,
    top: colour(value.top) ?? fallback.top,
    bottom: colour(value.bottom) ?? fallback.bottom,
  };
};

/** What this browser chose last time, or the default. Never throws. */
export const loadAvatarLook = (): AvatarLook => {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw ? sanitise(JSON.parse(raw), DEFAULT_AVATAR_LOOK) : DEFAULT_AVATAR_LOOK;
  } catch {
    // Unparseable, or storage refused outright (private mode, blocked site data).
    return DEFAULT_AVATAR_LOOK;
  }
};

const saveAvatarLook = (look: AvatarLook) => {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(look));
  } catch {
    // Private mode: the look lasts the visit, which is fine.
  }
};

const sameLook = (a: AvatarLook, b: AvatarLook) =>
  a.skin === b.skin &&
  a.hair === b.hair &&
  a.hairStyle === b.hairStyle &&
  a.top === b.top &&
  a.bottom === b.bottom;

interface AvatarState {
  look: AvatarLook;
  /** Change some of the look. A malformed field is ignored, not stored. */
  setLook: (patch: Partial<AvatarLook>) => void;
}

/**
 * How the reader's avatar looks. Per browser, in localStorage, rather than in
 * the library: it belongs to whoever is walking around, owner or visitor.
 */
export const useAvatarStore = create<AvatarState>((set, get) => ({
  look: loadAvatarLook(),

  setLook: (patch) => {
    const current = get().look;
    const look = sanitise({ ...current, ...patch }, current);
    if (sameLook(look, current)) return;
    saveAvatarLook(look);
    set({ look });
  },
}));
