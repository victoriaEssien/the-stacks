import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from '../../books/apiResponse';
import { WEATHER_ENDPOINT } from '../endpoints';
import { parseCoordinates, respondWithWeather } from '../weatherProxy';
import { FORECAST } from './forecast';

const LAT = '51.5074';
const LON = '-0.1278';

const jsonResponse = (body: unknown = FORECAST, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const stubFetch = (response: Response | (() => Promise<Response>)) =>
  vi.fn<FetchLike>(typeof response === 'function' ? response : () => Promise.resolve(response));

const request = (method = 'GET') =>
  new Request(`https://stacks.example${WEATHER_ENDPOINT}`, { method });

const configured = (fetchImpl: FetchLike) => ({ latitude: LAT, longitude: LON, fetchImpl });

describe('respondWithWeather', () => {
  it('answers 204 and asks nobody when no location is configured', async () => {
    const fetchImpl = stubFetch(jsonResponse());
    for (const options of [
      {},
      { latitude: LAT },
      { longitude: LON },
      { latitude: '', longitude: '' },
      { latitude: 'north', longitude: LON },
      { latitude: '91', longitude: LON },
      { latitude: LAT, longitude: '181' },
    ]) {
      const response = await respondWithWeather(request(), { ...options, fetchImpl });
      expect(response.status, JSON.stringify(options)).toBe(204);
      expect(await response.text()).toBe('');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('asks Open-Meteo about the configured location', async () => {
    const fetchImpl = stubFetch(jsonResponse());
    await respondWithWeather(request(), configured(fetchImpl));
    const asked = new URL(fetchImpl.mock.calls[0]?.[0] ?? 'https://x.invalid');
    expect(asked.host).toBe('api.open-meteo.com');
    expect(asked.searchParams.get('latitude')).toBe(LAT);
    expect(asked.searchParams.get('longitude')).toBe(LON);
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers with the sky and nothing that says where it is', async () => {
    const response = await respondWithWeather(request(), configured(stubFetch(jsonResponse())));
    expect(response.status).toBe(200);

    const text = await response.text();
    const body = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      ['condition', 'sunrise', 'sunset', 'temperatureC', 'utcOffsetSeconds'].sort(),
    );
    expect(body.condition).toBe('rain');
    for (const leak of [
      '51.5',
      '0.12',
      '0.13',
      'latitude',
      'longitude',
      'London',
      'Europe',
      'GMT',
    ]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it('blurs sunrise and sunset to five minutes, which blurs the place they imply', async () => {
    const response = await respondWithWeather(request(), configured(stubFetch(jsonResponse())));
    const body = (await response.json()) as { sunrise: number; sunset: number };
    // 07:43 and 15:55 in the forecast.
    expect(body.sunrise).toBeCloseTo(7.75);
    expect(body.sunset).toBeCloseTo(15 + 55 / 60);
    for (const hours of [body.sunrise, body.sunset]) {
      expect(Math.round(hours * 60) % 5).toBe(0);
    }
  });

  it('lets the CDN share it, since every visitor gets the same sky', async () => {
    const response = await respondWithWeather(request(), configured(stubFetch(jsonResponse())));
    expect(response.headers.get('cache-control')).toBe('public, max-age=300, s-maxage=900');
    expect(response.headers.get('content-type')).toContain('application/json');
  });

  it('turns every upstream failure into a bare 502', async () => {
    const failures: (() => Promise<Response>)[] = [
      () => Promise.resolve(jsonResponse({ error: true, reason: 'at 51.5,-0.12' }, 400)),
      () => Promise.resolve(jsonResponse({}, 500)),
      () => Promise.resolve(new Response('<html>', { status: 200 })),
      () => Promise.resolve(jsonResponse({ ...FORECAST, current: undefined })),
      () => Promise.reject(new Error('ENOTFOUND')),
      () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
    ];
    for (const failure of failures) {
      const response = await respondWithWeather(request(), configured(stubFetch(failure)));
      expect(response.status).toBe(502);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).not.toContain('51.5');
    }
  });

  it('only answers GET', async () => {
    const fetchImpl = stubFetch(jsonResponse());
    const response = await respondWithWeather(request('POST'), configured(fetchImpl));
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('parseCoordinates', () => {
  it('reads decimal degrees, trimmed', () => {
    expect(parseCoordinates(' 51.51 ', '-0.13')).toEqual({ latitude: 51.51, longitude: -0.13 });
  });

  it('wants both, in range', () => {
    expect(parseCoordinates('51.5', undefined)).toBeUndefined();
    expect(parseCoordinates('-90.1', '0')).toBeUndefined();
    expect(parseCoordinates('0', 'Infinity')).toBeUndefined();
  });
});
