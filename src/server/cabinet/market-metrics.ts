/**
 * Сравнение с рынком бизнес-банкинга. Чистые функции: места, доли, темы
 * и инсайты видно целиком и они покрыты тестами. Запросы — в market.ts.
 */

/** Сегмент отзывов: бизнес-приложения банков или розница (физлица). */
export const SEGMENTS = ["business", "retail"] as const;
export type Segment = (typeof SEGMENTS)[number];

/** Период сравнения: последние недели или весь год данных. */
export const PERIODS = ["recent", "year"] as const;
export type Period = (typeof PERIODS)[number];

/** Границы периодов (включительно), по данным выгрузок. */
export const PERIOD_RANGE: Record<Period, { from: string; to: string }> = {
  recent: { from: "2026-11-01", to: "2026-12-20" },
  year: { from: "2025-12-19", to: "2026-12-20" },
};

/** Меньше этого числа отзывов за период — банк в сравнение не идёт, пишем «мало данных». */
export const MIN_REVIEWS: Record<Period, number> = { recent: 10, year: 20 };

/**
 * Период по умолчанию. В рознице отзывов тысячи, и за полтора месяца их хватает.
 * В бизнес-сегменте за тот же срок у банка 10–15 отзывов: доли скачут, поэтому год.
 */
export const DEFAULT_PERIOD: Record<Segment, Period> = { business: "year", retail: "recent" };

/** Порог по умолчанию: год данных. */
export const MIN_MARKET_REVIEWS = MIN_REVIEWS.year;

/** Темы отзывов. Слаг хранится в БД, названия — в словарях i18n. */
export const MARKET_CATEGORIES = [
  "praise",
  "stability",
  "support",
  "login",
  "ui",
  "negative",
  "updates",
  "payments",
  "credit",
  "onboarding",
  "payroll",
  "fees",
  "documents",
  "blocks",
  "fx",
  "cards",
  "savings",
  "branches",
  "other",
] as const;

export type MarketCategory = (typeof MARKET_CATEGORIES)[number];

/** Темы без содержания: в профиле жалоб они ничего не объясняют. */
export const VAGUE_CATEGORIES: readonly MarketCategory[] = ["praise", "negative", "other"];

export type Sentiment = "positive" | "negative" | "neutral";

export interface BankStats {
  slug: string | null;
  bankName: string;
  reviews: number;
  /** Средняя оценка 1–5; null — оценок нет (карты без звёзд). */
  avgRating: number | null;
  negatives: number;
  /** Отзывов, на которые банк ответил. */
  answered: number;
}

export function negativeShare(bank: BankStats): number {
  return bank.reviews ? bank.negatives / bank.reviews : 0;
}

export function answeredShare(bank: BankStats): number {
  return bank.reviews ? bank.answered / bank.reviews : 0;
}

/** В сравнение идут только банки, у которых отзывов за период достаточно. */
export function comparable(rows: BankStats[], min = MIN_MARKET_REVIEWS): BankStats[] {
  return rows.filter((r) => r.reviews >= min);
}

export interface Place {
  place: number;
  total: number;
}

/** Место банка в списке, отсортированном по ключу. Чем меньше место, тем лучше. */
export function placeBy(
  rows: BankStats[],
  bankName: string,
  key: (b: BankStats) => number,
  better: "higher" | "lower",
): Place | null {
  const sorted = [...rows].sort((a, b) => {
    const diff = key(a) - key(b);
    return better === "higher" ? -diff || a.bankName.localeCompare(b.bankName) : diff || a.bankName.localeCompare(b.bankName);
  });
  const index = sorted.findIndex((r) => r.bankName === bankName);
  return index < 0 ? null : { place: index + 1, total: sorted.length };
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface CategoryGap {
  category: MarketCategory;
  /** Доля темы среди жалоб банка. */
  own: number;
  /** Доля темы среди жалоб рынка без этого банка. */
  market: number;
  /** own − market: больше нуля — у вас эта тема болит сильнее рынка. */
  gap: number;
  /** Жалоб банка по теме — чтобы не делать выводов из одной. */
  ownCount: number;
}

/**
 * Профиль жалоб: доля каждой темы среди негативных отзывов банка
 * против той же доли по остальным банкам рынка.
 */
export function categoryGaps(
  ownCounts: Map<string, number>,
  marketCounts: Map<string, number>,
): CategoryGap[] {
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  const ownTotal = sum(ownCounts);
  const marketTotal = sum(marketCounts);
  if (!ownTotal) return [];
  const keys = new Set([...ownCounts.keys(), ...marketCounts.keys()]);
  return [...keys]
    .filter((k): k is MarketCategory => (MARKET_CATEGORIES as readonly string[]).includes(k))
    .filter((k) => !VAGUE_CATEGORIES.includes(k))
    .map((category) => {
      const own = (ownCounts.get(category) ?? 0) / ownTotal;
      const market = marketTotal ? (marketCounts.get(category) ?? 0) / marketTotal : 0;
      return { category, own, market, gap: own - market, ownCount: ownCounts.get(category) ?? 0 };
    })
    .sort((a, b) => b.own - a.own || a.category.localeCompare(b.category));
}

/** Минимальный разрыв, о котором стоит говорить: ниже — шум. */
export const MIN_GAP = 0.05;
/** Жалоб по теме меньше — вывод не делаем. */
export const MIN_GAP_COUNT = 3;

export interface Insights {
  /** Тема, где банк заметно хуже рынка. */
  worse: CategoryGap | null;
  /** Тема, где банк заметно лучше рынка. */
  better: CategoryGap | null;
}

export function insightsOf(gaps: CategoryGap[]): Insights {
  const solid = gaps.filter((g) => g.ownCount >= MIN_GAP_COUNT || g.gap <= -MIN_GAP);
  const worse = solid.filter((g) => g.gap >= MIN_GAP && g.ownCount >= MIN_GAP_COUNT);
  const better = solid.filter((g) => g.gap <= -MIN_GAP);
  return {
    worse: worse.length ? worse.reduce((best, g) => (g.gap > best.gap ? g : best)) : null,
    better: better.length ? better.reduce((best, g) => (g.gap < best.gap ? g : best)) : null,
  };
}

export interface MonthPoint {
  /** YYYY-MM */
  month: string;
  own: number | null;
  market: number;
  ownReviews: number;
}

/** Меньше этого числа отзывов за месяц — точку не ставим: доля скачет от одного отзыва. */
export const MIN_MONTH_REVIEWS = 3;

/** Доля негатива по месяцам: свой банк и рынок без него. Месяцы с парой отзывов — null. */
export function monthlyNegative(
  own: { month: string; reviews: number; negatives: number }[],
  market: { month: string; reviews: number; negatives: number }[],
  months: string[],
): MonthPoint[] {
  const byMonth = (rows: { month: string; reviews: number; negatives: number }[]) =>
    new Map(rows.map((r) => [r.month, r]));
  const o = byMonth(own);
  const m = byMonth(market);
  return months.map((month) => {
    const ownRow = o.get(month);
    const marketRow = m.get(month);
    return {
      month,
      own: ownRow && ownRow.reviews >= MIN_MONTH_REVIEWS ? ownRow.negatives / ownRow.reviews : null,
      market: marketRow && marketRow.reviews > 0 ? marketRow.negatives / marketRow.reviews : 0,
      ownReviews: ownRow?.reviews ?? 0,
    };
  });
}

/** Последние n месяцев включая текущий, в формате YYYY-MM. */
export function lastMonths(now: Date, n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** Ближайшие по размеру конкуренты: банки с похожим числом отзывов. */
export function closestBy(rows: BankStats[], bankName: string, limit = 3): BankStats[] {
  const self = rows.find((r) => r.bankName === bankName);
  if (!self) return [];
  return rows
    .filter((r) => r.bankName !== bankName)
    .sort((a, b) => Math.abs(a.reviews - self.reviews) - Math.abs(b.reviews - self.reviews) || b.reviews - a.reviews)
    .slice(0, limit);
}
