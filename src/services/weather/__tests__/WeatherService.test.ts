import { afterEach, describe, expect, it, vi } from 'vitest';
import { WEATHER_ENDPOINT } from '../endpoints';
import { fetchLibraryWeather, parseWeather } from '../WeatherService';

const WEATHER = { condition: 'rain', sunrise: 7.75, sunset: 15.9, utcOffsetSeconds: 3600 };

const respond = (response: Response | Error) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (response instanceof Error) throw response;
      return response;
    }),
  );

afterEach(() => vi.unstubAllGlobals());

describe('fetchLibraryWeather', () => {
  it('asks our own endpoint', async () => {
    respond(new Response(JSON.stringify(WEATHER)));
    await fetchLibraryWeather();
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(WEATHER_ENDPOINT);
  });

  it('treats 204 as "no location configured", not as a failure', async () => {
    respond(new Response(null, { status: 204 }));
    const result = await fetchLibraryWeather();
    expect(result).toEqual({ ok: true, value: undefined });
  });

  it('hands back the weather it was sent', async () => {
    respond(new Response(JSON.stringify({ ...WEATHER, temperatureC: 7.4 })));
    const result = await fetchLibraryWeather();
    expect(result.ok && result.value).toEqual({ ...WEATHER, temperatureC: 7.4 });
  });

  it('refuses a malformed answer rather than drawing a sky from it', async () => {
    respond(new Response(JSON.stringify({ ...WEATHER, condition: 'hail' })));
    const result = await fetchLibraryWeather();
    expect(!result.ok && result.error.kind).toBe('invalid_response');
  });

  it('reports a body that is not JSON, a failed status and no network as errors', async () => {
    for (const response of [
      new Response('<html>'),
      new Response('', { status: 502 }),
      new TypeError('Failed to fetch'),
    ]) {
      respond(response);
      const result = await fetchLibraryWeather();
      expect(result.ok).toBe(false);
    }
  });
});

describe('parseWeather', () => {
  it('accepts a whole Weather', () => {
    expect(parseWeather(WEATHER)).toEqual(WEATHER);
  });

  it('drops a temperature that is not a number, rather than the whole answer', () => {
    expect(parseWeather({ ...WEATHER, temperatureC: 'warm' })).toEqual(WEATHER);
  });

  it('refuses anything it cannot draw', () => {
    for (const bad of [
      null,
      [],
      { ...WEATHER, condition: undefined },
      { ...WEATHER, sunrise: Number.NaN },
      { ...WEATHER, sunrise: '7' },
      { ...WEATHER, sunset: 25 },
      { ...WEATHER, utcOffsetSeconds: 20 * 3600 },
      { ...WEATHER, utcOffsetSeconds: null },
    ]) {
      expect(parseWeather(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });
});
