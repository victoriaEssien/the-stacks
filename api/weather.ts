/**
 * GET /api/weather - the owner's sky: condition, sunrise, sunset, UTC offset.
 *
 * `LIBRARY_LATITUDE` and `LIBRARY_LONGITUDE` have NO `VITE_` prefix: they are
 * read here, on the server, and the response carries the sky alone. See
 * `src/services/weather/weatherProxy.ts`.
 */

import { respondWithWeather } from '../src/services/weather/weatherProxy.js';

export default {
  fetch: (request: Request): Promise<Response> =>
    respondWithWeather(request, {
      latitude: process.env.LIBRARY_LATITUDE,
      longitude: process.env.LIBRARY_LONGITUDE,
    }),
};
