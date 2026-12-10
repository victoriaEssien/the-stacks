import { describe, expect, it } from 'vitest';
import { WEATHER_CONDITIONS, type SkyLook, type Weather } from '@/models';
import {
  DEFAULT_SUNRISE,
  DEFAULT_SUNSET,
  MAX_SUN_ELEVATION,
  TWILIGHT_DIP,
  TWILIGHT_HOURS,
  libraryHour,
  parseSkyOverrides,
  skyLightDirection,
  skyLook,
  skyState,
} from '../daylight';

const weather = (overrides: Partial<Weather> = {}): Weather => ({
  condition: 'clear',
  sunrise: 7.25,
  sunset: 16.5,
  utcOffsetSeconds: 0,
  ...overrides,
});

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luma = (hex: string) => {
  const [r = 0, g = 0, b = 0] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const saturation = (hex: string) => Math.max(...channels(hex)) - Math.min(...channels(hex));

/** Every minute of a day. */
const minutes = Array.from({ length: 24 * 60 + 1 }, (_, i) => i / 60);

describe('libraryHour', () => {
  it("keeps the library's hours, not the visitor's", () => {
    const eightPmUtc = Date.UTC(2026, 11, 1, 20, 0);
    expect(libraryHour(eightPmUtc, { utcOffsetSeconds: 3600 })).toBeCloseTo(21);
    // Five hours behind UTC at 02:00 UTC is 21:00 the evening before.
    expect(libraryHour(Date.UTC(2026, 11, 2, 2, 0), { utcOffsetSeconds: -5 * 3600 })).toBeCloseTo(
      21,
    );
    expect(libraryHour(Date.UTC(2026, 11, 1, 6, 45), { utcOffsetSeconds: 0 })).toBeCloseTo(6.75);
  });

  it("falls back to this browser's clock with no weather", () => {
    const local = new Date(2026, 11, 1, 21, 30).getTime();
    expect(libraryHour(local)).toBeCloseTo(21.5);
    expect(libraryHour(local, { utcOffsetSeconds: Number.NaN })).toBeCloseTo(21.5);
  });
});

describe('skyState', () => {
  it('names the phases around a default day', () => {
    expect(skyState(3).phase).toBe('night');
    expect(skyState(DEFAULT_SUNRISE - 0.5).phase).toBe('dawn');
    expect(skyState(DEFAULT_SUNRISE + 0.5).phase).toBe('dawn');
    expect(skyState(12).phase).toBe('day');
    expect(skyState(DEFAULT_SUNSET - 0.5).phase).toBe('dusk');
    expect(skyState(DEFAULT_SUNSET + 0.5).phase).toBe('dusk');
    expect(skyState(22).phase).toBe('night');
  });

  it('is full day at noon and full night in the small hours', () => {
    const noon = skyState((DEFAULT_SUNRISE + DEFAULT_SUNSET) / 2);
    expect(noon.daylight).toBe(1);
    expect(noon.sunElevation).toBeCloseTo(MAX_SUN_ELEVATION);
    expect(noon.sunProgress).toBeCloseTo(0.5);

    const small = skyState(2);
    expect(small.daylight).toBe(0);
    expect(small.sunElevation).toBeLessThan(-TWILIGHT_DIP);
  });

  it('puts the sun on the horizon at sunrise and sunset, half way into the light', () => {
    for (const hour of [DEFAULT_SUNRISE, DEFAULT_SUNSET]) {
      const state = skyState(hour);
      expect(state.daylight).toBeCloseTo(0.5);
      expect(state.sunElevation).toBeCloseTo(0);
    }
  });

  it('begins the night with the sun exactly twelve degrees down', () => {
    const state = skyState(DEFAULT_SUNSET + TWILIGHT_HOURS + 1e-9);
    expect(state.phase).toBe('night');
    expect(state.sunElevation).toBeCloseTo(-TWILIGHT_DIP);
  });

  it('never jumps between one minute and the next', () => {
    for (const w of [undefined, weather(), weather({ sunrise: 3.9, sunset: 21.6 })]) {
      for (let i = 1; i < minutes.length; i += 1) {
        const before = skyState(minutes[i - 1] ?? 0, w);
        const after = skyState(minutes[i] ?? 0, w);
        expect(Math.abs(after.daylight - before.daylight)).toBeLessThan(0.03);
        expect(Math.abs(after.sunElevation - before.sunElevation)).toBeLessThan(0.01);
      }
    }
  });

  it('eases into the day without a step at either end of dawn', () => {
    const start = skyState(DEFAULT_SUNRISE - TWILIGHT_HOURS);
    const end = skyState(DEFAULT_SUNRISE + TWILIGHT_HOURS);
    expect(start.daylight).toBeCloseTo(0);
    expect(end.daylight).toBeCloseTo(1);
    let previous = -1;
    for (let hour = DEFAULT_SUNRISE - 1; hour <= DEFAULT_SUNRISE + 1; hour += 0.05) {
      const { daylight } = skyState(hour);
      expect(daylight).toBeGreaterThanOrEqual(previous);
      previous = daylight;
    }
  });

  it('keeps a dusk that runs past midnight as dusk', () => {
    const late = weather({ sunrise: 3.5, sunset: 23.6 });
    expect(skyState(0.2, late).phase).toBe('dusk');
    expect(skyState(0.2, late).sunProgress).toBe(1);
    expect(Math.abs(skyState(0, late).daylight - skyState(23.99, late).daylight)).toBeLessThan(
      0.02,
    );
  });

  it("follows the weather's sunrise and sunset", () => {
    const winter = weather({ sunrise: 8, sunset: 16 });
    expect(skyState(7.5, winter).phase).toBe('dawn');
    expect(skyState(17, winter).phase).toBe('night');
    expect(skyState(12, winter).sunElevation).toBeCloseTo(MAX_SUN_ELEVATION);
  });

  it('keeps equinox hours for a polar day or nonsense', () => {
    for (const bad of [
      weather({ sunrise: 0, sunset: 0 }),
      weather({ sunrise: 10, sunset: 9 }),
      weather({ sunrise: Number.NaN }),
    ]) {
      expect(skyState(12, bad).phase).toBe('day');
      expect(skyState(DEFAULT_SUNSET, bad).daylight).toBeCloseTo(0.5);
    }
  });

  it('turns each condition into cloud, rain, snow and fog', () => {
    const at = (condition: Weather['condition']) => skyState(12, weather({ condition }));
    expect(at('clear').cloudCover).toBeLessThan(0.1);
    expect(at('partly-cloudy').cloudCover).toBeCloseTo(0.4);
    expect(at('overcast').cloudCover).toBeGreaterThan(0.9);
    expect(at('fog').fog).toBeGreaterThan(0.7);
    expect(at('snow').precipitation).toBe('snow');
    for (const wet of ['drizzle', 'rain', 'storm'] as const) {
      expect(at(wet).precipitation).toBe('rain');
    }
    expect(at('drizzle').precipitationIntensity).toBeLessThan(at('rain').precipitationIntensity);
    expect(at('rain').precipitationIntensity).toBeLessThan(at('storm').precipitationIntensity);
    for (const dry of ['clear', 'partly-cloudy', 'overcast', 'fog'] as const) {
      expect(at(dry).precipitationIntensity).toBe(0);
    }
  });

  it('lets an override replace the hour and the condition', () => {
    const state = skyState(12, weather({ condition: 'clear' }), { hour: 21.5, condition: 'rain' });
    expect(state.hour).toBe(21.5);
    expect(state.phase).toBe('night');
    expect(state.condition).toBe('rain');
  });

  it('defaults to a clear sky', () => {
    expect(skyState(12).condition).toBe('clear');
  });
});

describe('parseSkyOverrides', () => {
  it('reads a condition and an hour', () => {
    expect(parseSkyOverrides('?weather=rain&hour=21.5')).toEqual({ condition: 'rain', hour: 21.5 });
    expect(parseSkyOverrides('weather=snow')).toEqual({ condition: 'snow' });
  });

  it('ignores anything it cannot use', () => {
    for (const search of [
      '',
      '?weather=hail',
      '?hour=',
      '?hour=abc',
      '?hour=-1',
      '?hour=25',
      '?weather=&hour=Infinity',
    ]) {
      expect(parseSkyOverrides(search), search).toEqual({});
    }
  });
});

describe('skyLightDirection', () => {
  const length = (v: number[]) => Math.hypot(...v);

  it('is a unit vector at every minute', () => {
    for (const hour of minutes) {
      expect(length(skyLightDirection(skyState(hour)))).toBeCloseTo(1);
    }
  });

  it('rises in the east, stands south at noon and sets in the west', () => {
    const [mx, , mz] = skyLightDirection(skyState(DEFAULT_SUNRISE + 0.5));
    expect(mx).toBeGreaterThan(0.9);
    expect(Math.abs(mz)).toBeLessThan(0.3);

    const [nx, ny, nz] = skyLightDirection(skyState(12.5));
    expect(Math.abs(nx)).toBeLessThan(0.05);
    expect(nz).toBeGreaterThan(0);
    expect(ny).toBeCloseTo(Math.sin(MAX_SUN_ELEVATION));

    expect(skyLightDirection(skyState(DEFAULT_SUNSET - 0.5))[0]).toBeLessThan(-0.9);
  });

  it('never comes from below the floor, and is the moon at night', () => {
    for (const hour of minutes) {
      expect(skyLightDirection(skyState(hour))[1]).toBeGreaterThan(0);
    }
    // The moon mirrors the sun's depth, so it is highest when the sun is lowest.
    expect(skyLightDirection(skyState(0.5))[1]).toBeGreaterThan(Math.sin(TWILIGHT_DIP));
  });

  it('turns with the bearing', () => {
    const noon = skyState(12.5);
    const [x, y, z] = skyLightDirection(noon, Math.PI / 2);
    const [, y0, z0] = skyLightDirection(noon);
    expect(y).toBeCloseTo(y0);
    expect(x).toBeCloseTo(z0);
    expect(z).toBeCloseTo(0);
  });
});

describe('skyLook', () => {
  const lookAt = (hour: number, condition: Weather['condition'] = 'clear'): SkyLook =>
    skyLook(skyState(hour, undefined, { condition }));

  it('writes every colour as #rrggbb', () => {
    for (const condition of WEATHER_CONDITIONS) {
      for (const hour of [0, 6.5, 12, 18.5]) {
        const look = lookAt(hour, condition);
        for (const key of [
          'skyTop',
          'skyHorizon',
          'sunColor',
          'hemisphereSky',
          'hemisphereGround',
          'ambientColor',
          'hazeColor',
        ] as const) {
          expect(look[key], `${condition} ${hour} ${key}`).toMatch(/^#[0-9a-f]{6}$/);
        }
      }
    }
  });

  it('is a dark, starry night lit by a bluish moon', () => {
    const night = lookAt(1);
    expect(luma(night.skyTop)).toBeLessThan(0.05);
    expect(night.sunIntensity).toBeGreaterThanOrEqual(0.3);
    expect(night.sunIntensity).toBeLessThanOrEqual(0.4);
    const [r = 0, , b = 0] = channels(night.sunColor);
    expect(b).toBeGreaterThan(r);
    expect(night.starVisibility).toBeGreaterThan(0.8);
    expect(night.lampIntensity).toBeCloseTo(1);
    expect(night.hemisphereIntensity).toBeCloseTo(0.4);
    expect(night.ambientIntensity).toBeCloseTo(0.35);
  });

  it('hides the stars behind cloud', () => {
    expect(lookAt(1, 'overcast').starVisibility).toBeLessThan(0.05);
    expect(lookAt(1, 'partly-cloudy').starVisibility).toBeLessThan(lookAt(1).starVisibility);
  });

  it('is a blue noon with a strong warm-white sun', () => {
    const noon = lookAt(12.5);
    const [r = 0, , b = 0] = channels(noon.skyTop);
    expect(b).toBeGreaterThan(r);
    expect(noon.sunIntensity).toBeGreaterThan(2.7);
    expect(noon.sunIntensity).toBeLessThan(3.1);
    const [sr = 0, , sb = 0] = channels(noon.sunColor);
    expect(sr).toBeGreaterThanOrEqual(sb);
    expect(noon.starVisibility).toBe(0);
    expect(noon.lampIntensity).toBeCloseTo(0.65, 1);
    expect(noon.hemisphereIntensity).toBeCloseTo(1, 1);
    expect(noon.ambientIntensity).toBeCloseTo(0.5);
  });

  it('warms the horizon and lowers the sun at sunset', () => {
    const sunset = lookAt(DEFAULT_SUNSET);
    const [r = 0, , b = 0] = channels(sunset.skyHorizon);
    expect(r).toBeGreaterThan(b);
    expect(sunset.sunIntensity).toBeGreaterThanOrEqual(1.2);
    expect(sunset.sunIntensity).toBeLessThanOrEqual(1.6);
  });

  it('greys the sky and cuts the sun as the weather closes in', () => {
    const clear = lookAt(12.5);
    const overcast = lookAt(12.5, 'overcast');
    const rain = lookAt(12.5, 'rain');
    const storm = lookAt(12.5, 'storm');
    expect(overcast.sunIntensity / clear.sunIntensity).toBeLessThan(0.3);
    expect(rain.sunIntensity / clear.sunIntensity).toBeLessThan(0.2);
    expect(storm.sunIntensity).toBeLessThan(rain.sunIntensity);
    expect(saturation(overcast.skyTop)).toBeLessThan(saturation(clear.skyTop));
    expect(luma(storm.skyTop)).toBeLessThan(luma(rain.skyTop));
    expect(storm.lampIntensity).toBeGreaterThan(clear.lampIntensity);
  });

  it('keeps a snowy sky brighter than a rainy one', () => {
    expect(luma(lookAt(12.5, 'snow').skyHorizon)).toBeGreaterThan(
      luma(lookAt(12.5, 'rain').skyHorizon),
    );
    expect(lookAt(12.5, 'snow').sunIntensity).toBeGreaterThan(lookAt(12.5, 'rain').sunIntensity);
  });

  it('washes fog into a flat haze', () => {
    const fog = lookAt(12.5, 'fog');
    expect(saturation(fog.skyHorizon)).toBeLessThan(0.05);
    expect(saturation(fog.hazeColor)).toBeLessThan(0.05);
  });

  it('never snaps: every colour and level moves a little at a time', () => {
    for (const condition of ['clear', 'rain'] as const) {
      for (let i = 1; i < minutes.length; i += 1) {
        const before = lookAt(minutes[i - 1] ?? 0, condition);
        const after = lookAt(minutes[i] ?? 0, condition);
        for (const key of ['skyTop', 'skyHorizon', 'sunColor', 'hazeColor'] as const) {
          const a = channels(before[key]);
          const b = channels(after[key]);
          for (let c = 0; c < 3; c += 1) {
            expect(Math.abs((a[c] ?? 0) - (b[c] ?? 0)), `${key} at ${minutes[i]}`).toBeLessThan(
              0.04,
            );
          }
        }
        expect(Math.abs(after.sunIntensity - before.sunIntensity)).toBeLessThan(0.08);
        expect(Math.abs(after.starVisibility - before.starVisibility)).toBeLessThan(0.05);
      }
    }
  });
});
