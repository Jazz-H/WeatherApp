/**
 * buildPayloadFor is the part of /api/summarize that replaced the
 * client-supplied `payload`. Its two upstream calls cannot run in CI, so they
 * are mocked and the branching is asserted directly.
 *
 * Lives in __tests__/api/ rather than beside the route: Next treats every .ts
 * under pages/ as a route, so pages/api/summarize.test.ts was built and
 * deployed as a live /api/summarize.test endpoint.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Forecast, GeoLocation } from "../../models/weather";

vi.mock("../../services/openMeteo", () => ({ fetchForecast: vi.fn() }));
vi.mock("../../services/reverseGeocode", () => ({ reverseGeocode: vi.fn() }));

import { fetchForecast } from "../../services/openMeteo";
import { reverseGeocode } from "../../services/reverseGeocode";
import { buildPayloadFor } from "../../pages/api/summarize";

const CHARLOTTE: GeoLocation = {
  name: "Charlotte",
  admin1: "North Carolina",
  country: "US",
  latitude: 35.227,
  longitude: -80.843,
};

function forecastFor(location: GeoLocation): Forecast {
  return {
    location,
    units: "imperial",
    utcOffsetSeconds: -4 * 3600,
    current: {
      time: "2026-06-22T12:00",
      temperature: 88,
      apparentTemperature: 93,
      humidity: 60,
      weatherCode: 0,
      windSpeed: 7,
      precipitation: 0,
      isDay: true,
    },
    hourly: [
      {
        time: "2026-06-22T13:00",
        temperature: 90,
        precipitationProbability: 10,
        weatherCode: 0,
        windSpeed: 8,
      },
    ],
    daily: [
      {
        date: "2026-06-22",
        tempMax: 92,
        tempMin: 71,
        precipitationProbabilityMax: 20,
        weatherCode: 0,
        sunrise: "2026-06-22T06:12",
        sunset: "2026-06-22T20:35",
      },
    ],
  };
}

describe("buildPayloadFor", () => {
  beforeEach(() => {
    vi.mocked(reverseGeocode).mockReset();
    vi.mocked(fetchForecast).mockReset();
  });

  it("fetches the forecast for the coordinates and units it was given", async () => {
    vi.mocked(reverseGeocode).mockResolvedValue(CHARLOTTE);
    vi.mocked(fetchForecast).mockResolvedValue(forecastFor(CHARLOTTE));

    await buildPayloadFor(35.227, -80.843, "metric");

    expect(reverseGeocode).toHaveBeenCalledWith(35.227, -80.843);
    expect(fetchForecast).toHaveBeenCalledWith(CHARLOTTE, "metric");
  });

  it("puts the reverse-geocoded place into the payload", async () => {
    vi.mocked(reverseGeocode).mockResolvedValue(CHARLOTTE);
    vi.mocked(fetchForecast).mockResolvedValue(forecastFor(CHARLOTTE));

    const { payload } = await buildPayloadFor(35.227, -80.843, "imperial");

    expect(payload.location).toBe("Charlotte, North Carolina, US");
  });

  it("still returns a payload when the reverse geocode fails", async () => {
    // Losing the place name should cost the prompt some context, not the
    // whole recommendation.
    vi.mocked(reverseGeocode).mockRejectedValue(new Error("geocoder down"));
    const anonymous: GeoLocation = {
      name: "",
      country: "",
      latitude: 35.227,
      longitude: -80.843,
    };
    vi.mocked(fetchForecast).mockResolvedValue(forecastFor(anonymous));

    const { payload } = await buildPayloadFor(35.227, -80.843, "imperial");

    expect(payload.location).toBe("");
    expect(payload.current.temperature).toBe(88);
    // and it still fetched the forecast, using the coordinates it was given
    expect(vi.mocked(fetchForecast).mock.calls[0][0]).toMatchObject({
      latitude: 35.227,
      longitude: -80.843,
    });
  });

  describe("on a fixed clock", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("starts the prompt's window at Charlotte's current hour whatever the server's time zone", async () => {
      // 12:00 in Charlotte (EDT) is 16:00Z, the time Netlify's UTC servers see.
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-06-22T16:00:00Z"));
      const forecast = forecastFor(CHARLOTTE);
      forecast.hourly = ["11", "12", "13", "14", "15", "16", "17"].map(
        (hh, i) => ({
          ...forecast.hourly[0],
          time: `2026-06-22T${hh}:00`,
          temperature: 85 + i,
        }),
      );
      vi.mocked(reverseGeocode).mockResolvedValue(CHARLOTTE);
      vi.mocked(fetchForecast).mockResolvedValue(forecast);

      const { payload } = await buildPayloadFor(35.227, -80.843, "imperial");

      expect(payload.next12Hours.map((h) => h.time)).toEqual([
        "2026-06-22T12:00",
        "2026-06-22T13:00",
        "2026-06-22T14:00",
        "2026-06-22T15:00",
        "2026-06-22T16:00",
        "2026-06-22T17:00",
      ]);
    });
  });

  it("returns the forecast's clock, which the cache key needs", async () => {
    vi.mocked(reverseGeocode).mockResolvedValue(CHARLOTTE);
    vi.mocked(fetchForecast).mockResolvedValue({
      ...forecastFor(CHARLOTTE),
      timeZone: "America/New_York",
    });

    const { clock } = await buildPayloadFor(35.227, -80.843, "imperial");

    expect(clock).toEqual({
      utcOffsetSeconds: -4 * 3600,
      timeZone: "America/New_York",
    });
  });

  it("propagates a forecast failure rather than inventing a payload", async () => {
    vi.mocked(reverseGeocode).mockResolvedValue(CHARLOTTE);
    vi.mocked(fetchForecast).mockRejectedValue(new Error("open-meteo down"));

    await expect(buildPayloadFor(35.227, -80.843, "imperial")).rejects.toThrow(
      "open-meteo down",
    );
  });
});
