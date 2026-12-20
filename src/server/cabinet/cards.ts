import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import { maskPii } from "@/server/moderation/pii";
import {
  CARD_QUOTES,
  CARD_SYSTEMS,
  isCardTheme,
  shorten,
  SHORT_TEXT,
  type CardSystem,
  type CardTheme,
} from "./market-metrics";
import type { MarketQuote } from "./market";

/**
 * Главный экран кабинета платёжной системы (Humo, Visa, Uzcard): их карты
 * упоминают в отзывах о чужих приложениях, поэтому считаем не «отзывы о нас»,
 * а упоминания системы по всем приложениям выгрузки.
 *
 * Это не отзывы fikrhaq: в ленту, рейтинг и статистику они не попадают, тексты
 * видны только здесь и только с маской ПДн.
 */

/** Компания — платёжная система? Слаг совпадает со слагом системы в выгрузке. */
export function cardSystemOf(companySlug: string): CardSystem | null {
  return (CARD_SYSTEMS as readonly string[]).includes(companySlug) ? (companySlug as CardSystem) : null;
}

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

/** Сколько приложений показываем в «Где упоминают». */
export const TOP_APPS = 8;

export interface AppMentions {
  appName: string;
  /** Слаг компании, если приложение сопоставилось со справочником. */
  slug: string | null;
  mentions: number;
  negatives: number;
}

export interface ThemeMentions {
  theme: CardTheme;
  negatives: number;
}

export interface CardsView {
  system: CardSystem;
  mentions: number;
  negatives: number;
  /** Негативные упоминания, на которые банк ответил в сторе. */
  answered: number;
  dateFrom: string | null;
  dateTo: string | null;
  apps: AppMentions[];
  themes: ThemeMentions[];
  quotes: MarketQuote[];
  /** Отзывы о собственном приложении системы (market_reviews) — обычно их нет. */
  ownReviews: number;
}

export async function getCardsView(system: CardSystem, companySlug: string): Promise<CardsView> {
  const [totals, apps, themes, own, quotes] = await Promise.all([
    rows<{ mentions: string; negatives: string; answered: string; from: string | null; to: string | null }>(sql`
      select count(*)::text as mentions,
             count(*) filter (where sentiment = 'negative')::text as negatives,
             count(*) filter (where sentiment = 'negative' and answered)::text as answered,
             to_char(min(reviewed_on), 'YYYY-MM-DD') as from,
             to_char(max(reviewed_on), 'YYYY-MM-DD') as to
      from market_card_mentions
      where system = ${system}`),
    rows<{ app_name: string; slug: string | null; mentions: string; negatives: string }>(sql`
      select m.app_name as app_name, c.slug as slug,
             count(*)::text as mentions,
             count(*) filter (where m.sentiment = 'negative')::text as negatives
      from market_card_mentions m
      left join companies c on c.id = m.company_id
      where m.system = ${system}
      group by m.app_name, c.slug
      order by count(*) desc, m.app_name
      limit ${TOP_APPS}`),
    rows<{ theme: string; negatives: string }>(sql`
      select theme, count(*)::text as negatives
      from market_card_mentions
      where system = ${system} and sentiment = 'negative'
      group by theme
      order by count(*) desc`),
    rows<{ n: string }>(sql`
      select count(*)::text as n
      from market_reviews m
      join companies c on c.id = m.company_id
      where c.slug = ${companySlug}`),
    cardQuotes(system),
  ]);

  const total = totals[0];
  return {
    system,
    mentions: Number(total?.mentions ?? 0),
    negatives: Number(total?.negatives ?? 0),
    answered: Number(total?.answered ?? 0),
    dateFrom: total?.from ?? null,
    dateTo: total?.to ?? null,
    apps: apps.map((row) => ({
      appName: row.app_name,
      slug: row.slug,
      mentions: Number(row.mentions),
      negatives: Number(row.negatives),
    })),
    themes: themes.flatMap<ThemeMentions>((row) =>
      isCardTheme(row.theme) ? [{ theme: row.theme, negatives: Number(row.negatives) }] : [],
    ),
    quotes,
    ownReviews: Number(own[0]?.n ?? 0),
  };
}

/** Свежие негативные упоминания системы с текстом. Только для кабинета, с маской ПДн. */
async function cardQuotes(system: CardSystem): Promise<MarketQuote[]> {
  const result = await rows<{
    text: string;
    rating: number | null;
    app_name: string;
    reviewed_on: string;
    url: string | null;
    source: string;
  }>(sql`
    select m.text as text, m.rating as rating, m.app_name as app_name,
           to_char(m.reviewed_on, 'YYYY-MM-DD') as reviewed_on, m.url as url, m.source as source
    from market_card_mentions m
    where m.system = ${system}
      and m.sentiment = 'negative'
      and length(coalesce(m.text, '')) >= ${SHORT_TEXT}
    order by m.reviewed_on desc
    limit ${CARD_QUOTES}`);
  return result.map((r) => ({
    text: shorten(maskPii(r.text).text),
    rating: r.rating,
    bankName: r.app_name,
    reviewedOn: r.reviewed_on,
    url: r.url,
    source: r.source,
  }));
}

/** Сколько свежих отзывов fikrhaq о картах системы показываем. */
export const FIKR_CARD_LATEST = 8;

export interface IssuerCount {
  slug: string;
  name: string;
  reviews: number;
  /** Ещё без ответа банка. */
  open: number;
}

export interface FikrCardReview {
  number: number;
  title: string | null;
  excerpt: string;
  issuerName: string;
  status: string;
  createdAt: string;
  answered: boolean;
}

export interface FikrCardReviews {
  total: number;
  open: number;
  issuers: IssuerCount[];
  latest: FikrCardReview[];
}

/**
 * Живые отзывы fikrhaq про карты системы: «Humo от TBC». Отзыв лежит на банке-
 * эмитенте, система — в products (name = slug системы). Только дела, без демо,
 * скрытых и импортированных из открытых источников.
 */
export async function getFikrCardReviews(system: CardSystem): Promise<FikrCardReviews> {
  const live = sql`p.name = ${system} and c.kind = 'case' and c.hidden_at is null
    and c.is_demo = false and c.source_name is null`;
  const [issuers, latest] = await Promise.all([
    rows<{ slug: string; name: string; reviews: string; open: string }>(sql`
      select co.slug as slug, co.name as name,
             count(*)::text as reviews,
             count(*) filter (where c.first_response_at is null)::text as open
      from complaints c
      join products p on p.id = c.product_id
      join companies co on co.id = c.company_id
      where ${live}
      group by co.slug, co.name
      order by count(*) desc, co.name`),
    rows<{
      number: number;
      title: string | null;
      body: string;
      issuer: string;
      status: string;
      created_at: string;
      answered: boolean;
    }>(sql`
      select c.number as number, c.title as title, c.body as body, co.name as issuer,
             c.status::text as status, c.created_at::text as created_at,
             (c.first_response_at is not null) as answered
      from complaints c
      join products p on p.id = c.product_id
      join companies co on co.id = c.company_id
      where ${live}
      order by c.created_at desc
      limit ${FIKR_CARD_LATEST}`),
  ]);
  const counts = issuers.map((r) => ({
    slug: r.slug,
    name: r.name,
    reviews: Number(r.reviews),
    open: Number(r.open),
  }));
  return {
    total: counts.reduce((s, r) => s + r.reviews, 0),
    open: counts.reduce((s, r) => s + r.open, 0),
    issuers: counts,
    latest: latest.map((r) => ({
      number: Number(r.number),
      title: r.title,
      excerpt: shorten(r.body),
      issuerName: r.issuer,
      status: r.status,
      createdAt: r.created_at,
      answered: Boolean(r.answered),
    })),
  };
}
