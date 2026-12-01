/**
 * What is outside the library's windows.
 *
 * The window follows the OWNER's day, not the visitor's: it is their library,
 * so a visitor in another time zone sees the owner's evening, and sees rain
 * when it is raining where the owner is. The location itself never reaches the
 * browser - only the condition and the hours.
 */

export const WEATHER_CONDITIONS = [
  'clear',
  'partly-cloudy',
  'overcast',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'storm',
] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

export const isWeatherCondition = (value: unknown): value is WeatherCondition =>
  typeof value === 'string' && (WEATHER_CONDITIONS as readonly string[]).includes(value);

/** The weather at the library, normalised from whichever provider supplied it. */
export interface Weather {
  condition: WeatherCondition;
  /** Local sunrise at the library, in hours since local midnight (6.5 = 06:30). */
  sunrise: number;
  /** Local sunset at the library, in hours since local midnight. */
  sunset: number;
  /**
   * The library's offset from UTC. The window keeps the library's hours
   * wherever the visitor happens to be.
   */
  utcOffsetSeconds: number;
  temperatureC?: number;
}

export type DayPhase = 'night' | 'dawn' | 'day' | 'dusk';

/** Everything the room needs to know about the sky. Plain data, derived purely. */
export interface SkyState {
  /** Local hour at the library, 0 to 24. */
  hour: number;
  phase: DayPhase;
  /** 0 at night, 1 in full day, eased through dawn and dusk. */
  daylight: number;
  /** Sun height above the horizon, in radians. Negative once it has set. */
  sunElevation: number;
  /** 0 at sunrise, 1 at sunset: how far the sun is along its arc. Clamped. */
  sunProgress: number;
  condition: WeatherCondition;
  /** 0 clear to 1 fully overcast. */
  cloudCover: number;
  precipitation: 'none' | 'rain' | 'snow';
  /** 0 to 1. Zero whenever `precipitation` is `none`. */
  precipitationIntensity: number;
  /** 0 to 1. Haze for fog, a little for heavy rain and snow. */
  fog: number;
}

/** How the sky state looks: the colours and light levels the scene is lit with. */
export interface SkyLook {
  skyTop: string;
  skyHorizon: string;
  /** Sunlight (or moonlight) coming in through the windows. */
  sunColor: string;
  sunIntensity: number;
  hemisphereSky: string;
  hemisphereGround: string;
  hemisphereIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  /** Multiplier for the room's own lamps: they matter more after dark. */
  lampIntensity: number;
  /** 0 to 1. */
  starVisibility: number;
  /** Background and fog colour for whatever is seen past the glass. */
  hazeColor: string;
}
