import { describe, expect, it } from "vitest";
import {
  companyScore,
  marketAverages,
  rankCompanies,
  smooth,
  speedScore,
  hasEnoughCases,
  MIN_CASES_FOR_SHARES,
} from "./score";

describe("speedScore", () => {
  it("halves every SPEED_HALF_LIFE_HOURS-ish and is 0 without data", () => {
    expect(speedScore(0)).toBe(1);
    expect(speedScore(24)).toBe(0.5);
    expect(speedScore(72)).toBe(0.25);
    expect(speedScore(null)).toBe(0);
    expect(speedScore(Infinity)).toBe(0);
  });
});

describe("smooth", () => {
  it("returns the prior when there is no data and the observation when data is large", () => {
    expect(smooth(1, 0, 0.3)).toBe(0.3);
    expect(smooth(1, 5, 0, 5)).toBe(0.5);
    expect(smooth(1, 1000, 0)).toBeCloseTo(0.995, 3);
  });
});

describe("marketAverages", () => {
  it("weights companies by complaint count and ignores empty ones", () => {
    const market = marketAverages([
      { complaints: 3, resolved: 3, medianWaitHours: 0 },
      { complaints: 1, resolved: 0, medianWaitHours: 24 },
      { complaints: 0, resolved: 0, medianWaitHours: null },
    ]);
    expect(market.resolutionRate).toBe(0.75);
    expect(market.speed).toBeCloseTo((3 * 1 + 1 * 0.5) / 4);
  });

  it("is zero for an empty market", () => {
    expect(marketAverages([])).toEqual({ resolutionRate: 0, speed: 0 });
  });
});

describe("companyScore", () => {
  it("gives 100 for a perfect company with lots of data in a perfect market", () => {
    const market = { resolutionRate: 1, speed: 1 };
    expect(companyScore({ complaints: 50, resolved: 50, medianWaitHours: 0 }, market)).toBe(100);
  });

  it("weights resolution more than speed", () => {
    const market = { resolutionRate: 0.5, speed: 0.5 };
    const resolves = companyScore({ complaints: 100, resolved: 100, medianWaitHours: 1000 }, market);
    const fast = companyScore({ complaints: 100, resolved: 0, medianWaitHours: 0 }, market);
    expect(resolves).toBeGreaterThan(fast);
  });
});

describe("rankCompanies", () => {
  it("sends companies with fewer than MIN_CASES_FOR_SHARES cases to the end", () => {
    const ranked = rankCompanies([
      { id: "lucky", complaints: 1, resolved: 1, medianWaitHours: 0.1 },
      { id: "solid", complaints: 30, resolved: 27, medianWaitHours: 2 },
      { id: "silent", complaints: 20, resolved: 1, medianWaitHours: 96 },
    ]);
    // lucky с одной жалобой — в конец, даже если сглаженный score высокий.
    expect(ranked.map((r) => r.id)).toEqual(["solid", "silent", "lucky"]);
  });

  it("hasEnoughCases draws the line at MIN_CASES_FOR_SHARES", () => {
    expect(hasEnoughCases(MIN_CASES_FOR_SHARES - 1)).toBe(false);
    expect(hasEnoughCases(MIN_CASES_FOR_SHARES)).toBe(true);
  });

  it("drops companies without complaints", () => {
    const ranked = rankCompanies([
      { id: "a", complaints: 0, resolved: 0, medianWaitHours: null },
      { id: "b", complaints: 2, resolved: 1, medianWaitHours: 5 },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["b"]);
  });
});
