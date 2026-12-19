import { describe, expect, it } from "vitest";
import {
  answeredMarket,
  isPostKind,
  SOCIAL_SOURCE,
  socialNegativeShare,
  SOURCES,
  SOURCE_NAMES,
  answeredNegativeShare,
  appVersion,
  comparable,
  heatInsight,
  heatmap,
  median,
  MAX_PER_BANK,
  MIN_WEEK_REVIEWS,
  negativeShare,
  shareOfVoice,
  shorten,
  weeklyAlerts,
  type BankStats,
  type WeekRow,
} from "./market-metrics";

const bank = (
  bankName: string,
  reviews: number,
  negatives: number,
  extra: Partial<BankStats> = {},
): BankStats => ({
  slug: bankName.toLowerCase(),
  bankName,
  reviews,
  avgRating: 4,
  negatives,
  negativesGp: negatives,
  answeredNegativesGp: 0,
  ...extra,
});

const BANKS = [bank("A", 100, 20), bank("B", 60, 30), bank("C", 40, 4), bank("D", 10, 0)];

describe("доли", () => {
  it("доля негатива и доля голоса", () => {
    expect(negativeShare(BANKS[0])).toBeCloseTo(0.2, 5);
    expect(shareOfVoice(BANKS[0], BANKS)).toBeCloseTo(100 / 210, 5);
  });

  it("без отзывов доли равны нулю, а не NaN", () => {
    const empty = bank("E", 0, 0);
    expect(negativeShare(empty)).toBe(0);
    expect(shareOfVoice(empty, [empty])).toBe(0);
  });

  it("ответы на негатив: нет негатива в Google Play — нет и доли", () => {
    expect(answeredNegativeShare(bank("A", 100, 20, { negativesGp: 10, answeredNegativesGp: 7 }))).toBeCloseTo(0.7, 5);
    expect(answeredNegativeShare(bank("A", 100, 20, { negativesGp: 0 }))).toBeNull();
  });

  it("ответы по рынку считаются по сумме отзывов, а не медианой", () => {
    // Трое молчат вовсе, один ответил на все: медиана дала бы 0 %.
    const market = answeredMarket([
      bank("A", 100, 20, { negativesGp: 10, answeredNegativesGp: 10 }),
      bank("B", 100, 20, { negativesGp: 10, answeredNegativesGp: 0 }),
      bank("C", 100, 20, { negativesGp: 10, answeredNegativesGp: 0 }),
      bank("D", 100, 20, { negativesGp: 10, answeredNegativesGp: 0 }),
    ]);
    expect(market.share).toBeCloseTo(0.25, 5);
    expect(market.silent).toBe(3);
    expect(market.total).toBe(4);
  });

  it("банк без негатива в Google Play в счёт молчунов не идёт", () => {
    const market = answeredMarket([
      bank("A", 100, 20, { negativesGp: 4, answeredNegativesGp: 2 }),
      bank("B", 100, 0, { negativesGp: 0, answeredNegativesGp: 0 }),
    ]);
    expect(market.share).toBeCloseTo(0.5, 5);
    expect(market.silent).toBe(0);
    expect(market.total).toBe(1);
  });

  it("в сравнение идут только компании с достаточным числом отзывов", () => {
    expect(comparable(BANKS, 20).map((b) => b.bankName)).toEqual(["A", "B", "C"]);
  });

  it("медиана", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("heatmap", () => {
  const counts = [
    { bankName: "A", category: "login", count: 12 },
    { bankName: "B", category: "login", count: 3 },
    { bankName: "A", category: "stability", count: 4 },
    { bankName: "B", category: "stability", count: 9 },
    { bankName: "A", category: "praise", count: 50 },
    { bankName: "A", category: "чепуха", count: 50 },
    { bankName: "A", category: "fees", count: 1 },
  ];
  const banks = [bank("A", 100, 20), bank("B", 60, 30)];

  it("доля считается от всех отзывов компании, а не от негативных", () => {
    const rows = heatmap(counts, banks);
    const login = rows.find((r) => r.category === "login");
    expect(login?.cells.find((c) => c.bankName === "A")?.share).toBeCloseTo(0.12, 5);
    expect(login?.cells.find((c) => c.bankName === "B")?.share).toBeCloseTo(0.05, 5);
  });

  it("пустые темы, неизвестные слаги и редкие темы в строки не идут", () => {
    expect(heatmap(counts, banks).map((r) => r.category)).toEqual(["login", "stability"]);
  });

  it("компания без жалоб по теме получает ячейку с нулём", () => {
    const rows = heatmap([{ bankName: "A", category: "login", count: 9 }], banks);
    expect(rows[0].cells.find((c) => c.bankName === "B")).toEqual({ bankName: "B", share: 0, count: 0 });
  });
});

describe("heatInsight", () => {
  const banks = [bank("A", 100, 20), bank("B", 100, 20), bank("C", 100, 20)];
  const rows = heatmap(
    [
      { bankName: "A", category: "login", count: 20 },
      { bankName: "B", category: "login", count: 5 },
      { bankName: "C", category: "login", count: 8 },
      { bankName: "A", category: "fees", count: 3 },
      { bankName: "B", category: "fees", count: 15 },
      { bankName: "C", category: "fees", count: 12 },
    ],
    banks,
  );

  it("находит тему, где мы хуже всех, и где лучше всех", () => {
    const insight = heatInsight(rows, "A");
    expect(insight.worst?.category).toBe("login");
    expect(insight.worst?.rival).toBeCloseTo(0.08, 5);
    expect(insight.best?.category).toBe("fees");
    expect(insight.best?.rival).toBeCloseTo(0.12, 5);
  });

  it("без конкурентов выводов нет", () => {
    const alone = heatmap([{ bankName: "A", category: "login", count: 20 }], [banks[0]]);
    expect(heatInsight(alone, "A")).toEqual({ worst: null, best: null });
  });
});

describe("weeklyAlerts", () => {
  const week = (over: Partial<WeekRow> = {}): WeekRow => ({
    bankName: "A",
    week: "2026-01-05",
    reviews: 50,
    negatives: 10,
    fiveStars: 20,
    shortFives: 2,
    topCategory: "login",
    version: null,
    ...over,
  });
  const calm = Array.from({ length: 10 }, (_, i) =>
    week({ week: `2026-01-${String(i + 1).padStart(2, "0")}` }),
  );

  it("всплеск негатива находится и несёт тему и версию", () => {
    const alerts = weeklyAlerts([
      ...calm,
      week({ week: "2026-02-02", negatives: 40, topCategory: "stability", version: "3.21" }),
    ]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].kind).toBe("negative_spike");
    expect(alerts[0].value).toBeCloseTo(0.8, 5);
    expect(alerts[0].topCategory).toBe("stability");
    expect(alerts[0].version).toBe("3.21");
  });

  it("волна пятёрок — только когда тексты короткие", () => {
    const loud = { week: "2026-02-02", fiveStars: 120, reviews: 150, negatives: 10 };
    expect(weeklyAlerts([...calm, week({ ...loud, shortFives: 110 })])[0].kind).toBe("five_star_wave");
    expect(weeklyAlerts([...calm, week({ ...loud, shortFives: 5 })])).toEqual([]);
  });

  it("короткая история и мелкие недели в счёт не идут", () => {
    expect(weeklyAlerts([week(), week({ week: "2026-02-02", negatives: 45 })])).toEqual([]);
    const tiny = { reviews: MIN_WEEK_REVIEWS - 1, negatives: MIN_WEEK_REVIEWS - 1 };
    expect(weeklyAlerts([...calm, week({ week: "2026-02-02", ...tiny })])).toEqual([]);
  });

  it("свежие алерты идут первыми и их не больше лимита", () => {
    const spikes = Array.from({ length: 4 }, (_, i) =>
      week({ week: `2026-03-0${i + 1}`, negatives: 45 }),
    );
    const alerts = weeklyAlerts([...calm, ...spikes], 2);
    expect(alerts).toHaveLength(2);
    expect(alerts[0].week).toBe("2026-03-04");
  });

  it("одна компания не занимает весь список", () => {
    const spikes = Array.from({ length: 4 }, (_, i) =>
      week({ week: `2026-03-0${i + 1}`, negatives: 45 }),
    );
    expect(weeklyAlerts([...calm, ...spikes])).toHaveLength(MAX_PER_BANK);
  });

  it("каждая компания сравнивается сама с собой", () => {
    const noisy = calm.map((w) => ({ ...w, bankName: "B", negatives: 40 }));
    expect(weeklyAlerts(noisy)).toEqual([]);
  });
});

describe("shorten и appVersion", () => {
  it("режет по границе слова и ставит многоточие", () => {
    expect(shorten("раз два три", 20)).toBe("раз два три");
    expect(shorten("Parolni tiklash funksiyasi umuman ishlamaydi", 20)).toBe("Parolni tiklash…");
    expect(shorten("  много\n  пробелов  ")).toBe("много пробелов");
  });

  it("достаёт версию приложения из названия продукта", () => {
    expect(appVersion("Uzum Bank (v2.46.1)")).toBe("2.46.1");
    expect(appVersion("Uzum Bank")).toBeNull();
    expect(appVersion(null)).toBeNull();
  });
});

describe("соцсети", () => {
  it("площадка соцсети выбирается чипом и называется так же, как в выгрузке", () => {
    expect(SOURCES).toContain("threads");
    expect(SOURCE_NAMES.threads).toBe(SOCIAL_SOURCE);
  });

  it("доля негатива: без постов её нет, а не ноль", () => {
    expect(socialNegativeShare({ posts: 0, negatives: 0, complaints: 0, questions: 0 })).toBeNull();
    expect(socialNegativeShare({ posts: 4, negatives: 1, complaints: 1, questions: 2 })).toBe(0.25);
  });

  it("тип поста из выгрузки проверяется по списку", () => {
    expect(isPostKind("complaint")).toBe(true);
    expect(isPostKind("жалоба")).toBe(false);
  });
});
