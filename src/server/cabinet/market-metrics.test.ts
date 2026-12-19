import { describe, expect, it } from "vitest";
import {
  answeredShare,
  categoryGaps,
  closestBy,
  comparable,
  insightsOf,
  lastMonths,
  median,
  MIN_MARKET_REVIEWS,
  monthlyNegative,
  negativeShare,
  placeBy,
  type BankStats,
} from "./market-metrics";

const bank = (bankName: string, reviews: number, avgRating: number, negatives: number, answered = 0): BankStats => ({
  slug: bankName.toLowerCase(),
  bankName,
  reviews,
  avgRating,
  negatives,
  answered,
});

const ROWS = [
  bank("A", 100, 4.3, 20, 50),
  bank("B", 60, 3.7, 30, 12),
  bank("C", 40, 4.6, 4, 40),
  bank("D", 10, 5, 0, 0),
];

describe("порог сравнения", () => {
  it("банки с малым числом отзывов не участвуют", () => {
    expect(comparable(ROWS).map((r) => r.bankName)).toEqual(["A", "B", "C"]);
    expect(comparable([bank("X", MIN_MARKET_REVIEWS, 4, 1)])).toHaveLength(1);
    expect(comparable([bank("X", MIN_MARKET_REVIEWS - 1, 4, 1)])).toHaveLength(0);
  });
});

describe("доли", () => {
  it("негатив и ответы", () => {
    expect(negativeShare(ROWS[0])).toBeCloseTo(0.2, 5);
    expect(answeredShare(ROWS[0])).toBeCloseTo(0.5, 5);
  });

  it("нет отзывов — не делим на ноль", () => {
    const empty = bank("Z", 0, 0, 0);
    expect(negativeShare(empty)).toBe(0);
    expect(answeredShare(empty)).toBe(0);
  });
});

describe("placeBy", () => {
  const rows = comparable(ROWS);

  it("по оценке выше — лучше", () => {
    expect(placeBy(rows, "C", (b) => b.avgRating ?? 0, "higher")).toEqual({ place: 1, total: 3 });
    expect(placeBy(rows, "B", (b) => b.avgRating ?? 0, "higher")).toEqual({ place: 3, total: 3 });
  });

  it("по негативу меньше — лучше", () => {
    expect(placeBy(rows, "C", negativeShare, "lower")).toEqual({ place: 1, total: 3 });
    expect(placeBy(rows, "B", negativeShare, "lower")).toEqual({ place: 3, total: 3 });
  });

  it("банка нет в списке — места нет", () => {
    expect(placeBy(rows, "D", negativeShare, "lower")).toBeNull();
  });
});

describe("median", () => {
  it("нечётное и чётное число значений", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it("пусто — null", () => {
    expect(median([])).toBeNull();
  });
});

describe("categoryGaps", () => {
  const own = new Map([
    ["login", 7],
    ["stability", 2],
    ["support", 1],
    ["negative", 5],
  ]);
  const market = new Map([
    ["login", 10],
    ["stability", 40],
    ["support", 30],
    ["negative", 20],
  ]);

  it("считает доли внутри жалоб и разрыв", () => {
    const gaps = categoryGaps(own, market);
    const login = gaps.find((g) => g.category === "login")!;
    // 7 из 15 своих жалоб против 10 из 100 рыночных.
    expect(login.own).toBeCloseTo(7 / 15, 5);
    expect(login.market).toBeCloseTo(0.1, 5);
    expect(login.gap).toBeCloseTo(7 / 15 - 0.1, 5);
  });

  it("пустые темы не показываем", () => {
    const gaps = categoryGaps(own, market);
    expect(gaps.map((g) => g.category)).not.toContain("negative");
  });

  it("нет жалоб — нет профиля", () => {
    expect(categoryGaps(new Map(), market)).toEqual([]);
  });

  it("неизвестные слаги отбрасываются", () => {
    const gaps = categoryGaps(new Map([["чепуха", 5], ["login", 5]]), market);
    const names = gaps.map((g) => g.category);
    expect(names).toContain("login");
    expect(names).not.toContain("чепуха");
  });

  it("тема рынка без своих жалоб остаётся с нулевой долей", () => {
    const gaps = categoryGaps(new Map([["login", 5]]), market);
    const stability = gaps.find((g) => g.category === "stability")!;
    expect(stability.own).toBe(0);
    expect(stability.gap).toBeLessThan(0);
  });
});

describe("insightsOf", () => {
  it("находит худшую и лучшую тему относительно рынка", () => {
    const gaps = categoryGaps(
      new Map([["login", 8], ["stability", 1], ["support", 1]]),
      new Map([["login", 10], ["stability", 50], ["support", 40]]),
    );
    const { worse, better } = insightsOf(gaps);
    expect(worse?.category).toBe("login");
    expect(better?.category).toBe("stability");
  });

  it("не делает выводов из одной жалобы", () => {
    const gaps = categoryGaps(new Map([["fx", 1]]), new Map([["stability", 100]]));
    expect(insightsOf(gaps).worse).toBeNull();
  });

  it("разрыв меньше порога — не инсайт", () => {
    const gaps = categoryGaps(
      new Map([["login", 21], ["stability", 19]]),
      new Map([["login", 50], ["stability", 50]]),
    );
    // 52,5% против 50% — разрыв 2,5 п.п., это шум.
    expect(insightsOf(gaps).worse).toBeNull();
  });
});

describe("monthlyNegative", () => {
  it("месяцы без своих отзывов остаются пустыми", () => {
    const points = monthlyNegative(
      [{ month: "2026-02", reviews: 10, negatives: 3 }],
      [
        { month: "2026-01", reviews: 100, negatives: 10 },
        { month: "2026-02", reviews: 50, negatives: 20 },
      ],
      ["2026-01", "2026-02"],
    );
    expect(points[0]).toEqual({ month: "2026-01", own: null, market: 0.1, ownReviews: 0 });
    expect(points[1].own).toBeCloseTo(0.3, 5);
    expect(points[1].market).toBeCloseTo(0.4, 5);
  });

  it("месяц с парой отзывов не даёт точки: доля скакала бы от одного отзыва", () => {
    const points = monthlyNegative(
      [{ month: "2026-02", reviews: 2, negatives: 2 }],
      [{ month: "2026-02", reviews: 50, negatives: 20 }],
      ["2026-02"],
    );
    expect(points[0].own).toBeNull();
    expect(points[0].ownReviews).toBe(2);
  });
});

describe("lastMonths", () => {
  it("12 месяцев заканчиваются текущим", () => {
    const months = lastMonths(new Date("2026-12-19T00:00:00Z"), 12);
    expect(months).toHaveLength(12);
    expect(months[11]).toBe("2026-12");
    expect(months[0]).toBe("2026-01");
  });

  it("перескок через год", () => {
    expect(lastMonths(new Date("2026-02-05T00:00:00Z"), 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });
});

describe("closestBy", () => {
  it("ближайшие по числу отзывов", () => {
    const rows = [bank("A", 100, 4, 1), bank("B", 95, 4, 1), bank("C", 20, 4, 1), bank("D", 110, 4, 1)];
    expect(closestBy(rows, "A", 2).map((r) => r.bankName)).toEqual(["B", "D"]);
  });

  it("банка нет — пусто", () => {
    expect(closestBy([bank("A", 10, 4, 1)], "Z")).toEqual([]);
  });
});
