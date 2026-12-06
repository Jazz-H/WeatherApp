// Open-Meteo gives every time as a wall-clock string with no offset
// ("2026-06-22T14:00"), plus one UTC offset for the whole response
// (`utc_offset_seconds`) and the location's IANA time zone (`timezone`).
// Its docs say the offset is "resolved at request time and fixed throughout
// the response, including across daylight saving time transitions": every
// time is UTC plus that one offset.
//
// So the fixed offset turns a forecast time into the right instant, always
// (`localTimeToMs`). What it gets wrong is the clock reading after a
// changeover: fetched on EDT, New York's "02:00" on Nov 1 2026 is 06:00Z, which
// New York calls 01:00 EST. `wallTime` re-reads each time on the location's
// real clock with the zone's own offset at that instant (Intl, no package),
// and falls back to the fixed offset when the zone is missing or unknown.
//
// `new Date("2026-06-22T14:00")` reads such a string in the *runtime's* zone,
// which is wrong whenever the runtime isn't at the location (Netlify runs in
// UTC; a browser can look up a city in another zone). So every comparison
// between a forecast time and now goes through here.

import type { Forecast } from "./weather";

const HOUR_MS = 3_600_000;

// What a forecast says about its location's clock.
export type ForecastClock = Pick<Forecast, "utcOffsetSeconds" | "timeZone">;

// The instant (epoch ms) of a forecast time such as "2026-06-22T14:00".
export function localTimeToMs(time: string, utcOffsetSeconds: number): number {
  // Reading the wall-clock string as UTC is independent of the runtime's
  // zone; subtracting the offset turns it into the real instant.
  return Date.parse(`${time}Z`) - utcOffsetSeconds * 1000;
}

const formatters = new Map<string, Intl.DateTimeFormat | null>();

function formatterFor(timeZone: string): Intl.DateTimeFormat | null {
  if (!formatters.has(timeZone)) {
    let formatter: Intl.DateTimeFormat | null = null;
    try {
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      });
    } catch {
      // RangeError: a zone this runtime doesn't know.
    }
    formatters.set(timeZone, formatter);
  }
  return formatters.get(timeZone) ?? null;
}

// The zone's offset from UTC in seconds at the instant `ms`, or undefined when
// the runtime doesn't know the zone.
function zoneOffsetSeconds(ms: number, timeZone: string): number | undefined {
  const formatter = formatterFor(timeZone);
  if (!formatter) return undefined;
  const parts: Record<string, number> = {};
  for (const { type, value } of formatter.formatToParts(new Date(ms))) {
    parts[type] = Number(value);
  }
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const offset = (asUtc - Math.floor(ms / 1000) * 1000) / 1000;
  return Number.isFinite(offset) ? offset : undefined;
}

// The location's offset from UTC (seconds) at the instant `ms`: its zone's
// own offset then, or the response's fixed offset without a usable zone.
export function offsetAt(ms: number, clock: ForecastClock): number {
  const fromZone = clock.timeZone
    ? zoneOffsetSeconds(ms, clock.timeZone)
    : undefined;
  return fromZone ?? clock.utcOffsetSeconds;
}

// A forecast time as the location's real clock reads it ("YYYY-MM-DDTHH:mm").
// The same string except after a changeover inside the forecast. Use it for
// anything shown or sent to the model; compare instants with localTimeToMs.
export function wallTime(time: string, clock: ForecastClock): string {
  const ms = localTimeToMs(time, clock.utcOffsetSeconds);
  if (Number.isNaN(ms)) return time;
  const wall = new Date(ms + offsetAt(ms, clock) * 1000).toISOString();
  return wall.slice(0, 16);
}

// The instant the location's current hour began. Usually the top of the UTC
// hour too, but not where the offset isn't whole hours (India +5:30, Nepal
// +5:45, Newfoundland -3:30). A bare number is a fixed offset.
export function startOfLocalHour(
  now: Date,
  clock: ForecastClock | number,
): Date {
  const offsetMs =
    1000 * (typeof clock === "number" ? clock : offsetAt(now.getTime(), clock));
  return new Date(
    Math.floor((now.getTime() + offsetMs) / HOUR_MS) * HOUR_MS - offsetMs,
  );
}

// A name for the location's current hour that is the same anywhere: the UTC
// instant it began, minutes included ("2026-06-22T10:30Z" for 16:00 in
// Kolkata). It changes exactly when the location's hour does.
export function localHourKey(now: Date, clock: ForecastClock): string {
  return `${startOfLocalHour(now, clock).toISOString().slice(0, 16)}Z`;
}

// The next `count` hourly entries at or after `now`, comparing each entry as
// the instant it really is. Falls back to the start of the list when every
// entry has passed.
export function upcomingHours<T extends { time: string }>(
  hours: T[],
  count: number,
  now: Date,
  utcOffsetSeconds: number,
): T[] {
  const nowMs = now.getTime();
  const future = hours.filter(
    (h) => localTimeToMs(h.time, utcOffsetSeconds) >= nowMs,
  );
  return (future.length > 0 ? future : hours).slice(0, count);
}
