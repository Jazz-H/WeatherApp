// Small, pure formatting helpers shared across the weather UI.

export function round(n: number): number {
  return Math.round(n);
}

// Position of `value` within [min, max] as a 0–100 percent (clamped).
// Used to draw the daily temperature-range bars.
export function percentInRange(
  value: number,
  min: number,
  max: number,
): number {
  if (max <= min) return 0;
  const pct = ((value - min) / (max - min)) * 100;
  return Math.min(100, Math.max(0, pct));
}

// Open-Meteo's times are the location's wall-clock times with no offset
// ("2026-06-22T14:00"; after a daylight-saving changeover, re-read them with
// models/localTime.ts `wallTime` first). Reading the string as UTC and
// formatting in UTC shows it exactly as written, wherever the browser is: no
// hour the runtime's zone skips, no date that slips to the day before. Never
// compare these Dates with now: use models/localTime.ts for that.
function asWritten(iso: string): Date {
  // A date alone ("2026-06-22") already parses as UTC.
  return new Date(iso.length > 10 ? `${iso}Z` : iso);
}

export function formatHour(iso: string): string {
  return asWritten(iso).toLocaleTimeString([], {
    hour: "numeric",
    timeZone: "UTC",
  });
}

export function formatWeekday(iso: string): string {
  return asWritten(iso).toLocaleDateString([], {
    weekday: "short",
    timeZone: "UTC",
  });
}

export function formatClockTime(iso: string): string {
  return asWritten(iso).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
}
