import { describe, expect, it } from "vitest";
import { buildWeeklySeries, weekOf, weekStarts } from "./weekly";

describe("weekStarts", () => {
  it("returns Tashkent Mondays, oldest first", () => {
    // Пт 18.12.2026 12:00 UTC → неделя с пн 14.12
    expect(weekStarts(new Date("2026-12-18T12:00:00Z"), 3)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
  });

  it("uses Tashkent time near midnight", () => {
    // Вс 20.12 20:00 UTC = пн 21.12 01:00 в Ташкенте
    expect(weekStarts(new Date("2026-12-20T20:00:00Z"), 1)).toEqual(["2026-12-21"]);
  });

  it("maps a date to its Monday", () => {
    expect(weekOf("2026-12-20")).toBe("2026-12-14");
    expect(weekOf("2026-12-14")).toBe("2026-12-14");
  });
});

describe("buildWeeklySeries", () => {
  const weeks = ["2026-12-07", "2026-12-14"];

  it("pivots rows and folds the tail into one group", () => {
    const series = buildWeeklySeries(
      [
        { week: "2026-12-07", topic: "a", n: 3 },
        { week: "2026-12-14", topic: "a", n: 1 },
        { week: "2026-12-14", topic: "b", n: 2 },
        { week: "2026-12-14", topic: "c", n: 1 },
        { week: "2026-12-14", topic: null, n: 1 },
        { week: "2026-11-01", topic: "a", n: 9 }, // вне окна — игнор
      ],
      weeks,
      2,
    );
    expect(series.topics.map((t) => t.key)).toEqual(["a", "b", null]);
    expect(series.counts).toEqual([
      [3, 0, 0],
      [1, 2, 2],
    ]);
    expect(series.max).toBe(5);
  });

  it("handles no data", () => {
    expect(buildWeeklySeries([], weeks)).toEqual({ weeks, topics: [], counts: [[], []], max: 0 });
  });
});
