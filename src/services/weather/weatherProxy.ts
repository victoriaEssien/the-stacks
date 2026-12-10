/**
 * `/api/weather` - the sky over the owner's library, without saying where it is.
 *
 * Why an endpoint: the windows show the owner's real hour and weather, and
 * asking for those from the browser would mean shipping the owner's location in
 * the bundle. Here it is read from `LIBRARY_LATITUDE` / `LIBRARY_LONGITUDE`
 * (server env, no `VITE_` prefix) and never leaves the server. The response is
 * a `Weather` built field by field, never the provider's JSON passed through,
 * because Open-Meteo echoes the coordinates and names the time zone.
 *
 * Unconfigured is not an error: it answers 204 and the client keeps the
 * browser's own clock under a clear sky.
 *
 * Its imports are relative and name the compiled file - see rule 11 in
 * CLAUDE.md, and `tooling/apiDevPlugin.ts` for how `pnpm dev` serves it.
 */

import type { Weather } from '../../models/sky.js';
import { refuse, type FetchLike } from '../books/apiResponse.js';
import { normaliseOpenMeteo, openMeteoUrl, type Coordinates } from './openMeteo.js';

const UPSTREAM_TIMEOUT_MS = 8_000;

/**
 * Every visitor gets the same answer - it is one owner's sky - so the CDN may
 * share it. Fifteen minutes there is as often as the weather is worth asking
 * Open-Meteo about.
 */
const CACHE_CONTROL = 'public, max-age=300, s-maxage=900';

/**
 * Sunrise and sunset to the nearest five minutes. To the minute, the pair says
 * roughly where on Earth they were measured: day length gives the latitude and
 * the midpoint the longitude. Five minutes is invisible at a window and blurs
 * that to a region.
 */
const TIME_STEP_HOURS = 5 / 60;

export interface WeatherProxyOptions {
  /** `LIBRARY_LATITUDE`, as the environment holds it. */
  latitude?: string;
  /** `LIBRARY_LONGITUDE`. */
  longitude?: string;
  fetchImpl?: FetchLike;
}

const coordinate = (value: string | undefined, limit: number): number | undefined => {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && Math.abs(parsed) <= limit ? parsed : undefined;
};

/** Both coordinates, or nothing: half a location is no location. */
export const parseCoordinates = (
  latitude: string | undefined,
  longitude: string | undefined,
): Coordinates | undefined => {
  const lat = coordinate(latitude, 90);
  const lon = coordinate(longitude, 180);
  return lat === undefined || lon === undefined ? undefined : { latitude: lat, longitude: lon };
};

const roundHours = (hours: number): number => Math.round(hours / TIME_STEP_HOURS) * TIME_STEP_HOURS;

/** Exactly the fields a `Weather` has, so nothing else can ride along. */
const publicWeather = (weather: Weather): Weather => ({
  condition: weather.condition,
  sunrise: roundHours(weather.sunrise),
  sunset: roundHours(weather.sunset),
  utcOffsetSeconds: weather.utcOffsetSeconds,
  ...(weather.temperatureC === undefined
    ? {}
    : { temperatureC: Math.round(weather.temperatureC * 10) / 10 }),
});

/** Asks Open-Meteo about the owner's location and answers with the sky alone. */
export const respondWithWeather = async (
  request: Request,
  options: WeatherProxyOptions = {},
): Promise<Response> => {
  if (request.method !== 'GET') {
    const refusal = refuse(405, 'Only GET is supported.');
    refusal.headers.set('Allow', 'GET');
    return refusal;
  }

  const coordinates = parseCoordinates(options.latitude, options.longitude);
  if (!coordinates) {
    // Not cached, so that configuring a location takes effect on the next
    // request rather than whenever a shared copy of "nothing" expires.
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let weather: Weather | undefined;
  try {
    const response = await fetchImpl(openMeteoUrl(coordinates).href, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    // The upstream status and body stay here: the body names the place.
    if (!response.ok) return refuse(502, 'The weather service refused the request.');
    weather = normaliseOpenMeteo(await response.json());
  } catch {
    return refuse(502, 'Could not reach the weather service.');
  }

  if (!weather) return refuse(502, 'The weather service sent nothing usable.');

  return new Response(JSON.stringify(publicWeather(weather)), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
