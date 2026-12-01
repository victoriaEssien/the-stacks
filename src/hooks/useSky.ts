import { useEffect, useMemo, useState } from 'react';
import type { SkyState, Weather } from '@/models';
import { env } from '@/config/env';
import { fetchLibraryWeather } from '@/services/weather';
import { libraryHour, parseSkyOverrides, skyState } from '@/utils/daylight';

/** The weather changes slowly, and the endpoint's CDN copy lasts this long anyway. */
const WEATHER_REFRESH_MS = 15 * 60 * 1000;

/** The sky moves a minute at a time. Nobody watches a window closer than that. */
const CLOCK_TICK_MS = 60 * 1000;

/** Once per page load, not once per refresh. */
let explained = false;

const explainOnce = (message: string) => {
  if (explained || !env.isDev) return;
  explained = true;
  console.info(`[the-stacks] ${message}`);
};

/**
 * The sky outside the library's windows, right now.
 *
 * The owner's hour and weather when the server has a location for them; this
 * browser's clock under a clear sky when it has not, or cannot be reached. The
 * reader is never shown an error for it - a window that keeps the wrong time is
 * still a window.
 *
 * `?weather=rain&hour=21.5` overrides either, and an `hour` freezes the clock.
 */
export const useSky = (): SkyState => {
  const overrides = useMemo(
    () => (typeof window === 'undefined' ? {} : parseSkyOverrides(window.location.search)),
    [],
  );
  const [weather, setWeather] = useState<Weather | undefined>();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let controller: AbortController | undefined;

    const refresh = async () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;

      const result = await fetchLibraryWeather({ signal: current.signal });
      if (current.signal.aborted) return;

      if (!result.ok) {
        // Keep whatever was last known: one failed refresh should not swing the
        // window from the owner's evening to this browser's afternoon.
        explainOnce(
          `Could not fetch the library's weather (${result.error.message}), so the windows ` +
            "follow this browser's clock with clear skies.",
        );
        return;
      }
      if (!result.value) {
        explainOnce(
          'No library location is configured (LIBRARY_LATITUDE / LIBRARY_LONGITUDE), so the ' +
            "windows follow this browser's clock with clear skies.",
        );
      }
      setWeather(result.value);
    };

    void refresh();
    const timer = setInterval(() => void refresh(), WEATHER_REFRESH_MS);
    return () => {
      clearInterval(timer);
      controller?.abort();
    };
  }, []);

  useEffect(() => {
    if (overrides.hour !== undefined) return;
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, [overrides.hour]);

  return useMemo(
    () => skyState(libraryHour(now, weather), weather, overrides),
    [now, weather, overrides],
  );
};
