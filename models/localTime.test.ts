import { describe, expect, it } from "vitest";
import {
  localHourKey,
  localTimeToMs,
  offsetAt,
  startOfLocalHour,
  upcomingHours,
  wallTime,
} from "./localTime";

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

// Open-Meteo fixes one offset for a whole response ("resolved at request time
// and fixed throughout the response, including across daylight saving time
// transitions", its docs). Its times are UTC plus that offset, so the instants
// are right but, after a changeover, the clock readings are an hour off.
const NEW_YORK_BEFORE_FALL_BACK = {
  utcOffsetSeconds: -4 * 3600, // EDT, fetched on Oct 31
  timeZone: "America/New_York",
};
const NEW_YORK_BEFORE_SPRING_FORWARD = {
  utcOffsetSeconds: -5 * 3600, // EST, fetched on Mar 13
  timeZone: "America/New_York",
};

describe("wallTime", () => {
  it("re-reads hours after the Nov 1 2026 fall back on the location's real clock", () => {
    // 2026-11-01T02:00 at a fixed EDT offset is 06:00Z, which New York calls
    // 01:00 EST (the second 1 AM of the night).
    const walls = ["00:00", "01:00", "02:00", "03:00", "04:00"].map((hm) =>
      wallTime(`2026-11-01T${hm}`, NEW_YORK_BEFORE_FALL_BACK),
    );
    expect(walls).toEqual([
      "2026-11-01T00:00",
      "2026-11-01T01:00",
      "2026-11-01T01:00",
      "2026-11-01T02:00",
      "2026-11-01T03:00",
    ]);
  });

  it("re-reads hours after the Mar 14 2027 spring forward on the location's real clock", () => {
    // The US changes on the second Sunday in March: Mar 14 in 2027.
    const walls = ["00:00", "01:00", "02:00", "03:00"].map((hm) =>
      wallTime(`2027-03-14T${hm}`, NEW_YORK_BEFORE_SPRING_FORWARD),
    );
    expect(walls).toEqual([
      "2027-03-14T00:00",
      "2027-03-14T01:00",
      "2027-03-14T03:00",
      "2027-03-14T04:00",
    ]);
  });

  it("leaves times alone when no changeover is in the way", () => {
    expect(wallTime("2027-03-08T09:00", NEW_YORK_BEFORE_SPRING_FORWARD)).toBe(
      "2027-03-08T09:00",
    );
    expect(
      wallTime("2026-06-22T14:30", {
        utcOffsetSeconds: IST,
        timeZone: "Asia/Kolkata",
      }),
    ).toBe("2026-06-22T14:30");
  });

  it("falls back to the response's offset when the zone is missing or unknown", () => {
    expect(wallTime("2026-11-01T03:00", { utcOffsetSeconds: -4 * 3600 })).toBe(
      "2026-11-01T03:00",
    );
    expect(
      wallTime("2026-11-01T03:00", {
        utcOffsetSeconds: -4 * 3600,
        timeZone: "Not/A_Zone",
      }),
    ).toBe("2026-11-01T03:00");
  });
});

describe("offsetAt", () => {
  it("gives a zone's own offset at each instant", () => {
    const ny = NEW_YORK_BEFORE_FALL_BACK;
    expect(offsetAt(Date.parse("2026-11-01T05:30:00Z"), ny)).toBe(-4 * 3600);
    expect(offsetAt(Date.parse("2026-11-01T06:30:00Z"), ny)).toBe(-5 * 3600);
  });

  it("handles half-hour and 45-minute zones and their changeovers", () => {
    const at = (iso: string, timeZone: string) =>
      offsetAt(Date.parse(iso), { utcOffsetSeconds: 0, timeZone }) / 60;
    expect(at("2026-06-22T12:00:00Z", "Asia/Kolkata")).toBe(330);
    expect(at("2026-06-22T12:00:00Z", "Asia/Kathmandu")).toBe(345);
    // St. John's: NDT (-2:30) in summer, NST (-3:30) from Nov 1 2026.
    expect(at("2026-06-22T12:00:00Z", "America/St_Johns")).toBe(-150);
    expect(at("2026-12-01T12:00:00Z", "America/St_Johns")).toBe(-210);
  });

  it("falls back to the response's offset without a usable zone", () => {
    const now = Date.parse("2026-06-22T12:00:00Z");
    expect(offsetAt(now, { utcOffsetSeconds: IST })).toBe(IST);
    expect(
      offsetAt(now, { utcOffsetSeconds: IST, timeZone: "Mars/Base" }),
    ).toBe(IST);
  });
});

describe("startOfLocalHour with a time zone", () => {
  it("starts Kathmandu's hours at :15 UTC", () => {
    // 10:20Z is 16:05 in Kathmandu (+5:45); that hour began at 10:15Z.
    expect(
      startOfLocalHour(new Date("2026-06-22T10:20:00Z"), {
        utcOffsetSeconds: 0,
        timeZone: "Asia/Kathmandu",
      }).toISOString(),
    ).toBe("2026-06-22T10:15:00.000Z");
  });

  it("follows St. John's after its Nov 1 changeover even with a summer offset", () => {
    // 12:10Z on Nov 2 is 08:40 NST (-3:30); that hour began at 11:30Z.
    expect(
      startOfLocalHour(new Date("2026-11-02T12:10:00Z"), {
        utcOffsetSeconds: -2.5 * 3600,
        timeZone: "America/St_Johns",
      }).toISOString(),
    ).toBe("2026-11-02T11:30:00.000Z");
  });
});

describe("localHourKey", () => {
  const KOLKATA = { utcOffsetSeconds: IST, timeZone: "Asia/Kolkata" };

  it("names the instant the location's hour began, minutes included", () => {
    expect(localHourKey(new Date("2026-06-22T10:40:00Z"), KOLKATA)).toBe(
      "2026-06-22T10:30Z",
    );
  });

  it("changes when Kolkata's hour changes, even inside one UTC hour", () => {
    // 10:20Z is 15:50 IST, 10:40Z is 16:10 IST.
    expect(localHourKey(new Date("2026-06-22T10:20:00Z"), KOLKATA)).not.toBe(
      localHourKey(new Date("2026-06-22T10:40:00Z"), KOLKATA),
    );
    // 10:35Z and 11:10Z are both in the 16:00 IST hour.
    expect(localHourKey(new Date("2026-06-22T10:35:00Z"), KOLKATA)).toBe(
      localHourKey(new Date("2026-06-22T11:10:00Z"), KOLKATA),
    );
  });
});
