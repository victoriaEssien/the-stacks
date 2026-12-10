import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AvatarLook } from '@/models/avatar';
import {
  DEFAULT_AVATAR_LOOK,
  HAIR_COLOURS,
  loadAvatarLook,
  OUTFIT_COLOURS,
  SKIN_TONES,
  useAvatarStore,
} from '../avatarStore';

const KEY = 'the-stacks:avatar:v1';

beforeEach(() => {
  localStorage.clear();
  useAvatarStore.setState({ look: DEFAULT_AVATAR_LOOK });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('loadAvatarLook', () => {
  it('starts from the default when nothing has been chosen', () => {
    expect(loadAvatarLook()).toEqual(DEFAULT_AVATAR_LOOK);
  });

  it('brings back what this browser chose', () => {
    const chosen: AvatarLook = {
      skin: SKIN_TONES[6]!.value,
      hair: HAIR_COLOURS[5]!.value,
      hairStyle: 'braids',
      top: OUTFIT_COLOURS[2]!.value,
      bottom: OUTFIT_COLOURS[3]!.value,
    };
    localStorage.setItem(KEY, JSON.stringify(chosen));
    expect(loadAvatarLook()).toEqual(chosen);
  });

  it('replaces only the fields that are malformed', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ skin: 'red', hair: '#ABCDEF', hairStyle: 'mohawk', top: 7 }),
    );
    expect(loadAvatarLook()).toEqual({
      ...DEFAULT_AVATAR_LOOK,
      hair: '#abcdef',
    });
  });

  it('falls back to the default for something that is not a look at all', () => {
    localStorage.setItem(KEY, '{not json');
    expect(loadAvatarLook()).toEqual(DEFAULT_AVATAR_LOOK);
    localStorage.setItem(KEY, 'null');
    expect(loadAvatarLook()).toEqual(DEFAULT_AVATAR_LOOK);
  });

  it('does not throw when storage is refused outright', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(loadAvatarLook()).toEqual(DEFAULT_AVATAR_LOOK);
  });
});

describe('setLook', () => {
  it('changes the look and remembers it', () => {
    useAvatarStore.getState().setLook({ hairStyle: 'afro', top: OUTFIT_COLOURS[1]!.value });
    const { look } = useAvatarStore.getState();
    expect(look.hairStyle).toBe('afro');
    expect(look.top).toBe(OUTFIT_COLOURS[1]!.value);
    expect(look.skin).toBe(DEFAULT_AVATAR_LOOK.skin);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(look);
  });

  it('ignores a malformed field rather than storing it', () => {
    useAvatarStore.getState().setLook({ skin: 'not a colour', hair: '#000000' });
    const { look } = useAvatarStore.getState();
    expect(look.skin).toBe(DEFAULT_AVATAR_LOOK.skin);
    expect(look.hair).toBe('#000000');
  });

  it('keeps working when storage refuses the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => useAvatarStore.getState().setLook({ hairStyle: 'long' })).not.toThrow();
    expect(useAvatarStore.getState().look.hairStyle).toBe('long');
  });
});

describe('the palettes', () => {
  it('are all valid, distinct, lower-case colours, so a choice always matches its swatch', () => {
    for (const palette of [SKIN_TONES, HAIR_COLOURS, OUTFIT_COLOURS]) {
      const values = palette.map((swatch) => swatch.value);
      expect(new Set(values).size).toBe(values.length);
      for (const value of values) expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
