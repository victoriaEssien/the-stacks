// The browser's half only. `weatherProxy` and `openMeteo` are the server's, and
// leaving them out keeps them out of the client's module graph entirely.
export * from './endpoints';
export { fetchLibraryWeather, parseWeather } from './WeatherService';
