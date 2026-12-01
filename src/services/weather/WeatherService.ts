import { isWeatherCondition, type Weather } from '@/models';
import { appError, err, ok, type Result } from '@/utils/result';
import { WEATHER_ENDPOINT } from './endpoints';

const TIMEOUT_MS = 10_000;

/** No time zone is further than this from UTC. */
const MAX_UTC_OFFSET_SECONDS = 18 * 3600;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isHour = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 24;

/**
 * Our own endpoint's answer, checked before it is believed. It is our server,
 * but a CDN, a proxy or a half-deployed preview can all put something else at
 * that path, and a sky drawn from NaN is a black window with no explanation.
 */
export const parseWeather = (value: unknown): Weather | undefined => {
  if (!isRecord(value)) return undefined;
  const { condition, sunrise, sunset, utcOffsetSeconds, temperatureC } = value;

  if (!isWeatherCondition(condition) || !isHour(sunrise) || !isHour(sunset)) return undefined;
  if (
    typeof utcOffsetSeconds !== 'number' ||
    !Number.isFinite(utcOffsetSeconds) ||
    Math.abs(utcOffsetSeconds) > MAX_UTC_OFFSET_SECONDS
  ) {
    return undefined;
  }

  const temperature =
    typeof temperatureC === 'number' && Number.isFinite(temperatureC) ? temperatureC : undefined;
  return {
    condition,
    sunrise,
    sunset,
    utcOffsetSeconds,
    ...(temperature === undefined ? {} : { temperatureC: temperature }),
  };
};

/**
 * The weather at the owner's library. `undefined` means no location is
 * configured, which is an ordinary answer, not a failure: the window then keeps
 * this browser's clock under a clear sky.
 */
export const fetchLibraryWeather = async (
  options: { signal?: AbortSignal; endpoint?: string } = {},
): Promise<Result<Weather | undefined>> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);

  try {
    const response = await fetch(options.endpoint ?? WEATHER_ENDPOINT, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (response.status === 204) return ok(undefined);
    if (!response.ok) {
      return err(
        appError(
          'network',
          `The weather service replied with ${response.status}.`,
          response.status,
        ),
      );
    }

    const weather = parseWeather(await response.json());
    return weather
      ? ok(weather)
      : err(appError('invalid_response', 'The weather service sent something unreadable.'));
  } catch (cause) {
    // A body that is not JSON lands here too, and is the same failure to the
    // reader: no weather, so the window keeps its own clock.
    return err(appError('network', 'Could not reach the weather service.', cause));
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', onAbort);
  }
};
