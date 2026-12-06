import { describe, expect, it } from "vitest";
import { formatHour, formatWeekday, percentInRange, round } from "./format";

describe("round", () => {
  it("rounds to the nearest integer", () => {
    expect(round(78.3)).toBe(78);
    expect(round(78.6)).toBe(79);
  });
});

describe("percentInRange", () => {
  it("maps a value to its position within the range", () => {
    expect(percentInRange(50, 0, 100)).toBe(50);
    expect(percentInRange(64, 64, 85)).toBe(0);
    expect(percentInRange(85, 64, 85)).toBe(100);
  });

  it("clamps out-of-range values and guards a zero-width range", () => {
    expect(percentInRange(-10, 0, 100)).toBe(0);
    expect(percentInRange(150, 0, 100)).toBe(100);
    expect(percentInRange(70, 70, 70)).toBe(0);
  });
});

// Location-local times are shown as they are, whatever zone the runtime is
// in. The expected labels come from an ordinary day in the runtime's own zone,
// so the tests don't depend on the locale either.
describe("formatHour", () => {
  it("shows an hour that doesn't exist in the runtime's zone as it is", () => {
    // 02:00 on Mar 14 2027 is skipped in New York, but it is a real hour in
    // a location that doesn't change that night (London, Tokyo).
    expect(formatHour("2027-03-14T02:00")).toBe(
      new Date(2026, 5, 22, 2).toLocaleTimeString([], { hour: "numeric" }),
    );
  });

  it("shows the location's hour, not the runtime's", () => {
    expect(formatHour("2026-11-01T01:00")).toBe(
      new Date(2026, 5, 22, 1).toLocaleTimeString([], { hour: "numeric" }),
    );
  });
});

describe("formatWeekday", () => {
  it("names the location's date, whatever the runtime's zone", () => {
    // Jun 22 2026 is a Monday; Jun 15 2026, the expected label, is too.
    expect(formatWeekday("2026-06-22")).toBe(
      new Date(2026, 5, 15, 12).toLocaleDateString([], { weekday: "short" }),
    );
  });
});
