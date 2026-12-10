import { describe, expect, it } from 'vitest';
import { normaliseOpenMeteo, openMeteoUrl, weatherCodeToCondition } from '../openMeteo';
import { FORECAST } from './forecast';

describe('openMeteoUrl', () => {
  it("asks for today's sun and the weather now, in local time", () => {
    const url = openMeteoUrl({ latitude: 51.51, longitude: -0.13 });
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('51.51');
    expect(url.searchParams.get('longitude')).toBe('-0.13');
    expect(url.searchParams.get('current')).toBe('weather_code,temperature_2m');
    expect(url.searchParams.get('daily')).toBe('sunrise,sunset');
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('forecast_days')).toBe('1');
  });
});

describe('weatherCodeToCondition', () => {
  it('maps the WMO table', () => {
    const table: [number[], string][] = [
      [[0], 'clear'],
      [[1, 2], 'partly-cloudy'],
      [[3], 'overcast'],
      [[45, 48], 'fog'],
      [[51, 53, 55, 56, 57], 'drizzle'],
      [[61, 63, 65, 66, 67, 80, 81, 82], 'rain'],
      [[71, 73, 75, 77, 85, 86], 'snow'],
      [[95, 96, 99], 'storm'],
    ];
    for (const [codes, condition] of table) {
      for (const code of codes) expect(weatherCodeToCondition(code), String(code)).toBe(condition);
    }
  });

  it('does not guess at codes outside it', () => {
    for (const code of [-1, 4, 50, 60, 78, 90, 100, 1.5, Number.NaN]) {
      expect(weatherCodeToCondition(code), String(code)).toBeUndefined();
    }
  });
});

describe('normaliseOpenMeteo', () => {
  it('reads the condition, the local hours and the offset', () => {
    expect(normaliseOpenMeteo(FORECAST)).toEqual({
      condition: 'rain',
      sunrise: 7 + 43 / 60,
      sunset: 15 + 55 / 60,
      utcOffsetSeconds: 3600,
      temperatureC: 7.4,
    });
  });

  it('reads the hours off the string, not through a time zone', () => {
    const weather = normaliseOpenMeteo({
      ...FORECAST,
      daily: { sunrise: ['2026-06-21T04:43:30'], sunset: ['2026-06-21T21:21'] },
    });
    expect(weather?.sunrise).toBeCloseTo(4 + 43.5 / 60);
    expect(weather?.sunset).toBeCloseTo(21 + 21 / 60);
  });

  it('does without a temperature', () => {
    const weather = normaliseOpenMeteo({ ...FORECAST, current: { weather_code: 0 } });
    expect(weather).toBeDefined();
    expect(weather && 'temperatureC' in weather).toBe(false);
  });

  it('refuses half a forecast', () => {
    for (const broken of [
      null,
      'nope',
      [],
      {},
      { ...FORECAST, utc_offset_seconds: undefined },
      { ...FORECAST, utc_offset_seconds: '3600' },
      { ...FORECAST, current: undefined },
      { ...FORECAST, current: { weather_code: 1234 } },
      { ...FORECAST, current: { weather_code: '61' } },
      { ...FORECAST, daily: undefined },
      { ...FORECAST, daily: { sunrise: [], sunset: [] } },
      { ...FORECAST, daily: { sunrise: ['tomorrow'], sunset: ['2026-12-01T15:55'] } },
      { ...FORECAST, daily: { sunrise: '2026-12-01T07:43', sunset: '2026-12-01T15:55' } },
    ]) {
      expect(normaliseOpenMeteo(broken), JSON.stringify(broken)).toBeUndefined();
    }
  });
});
