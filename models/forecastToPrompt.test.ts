import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPromptPayload, recommendationCacheKey } from "./forecastToPrompt";
import type { Forecast } from "./weather";

// Charlotte in June is on EDT, UTC-4. Open-Meteo's hourly times are the
// location's own wall-clock times with no offset, so "12:00" here is 16:00Z.
const EDT = -4 * 3600;

function makeForecast(): Forecast {
  const hourly = Array.from({ length: 36 }, (_, i) => ({
    time: `2026-06-${22 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`,
    temperature: 70 + i,
    precipitationProbability: i,
    weatherCode: 0,
    windSpeed: 5,
  }));
  return {
    location: {
      name: "Charlotte",
      admin1: "North Carolina",
      country: "US",
      latitude: 35.227,
      longitude: -80.843,
    },
    units: "imperial",
    utcOffsetSeconds: EDT,
    current: {
      time: "2026-06-22T12:00",
      temperature: 78,
      apparentTemperature: 80,
      humidity: 50,
      weatherCode: 2,
      windSpeed: 6,
      precipitation: 0,
      isDay: true,
    },
    hourly,
    daily: [
      {
        date: "2026-06-22",
        weatherCode: 61,
        tempMax: 85,
        tempMin: 64,
        precipitationProbabilityMax: 40,
        sunrise: "2026-06-22T06:12",
        sunset: "2026-06-22T20:35",
      },
    ],
  };
}

describe("buildPromptPayload", () => {
  // Noon in Charlotte.
  const now = new Date("2026-06-22T16:00:00Z");

  afterEach(() => {
    vi.useRealTimers();
  });

  it("trims hourly data to the next 12 hours", () => {
    const payload = buildPromptPayload(makeForecast(), now);
    expect(payload.next12Hours).toHaveLength(12);
    // Starts at the location's current hour, not at the top of the list.
    expect(payload.next12Hours[0].time).toBe("2026-06-22T12:00");
    expect(payload.next12Hours[11].time).toBe("2026-06-22T23:00");
  });

  // The server runs in UTC on Netlify and the tests run under several TZ
  // values: the window must follow the location's clock, not the runtime's.
  it("starts the window at the location's current hour whatever the runtime's time zone", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-22T16:00:00Z"));
    const payload = buildPromptPayload(makeForecast());
    expect(payload.next12Hours[0].time).toBe("2026-06-22T12:00");
  });

  it("skips hours that have already passed at the location", () => {
    // 12:30 in Charlotte: noon has started, so the next whole hour is first.
    const payload = buildPromptPayload(
      makeForecast(),
      new Date("2026-06-22T16:30:00Z"),
    );
    expect(payload.next12Hours[0].time).toBe("2026-06-22T13:00");
  });

  it("uses the forecast's own offset for a location far from the runtime", () => {
    // Honolulu, UTC-10: 12:00 HST is 22:00Z.
    const honolulu = { ...makeForecast(), utcOffsetSeconds: -10 * 3600 };
    const payload = buildPromptPayload(
      honolulu,
      new Date("2026-06-22T22:00:00Z"),
    );
    expect(payload.next12Hours[0].time).toBe("2026-06-22T12:00");
  });

  // Open-Meteo's times are UTC plus one offset fixed for the whole response,
  // so after a changeover they read an hour off the location's real clock.
  function aroundChangeover(day: string, utcOffsetSeconds: number): Forecast {
    const base = makeForecast();
    return {
      ...base,
      utcOffsetSeconds,
      timeZone: "America/New_York",
      current: { ...base.current, time: `${day}T01:00` },
      hourly: base.hourly.slice(0, 8).map((h, i) => ({
        ...h,
        time: `${day}T${String(i).padStart(2, "0")}:00`,
      })),
      daily: [{ ...base.daily[0], date: day, sunrise: `${day}T07:30` }],
    };
  }

  it("labels the window with Charlotte's real clock across the Nov 1 2026 fall back", () => {
    // Fetched on EDT; 05:00Z is 01:00 EDT, 06:00Z is 01:00 EST.
    const payload = buildPromptPayload(
      aroundChangeover("2026-11-01", -4 * 3600),
      new Date("2026-11-01T05:00:00Z"),
    );
    expect(payload.next12Hours.map((h) => h.time).slice(0, 4)).toEqual([
      "2026-11-01T01:00",
      "2026-11-01T01:00",
      "2026-11-01T02:00",
      "2026-11-01T03:00",
    ]);
    // Sunrise at "07:30" on the response's EDT clock is 06:30 EST.
    expect(payload.today?.sunrise).toBe("2026-11-01T06:30");
  });

  it("labels the window with Charlotte's real clock across the Mar 14 2027 spring forward", () => {
    // Fetched on EST; 06:00Z is 01:00 EST, 07:00Z is 03:00 EDT.
    const payload = buildPromptPayload(
      aroundChangeover("2027-03-14", -5 * 3600),
      new Date("2027-03-14T06:00:00Z"),
    );
    expect(payload.current.time).toBe("2027-03-14T01:00");
    expect(payload.next12Hours.map((h) => h.time).slice(0, 3)).toEqual([
      "2027-03-14T01:00",
      "2027-03-14T03:00",
      "2027-03-14T04:00",
    ]);
  });

  it("maps weather codes to human-readable conditions", () => {
    const payload = buildPromptPayload(makeForecast(), now);
    expect(payload.current.conditions).toBe("Partly cloudy");
    expect(payload.today?.conditions).toBe("Light rain");
  });

  it("builds a readable location string and carries today's summary", () => {
    const payload = buildPromptPayload(makeForecast(), now);
    expect(payload.location).toBe("Charlotte, North Carolina, US");
    expect(payload.today).toMatchObject({ tempMax: 85, tempMin: 64 });
    expect(payload.units).toEqual({ temperature: "°F", windSpeed: "mph" });
  });
});

describe("recommendationCacheKey", () => {
  const CHARLOTTE = { utcOffsetSeconds: EDT, timeZone: "America/New_York" };
  const key = (
    iso: string,
    clock: Parameters<typeof recommendationCacheKey>[4] = CHARLOTTE,
  ) => recommendationCacheKey(35.23, -80.84, "imperial", new Date(iso), clock);

  it("keys by rounded coordinates, units and the location's current hour", () => {
    const now = new Date("2026-06-22T12:34:56Z");
    expect(
      recommendationCacheKey(35.227, -80.843, "imperial", now, CHARLOTTE),
    ).toBe("35.23,-80.84,imperial,2026-06-22T12:00Z");
  });

  it("changes on the hour boundary but not within the same hour", () => {
    expect(key("2026-06-22T12:05:00Z")).toBe(key("2026-06-22T12:55:00Z"));
    expect(key("2026-06-22T12:05:00Z")).not.toBe(key("2026-06-22T13:01:00Z"));
  });

  it.each([
    // [place, zone, offset, two instants in one UTC hour but two local hours]
    [
      "Kolkata",
      "Asia/Kolkata",
      5.5,
      "2026-06-22T10:20:00Z",
      "2026-06-22T10:40:00Z",
    ],
    [
      "St. John's",
      "America/St_Johns",
      -2.5,
      "2026-06-22T10:20:00Z",
      "2026-06-22T10:40:00Z",
    ],
    [
      "Kathmandu",
      "Asia/Kathmandu",
      5.75,
      "2026-06-22T10:10:00Z",
      "2026-06-22T10:20:00Z",
    ],
  ])(
    "gives %s a fresh key when its own hour changes inside one UTC hour",
    (_place, timeZone, hours, before, after) => {
      const clock = { utcOffsetSeconds: hours * 3600, timeZone };
      expect(key(before, clock)).not.toBe(key(after, clock));
    },
  );

  it.each([
    [
      "Kolkata",
      "Asia/Kolkata",
      5.5,
      "2026-06-22T10:35:00Z",
      "2026-06-22T11:25:00Z",
    ],
    [
      "St. John's",
      "America/St_Johns",
      -2.5,
      "2026-06-22T10:35:00Z",
      "2026-06-22T11:25:00Z",
    ],
    [
      "Kathmandu",
      "Asia/Kathmandu",
      5.75,
      "2026-06-22T10:20:00Z",
      "2026-06-22T11:10:00Z",
    ],
  ])(
    "keeps one key for one %s hour across a UTC hour boundary",
    (_place, timeZone, hours, start, end) => {
      const clock = { utcOffsetSeconds: hours * 3600, timeZone };
      expect(key(start, clock)).toBe(key(end, clock));
    },
  );

  it("separates imperial from metric at the same place and hour", () => {
    // The same forecast rendered in °F and in °C produces a different
    // recommendation, so they must not share a cache entry.
    const now = new Date("2026-06-22T12:05:00Z");
    expect(
      recommendationCacheKey(35.23, -80.84, "imperial", now, CHARLOTTE),
    ).not.toBe(recommendationCacheKey(35.23, -80.84, "metric", now, CHARLOTTE));
  });

  it("is stable for the same inputs, so caching still works", () => {
    const now = new Date("2026-06-22T12:05:00Z");
    expect(
      recommendationCacheKey(35.23, -80.84, "metric", now, CHARLOTTE),
    ).toBe(recommendationCacheKey(35.23, -80.84, "metric", now, CHARLOTTE));
  });

  it("separates nearby places once they round apart", () => {
    const now = new Date("2026-06-22T12:05:00Z");
    expect(
      recommendationCacheKey(35.23, -80.84, "imperial", now, CHARLOTTE),
    ).not.toBe(
      recommendationCacheKey(35.31, -80.84, "imperial", now, CHARLOTTE),
    );
  });
});

// The payload is no longer part of the key. It used to be, because the route
// accepted it from the browser: keying on location and hour alone let one
// client's payload decide the cached recommendation every later visitor to
// that location received for the rest of the hour. The route now derives the
// payload server-side from exactly the inputs above, so there is nothing
// client-supplied left for the key to have to account for.
