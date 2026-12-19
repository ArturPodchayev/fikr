import { describe, expect, it } from "vitest";
import type { HeatRow, WeekRow } from "./market-metrics";
import { chooseBucket, negativeTrend, topicGaps, MIN_POINT_REVIEWS } from "./overview-metrics";

const week = (bankName: string, week: string, reviews: number, negatives: number): WeekRow => ({
  bankName,
  week,
  reviews,
  negatives,
  fiveStars: 0,
  shortFives: 0,
  topCategory: null,
  version: null,
});

describe("chooseBucket", () => {
  it("неделя, когда отзывов много", () => {
    expect(chooseBucket(520, 52)).toBe(1);
  });

  it("месяц, когда в неделю их два-три", () => {
    expect(chooseBucket(120, 52)).toBe(4);
  });

  it("без отзывов — самый крупный шаг, точки всё равно пустые", () => {
    expect(chooseBucket(0, 0)).toBe(4);
  });
});

describe("negativeTrend", () => {
  it("считает нашу долю и медиану конкурентов по неделям", () => {
    const weeks = [
      week("Мы", "2026-12-07", 20, 4),
      week("Мы", "2026-12-14", 20, 10),
      week("A", "2026-12-14", 20, 2),
      week("B", "2026-12-14", 20, 6),
      week("C", "2026-12-14", 3, 3),
    ];
    const trend = negativeTrend(weeks, "Мы", 2);
    expect(trend.weeksPerBucket).toBe(1);
    expect(trend.points.map((p) => p.own)).toEqual([0.2, 0.5]);
    // У C отзывов мало — в медиану он не идёт.
    expect(trend.points[1].market).toBe(0.2);
    expect(trend.filled).toBe(2);
  });

  it("точку с малым числом отзывов не рисует, но показывает, сколько их было", () => {
    const trend = negativeTrend([week("Мы", "2026-12-14", MIN_POINT_REVIEWS - 1, 3)], "Мы", 1);
    expect(trend.points[0].own).toBeNull();
    expect(trend.points[0].reviews).toBe(MIN_POINT_REVIEWS - 1);
    expect(trend.filled).toBe(0);
  });

  it("без данных возвращает пустой ряд", () => {
    expect(negativeTrend([], "Мы").points).toEqual([]);
  });

  it("укрупняет шаг, когда в неделю один-два отзыва", () => {
    const weeks = Array.from({ length: 24 }, (_, i) =>
      week("Мы", new Date(Date.UTC(2026, 6, 6) + i * 7 * 86400_000).toISOString().slice(0, 10), 3, 1),
    );
    const trend = negativeTrend(weeks, "Мы", 4);
    expect(trend.weeksPerBucket).toBe(4);
    // Четыре недели по три отзыва — двенадцать, порог пройден.
    expect(trend.points.at(-1)?.own).toBeCloseTo(1 / 3);
  });
});

describe("topicGaps", () => {
  const rows: HeatRow[] = [
    {
      category: "support",
      total: 30,
      cells: [
        { bankName: "Мы", share: 0.3, count: 15 },
        { bankName: "A", share: 0.1, count: 5 },
        { bankName: "B", share: 0.2, count: 10 },
      ],
    },
    {
      category: "login",
      total: 20,
      cells: [
        { bankName: "Мы", share: 0.05, count: 2 },
        { bankName: "A", share: 0.2, count: 8 },
        { bankName: "B", share: 0.3, count: 10 },
      ],
    },
  ];

  it("сначала темы, где мы хуже медианы рынка", () => {
    const gaps = topicGaps(rows, "Мы");
    expect(gaps.map((g) => g.category)).toEqual(["support", "login"]);
    expect(gaps[0].market).toBeCloseTo(0.15);
    expect(gaps[0].gap).toBeCloseTo(0.15);
    expect(gaps[1].gap).toBeCloseTo(-0.2);
  });

  it("без конкурентов в теме сравнения нет", () => {
    const gaps = topicGaps([{ category: "fees", total: 3, cells: [{ bankName: "Мы", share: 0.1, count: 3 }] }], "Мы");
    expect(gaps[0].market).toBeNull();
    expect(gaps[0].gap).toBeNull();
  });
});
