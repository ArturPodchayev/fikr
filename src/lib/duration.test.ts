import { describe, expect, it } from "vitest";
import { formatDurationWith, type DurationUnitT } from "./duration";

const t: DurationUnitT = (key, values) =>
  key === "lessThanMinute" ? "<1m" : `${values?.n}${key}`;
const MIN = 60_000;

describe("formatDurationWith", () => {
  it("shows the two most significant units", () => {
    expect(formatDurationWith(t, 10_000)).toBe("<1m");
    expect(formatDurationWith(t, 15 * MIN)).toBe("15m");
    expect(formatDurationWith(t, 135 * MIN)).toBe("2h 15m");
    expect(formatDurationWith(t, (2 * 1440 + 3 * 60 + 7) * MIN)).toBe("2d 3h");
    expect(formatDurationWith(t, -5)).toBe("<1m");
  });
});
