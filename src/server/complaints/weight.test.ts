import { describe, expect, it } from "vitest";
import {
  AMOUNT_FLOOR_UZS,
  AMOUNT_FULL_UZS,
  amountShare,
  caseWeight,
  feedRank,
  meTooShare,
  weightReasons,
} from "./weight";

describe("amountShare", () => {
  it("мелочь и отсутствие суммы веса не дают", () => {
    expect(amountShare(null)).toBe(0);
    expect(amountShare(0)).toBe(0);
    expect(amountShare(AMOUNT_FLOOR_UZS)).toBe(0);
    expect(amountShare(20_000)).toBe(0);
  });

  it("растёт с суммой и упирается в потолок", () => {
    const small = amountShare(200_000);
    const mid = amountShare(2_000_000);
    expect(small).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(small);
    expect(amountShare(AMOUNT_FULL_UZS)).toBeCloseTo(1, 5);
    expect(amountShare(500_000_000)).toBe(1);
  });
});

describe("meTooShare", () => {
  it("ноль без дублёров, максимум от 20", () => {
    expect(meTooShare(0)).toBe(0);
    expect(meTooShare(null)).toBe(0);
    expect(meTooShare(1)).toBeGreaterThan(0);
    expect(meTooShare(20)).toBeCloseTo(1, 5);
    expect(meTooShare(200)).toBe(1);
  });
});

describe("caseWeight", () => {
  it("пустой отзыв без фактов весит ноль", () => {
    expect(caseWeight({})).toBe(0);
  });

  it("не превышает 100 даже при всех фактах сразу", () => {
    const max = caseWeight({
      amountUzs: 100_000_000,
      hasEvidence: true,
      hasIncidentDate: true,
      hasAsk: true,
      trustLevel: "able",
      source: "bot",
      meToo: 50,
    });
    expect(max).toBeLessThanOrEqual(100);
    expect(max).toBeCloseTo(100, 1);
  });

  it("чек перевешивает громкие слова: факты против пустого текста", () => {
    const withReceipt = caseWeight({ hasEvidence: true, hasIncidentDate: true, source: "bot" });
    expect(withReceipt).toBeGreaterThan(caseWeight({ source: "bot" }));
  });

  it("подтверждённый автор весит больше анонимного при тех же фактах", () => {
    const facts = { amountUzs: 1_000_000, hasEvidence: true } as const;
    const anon = caseWeight({ ...facts, trustLevel: "telegram" });
    const phone = caseWeight({ ...facts, trustLevel: "phone" });
    const able = caseWeight({ ...facts, trustLevel: "able" });
    expect(phone).toBeGreaterThan(anon);
    expect(able).toBeGreaterThan(phone);
  });

  it("«у меня так же» поднимает дело", () => {
    expect(caseWeight({ meToo: 12 })).toBeGreaterThan(caseWeight({ meToo: 1 }));
  });
});

describe("weightReasons", () => {
  it("перечисляет только сработавшие факты", () => {
    expect(weightReasons({ amountUzs: 2_000_000, hasEvidence: true, trustLevel: "phone" })).toEqual([
      "amount",
      "evidence",
      "trust",
    ]);
    expect(weightReasons({})).toEqual([]);
  });
});

describe("feedRank", () => {
  it("при равном весе свежее выше", () => {
    expect(feedRank(50, 1)).toBeGreaterThan(feedRank(50, 48));
  });

  it("дело с фактами держится выше пустого свежего", () => {
    const heavyYesterday = feedRank(70, 24);
    const emptyNow = feedRank(0, 0);
    expect(heavyYesterday).toBeGreaterThan(emptyNow);
  });

  it("совсем старое дело уступает свежему с такими же фактами", () => {
    expect(feedRank(40, 24 * 30)).toBeLessThan(feedRank(40, 2));
  });
});
