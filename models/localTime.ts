// Open-Meteo gives every time as the location's own wall-clock time with no
// offset ("2026-06-22T14:00"), plus the location's UTC offset once per
// response (`utc_offset_seconds`). `new Date("2026-06-22T14:00")` reads such a
// string in the *runtime's* zone, which is wrong whenever the runtime isn't at
// the location: the server on Netlify runs in UTC, and a browser can look up a
// city in another zone. So every comparison between a forecast time and "now"
// goes through here, with the forecast's offset.
//
// Known limit: the offset is the location's offset at the time of the request,
// so on the night a location changes to or from daylight saving time, hours
// after the change are an hour off. Open-Meteo gives no per-hour offset.

const HOUR_MS = 3_600_000;

// The instant (epoch ms) of a location-local time such as "2026-06-22T14:00".
export function localTimeToMs(time: string, utcOffsetSeconds: number): number {
  // Reading the wall-clock string as UTC is independent of the runtime's
  // zone; subtracting the offset turns it into the real instant.
  return Date.parse(`${time}Z`) - utcOffsetSeconds * 1000;
}

// The instant the location's current hour began. Usually the top of the UTC
// hour too, but not for locations whose offset isn't whole hours (India, +5:30).
export function startOfLocalHour(now: Date, utcOffsetSeconds: number): Date {
  const offsetMs = utcOffsetSeconds * 1000;
  return new Date(
    Math.floor((now.getTime() + offsetMs) / HOUR_MS) * HOUR_MS - offsetMs,
  );
}

// The next `count` hourly entries at or after `now`, comparing each entry's
// location-local time as the instant it really is. Falls back to the start of
// the list when every entry has passed.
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
