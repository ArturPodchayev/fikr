import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  answeredShare,
  categoryGaps,
  closestBy,
  comparable,
  insightsOf,
  lastMonths,
  median,
  monthlyNegative,
  negativeShare,
  placeBy,
  type BankStats,
  type CategoryGap,
  type Insights,
  type MarketCategory,
  type MonthPoint,
  type Place,
} from "./market-metrics";

/**
 * Сравнение с рынком: отзывы о банках из открытых источников (market_reviews).
 *
 * Это не отзывы fikrhaq: в ленту, рейтинг и статистику они не попадают, тексты
 * мы не храним и не показываем — только агрегаты. Источник и период подписаны
 * под блоком в кабинете.
 */

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

/** Сколько месяцев показываем на графике негатива. */
export const MONTHS = 12;
/** Сколько ближайших конкурентов в карточках. */
export const RIVALS = 3;

interface BankRow {
  slug: string | null;
  bank_name: string;
  reviews: string;
  avg_rating: string | null;
  negatives: string;
  answered: string;
}

interface CategoryRow {
  bank_name: string;
  category: string;
  n: string;
}

interface MonthRow {
  bank_name: string;
  month: string;
  reviews: string;
  negatives: string;
}

function toStats(row: BankRow): BankStats {
  return {
    slug: row.slug,
    bankName: row.bank_name,
    reviews: Number(row.reviews),
    avgRating: row.avg_rating === null ? null : Number(row.avg_rating),
    negatives: Number(row.negatives),
    answered: Number(row.answered),
  };
}

export interface MarketPoint extends BankStats {
  rating: number;
  negative: number;
  own: boolean;
}

export interface MarketRival {
  bankName: string;
  slug: string | null;
  reviews: number;
  avgRating: number | null;
  negative: number;
  /** Главная тема жалоб; null — жалоб по понятным темам нет. */
  topCategory: MarketCategory | null;
}

export interface MarketView {
  /** Банк компании нашёлся в данных. */
  found: boolean;
  /** Отзывов у банка хватает для сравнения. */
  enough: boolean;
  bankName: string | null;
  reviews: number;
  /** Отзывов во всей выборке — для подписи об источнике. */
  totalReviews: number;
  /** Банков в сравнении (с достаточным числом отзывов). */
  banks: number;
  avgRating: number | null;
  negative: number;
  ratingPlace: Place | null;
  negativePlace: Place | null;
  /** Точки для диаграммы «оценка × негатив». */
  points: MarketPoint[];
  answered: { own: number; median: number | null; best: number | null; bestBank: string | null };
  gaps: CategoryGap[];
  insights: Insights;
  months: MonthPoint[];
  rivals: MarketRival[];
}

export interface MarketPlaque {
  bankName: string;
  banks: number;
  ratingPlace: number;
  negative: number;
  marketNegative: number;
}

const LIVE = sql.raw(`m.sentiment in ('positive','negative','neutral')`);

/** Агрегаты по всем банкам выборки. */
async function bankStats(): Promise<BankStats[]> {
  const result = await rows<BankRow>(sql`
    select c.slug as slug,
           m.bank_name as bank_name,
           count(*)::text as reviews,
           avg(m.rating)::text as avg_rating,
           count(*) filter (where m.sentiment = 'negative')::text as negatives,
           count(*) filter (where m.answered)::text as answered
    from market_reviews m
    left join companies c on c.id = m.company_id
    where ${LIVE}
    group by c.slug, m.bank_name`);
  return result.map(toStats);
}

/** Темы негативных отзывов: по своему банку и по остальным. */
async function negativeCategories(): Promise<CategoryRow[]> {
  return rows<CategoryRow>(sql`
    select m.bank_name as bank_name, m.category as category, count(*)::text as n
    from market_reviews m
    where m.sentiment = 'negative'
    group by m.bank_name, m.category`);
}

async function monthlyRows(from: string): Promise<MonthRow[]> {
  return rows<MonthRow>(sql`
    select m.bank_name as bank_name,
           to_char(m.reviewed_on, 'YYYY-MM') as month,
           count(*)::text as reviews,
           count(*) filter (where m.sentiment = 'negative')::text as negatives
    from market_reviews m
    where m.reviewed_on >= ${from}::date
    group by m.bank_name, to_char(m.reviewed_on, 'YYYY-MM')`);
}

/** Сводим счётчики тем в карту «тема → число». */
function countMap(source: CategoryRow[], keep: (bank: string) => boolean): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of source) {
    if (!keep(row.bank_name)) continue;
    out.set(row.category, (out.get(row.category) ?? 0) + Number(row.n));
  }
  return out;
}

function sumRows(source: MonthRow[], keep: (bank: string) => boolean) {
  const byMonth = new Map<string, { month: string; reviews: number; negatives: number }>();
  for (const row of source) {
    if (!keep(row.bank_name)) continue;
    const prev = byMonth.get(row.month) ?? { month: row.month, reviews: 0, negatives: 0 };
    prev.reviews += Number(row.reviews);
    prev.negatives += Number(row.negatives);
    byMonth.set(row.month, prev);
  }
  return [...byMonth.values()];
}

/**
 * Весь блок «Конкуренты» для компании. Банк компании ищем по её slug:
 * сопоставление с названиями из источника делает скрипт импорта.
 */
export async function getMarketView(companySlug: string, now = new Date()): Promise<MarketView> {
  const months = lastMonths(now, MONTHS);
  const [all, categories, monthly] = await Promise.all([
    bankStats(),
    negativeCategories(),
    monthlyRows(`${months[0]}-01`),
  ]);

  const totalReviews = all.reduce((sum, b) => sum + b.reviews, 0);
  const self = all.find((b) => b.slug === companySlug) ?? null;
  const field = comparable(all);
  const empty: MarketView = {
    found: Boolean(self),
    enough: false,
    bankName: self?.bankName ?? null,
    reviews: self?.reviews ?? 0,
    totalReviews,
    banks: field.length,
    avgRating: self?.avgRating ?? null,
    negative: self ? negativeShare(self) : 0,
    ratingPlace: null,
    negativePlace: null,
    points: [],
    answered: { own: 0, median: null, best: null, bestBank: null },
    gaps: [],
    insights: { worse: null, better: null },
    months: [],
    rivals: [],
  };
  if (!self || !field.some((b) => b.bankName === self.bankName)) return empty;

  const name = self.bankName;
  const rated = field.filter((b) => b.avgRating !== null);
  const answeredValues = field.map(answeredShare);
  // «Лучший» — всегда чужой банк: сравнивать себя с собой нечестно и бесполезно.
  const others = field.filter((b) => b.bankName !== name);
  const best = others.reduce<BankStats | null>(
    (top, b) => (!top || answeredShare(b) > answeredShare(top) ? b : top),
    null,
  );

  const ownCounts = countMap(categories, (bank) => bank === name);
  const marketCounts = countMap(categories, (bank) => bank !== name && field.some((b) => b.bankName === bank));
  const gaps = categoryGaps(ownCounts, marketCounts);

  const rivals: MarketRival[] = closestBy(field, name, RIVALS).map((rival) => {
    const own = countMap(categories, (bank) => bank === rival.bankName);
    const top = categoryGaps(own, new Map())[0] ?? null;
    return {
      bankName: rival.bankName,
      slug: rival.slug,
      reviews: rival.reviews,
      avgRating: rival.avgRating,
      negative: negativeShare(rival),
      topCategory: top?.ownCount ? top.category : null,
    };
  });

  return {
    ...empty,
    enough: true,
    ratingPlace: self.avgRating === null ? null : placeBy(rated, name, (b) => b.avgRating ?? 0, "higher"),
    negativePlace: placeBy(field, name, negativeShare, "lower"),
    points: field.map((b) => ({
      ...b,
      rating: b.avgRating ?? 0,
      negative: negativeShare(b),
      own: b.bankName === name,
    })),
    answered: {
      own: answeredShare(self),
      median: median(answeredValues),
      best: best ? answeredShare(best) : null,
      bestBank: best?.bankName ?? null,
    },
    gaps,
    insights: insightsOf(gaps),
    months: monthlyNegative(
      sumRows(monthly, (bank) => bank === name),
      sumRows(monthly, (bank) => bank !== name && field.some((b) => b.bankName === bank)),
      months,
    ),
    rivals,
  };
}

/** Короткая плашка для дашборда: место по оценке и негатив против рынка. */
export async function getMarketPlaque(companySlug: string): Promise<MarketPlaque | null> {
  const all = await bankStats();
  const self = all.find((b) => b.slug === companySlug);
  if (!self || self.avgRating === null) return null;
  const field = comparable(all);
  if (!field.some((b) => b.bankName === self.bankName)) return null;
  const rated = field.filter((b) => b.avgRating !== null);
  const place = placeBy(rated, self.bankName, (b) => b.avgRating ?? 0, "higher");
  if (!place) return null;
  const others = field.filter((b) => b.bankName !== self.bankName);
  const marketReviews = others.reduce((sum, b) => sum + b.reviews, 0);
  return {
    bankName: self.bankName,
    banks: place.total,
    ratingPlace: place.place,
    negative: negativeShare(self),
    marketNegative: marketReviews ? others.reduce((sum, b) => sum + b.negatives, 0) / marketReviews : 0,
  };
}
