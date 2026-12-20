import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import { maskPii } from "@/server/moderation/pii";
import {
  ANSWERS_SOURCE,
  DEFAULT_PERIOD,
  isCategory,
  PERIOD_RANGE,
  SEGMENTS,
  shorten,
  SOCIAL_SOURCE,
  VAGUE_CATEGORIES,
  type MarketCategory,
  type Period,
  type Segment,
} from "@/server/cabinet/market-metrics";
import type { MarketQuote } from "@/server/cabinet/market";
import { newsroomWeeks, type SegmentWeek, type WeekPoint } from "./newsroom-metrics";

/**
 * Кабинет редакции (kun.uz): рынок целиком вместо «своих отзывов». Здесь —
 * то, чего нет в медиа-срезе /media: сравнение сегментов, недельный тренд
 * сегмента против всего рынка и цитаты для материала.
 *
 * Цитаты — только отзывы из сторов и 2ГИС (они и так публичны), с маской ПДн
 * и ссылкой на оригинал. Отзывы fikrhaq журналист видит на сайте с номером.
 */

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

const noSocial = sql`m.source <> ${SOCIAL_SOURCE}`;

/** Период сегмента по умолчанию: в бизнесе год, в остальных — последние недели. */
const segmentRange = (segment: Segment) => PERIOD_RANGE[DEFAULT_PERIOD[segment]];

const vague = VAGUE_CATEGORIES as readonly string[];

export interface SegmentSummary {
  segment: Segment;
  period: Period;
  companies: number;
  reviews: number;
  negatives: number;
  avgRating: number | null;
  /** Доля негатива в Google Play, на который компания ответила. null — негатива там нет. */
  answered: number | null;
  /** Самая частая тема негатива (без «похвалы», «негатива», «другого»). */
  topCategory: MarketCategory | null;
}

/** Сводка по каждому сегменту за его период по умолчанию. */
export async function getSegmentSummaries(): Promise<SegmentSummary[]> {
  const ranges = sql.join(
    SEGMENTS.map((segment) => {
      const range = segmentRange(segment);
      return sql`(m.segment = ${segment} and m.reviewed_on between ${range.from}::date and ${range.to}::date)`;
    }),
    sql` or `,
  );
  const [totals, topics] = await Promise.all([
    rows<{
      segment: string;
      companies: string;
      reviews: string;
      negatives: string;
      avg_rating: string | null;
      negatives_gp: string;
      answered_gp: string;
    }>(sql`
      select m.segment as segment,
             count(distinct m.bank_name)::text as companies,
             count(*)::text as reviews,
             count(*) filter (where m.sentiment = 'negative')::text as negatives,
             avg(m.rating)::text as avg_rating,
             count(*) filter (where m.sentiment = 'negative' and m.source = ${ANSWERS_SOURCE})::text as negatives_gp,
             count(*) filter (where m.sentiment = 'negative' and m.source = ${ANSWERS_SOURCE} and m.answered)::text
               as answered_gp
        from market_reviews m
       where (${ranges}) and ${noSocial}
       group by m.segment`),
    rows<{ segment: string; category: string; n: string }>(sql`
      select m.segment as segment, m.category as category, count(*)::text as n
        from market_reviews m
       where (${ranges}) and ${noSocial} and m.sentiment = 'negative'
       group by m.segment, m.category`),
  ]);

  return SEGMENTS.flatMap((segment): SegmentSummary[] => {
    const row = totals.find((r) => r.segment === segment);
    if (!row || Number(row.reviews) === 0) return [];
    const top = topics
      .filter((t) => t.segment === segment && isCategory(t.category) && !vague.includes(t.category))
      .sort((a, b) => Number(b.n) - Number(a.n) || a.category.localeCompare(b.category))[0];
    const negativesGp = Number(row.negatives_gp);
    return [
      {
        segment,
        period: DEFAULT_PERIOD[segment],
        companies: Number(row.companies),
        reviews: Number(row.reviews),
        negatives: Number(row.negatives),
        avgRating: row.avg_rating === null ? null : Number(row.avg_rating),
        answered: negativesGp ? Number(row.answered_gp) / negativesGp : null,
        topCategory: top ? (top.category as MarketCategory) : null,
      },
    ];
  });
}

/** Доля негатива по неделям: выбранный сегмент против всех сегментов вместе. */
export async function getSegmentTrend(segment: Segment): Promise<WeekPoint[]> {
  const year = PERIOD_RANGE.year;
  const result = await rows<{ segment: string; week: string; reviews: string; negatives: string }>(sql`
    select m.segment as segment,
           to_char(date_trunc('week', m.reviewed_on), 'YYYY-MM-DD') as week,
           count(*)::text as reviews,
           count(*) filter (where m.sentiment = 'negative')::text as negatives
      from market_reviews m
     where m.reviewed_on between ${year.from}::date and ${year.to}::date
       and ${noSocial}
     group by m.segment, date_trunc('week', m.reviewed_on)`);
  const weeks: SegmentWeek[] = result.map((r) => ({
    segment: r.segment,
    week: r.week,
    reviews: Number(r.reviews),
    negatives: Number(r.negatives),
  }));
  return newsroomWeeks(weeks, segment);
}

/** Сколько цитат показываем. */
export const NEWSROOM_QUOTES = 6;
/** Короче — не цитата, а «плохо» в одно слово. */
const QUOTE_MIN = 60;

/**
 * Цитаты для материала: свежий негатив сегмента, по одной на компанию, чтобы
 * подборка не была про один банк. С выбранной ячейкой теплокарты — по ней.
 */
export async function getNewsroomQuotes(
  segment: Segment,
  period: Period,
  cell: { bankName: string; category: MarketCategory } | null,
): Promise<MarketQuote[]> {
  const range = PERIOD_RANGE[period];
  const base = sql`m.segment = ${segment}
    and m.reviewed_on between ${range.from}::date and ${range.to}::date
    and ${noSocial}
    and m.sentiment = 'negative'
    and length(coalesce(m.text, '')) >= ${QUOTE_MIN}`;
  const result = cell
    ? await rows<QuoteRow>(sql`
        select m.text as text, m.rating as rating, m.bank_name as bank_name,
               to_char(m.reviewed_on, 'YYYY-MM-DD') as reviewed_on, m.url as url, m.source as source
          from market_reviews m
         where ${base} and m.bank_name = ${cell.bankName} and m.category = ${cell.category}
         order by m.reviewed_on desc, m.id
         limit ${NEWSROOM_QUOTES}`)
    : await rows<QuoteRow>(sql`
        select * from (
          select distinct on (m.bank_name)
                 m.text as text, m.rating as rating, m.bank_name as bank_name,
                 to_char(m.reviewed_on, 'YYYY-MM-DD') as reviewed_on, m.url as url, m.source as source,
                 m.reviewed_on as day
            from market_reviews m
           where ${base} and m.category not in ('praise', 'negative', 'other')
           order by m.bank_name, m.reviewed_on desc, m.id
        ) q
        order by q.day desc, q.bank_name
        limit ${NEWSROOM_QUOTES}`);
  // Маску ПДн накладываем до обрезки: иначе можно отрезать половину номера.
  return result.map((r) => ({
    text: shorten(maskPii(r.text).text, 220),
    rating: r.rating,
    bankName: r.bank_name,
    reviewedOn: r.reviewed_on,
    url: r.url,
    source: r.source,
  }));
}

interface QuoteRow {
  text: string;
  rating: number | null;
  bank_name: string;
  reviewed_on: string;
  url: string | null;
  source: string;
}

/**
 * Люди на платформе: авторы (пользователи бота и сайта, без демо) плюс
 * сотрудники компаний с действующим входом в кабинет.
 */
export async function getPeopleCount(): Promise<number> {
  const [row] = await rows<{ n: string }>(sql`
    select ((select count(*) from users where not is_demo)
          + (select count(*) from business_members where revoked_at is null and not is_demo))::text as n`);
  return Number(row?.n ?? 0);
}
