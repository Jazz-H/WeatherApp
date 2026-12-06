import { describe, expect, it } from "vitest";
import { localTimeToMs, startOfLocalHour, upcomingHours } from "./localTime";

const EDT = -4 * 3600;
const IST = 5.5 * 3600;

describe("localTimeToMs", () => {
  it("reads a location-local time with the location's offset, not the runtime's", () => {
    expect(localTimeToMs("2026-06-22T12:00", EDT)).toBe(
      Date.parse("2026-06-22T16:00:00Z"),
    );
    expect(localTimeToMs("2026-06-22T12:00", -10 * 3600)).toBe(
      Date.parse("2026-06-22T22:00:00Z"),
    );
    expect(localTimeToMs("2026-06-22T12:00", 0)).toBe(
      Date.parse("2026-06-22T12:00:00Z"),
    );
  });
});

describe("startOfLocalHour", () => {
  it("floors to the top of the location's hour", () => {
    expect(
      startOfLocalHour(new Date("2026-06-22T16:42:10Z"), EDT).toISOString(),
    ).toBe("2026-06-22T16:00:00.000Z");
  });

  it("follows a half-hour offset, where the local hour starts at :30 UTC", () => {
    // 16:10Z is 21:40 in India; that hour began at 21:00 IST = 15:30Z.
    expect(
      startOfLocalHour(new Date("2026-06-22T16:10:00Z"), IST).toISOString(),
    ).toBe("2026-06-22T15:30:00.000Z");
  });
});

describe("upcomingHours", () => {
  const hours = [
    { time: "2026-06-22T12:00" },
    { time: "2026-06-22T13:00" },
    { time: "2026-06-22T14:00" },
    { time: "2026-06-22T15:00" },
  ];

  it("returns entries at or after now, limited to count", () => {
    // 13:00 at a UTC-4 location.
    const now = new Date("2026-06-22T17:00:00Z");
    expect(upcomingHours(hours, 2, now, EDT)).toEqual([
      { time: "2026-06-22T13:00" },
      { time: "2026-06-22T14:00" },
    ]);
  });

  it("compares with the location's clock, not UTC", () => {
    // 13:00Z is only 09:00 at a UTC-4 location: every hour is still ahead.
    const now = new Date("2026-06-22T13:00:00Z");
    expect(upcomingHours(hours, 2, now, EDT)).toEqual([
      { time: "2026-06-22T12:00" },
      { time: "2026-06-22T13:00" },
    ]);
  });

  it("falls back to the start of the list when all hours are in the past", () => {
    const now = new Date("2026-06-23T04:00:00Z");
    expect(upcomingHours(hours, 2, now, EDT)).toEqual([
      { time: "2026-06-22T12:00" },
      { time: "2026-06-22T13:00" },
    ]);
  });
});
