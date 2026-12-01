import {
  isWeatherCondition,
  type DayPhase,
  type SkyLook,
  type SkyState,
  type Weather,
  type WeatherCondition,
} from '@/models';

/**
 * The sky outside the library's windows, as pure functions of the hour and the
 * weather.
 *
 * Pure for the same reason the room's geometry is: what the windows show at
 * dusk in the rain can be tested rather than waited for. `useSky` feeds it the
 * clock and the owner's weather; nothing here knows where either came from.
 */

/** Used when there is no weather to say otherwise: an equinox day. */
export const DEFAULT_SUNRISE = 6.5;
export const DEFAULT_SUNSET = 18.5;

/** Dawn and dusk each run this long either side of sunrise and sunset, in hours. */
export const TWILIGHT_HOURS = 0.75;

/** The sun at noon, in radians. One fixed arc for every season: it is a window, not an almanac. */
export const MAX_SUN_ELEVATION = 1.05;

/**
 * How far below the horizon the sun is when dusk becomes night: twelve degrees,
 * the end of nautical twilight.
 *
 * Pinned rather than left to fall out of the arc, so that "it is night" and
 * "the sun is this far down" are the same statement on every date. The moon
 * and the stars key off it, and they would otherwise appear at a different
 * depth on a long winter night than on a short summer one.
 */
export const TWILIGHT_DIP = 0.21;

/** The sun at its lowest, in the middle of the night. */
const NIGHT_DEPTH = 0.6;

/**
 * The lowest a light coming in through the windows is allowed to be.
 * During twilight the sun is below the horizon, and a light from below the
 * floor would shine up into the ceiling.
 */
const MIN_LIGHT_ELEVATION = 0.05;

const HOURS = 24;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Into [0, 24), whatever side of midnight it started on. */
const wrapHour = (hour: number): number => ((hour % HOURS) + HOURS) % HOURS;

/**
 * The hour at the library right now, 0 to 24.
 *
 * With weather, the library's own offset from UTC: a visitor in another time
 * zone sees the owner's evening, not their own. Without it there is nobody's
 * hours to keep but the browser's.
 */
export const libraryHour = (nowMs: number, weather?: Pick<Weather, 'utcOffsetSeconds'>): number => {
  const offset = weather?.utcOffsetSeconds;
  if (offset !== undefined && Number.isFinite(offset)) {
    return wrapHour((nowMs / 1000 + offset) / 3600);
  }
  const local = new Date(nowMs);
  return (
    local.getHours() +
    local.getMinutes() / 60 +
    local.getSeconds() / 3600 +
    local.getMilliseconds() / 3_600_000
  );
};

/** What a condition does to the sky, before the time of day has its say. */
const CONDITION_SKY: Record<
  WeatherCondition,
  Pick<SkyState, 'cloudCover' | 'precipitation' | 'precipitationIntensity' | 'fog'>
> = {
  // A few wisps, which cost no sunlight: a sky with nothing in it reads as a
  // backdrop rather than as weather.
  clear: { cloudCover: 0.05, precipitation: 'none', precipitationIntensity: 0, fog: 0 },
  'partly-cloudy': { cloudCover: 0.4, precipitation: 'none', precipitationIntensity: 0, fog: 0 },
  overcast: { cloudCover: 0.95, precipitation: 'none', precipitationIntensity: 0, fog: 0.08 },
  fog: { cloudCover: 0.7, precipitation: 'none', precipitationIntensity: 0, fog: 0.85 },
  drizzle: { cloudCover: 0.85, precipitation: 'rain', precipitationIntensity: 0.3, fog: 0.15 },
  rain: { cloudCover: 0.95, precipitation: 'rain', precipitationIntensity: 0.65, fog: 0.2 },
  snow: { cloudCover: 0.9, precipitation: 'snow', precipitationIntensity: 0.6, fog: 0.3 },
  storm: { cloudCover: 1, precipitation: 'rain', precipitationIntensity: 1, fog: 0.3 },
};

/** An unadvertised way to preview the windows: `?weather=rain&hour=21.5`. */
export interface SkyOverrides {
  condition?: WeatherCondition;
  /** Freezes the clock at this hour. */
  hour?: number;
}

/** Reads overrides off a query string. Anything it cannot use is ignored, not guessed at. */
export const parseSkyOverrides = (search: string): SkyOverrides => {
  const params = new URLSearchParams(search);
  const overrides: SkyOverrides = {};

  const condition = params.get('weather');
  if (isWeatherCondition(condition)) overrides.condition = condition;

  // `Number('')` is 0, which would freeze the room at midnight on `?hour=`.
  const rawHour = params.get('hour')?.trim();
  if (rawHour) {
    const hour = Number(rawHour);
    if (Number.isFinite(hour) && hour >= 0 && hour <= HOURS) overrides.hour = hour;
  }

  return overrides;
};

/**
 * Sunrise and sunset, or the defaults when they make no sense. A polar day or
 * night arrives as a sunset at or before sunrise, and a window that never gets
 * dark is a worse room than one keeping equinox hours.
 */
const daylightHours = (weather?: Weather): { sunrise: number; sunset: number } => {
  const sunrise = weather?.sunrise;
  const sunset = weather?.sunset;
  if (
    sunrise === undefined ||
    sunset === undefined ||
    !Number.isFinite(sunrise) ||
    !Number.isFinite(sunset) ||
    sunrise < 0 ||
    sunset > HOURS ||
    sunset <= sunrise
  ) {
    return { sunrise: DEFAULT_SUNRISE, sunset: DEFAULT_SUNSET };
  }
  return { sunrise, sunset };
};

/** 0 to 1 across one twilight, centred on the horizon. */
const twilightRamp = (hoursPastHorizon: number): number =>
  smoothstep(-TWILIGHT_HOURS, TWILIGHT_HOURS, hoursPastHorizon);

/**
 * Everything the room needs to know about the sky at this hour.
 *
 * Every value is continuous through the day, so a window recomputed once a
 * minute never visibly jumps: `daylight` is the same smoothstep through each
 * twilight, and the sun's elevation crosses the horizon at the same rate it
 * left it.
 */
export const skyState = (
  hour: number,
  weather?: Weather,
  overrides: SkyOverrides = {},
): SkyState => {
  const now = wrapHour(overrides.hour ?? hour);
  const condition = overrides.condition ?? weather?.condition ?? 'clear';
  const { sunrise, sunset } = daylightHours(weather);
  const dayLength = sunset - sunrise;

  let phase: DayPhase;
  let daylight: number;
  let sunElevation: number;
  let sunProgress: number;

  if (now >= sunrise && now <= sunset) {
    const sinceRise = now - sunrise;
    const untilSet = sunset - now;
    sunProgress = sinceRise / dayLength;
    sunElevation = Math.sin(Math.PI * sunProgress) * MAX_SUN_ELEVATION;
    daylight = Math.min(twilightRamp(sinceRise), twilightRamp(untilSet));
    if (sinceRise <= TWILIGHT_HOURS && sinceRise <= untilSet) phase = 'dawn';
    else if (untilSet <= TWILIGHT_HOURS) phase = 'dusk';
    else phase = 'day';
  } else {
    // Measured round the clock, so a dusk that runs past midnight is still dusk.
    const sinceSet = wrapHour(now - sunset);
    const untilRise = wrapHour(sunrise - now);
    const nearest = Math.min(sinceSet, untilRise);
    const halfNight = (HOURS - dayLength) / 2;

    // Straight down through twilight, to exactly TWILIGHT_DIP as night begins,
    // then easing to its lowest in the middle of the night.
    sunElevation =
      nearest <= TWILIGHT_HOURS
        ? (-TWILIGHT_DIP * nearest) / TWILIGHT_HOURS
        : -TWILIGHT_DIP -
          (NIGHT_DEPTH - TWILIGHT_DIP) *
            Math.sin(
              (Math.PI / 2) * clamp01((nearest - TWILIGHT_HOURS) / (halfNight - TWILIGHT_HOURS)),
            );

    const evening = sinceSet <= untilRise;
    sunProgress = evening ? 1 : 0;
    daylight = Math.max(1 - twilightRamp(sinceSet), twilightRamp(-untilRise));
    if (nearest > TWILIGHT_HOURS) phase = 'night';
    else phase = evening ? 'dusk' : 'dawn';
  }

  return {
    hour: now,
    phase,
    daylight,
    sunElevation,
    sunProgress,
    condition,
    ...CONDITION_SKY[condition],
  };
};

/**
 * Which way the light through the windows comes from: the sun by day and
 * through twilight, the moon at night. A unit vector from the room.
 *
 * North is -Z: the sun rises at +X, stands to the south (+Z) at noon and sets
 * at -X. `bearing` turns that compass about the vertical, in radians, so the
 * room can face whichever way suits it.
 *
 * The moon mirrors the sun's depth below the horizon, so it rises as dusk ends
 * and is highest when the sun is lowest. The swap from sun to moon happens with
 * the sun twelve degrees down, which is where `SkyDome` starts fading the moon
 * in from nothing, so nothing visibly pops.
 */
export const skyLightDirection = (state: SkyState, bearing = 0): [number, number, number] => {
  let azimuth: number;
  let elevation: number;

  if (state.phase === 'night') {
    // East at noon, south at midnight, west at noon the next day: wherever the
    // night falls on the clock, the moon crosses from east to west through it.
    azimuth = Math.PI * (wrapHour(state.hour + 12) / HOURS);
    elevation = Math.max(-state.sunElevation, MIN_LIGHT_ELEVATION);
  } else {
    azimuth = Math.PI * state.sunProgress;
    elevation = Math.max(state.sunElevation, MIN_LIGHT_ELEVATION);
  }

  const horizontal = Math.cos(elevation);
  const x = Math.cos(azimuth) * horizontal;
  const z = Math.sin(azimuth) * horizontal;
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);
  return [x * cos + z * sin, Math.sin(elevation), -x * sin + z * cos];
};

// ---------------------------------------------------------------------------
// How it looks
// ---------------------------------------------------------------------------

/** sRGB, 0 to 1. Blended as sRGB, which is what the colours were chosen in. */
type Rgb = readonly [number, number, number];

const rgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];

const toHex = (color: Rgb): string =>
  `#${color
    .map((channel) =>
      Math.round(clamp01(channel) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

const scale = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k];

const luma = (color: Rgb): number => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];

const desaturate = (color: Rgb, amount: number): Rgb => {
  const grey = luma(color);
  return mix(color, [grey, grey, grey], amount);
};

const SKY = {
  nightTop: rgb('#04060d'),
  nightHorizon: rgb('#0f1a2e'),
  dayTop: rgb('#3b78c9'),
  dayHorizon: rgb('#b4d3ec'),
  twilightTop: rgb('#2c3766'),
  twilightHorizon: rgb('#f0915a'),
} as const;

/** The underside of a cloud deck: grey by day, warmed at twilight, near black at night. */
const DECK = {
  nightTop: rgb('#0c0e13'),
  nightHorizon: rgb('#1a1c22'),
  dayTop: rgb('#8f969e'),
  dayHorizon: rgb('#bfc3c7'),
  twilight: rgb('#8a6f6a'),
  snow: rgb('#d8dbe0'),
} as const;

const HAZE = { night: rgb('#1b1f27'), day: rgb('#c9cccf') } as const;

const SUN = {
  day: rgb('#fff2dd'),
  low: rgb('#ffb070'),
  twilight: rgb('#ff8f5a'),
  moon: rgb('#a8bce6'),
} as const;

/**
 * The room's own warmth. The windows tint it, they never take it over: this is
 * a wood library lit by lamps, and a blue noon or a grey storm should read as
 * weather outside, not as the room changing colour.
 */
const ROOM = {
  hemisphereDay: rgb('#ffdcb4'),
  hemisphereNight: rgb('#c9ab8c'),
  groundDay: rgb('#3a2c20'),
  groundNight: rgb('#2a2018'),
  ambientDay: rgb('#ffd9b0'),
  ambientNight: rgb('#e8b98a'),
} as const;

const MOONLIGHT = 0.35;
const SUNRISE_LIGHT = 1.4;
const NOON_LIGHT = 3;

/**
 * The colours and light levels for a sky state.
 *
 * Everything is a blend driven by `daylight`, the sun's height and the weather
 * amounts, never a lookup by phase, so it moves continuously wherever the clock
 * is.
 */
export const skyLook = (state: SkyState): SkyLook => {
  const day = clamp01(state.daylight);
  // Peaks as the sun crosses the horizon and is gone by full day or full night.
  const glow = 4 * day * (1 - day);
  // Clear's wisps are scenery; only cloud beyond them dims anything.
  const cloud = clamp01((state.cloudCover - 0.05) / 0.95);
  const fog = clamp01(state.fog);
  const rain = state.precipitation === 'rain' ? clamp01(state.precipitationIntensity) : 0;
  const snow = state.precipitation === 'snow' ? clamp01(state.precipitationIntensity) : 0;
  const storm = state.condition === 'storm' ? 1 : 0;
  const sunHeight = clamp01(state.sunElevation / MAX_SUN_ELEVATION);

  // The clear sky at this hour.
  let top = mix(mix(SKY.nightTop, SKY.dayTop, day), SKY.twilightTop, glow * 0.55);
  let horizon = mix(mix(SKY.nightHorizon, SKY.dayHorizon, day), SKY.twilightHorizon, glow * 0.85);

  // Drawn over by the cloud deck. Rain darkens the deck; snow lightens it, which
  // is why a snowy afternoon is bright though the sun is nowhere.
  const darken = 1 - 0.25 * rain - 0.35 * storm;
  let deckTop = mix(mix(DECK.nightTop, DECK.dayTop, day), DECK.twilight, glow * 0.4);
  let deckHorizon = mix(mix(DECK.nightHorizon, DECK.dayHorizon, day), DECK.twilight, glow * 0.4);
  deckTop = scale(mix(deckTop, DECK.snow, snow * day * 0.6), darken);
  deckHorizon = scale(mix(deckHorizon, DECK.snow, snow * day * 0.7), darken);
  top = mix(top, deckTop, state.cloudCover * 0.9);
  horizon = mix(horizon, deckHorizon, state.cloudCover * 0.85);

  // Fog washes the lot towards one flat haze, the horizon first.
  const haze = mix(HAZE.night, HAZE.day, day);
  top = mix(top, haze, fog * 0.75);
  horizon = mix(horizon, haze, fog);

  // Direct light: moonlight at night, the low warm sun through twilight, three
  // times sunrise at noon. Cloud cuts it and greys it.
  const clearLight =
    day < 0.5
      ? MOONLIGHT + (SUNRISE_LIGHT - MOONLIGHT) * smoothstep(0, 1, day / 0.5)
      : SUNRISE_LIGHT + (NOON_LIGHT - SUNRISE_LIGHT) * sunHeight;
  const direct =
    (1 - 0.78 * cloud) * (1 - 0.45 * rain) * (1 - 0.5 * storm) * (1 - 0.5 * fog) + 0.15 * snow;

  let sunColor = mix(SUN.moon, mix(SUN.low, SUN.day, smoothstep(0, 0.5, sunHeight)), day);
  sunColor = mix(sunColor, SUN.twilight, glow * 0.8);
  sunColor = mix(desaturate(sunColor, cloud * 0.75), DECK.snow, snow * 0.3);

  // How much light is coming in from outside, for the lamps to make up.
  const outside = day * clamp01(1 - 0.6 * cloud - 0.3 * storm);

  return {
    skyTop: toHex(top),
    skyHorizon: toHex(horizon),
    sunColor: toHex(sunColor),
    sunIntensity: clearLight * direct,
    hemisphereSky: toHex(
      mix(mix(ROOM.hemisphereNight, ROOM.hemisphereDay, day), horizon, 0.06 + 0.14 * day),
    ),
    hemisphereGround: toHex(mix(ROOM.groundNight, ROOM.groundDay, day)),
    hemisphereIntensity: (0.4 + 0.6 * day) * (1 - 0.2 * cloud),
    ambientColor: toHex(mix(ROOM.ambientNight, ROOM.ambientDay, day)),
    ambientIntensity: 0.35 + 0.15 * day,
    lampIntensity: 1 - 0.35 * outside,
    // Stars come out once the sun is properly down, and cloud and fog put them
    // away again. The dome hides them behind individual clouds as well.
    starVisibility:
      smoothstep(0.1, 0.3, -state.sunElevation) * (1 - cloud) * (1 - cloud) * (1 - fog),
    hazeColor: toHex(mix(horizon, haze, 0.35 + 0.65 * fog)),
  };
};
