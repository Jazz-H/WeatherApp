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

// Open-Meteo returns the location's local times like "2026-06-22T14:00" (no
// offset). Reading and formatting them in the same zone keeps the wall-clock
// time, so 14:00 at the location shows as 2 PM wherever the browser is. Never
// compare these Dates with now: use models/localTime.ts for that.
export function formatHour(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "numeric" });
}

export function formatWeekday(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString([], { weekday: "short" });
}

export function formatClockTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
