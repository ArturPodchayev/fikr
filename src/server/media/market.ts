import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  ANSWERS_SOURCE,
  SOCIAL_SOURCE,
  answeredNegativeShare,
  appVersion,
  comparable,
  heatmap,
  isCategory,
  median,
  MIN_REVIEWS,
  negativeShare,
  PERIOD_RANGE,
  SHORT_TEXT,
  VAGUE_CATEGORIES,
  weeklyAlerts,
  type BankStats,
  type HeatRow,
  type MarketAlert,
  type MarketCategory,
  type Period,
  type Segment,
  type WeekRow,
} from "@/server/cabinet/market-metrics";

/**
 * Медиа-срез рынка (/media): те же публичные отзывы, что в кабинете, но по
 * всем компаниям сегмента сразу и без своей компании в центре.
 *
 * Тексты отзывов отсюда не отдаются вообще — только агрегаты. В кабинете
 * цитаты нужны компании для разбора своих же отзывов, в медиа-срезе их нет.
 */

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

/** Сколько компаний помещается в столбцы тепловой карты. */
export const HEAT_BANKS = 8;
/** Сколько тем показываем строками карты. */
export const HEAT_ROWS = 8;
/** Сколько тем недели в топе. */
export const TOP_TOPICS = 6;
/** Длина окна «неделя» в днях. */
export const WEEK_DAYS = 7;

/**
 * Соцсети сюда не идут: страница для журналистов описана как отзывы в
 * магазинах приложений и на картах, и добавлять в те же цифры посты из
 * Threads, не переписав подпись, значило бы считать разное вместе.
 */
const noSocial = sql`m.source <> ${SOCIAL_SOURCE}`;

const within = (segment: Segment, period: Period) => {
  const range = PERIOD_RANGE[period];
  return sql`m.segment = ${segment}
    and m.reviewed_on between ${range.from}::date and ${range.to}::date
    and ${noSocial}`;
};

interface BankRow {
  slug: string | null;
  bank_name: string;
  reviews: string;
  avg_rating: string | null;
  negatives: string;
  negatives_gp: string;
  answered_negatives_gp: string;
}

function toStats(row: BankRow): BankStats {
  return {
    slug: row.slug,
    bankName: row.bank_name,
    reviews: Number(row.reviews),
    avgRating: row.avg_rating === null ? null : Number(row.avg_rating),
    negatives: Number(row.negatives),
    negativesGp: Number(row.negatives_gp),
    answeredNegativesGp: Number(row.answered_negatives_gp),
  };
}

async function bankStats(segment: Segment, period: Period): Promise<BankStats[]> {
  const result = await rows<BankRow>(sql`
    select c.slug as slug,
           m.bank_name as bank_name,
           count(*)::text as reviews,
           avg(m.rating)::text as avg_rating,
           count(*) filter (where m.sentiment = 'negative')::text as negatives,
           count(*) filter (where m.sentiment = 'negative' and m.source = ${ANSWERS_SOURCE})::text as negatives_gp,
           count(*) filter (where m.sentiment = 'negative' and m.source = ${ANSWERS_SOURCE} and m.answered)::text
             as answered_negatives_gp
    from market_reviews m
    left join companies c on c.id = m.company_id
    where ${within(segment, period)}
    group by c.slug, m.bank_name`);
  return result.map(toStats);
}

async function negativeCounts(segment: Segment, period: Period) {
  const result = await rows<{ bank_name: string; category: string; n: string }>(sql`
    select m.bank_name as bank_name, m.category as category, count(*)::text as n
    from market_reviews m
    where ${within(segment, period)} and m.sentiment = 'negative'
    group by m.bank_name, m.category`);
  return result.map((r) => ({ bankName: r.bank_name, category: r.category, count: Number(r.n) }));
}

/** Недельные срезы за год: алерты сравнивают неделю с обычным уровнем компании. */
async function weeks(segment: Segment): Promise<WeekRow[]> {
  const year = PERIOD_RANGE.year;
  const result = await rows<{
    bank_name: string;
    week: string;
    reviews: string;
    negatives: string;
    five_stars: string;
    short_fives: string;
    top_category: string | null;
    product: string | null;
  }>(sql`
    select m.bank_name as bank_name,
           to_char(date_trunc('week', m.reviewed_on), 'YYYY-MM-DD') as week,
           count(*)::text as reviews,
           count(*) filter (where m.sentiment = 'negative')::text as negatives,
           count(*) filter (where m.rating = 5)::text as five_stars,
           count(*) filter (where m.rating = 5 and length(coalesce(m.text, '')) < ${SHORT_TEXT})::text as short_fives,
           mode() within group (order by m.category) filter (where m.sentiment = 'negative') as top_category,
           mode() within group (order by m.product) as product
    from market_reviews m
    where m.segment = ${segment}
      and m.reviewed_on between ${year.from}::date and ${year.to}::date
      and ${noSocial}
    group by m.bank_name, date_trunc('week', m.reviewed_on)`);
  return result.map((r) => ({
    bankName: r.bank_name,
    week: r.week,
    reviews: Number(r.reviews),
    negatives: Number(r.negatives),
    fiveStars: Number(r.five_stars),
    shortFives: Number(r.short_fives),
    topCategory: r.top_category,
    version: appVersion(r.product),
  }));
}

async function span(segment: Segment, period: Period) {
  const result = await rows<{ from: string | null; to: string | null }>(sql`
    select to_char(min(m.reviewed_on), 'YYYY-MM-DD') as from,
           to_char(max(m.reviewed_on), 'YYYY-MM-DD') as to
    from market_reviews m
    where ${within(segment, period)}`);
  return { from: result[0]?.from ?? null, to: result[0]?.to ?? null };
}

export interface TopTopic {
  category: MarketCategory;
  /** Негативных отзывов по теме за последнюю неделю данных. */
  count: number;
  /** Столько же было неделей раньше: показываем изменение, а не голое число. */
  prev: number;
  /** Доля темы среди негатива недели. */
  share: number;
}

/**
 * Темы последней недели данных (не календарной: выгрузки кончаются в разные
 * дни). Темы без содержания — «похвала», «негатив», «другое» — пропускаем:
 * в заголовок они ничего не дают.
 */
async function topTopics(segment: Segment, lastDay: string | null): Promise<TopTopic[]> {
  if (!lastDay) return [];
  const result = await rows<{ category: string; n: string; prev: string }>(sql`
    select m.category as category,
           count(*) filter (where m.reviewed_on > ${lastDay}::date - ${WEEK_DAYS}::int)::text as n,
           count(*) filter (where m.reviewed_on <= ${lastDay}::date - ${WEEK_DAYS}::int)::text as prev
      from market_reviews m
     where m.segment = ${segment}
       and m.sentiment = 'negative'
       and m.reviewed_on > ${lastDay}::date - ${2 * WEEK_DAYS}::int
       and m.reviewed_on <= ${lastDay}::date
       and ${noSocial}
     group by m.category`);
  const clean = result
    .filter((r) => isCategory(r.category) && !VAGUE_CATEGORIES.includes(r.category as MarketCategory))
    .map((r) => ({ category: r.category as MarketCategory, count: Number(r.n), prev: Number(r.prev) }));
  const total = clean.reduce((sum, r) => sum + r.count, 0);
  return clean
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
    .slice(0, TOP_TOPICS)
    .map((r) => ({ ...r, share: total ? r.count / total : 0 }));
}

export interface AnswerRow {
  bankName: string;
  negatives: number;
  answered: number;
  /** null — негатива в Google Play нет, считать нечего. */
  share: number | null;
}

export interface MediaView {
  segment: Segment;
  period: Period;
  min: number;
  /** Компании сегмента, прошедшие порог: по средней оценке, лучшие сверху. */
  banks: BankStats[];
  /** Все компании сегмента, включая не прошедших порог. */
  allBanks: number;
  totalReviews: number;
  dateFrom: string | null;
  dateTo: string | null;
  /** Медианы рынка: с ними сравнивается строка таблицы. */
  medianRating: number | null;
  medianNegative: number | null;
  /** Ответы на негатив по рынку целиком (сумма, не медиана). */
  marketAnswered: number | null;
  heat: HeatRow[];
  heatBanks: string[];
  alerts: MarketAlert[];
  /** Кто отвечает и кто молчит: по ответам в Google Play. */
  answers: AnswerRow[];
  topics: TopTopic[];
  /** Окно «недели» для топа тем. */
  weekTo: string | null;
}

/** Весь медиа-срез одного сегмента за период. */
export async function getMediaView(segment: Segment, period: Period): Promise<MediaView> {
  const [all, counts, weekRows, dates] = await Promise.all([
    bankStats(segment, period),
    negativeCounts(segment, period),
    weeks(segment),
    span(segment, period),
  ]);

  const min = MIN_REVIEWS[period];
  const field = comparable(all, min);
  const byRating = [...field].sort(
    (a, b) => (b.avgRating ?? -1) - (a.avgRating ?? -1) || a.bankName.localeCompare(b.bankName),
  );
  const bySize = [...field].sort(
    (a, b) => b.reviews - a.reviews || a.bankName.localeCompare(b.bankName),
  );
  const heatBanks = bySize.slice(0, HEAT_BANKS);
  const negativesGp = field.reduce((sum, b) => sum + b.negativesGp, 0);
  const answeredGp = field.reduce((sum, b) => sum + b.answeredNegativesGp, 0);

  return {
    segment,
    period,
    min,
    banks: byRating,
    allBanks: all.length,
    totalReviews: all.reduce((sum, b) => sum + b.reviews, 0),
    dateFrom: dates.from,
    dateTo: dates.to,
    medianRating: median(byRating.flatMap((b) => (b.avgRating === null ? [] : [b.avgRating]))),
    medianNegative: median(byRating.map(negativeShare)),
    marketAnswered: negativesGp ? answeredGp / negativesGp : null,
    heat: heatmap(counts, heatBanks, HEAT_ROWS),
    heatBanks: heatBanks.map((b) => b.bankName),
    alerts: weeklyAlerts(weekRows.filter((w) => field.some((b) => b.bankName === w.bankName))),
    answers: bySize
      .map((b) => ({
        bankName: b.bankName,
        negatives: b.negativesGp,
        answered: b.answeredNegativesGp,
        share: answeredNegativeShare(b),
      }))
      .filter((r) => r.negatives > 0)
      .sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.negatives - a.negatives),
    topics: await topTopics(segment, dates.to),
    weekTo: dates.to,
  };
}
