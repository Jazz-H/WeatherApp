import type { Forecast, Units } from "./weather";
import { unitLabels } from "./weather";
import { getWeatherInfo } from "./weatherCodes";
import { upcomingHours } from "./localTime";

// The trimmed payload we actually send to the model. Per the brief, we send
// only the next ~12 hours of hourly data plus today's daily summary so we
// don't pay tokens for a full 7-day hourly blob.
export interface PromptPayload {
  location: string;
  units: { temperature: string; windSpeed: string };
  current: {
    time: string;
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    conditions: string;
    windSpeed: number;
    precipitation: number;
    isDay: boolean;
  };
  next12Hours: {
    time: string;
    temperature: number;
    precipitationProbability: number;
    conditions: string;
    windSpeed: number;
  }[];
  today: {
    conditions: string;
    tempMax: number;
    tempMin: number;
    precipitationProbabilityMax: number;
    sunrise: string;
    sunset: string;
  } | null;
}

export function buildPromptPayload(
  forecast: Forecast,
  now: Date = new Date(),
): PromptPayload {
  const labels = unitLabels(forecast.units);
  const place = [
    forecast.location.name,
    forecast.location.admin1,
    forecast.location.country,
  ]
    .filter(Boolean)
    .join(", ");

  const today = forecast.daily[0]
    ? {
        conditions: getWeatherInfo(forecast.daily[0].weatherCode).label,
        tempMax: forecast.daily[0].tempMax,
        tempMin: forecast.daily[0].tempMin,
        precipitationProbabilityMax:
          forecast.daily[0].precipitationProbabilityMax,
        sunrise: forecast.daily[0].sunrise,
        sunset: forecast.daily[0].sunset,
      }
    : null;

  return {
    location: place,
    units: { temperature: labels.temperature, windSpeed: labels.windSpeed },
    current: {
      time: forecast.current.time,
      temperature: forecast.current.temperature,
      apparentTemperature: forecast.current.apparentTemperature,
      humidity: forecast.current.humidity,
      conditions: getWeatherInfo(forecast.current.weatherCode).label,
      windSpeed: forecast.current.windSpeed,
      precipitation: forecast.current.precipitation,
      isDay: forecast.current.isDay,
    },
    next12Hours: upcomingHours(
      forecast.hourly,
      12,
      now,
      forecast.utcOffsetSeconds,
    ).map((h) => ({
      time: h.time,
      temperature: h.temperature,
      precipitationProbability: h.precipitationProbability,
      conditions: getWeatherInfo(h.weatherCode).label,
      windSpeed: h.windSpeed,
    })),
    today,
  };
}

// Cache key per the brief: location, units and the hour, so we don't re-call
// the model on every refresh within the same hour. Coordinates are rounded to
// ~1km to improve the hit rate for nearby lookups.
//
// The hour is the UTC hour: the key is made before the forecast (and so the
// location's offset) is fetched. For a whole-hour offset the location's hours
// start at the same instants, so one key covers exactly one start for the
// prompt's next-12-hours window. Where the offset isn't whole hours (India,
// +5:30) the window can move on one hour inside a key, so a cached
// recommendation can be up to one local hour behind there.
export function recommendationCacheKey(
  latitude: number,
  longitude: number,
  units: Units,
  now: Date = new Date(),
): string {
  const lat = latitude.toFixed(2);
  const lon = longitude.toFixed(2);
  const stamp = now.toISOString().slice(0, 13); // YYYY-MM-DDTHH
  // The payload is no longer part of this key, and does not need to be: the
  // route derives it server-side from exactly these inputs, so location, units
  // and the hour determine it. Units matter because the same forecast in °F
  // and °C produces a different recommendation.
  return `${lat},${lon},${units},${stamp}`;
}
