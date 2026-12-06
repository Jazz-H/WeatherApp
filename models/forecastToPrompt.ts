import type { Forecast, Units } from "./weather";
import { unitLabels } from "./weather";
import { getWeatherInfo } from "./weatherCodes";
import {
  localHourKey,
  upcomingHours,
  wallTime,
  type ForecastClock,
} from "./localTime";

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
        sunrise: wallTime(forecast.daily[0].sunrise, forecast),
        sunset: wallTime(forecast.daily[0].sunset, forecast),
      }
    : null;

  return {
    location: place,
    units: { temperature: labels.temperature, windSpeed: labels.windSpeed },
    current: {
      time: wallTime(forecast.current.time, forecast),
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
      // On the location's real clock: after a changeover Open-Meteo's own
      // labels are an hour off (models/localTime.ts).
      time: wallTime(h.time, forecast),
      temperature: h.temperature,
      precipitationProbability: h.precipitationProbability,
      conditions: getWeatherInfo(h.weatherCode).label,
      windSpeed: h.windSpeed,
    })),
    today,
  };
}

// Cache key per the brief: location, units and the location's current hour,
// so we don't re-call the model on every refresh within the same hour.
// Coordinates are rounded to ~1km to improve the hit rate for nearby lookups.
//
// The hour is the location's own (`localHourKey`: the UTC instant it began),
// so a new local hour always gets a fresh plan, also where the offset isn't
// whole hours (Kolkata's hours start at :30 UTC, Kathmandu's at :15) and on a
// daylight-saving changeover night. The route learns the location's clock
// from its forecast (pages/api/summarize.ts).
export function recommendationCacheKey(
  latitude: number,
  longitude: number,
  units: Units,
  now: Date,
  clock: ForecastClock,
): string {
  const lat = latitude.toFixed(2);
  const lon = longitude.toFixed(2);
  const stamp = localHourKey(now, clock); // YYYY-MM-DDTHH:mmZ
  // The payload is no longer part of this key, and does not need to be: the
  // route derives it server-side from exactly these inputs, so location, units
  // and the hour determine it. Units matter because the same forecast in °F
  // and °C produces a different recommendation.
  return `${lat},${lon},${units},${stamp}`;
}
