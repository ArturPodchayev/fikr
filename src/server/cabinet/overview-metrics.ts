/**
 * Математика обзора кабинета: тренд негатива по неделям и темы, где нам
 * больнее рынка. Чистые функции — запросы живут в market.ts и overview.ts.
 */

import {
  isCategory,
  median,
  VAGUE_CATEGORIES,
  type HeatRow,
  type MarketCategory,
  type WeekRow,
} from "./market-metrics";

/** Сколько точек рисуем в спарклайне. */
export const TREND_POINTS = 12;
/**
 * Меньше этого числа отзывов в точке — доля негатива скачет от одного отзыва,
 * поэтому точку не рисуем, а в подсказке пишем, сколько отзывов было.
 */
export const MIN_POINT_REVIEWS = 8;

/** Медиану рынка в точке считаем, когда отзывов хватило хотя бы двум конкурентам. */
export const MIN_POINT_RIVALS = 2;

/** Недель в одной точке. Больше недель — ровнее линия, но короче история. */
export const BUCKETS = [1, 2, 4] as const;
export type BucketWeeks = (typeof BUCKETS)[number];

const DAY_MS = 24 * 60 * 60_000;

/**
 * Сколько недель класть в одну точку: столько, чтобы в среднем набиралось
 * MIN_POINT_REVIEWS отзывов. У банка с тысячами отзывов это неделя, у
 * корпоративного приложения с двумя отзывами в неделю — месяц.
 */
export function chooseBucket(ownReviews: number, weeks: number): BucketWeeks {
  const perWeek = weeks > 0 ? ownReviews / weeks : 0;
  return BUCKETS.find((size) => perWeek * size >= MIN_POINT_REVIEWS) ?? 4;
}

export interface TrendPoint {
  /** Понедельник первой недели точки, YYYY-MM-DD. */
  from: string;
  /** Понедельник последней недели точки — для подписи диапазона. */
  to: string;
  /** Наша доля негатива; null — отзывов в точке мало. */
  own: number | null;
  /** Медиана конкурентов, у которых в этой точке отзывов хватает. */
  market: number | null;
  reviews: number;
}

export interface NegativeTrend {
  weeksPerBucket: BucketWeeks;
  points: TrendPoint[];
  /** Точек с нашим значением: ноль — линию не рисуем, пишем «мало данных». */
  filled: number;
}

const shift = (week: string, weeks: number) =>
  new Date(Date.parse(`${week}T00:00:00Z`) + weeks * 7 * DAY_MS).toISOString().slice(0, 10);

/**
 * Тренд доли негатива: мы против медианы конкурентов. Точки идут от старых к
 * новым и заканчиваются последней неделей, которая есть в данных, — так подпись
 * не обещает недель, которых в выгрузке нет.
 */
export function negativeTrend(
  weeks: WeekRow[],
  ownBank: string,
  points = TREND_POINTS,
): NegativeTrend {
  const last = weeks.reduce<string | null>((max, w) => (!max || w.week > max ? w.week : max), null);
  if (!last) return { weeksPerBucket: 1, points: [], filled: 0 };

  const own = weeks.filter((w) => w.bankName === ownBank);
  // Пустые недели в выгрузке не лежат: длину истории берём по краям, а не по числу строк.
  const first = own.reduce((min, w) => (w.week < min ? w.week : min), last);
  const span = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / (7 * DAY_MS)) + 1;
  const size = chooseBucket(own.reduce((sum, w) => sum + w.reviews, 0), span);

  const result: TrendPoint[] = [];
  for (let i = points - 1; i >= 0; i--) {
    const from = shift(last, -(i + 1) * size + 1);
    const to = shift(from, size - 1);
    const inside = weeks.filter((w) => w.week >= from && w.week <= to);
    const byBank = new Map<string, { reviews: number; negatives: number }>();
    for (const w of inside) {
      const acc = byBank.get(w.bankName) ?? { reviews: 0, negatives: 0 };
      byBank.set(w.bankName, {
        reviews: acc.reviews + w.reviews,
        negatives: acc.negatives + w.negatives,
      });
    }
    const mine = byBank.get(ownBank);
    const rivals = [...byBank.entries()]
      .filter(([bank, v]) => bank !== ownBank && v.reviews >= MIN_POINT_REVIEWS)
      .map(([, v]) => v.negatives / v.reviews);
    result.push({
      from,
      to,
      own: mine && mine.reviews >= MIN_POINT_REVIEWS ? mine.negatives / mine.reviews : null,
      // Медиана по одному конкуренту — это не рынок, а один конкурент.
      market: rivals.length >= MIN_POINT_RIVALS ? median(rivals) : null,
      reviews: mine?.reviews ?? 0,
    });
  }

  return {
    weeksPerBucket: size,
    points: result,
    filled: result.filter((p) => p.own !== null).length,
  };
}

export interface TopicGap {
  category: MarketCategory;
  /** Наша доля негативных отзывов по теме от всех наших отзывов. */
  own: number;
  /** Медиана конкурентов по той же теме; null — сравнивать не с кем. */
  market: number | null;
  /** Наших негативных отзывов по теме — по нему понятно, на чём считали. */
  count: number;
  /** own − market в долях; null — без медианы. */
  gap: number | null;
}

/**
 * Темы, отсортированные по тому, насколько нам больнее рынка. Сравниваем с
 * медианой конкурентов, а не с худшим: один сорвавшийся банк не должен делать
 * нашу тему «нормальной».
 */
export function topicGaps(rows: HeatRow[], ownBank: string): TopicGap[] {
  return rows
    .map((row) => {
      const own = row.cells.find((c) => c.bankName === ownBank);
      const market = median(row.cells.filter((c) => c.bankName !== ownBank).map((c) => c.share));
      return {
        category: row.category,
        own: own?.share ?? 0,
        market,
        count: own?.count ?? 0,
        gap: market === null ? null : (own?.share ?? 0) - market,
      };
    })
    .sort((a, b) => (b.gap ?? -1) - (a.gap ?? -1) || b.own - a.own);
}

/** Условное имя «рынка целиком» внутри расчёта тренда. */
const MARKET = "\u0000market";

/**
 * Тренд негатива рынка целиком: все компании одной суммой. Нужен компании, о
 * которой в сторах ничего нет, — ей сравнивать себя не с чем, но видно, куда
 * идёт рынок.
 */
export function marketTrend(weeks: WeekRow[], points = TREND_POINTS): NegativeTrend {
  return negativeTrend(
    weeks.map((w) => ({ ...w, bankName: MARKET })),
    MARKET,
    points,
  );
}

/**
 * Темы негатива рынка: доля от всех отзывов рынка, самые частые сверху.
 * Темы без содержания («просто негатив», «прочее») пропускаем.
 */
export function marketTopics(
  counts: { category: string; count: number }[],
  reviews: number,
  limit = 5,
): { category: MarketCategory; share: number; count: number }[] {
  const sums = new Map<MarketCategory, number>();
  for (const row of counts) {
    if (!isCategory(row.category) || VAGUE_CATEGORIES.includes(row.category)) continue;
    sums.set(row.category, (sums.get(row.category) ?? 0) + row.count);
  }
  return [...sums.entries()]
    .map(([category, count]) => ({
      category,
      count,
      share: reviews ? count / reviews : 0,
    }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
    .slice(0, limit);
}
