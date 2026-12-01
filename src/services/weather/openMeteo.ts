/**
 * Open-Meteo, and the only file that knows the shape of what it sends back.
 *
 * Chosen because it needs no key: the endpoint has a location to protect, not a
 * credential, and one less secret is one less thing to leak.
 *
 * Imported by the server handler, so its imports are relative and name the
 * compiled file - see rule 11 in CLAUDE.md. The model import is type-only and
 * erases completely.
 */

import type { Weather, WeatherCondition } from '../../models/sky.js';

export const OPEN_METEO_FORECAST = 'https://api.open-meteo.com/v1/forecast';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Today's sunrise and sunset and the weather now, in the location's own time
 * zone. `timezone=auto` is what makes the hours local and supplies the UTC
 * offset that lets the window keep the owner's time.
 */
export const openMeteoUrl = ({ latitude, longitude }: Coordinates): URL => {
  const url = new URL(OPEN_METEO_FORECAST);
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set('current', 'weather_code,temperature_2m');
  url.searchParams.set('daily', 'sunrise,sunset');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '1');
  return url;
};

/**
 * A WMO weather interpretation code, as Open-Meteo reports it, in the handful
 * of skies the window can draw. Codes outside the WMO table are not guessed at.
 */
export const weatherCodeToCondition = (code: number): WeatherCondition | undefined => {
  if (!Number.isInteger(code)) return undefined;
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly-cloudy';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'storm';
  return undefined;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/**
 * "2026-12-01T06:32" as hours since local midnight.
 *
 * Read off the string rather than through `Date`, which would reinterpret a
 * time with no zone in whatever zone the server happens to run in.
 */
const localHours = (value: unknown): number | undefined => {
  if (typeof value !== 'string') return undefined;
  const match = /T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (!match) return undefined;
  const hours = Number(match[1]) + Number(match[2]) / 60 + Number(match[3] ?? 0) / 3600;
  return hours >= 0 && hours <= 24 ? hours : undefined;
};

const firstOf = (value: unknown): unknown => (Array.isArray(value) ? value[0] : undefined);

/**
 * Open-Meteo's forecast as a `Weather`, or `undefined` when it is missing
 * anything the window needs. Half a forecast is not used: hours without a
 * condition, or a condition without the hours, would draw a sky that is wrong
 * in a way nobody can see the cause of.
 */
export const normaliseOpenMeteo = (json: unknown): Weather | undefined => {
  if (!isRecord(json) || !isRecord(json.current) || !isRecord(json.daily)) return undefined;

  const utcOffsetSeconds = finite(json.utc_offset_seconds);
  const code = finite(json.current.weather_code);
  const condition = code === undefined ? undefined : weatherCodeToCondition(code);
  const sunrise = localHours(firstOf(json.daily.sunrise));
  const sunset = localHours(firstOf(json.daily.sunset));

  if (
    utcOffsetSeconds === undefined ||
    condition === undefined ||
    sunrise === undefined ||
    sunset === undefined
  ) {
    return undefined;
  }

  const temperatureC = finite(json.current.temperature_2m);
  return {
    condition,
    sunrise,
    sunset,
    utcOffsetSeconds,
    ...(temperatureC === undefined ? {} : { temperatureC }),
  };
};
