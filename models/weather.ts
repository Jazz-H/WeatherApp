// Domain types for the Open-Meteo data layer (Phase 1).
// These replace the previous OpenWeatherMap response shape.

export type Units = "imperial" | "metric";

export interface GeoLocation {
  name: string;
  country: string;
  countryCode?: string; // ISO 3166-1 alpha-2, used for unit detection
  admin1?: string; // state / region, when available
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface CurrentConditions {
  time: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  weatherCode: number;
  windSpeed: number;
  precipitation: number;
  isDay: boolean;
}

export interface HourlyPoint {
  time: string;
  temperature: number;
  precipitationProbability: number;
  weatherCode: number;
  windSpeed: number;
}

export interface DailyPoint {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  precipitationProbabilityMax: number;
  sunrise: string;
  sunset: string;
}

export interface Forecast {
  location: GeoLocation;
  units: Units;
  // The location's offset from UTC, from Open-Meteo's `utc_offset_seconds`.
  // Fixed for the whole response, even across a daylight-saving changeover:
  // every time below is UTC plus this offset, with no offset written. This is
  // what turns one into a real instant (models/localTime.ts).
  utcOffsetSeconds: number;
  // The location's IANA time zone ("America/New_York"), from Open-Meteo's
  // `timezone`. Gives each time its own offset, so times after a changeover
  // read on the location's real clock. Missing: the fixed offset is used.
  timeZone?: string;
  current: CurrentConditions;
  hourly: HourlyPoint[];
  daily: DailyPoint[];
}

// Unit labels for display.
export interface UnitLabels {
  temperature: string; // "°F" | "°C"
  windSpeed: string; // "mph" | "km/h"
  precipitation: string; // "in" | "mm"
}

export function unitLabels(units: Units): UnitLabels {
  return units === "imperial"
    ? { temperature: "°F", windSpeed: "mph", precipitation: "in" }
    : { temperature: "°C", windSpeed: "km/h", precipitation: "mm" };
}
