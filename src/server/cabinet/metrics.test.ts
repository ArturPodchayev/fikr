import { describe, expect, it } from "vitest";
import {
  achievementsOf,
  enoughCases,
  indexMarket,
  levelOf,
  MIN_PERIOD_CASES,
  nextAchievement,
  performanceIndex,
  shareOf,
  trendOf,
} from "./metrics";

describe("мало данных", () => {
  it("доля не показывается, пока дел меньше порога", () => {
    expect(enoughCases(MIN_PERIOD_CASES - 1)).toBe(false);
    expect(enoughCases(MIN_PERIOD_CASES)).toBe(true);
    expect(shareOf(0, 4)).toBeNull();
    expect(shareOf(4, 4)).toBeNull();
    expect(shareOf(4, 5)).toBe(0.8);
  });

  it("ноль дел — не 0%, а «нет данных»", () => {
    expect(shareOf(0, 0)).toBeNull();
  });
});

describe("trendOf", () => {
  it("доли сравниваются в пунктах", () => {
    expect(trendOf(0.87, 0.82)).toEqual({ delta: expect.closeTo(0.05, 5), direction: "up" });
    expect(trendOf(0.6, 0.7)).toEqual({ delta: expect.closeTo(-0.1, 5), direction: "down" });
  });

  it("мелкое колебание — ровно", () => {
    expect(trendOf(0.5, 0.498)?.direction).toBe("flat");
  });

  it("счётчики сравниваются относительно", () => {
    expect(trendOf(42, 36, "count")).toEqual({ delta: expect.closeTo(1 / 6, 5), direction: "up" });
  });

  it("нет прошлого периода — тренда нет", () => {
    expect(trendOf(0.9, null)).toBeNull();
    expect(trendOf(null, 0.9)).toBeNull();
    expect(trendOf(5, 0, "count")).toBeNull();
  });
});

describe("performanceIndex", () => {
  const market = { answered: 0.7, resolved: 0.5, speed: 0.5 };

  it("произведение трёх множителей", () => {
    const i = performanceIndex(
      { cases: 1000, answeredShare: 0.9, resolvedShare: 0.8, medianFirstResponseHours: 0 },
      market,
    );
    // Скорость при 0 часов равна 1, сглаживание на 1000 делах почти не влияет.
    expect(i).toBeGreaterThan(70);
    expect(i).toBeLessThanOrEqual(100);
  });

  it("компания с одним делом подтянута к отрасли, а не к 100", () => {
    const i = performanceIndex(
      { cases: 1, answeredShare: 1, resolvedShare: 1, medianFirstResponseHours: 0 },
      market,
    );
    expect(i).toBeLessThan(40);
  });

  it("молчание даёт ноль", () => {
    const i = performanceIndex(
      { cases: 200, answeredShare: 0, resolvedShare: 0, medianFirstResponseHours: null },
      market,
    );
    expect(i).toBeLessThan(1);
  });

  it("медленный ответ опускает индекс сильнее быстрого", () => {
    const base = { cases: 100, answeredShare: 0.9, resolvedShare: 0.8 };
    const fast = performanceIndex({ ...base, medianFirstResponseHours: 2 }, market);
    const slow = performanceIndex({ ...base, medianFirstResponseHours: 72 }, market);
    expect(fast).toBeGreaterThan(slow);
  });
});

describe("indexMarket", () => {
  it("взвешивает по числу дел", () => {
    const m = indexMarket([
      { cases: 90, answeredShare: 1, resolvedShare: 1, medianFirstResponseHours: 0 },
      { cases: 10, answeredShare: 0, resolvedShare: 0, medianFirstResponseHours: null },
    ]);
    expect(m.answered).toBeCloseTo(0.9, 5);
    expect(m.resolved).toBeCloseTo(0.9, 5);
  });

  it("пустой рынок не ломает формулу", () => {
    expect(indexMarket([])).toEqual({ answered: 0, resolved: 0, speed: 0 });
  });
});

describe("levelOf", () => {
  it("границы уровней", () => {
    expect(levelOf(0).key).toBe("bronze");
    expect(levelOf(24.9).key).toBe("bronze");
    expect(levelOf(25).key).toBe("silver");
    expect(levelOf(49.9).key).toBe("silver");
    expect(levelOf(50).key).toBe("gold");
  });

  it("прогресс до следующего уровня", () => {
    const silver = levelOf(37.5);
    expect(silver.step).toBe(2);
    expect(silver.progress).toBeCloseTo(0.5, 5);
    expect(silver.next).toBe("gold");
    expect(silver.toNext).toBeCloseTo(12.5, 5);
  });

  it("золото — потолок", () => {
    const gold = levelOf(80);
    expect(gold).toMatchObject({ key: "gold", step: 3, progress: 1, next: null, toNext: null });
  });
});

describe("achievementsOf", () => {
  const empty = { replies: 0, fastReplies: 0, promisesKept: 0, openOld: 0, openTotal: 0 };

  it("пустая компания не получает ничего, включая «Ноль старых»", () => {
    const list = achievementsOf(empty);
    expect(list.every((a) => !a.earned)).toBe(true);
  });

  it("первый ответ выдаётся сразу", () => {
    const list = achievementsOf({ ...empty, replies: 1 });
    expect(list.find((a) => a.key === "first_reply")?.earned).toBe(true);
  });

  it("«Ответил за час» — 10 быстрых ответов", () => {
    expect(achievementsOf({ ...empty, fastReplies: 9 }).find((a) => a.key === "hour_hero")).toMatchObject({
      earned: false,
      left: 1,
    });
    expect(achievementsOf({ ...empty, fastReplies: 10 }).find((a) => a.key === "hour_hero")?.earned).toBe(true);
  });

  it("«Ноль старых» — есть открытые, но просроченных нет", () => {
    expect(achievementsOf({ ...empty, openTotal: 4, openOld: 0 }).find((a) => a.key === "zero_old")?.earned).toBe(true);
    expect(achievementsOf({ ...empty, openTotal: 4, openOld: 2 }).find((a) => a.key === "zero_old")?.earned).toBe(false);
  });

  it("ближайшая ачивка — та, до которой меньше осталось", () => {
    const list = achievementsOf({ replies: 3, fastReplies: 8, promisesKept: 0, openOld: 1, openTotal: 5 });
    expect(nextAchievement(list)?.key).toBe("zero_old");
  });

  it("все собраны — подсказки нет", () => {
    const list = achievementsOf({ replies: 5, fastReplies: 12, promisesKept: 7, openOld: 0, openTotal: 3 });
    expect(nextAchievement(list)).toBeNull();
  });
});
