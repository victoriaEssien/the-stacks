/**
 * Where the weather endpoint lives.
 *
 * A file of nothing but a string, for the reason `books/endpoints.ts` gives:
 * the client needs the path, and importing it from the handler's module would
 * put a server handler in the browser's module graph.
 */

export const WEATHER_ENDPOINT = '/api/weather';
