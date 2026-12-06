import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HourlyStrip from "./HourlyStrip";
import type { Forecast } from "../models/weather";
import { formatHour } from "../utils/format";

// New York in June is on EDT, UTC-4. Hourly times are the location's
// wall-clock times with no offset.
function newYorkForecast(): Forecast {
  const hourly = Array.from({ length: 24 }, (_, i) => ({
    time: `2026-06-22T${String(i).padStart(2, "0")}:00`,
    temperature: 60 + i,
    precipitationProbability: i,
    weatherCode: 0,
    windSpeed: 5,
  }));
  return {
    location: {
      name: "New York",
      country: "US",
      latitude: 40.71,
      longitude: -74.01,
    },
    units: "imperial",
    utcOffsetSeconds: -4 * 3600,
    current: {
      time: "2026-06-22T12:30",
      temperature: 72,
      apparentTemperature: 72,
      humidity: 50,
      weatherCode: 0,
      windSpeed: 5,
      precipitation: 0,
      isDay: true,
    },
    hourly,
    daily: [],
  };
}

describe("HourlyStrip", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 12:30 in New York.
    vi.setSystemTime(new Date("2026-06-22T16:30:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts at the location's current hour whatever the runtime's time zone", () => {
    render(<HourlyStrip forecast={newYorkForecast()} />);
    const cards = within(
      screen.getByRole("region", { name: "Hourly forecast" }),
    ).getAllByRole("listitem");
    expect(cards).toHaveLength(12);
    // The noon card (72°) is "Now"; the next one is 1 PM at the location.
    expect(cards[0]).toHaveTextContent("Now");
    expect(cards[0]).toHaveTextContent("72°F");
    expect(cards[1]).toHaveTextContent(formatHour("2026-06-22T13:00"));
    expect(cards[1]).toHaveTextContent("73°F");
  });

  it("shows New York's real clock after the Nov 1 2026 fall back", () => {
    // Fetched on EDT: Open-Meteo keeps that offset for the whole response, so
    // its "02:00" is 06:00Z, which New York calls 1 AM again (EST).
    vi.setSystemTime(new Date("2026-11-01T05:10:00Z")); // 1:10 AM EDT
    const forecast = newYorkForecast();
    forecast.timeZone = "America/New_York";
    forecast.hourly = forecast.hourly.map((h, i) => ({
      ...h,
      time: `2026-11-01T${String(i).padStart(2, "0")}:00`,
    }));
    render(<HourlyStrip forecast={forecast} />);
    const cards = within(
      screen.getByRole("region", { name: "Hourly forecast" }),
    ).getAllByRole("listitem");
    expect(cards[0]).toHaveTextContent("Now");
    expect(cards[0]).toHaveTextContent("61°F"); // the 01:00 EDT entry
    expect(cards[1]).toHaveTextContent(formatHour("2026-11-01T01:00"));
    expect(cards[2]).toHaveTextContent(formatHour("2026-11-01T02:00"));
    expect(cards[3]).toHaveTextContent(formatHour("2026-11-01T03:00"));
  });

  it("shows hours in the location's own wall-clock time", () => {
    // "13:00" at the location reads as 1 PM, whatever zone the browser is in.
    expect(formatHour("2026-06-22T13:00")).toBe(
      new Date(2026, 5, 22, 13).toLocaleTimeString([], { hour: "numeric" }),
    );
  });
});
