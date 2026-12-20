import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import { maskPii } from "@/server/moderation/pii";
import {
  ANSWERS_SOURCE,
  CARD_QUOTES,
  CARD_SYSTEMS,
  answeredMarket,
  answeredNegativeShare,
  appVersion,
  comparable,
  DEFAULT_PERIOD,
  heatInsight,
  heatmap,
  HEAT_BANKS,
  isCardTheme,
  MIN_CARD_MARKET,
  median,
  MIN_REVIEWS,
  negativeShare,
  PERIOD_RANGE,
  SEGMENT_PERIODS,
  SEGMENTS,
  shareOfVoice,
  shorten,
  SHORT_TEXT,
  SOCIAL_SOURCE,
  SOURCE_NAMES,
  weeklyAlerts,
  type AnsweredMarket,
  type BankStats,
  type CardSystemStats,
  type HeatInsight,
  type HeatRow,
  type MarketAlert,
  type MarketCategory,
  type Period,
  type Segment,
  type SocialStats,
  type SourceKey,
  type WeekRow,
} from "./market-metrics";
import {
  marketTopics,
  marketTrend,
  negativeTrend,
  topicGaps,
  type NegativeTrend,
  type TopicGap,
} from "./overview-metrics";

/**
 * Сравнение с рынком: отзывы о компаниях из открытых источников (market_reviews).
 *
 * Это не отзывы fikrhaq: в ленту, рейтинг и статистику они не попадают.
 * Тексты чужих отзывов отдаются только сюда, в кабинет, и только с маской ПДн.
 */

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

/** Сколько цитат показываем в «Голосе клиента». */
export const QUOTES = 5;

export interface MarketFilters {
  segment: Segment;
  period: Period;
  source: SourceKey;
  /** Компании, которые сняли с сравнения чипами. */
  hidden: string[];
  /** Окно вместо PERIOD_RANGE[period]: нужно, чтобы посчитать прошлый период. */
  range?: { from: string; to: string };
}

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

export interface MarketTile {
  /** Наше значение; null — считать не из чего. */
  own: number | null;
  /** Медиана конкурентов, когда их больше двух. */
  marketMedian: number | null;
  /** Прямое сравнение, когда конкурентов один-два. */
  rivals: { bankName: string; value: number }[];
}

export interface MarketQuote {
  text: string;
  rating: number | null;
  bankName: string;
  reviewedOn: string;
  url: string | null;
  source: string;
}

export interface MarketView {
  segment: Segment;
  period: Period;
  source: SourceKey;
  /** Компания нашлась в данных сегмента. */
  found: boolean;
  /** Отзывов за период хватает для сравнения. */
  enough: boolean;
  min: number;
  bankName: string | null;
  reviews: number;
  /** Отзывов в сегменте за период — для подписи об источнике. */
  totalReviews: number;
  /** Первая и последняя дата отзыва в выборке: подпись не врёт о покрытии. */
  dateFrom: string | null;
  dateTo: string | null;
  /** Все компании сегмента, прошедшие порог: чипы конкурентов. */
  rivals: { bankName: string; slug: string | null; hidden: boolean }[];
  /** Компании в сравнении: мы первыми. */
  banks: string[];
  rating: MarketTile;
  negative: MarketTile;
  answered: MarketTile;
  /** Ответы на негатив по рынку целиком: медиана тут схлопывается в ноль. */
  answeredMarket: AnsweredMarket;
  voice: MarketTile;
  heat: HeatRow[];
  insight: HeatInsight;
  alerts: MarketAlert[];
  /** Выбранная ячейка карты: по ней собраны цитаты. */
  cell: { bankName: string; category: MarketCategory } | null;
  quotes: MarketQuote[];
  /** Соцсети за тот же период; posts = 0 — плитку не показываем. */
  social: SocialStats;
}

export interface MarketPlaque {
  segment: Segment;
  period: Period;
  bankName: string;
  banks: number;
  /** Место по средней оценке среди компаний сегмента, 1 — лучшее. */
  ratingPlace: number;
  negative: number;
  marketNegative: number;
}

/** Фильтр площадки: «все» — без ограничения. */
const sourceFilter = (source: SourceKey) =>
  source === "all" ? sql`true` : sql`m.source = ${SOURCE_NAMES[source]}`;

const within = (f: Pick<MarketFilters, "segment" | "period" | "source" | "range">) => {
  const range = f.range ?? PERIOD_RANGE[f.period];
  return sql`m.segment = ${f.segment}
    and m.reviewed_on between ${range.from}::date and ${range.to}::date
    and ${sourceFilter(f.source)}`;
};

/** Агрегаты по всем компаниям сегмента за период. */
async function bankStats(f: MarketFilters): Promise<BankStats[]> {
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
    where ${within(f)}
    group by c.slug, m.bank_name`);
  return result.map(toStats);
}

async function negativeCounts(f: MarketFilters) {
  const result = await rows<{
    bank_name: string;
    category: string;
    n: string;
  }>(sql`
    select m.bank_name as bank_name, m.category as category, count(*)::text as n
    from market_reviews m
    where ${within(f)} and m.sentiment = 'negative'
    group by m.bank_name, m.category`);
  return result.map((r) => ({
    bankName: r.bank_name,
    category: r.category,
    count: Number(r.n),
  }));
}

/**
 * Недельные срезы за год: алерты сравнивают неделю с обычным уровнем самой
 * компании, поэтому им нужна длинная история, а не выбранный период.
 */
async function weeks(segment: Segment, source: SourceKey): Promise<WeekRow[]> {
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
      and ${sourceFilter(source)}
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

/**
 * Даты первого и последнего отзыва в выборке. Выгрузки покрывают разные сроки,
 * и подпись под блоком должна показывать настоящий охват, а не границы фильтра.
 */
async function span(f: MarketFilters): Promise<{ from: string | null; to: string | null }> {
  const result = await rows<{ from: string | null; to: string | null }>(sql`
    select to_char(min(m.reviewed_on), 'YYYY-MM-DD') as from,
           to_char(max(m.reviewed_on), 'YYYY-MM-DD') as to
    from market_reviews m
    where ${within(f)}`);
  return { from: result[0]?.from ?? null, to: result[0]?.to ?? null };
}

/** Свежие негативные отзывы одной компании по одной теме. Только для кабинета. */
async function quotes(
  f: MarketFilters,
  bankName: string,
  category: MarketCategory,
): Promise<MarketQuote[]> {
  const result = await rows<{
    text: string;
    rating: number | null;
    bank_name: string;
    reviewed_on: string;
    url: string | null;
    source: string;
  }>(sql`
    select m.text as text, m.rating as rating, m.bank_name as bank_name,
           to_char(m.reviewed_on, 'YYYY-MM-DD') as reviewed_on, m.url as url, m.source as source
    from market_reviews m
    where ${within(f)}
      and m.bank_name = ${bankName}
      and m.category = ${category}
      and m.sentiment = 'negative'
      and length(coalesce(m.text, '')) >= ${SHORT_TEXT}
    order by m.reviewed_on desc
    limit ${QUOTES}`);
  // Маску ПДн накладываем до обрезки: иначе можно отрезать половину номера.
  return result.map((r) => ({
    text: shorten(maskPii(r.text).text),
    rating: r.rating,
    bankName: r.bank_name,
    reviewedOn: r.reviewed_on,
    url: r.url,
    source: r.source,
  }));
}

/**
 * Соцсети за тот же период. Считаем отдельно от чипа площадки: плитка «что
 * говорят в соцсетях» отвечает на свой вопрос и не должна исчезать, когда
 * выбран магазин. Посты о бренде лежат в отзывах, упоминания Humo, Visa и
 * Uzcard — в таблице карт, поэтому складываем две выборки.
 */
async function socialStats(
  companySlug: string,
  f: Pick<MarketFilters, "segment" | "period">,
): Promise<SocialStats> {
  const range = PERIOD_RANGE[f.period];
  const counters = sql`count(*)::text as posts,
    count(*) filter (where m.sentiment = 'negative')::text as negatives,
    count(*) filter (where m.post_kind = 'complaint')::text as complaints,
    count(*) filter (where m.post_kind = 'question')::text as questions`;
  const period = sql`m.source = ${SOCIAL_SOURCE}
    and m.reviewed_on between ${range.from}::date and ${range.to}::date`;
  type Row = {
    posts: string;
    negatives: string;
    complaints: string;
    questions: string;
  };
  const [reviews, mentions] = await Promise.all([
    rows<Row>(sql`
      select ${counters}
      from market_reviews m
      join companies c on c.id = m.company_id
      where c.slug = ${companySlug} and m.segment = ${f.segment} and ${period}`),
    // У упоминаний карт сегмента нет: это посты про саму систему.
    rows<Row>(sql`
      select ${counters}
      from market_card_mentions m
      join companies c on c.id = m.company_id
      where c.slug = ${companySlug} and ${period}`),
  ]);
  const sum = (field: keyof Row) =>
    Number(reviews[0]?.[field] ?? 0) + Number(mentions[0]?.[field] ?? 0);
  return {
    posts: sum("posts"),
    negatives: sum("negatives"),
    complaints: sum("complaints"),
    questions: sum("questions"),
  };
}

/** Плитка: наше значение и то, с чем его сравнивать. */
function tile(
  own: BankStats | null,
  others: BankStats[],
  value: (b: BankStats) => number | null,
): MarketTile {
  const rivals = others
    .map((b) => ({ bankName: b.bankName, value: value(b) }))
    .filter((r): r is { bankName: string; value: number } => r.value !== null);
  return {
    own: own ? value(own) : null,
    marketMedian: median(rivals.map((r) => r.value)),
    rivals,
  };
}

/** Весь блок «Конкуренты» для компании. */
export async function getMarketView(companySlug: string, f: MarketFilters): Promise<MarketView> {
  const [all, counts, weekRows, dates, social] = await Promise.all([
    bankStats(f),
    negativeCounts(f),
    weeks(f.segment, f.source),
    span(f),
    socialStats(companySlug, f),
  ]);

  const min = MIN_REVIEWS[f.period];
  const totalReviews = all.reduce((sum, b) => sum + b.reviews, 0);
  const self = all.find((b) => b.slug === companySlug) ?? null;
  const field = comparable(all, min);
  const empty: MarketView = {
    segment: f.segment,
    period: f.period,
    source: f.source,
    found: Boolean(self),
    enough: false,
    min,
    bankName: self?.bankName ?? null,
    reviews: self?.reviews ?? 0,
    totalReviews,
    dateFrom: dates.from,
    dateTo: dates.to,
    rivals: [],
    banks: [],
    rating: { own: null, marketMedian: null, rivals: [] },
    negative: { own: null, marketMedian: null, rivals: [] },
    answered: { own: null, marketMedian: null, rivals: [] },
    answeredMarket: { share: null, silent: 0, total: 0 },
    voice: { own: null, marketMedian: null, rivals: [] },
    heat: [],
    insight: { worst: null, best: null },
    alerts: [],
    cell: null,
    quotes: [],
    social,
  };
  if (!self || !field.some((b) => b.bankName === self.bankName)) return empty;

  const name = self.bankName;
  const hidden = new Set(f.hidden);
  // Мы всегда в сравнении: выключать можно только конкурентов.
  const shown = field.filter((b) => b.bankName === name || !hidden.has(b.bankName));
  const others = shown
    .filter((b) => b.bankName !== name)
    .sort((a, b) => b.reviews - a.reviews || a.bankName.localeCompare(b.bankName));
  // В столбцы карты влезает немного компаний: берём самых крупных, остальных
  // можно вывести, выключив кого-то чипами.
  const banks = [self, ...others.slice(0, HEAT_BANKS - 1)];

  const heat = heatmap(counts, banks);
  const insight = heatInsight(heat, name);
  const alerts = weeklyAlerts(weekRows.filter((w) => shown.some((b) => b.bankName === w.bankName)));

  return {
    ...empty,
    enough: true,
    rivals: field
      .filter((b) => b.bankName !== name)
      .map((b) => ({
        bankName: b.bankName,
        slug: b.slug,
        hidden: hidden.has(b.bankName),
      })),
    banks: banks.map((b) => b.bankName),
    rating: tile(self, others, (b) => b.avgRating),
    negative: tile(self, others, negativeShare),
    answered: tile(self, others, answeredNegativeShare),
    answeredMarket: answeredMarket(others),
    voice: tile(self, others, (b) => shareOfVoice(b, field)),
    heat,
    insight,
    alerts,
    cell: null,
    quotes: [],
  };
}

/** Цитаты по выбранной ячейке карты; без выбора — наша худшая тема. */
export async function getMarketQuotes(
  f: MarketFilters,
  view: MarketView,
  chosen: { bankName: string; category: MarketCategory } | null,
): Promise<Pick<MarketView, "cell" | "quotes">> {
  if (!view.enough || !view.bankName) return { cell: null, quotes: [] };
  const fallback = view.insight.worst?.category ?? view.heat[0]?.category ?? null;
  const cell =
    chosen && view.banks.includes(chosen.bankName)
      ? chosen
      : fallback
        ? { bankName: view.bankName, category: fallback }
        : null;
  if (!cell) return { cell: null, quotes: [] };
  return { cell, quotes: await quotes(f, cell.bankName, cell.category) };
}

/** Короткая плашка для дашборда: негатив против рынка. */
export async function getMarketPlaque(companySlug: string, segment: Segment): Promise<MarketPlaque | null> {
  return (await plaqueWithStats(companySlug, segment))?.plaque ?? null;
}

/**
 * Плашка и статистика сегмента, на которой она посчитана: обзору нужна та же
 * выборка для тем и тренда, а это самый тяжёлый запрос страницы.
 */
async function plaqueWithStats(
  companySlug: string,
  segment: Segment,
): Promise<{ plaque: MarketPlaque; all: BankStats[] } | null> {
  const first = DEFAULT_PERIOD[segment];
  const periods = [first, ...SEGMENT_PERIODS[segment].filter((p) => p !== first)];
  for (const period of periods) {
    const all = await bankStats({ segment, period, source: "all", hidden: [] });
    const plaque = plaqueFrom(all, companySlug, segment, period);
    if (plaque) return { plaque, all };
  }
  return null;
}

/** Окно той же длины, что и период, но вплотную перед ним. */
function previousRange(period: Period): { from: string; to: string } {
  const range = PERIOD_RANGE[period];
  const day = 86400_000;
  const length = Date.parse(range.to) - Date.parse(range.from) + day;
  const to = new Date(Date.parse(range.from) - day);
  return {
    from: new Date(to.getTime() - length + day).toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

/**
 * Весь верх обзора: место среди банков, негатив против рынка с дельтой к
 * прошлому периоду, тренд негатива по неделям и темы, где нам больнее рынка.
 * Одним вызовом, потому что всё это считается по одной и той же выборке.
 */
export interface MarketOverview {
  plaque: MarketPlaque;
  /** Наша доля негатива в прошлом окне той же длины; null — отзывов там мало. */
  prevNegative: number | null;
  trend: NegativeTrend;
  gaps: TopicGap[];
  /**
   * Показатели из сторов вместо своих, пока отзывов на fikrhaq мало: отзывы,
   * оценка и ответы на негатив против рынка.
   */
  store: StoreSnapshot;
  /** Недели, где наш негатив выбился из обычного уровня: всплески из сторов. */
  alerts: MarketAlert[];
  /** Свежий негатив о нас в сторах — с маской ПДн, только для кабинета. */
  quotes: MarketQuote[];
  /** Теплокарта «тема × компания»: мы первой колонкой. */
  heat: HeatRow[];
  banks: string[];
}

export interface StoreSnapshot {
  reviews: number;
  /** Наша доля в отзывах сегмента. */
  voice: number;
  rating: number | null;
  /** Медиана оценки конкурентов. */
  marketRating: number | null;
  /** Доля негатива в Google Play, на который мы ответили; null — негатива там нет. */
  answered: number | null;
  /** То же по рынку целиком (сумма, а не медиана — см. answeredMarket). */
  marketAnswered: number | null;
  dateFrom: string | null;
  dateTo: string | null;
}

/** Сколько свежих отзывов из сторов показываем на обзоре. */
export const OVERVIEW_QUOTES = 3;

/** Свежие негативные отзывы о компании с текстом, по всем темам. */
async function latestNegatives(f: MarketFilters, companySlug: string): Promise<MarketQuote[]> {
  const result = await rows<{
    text: string;
    rating: number | null;
    bank_name: string;
    reviewed_on: string;
    url: string | null;
    source: string;
  }>(sql`
    select m.text as text, m.rating as rating, m.bank_name as bank_name,
           to_char(m.reviewed_on, 'YYYY-MM-DD') as reviewed_on, m.url as url, m.source as source
    from market_reviews m
    join companies c on c.id = m.company_id
    where ${within(f)}
      and c.slug = ${companySlug}
      and m.sentiment = 'negative'
      and length(coalesce(m.text, '')) >= ${SHORT_TEXT}
    order by m.reviewed_on desc, m.id
    limit ${OVERVIEW_QUOTES}`);
  return result.map((r) => ({
    text: shorten(maskPii(r.text).text),
    rating: r.rating,
    bankName: r.bank_name,
    reviewedOn: r.reviewed_on,
    url: r.url,
    source: r.source,
  }));
}

export async function getMarketOverview(
  companySlug: string,
  segment: Segment,
): Promise<MarketOverview | null> {
  const found = await plaqueWithStats(companySlug, segment);
  if (!found) return null;
  const { plaque, all } = found;
  const { period, bankName } = plaque;
  const filters: MarketFilters = { segment, period, source: "all", hidden: [] };
  const [previous, counts, weekRows, dates, latest] = await Promise.all([
    bankStats({ ...filters, range: previousRange(period) }),
    negativeCounts(filters),
    weeks(segment, "all"),
    span(filters),
    latestNegatives(filters, companySlug),
  ]);

  const before = previous.find((b) => b.slug === companySlug);
  const field = comparable(all, MIN_REVIEWS[period]);
  const banks = [
    ...field.filter((b) => b.bankName === bankName),
    ...field
      .filter((b) => b.bankName !== bankName)
      .sort((a, b) => b.reviews - a.reviews || a.bankName.localeCompare(b.bankName))
      .slice(0, HEAT_BANKS - 1),
  ];

  const heat = heatmap(counts, banks);
  const self = field.find((b) => b.bankName === bankName)!;
  const rivals = field.filter((b) => b.bankName !== bankName);
  return {
    plaque,
    prevNegative: before && before.reviews >= MIN_REVIEWS[period] ? negativeShare(before) : null,
    trend: negativeTrend(weekRows, bankName),
    gaps: topicGaps(heat, bankName),
    store: {
      reviews: self.reviews,
      voice: shareOfVoice(self, field),
      rating: self.avgRating,
      marketRating: median(rivals.flatMap((b) => (b.avgRating === null ? [] : [b.avgRating]))),
      answered: answeredNegativeShare(self),
      marketAnswered: answeredMarket(rivals).share,
      dateFrom: dates.from,
      dateTo: dates.to,
    },
    alerts: weeklyAlerts(weekRows.filter((w) => w.bankName === bankName)),
    quotes: latest,
    heat,
    banks: banks.map((b) => b.bankName),
  };
}

// --- Рынок целиком: у компании своих отзывов в сторах нет ------------------

/** Сколько лидеров рынка показываем. */
export const LEADERS = 5;
/** Сколько тем рынка показываем. */
export const MARKET_TOPICS = 5;

export interface MarketWide {
  segment: Segment;
  period: Period;
  /** Компаний с достаточным числом отзывов. */
  companies: number;
  reviews: number;
  negative: number;
  dateFrom: string | null;
  dateTo: string | null;
  leaders: {
    bankName: string;
    slug: string | null;
    rating: number;
    negative: number;
    reviews: number;
  }[];
  /** Темы негатива: доля от всех отзывов рынка. */
  topics: { category: MarketCategory; share: number; count: number }[];
  trend: NegativeTrend;
  /** Отзывов о нас в сторах мало для сравнения, но они есть: показываем их. */
  quotes: MarketQuote[];
  /** Теплокарта рынка по самым крупным компаниям. */
  heat: HeatRow[];
  banks: string[];
}

/**
 * Обзор рынка для компании, о которой в сторах ничего нет: вместо пустых
 * карточек — кто лидирует, о чём жалуются и куда идёт негатив.
 */
export async function getMarketWide(companySlug: string, segment: Segment): Promise<MarketWide | null> {
  const first = DEFAULT_PERIOD[segment];
  const periods = [first, ...SEGMENT_PERIODS[segment].filter((p) => p !== first)];
  for (const period of periods) {
    const filters: MarketFilters = {
      segment,
      period,
      source: "all",
      hidden: [],
    };
    const all = await bankStats(filters);
    const field = comparable(all, MIN_REVIEWS[period]);
    if (field.length < 2) continue;
    const [counts, weekRows, dates, own] = await Promise.all([
      negativeCounts(filters),
      weeks(segment, "all"),
      span(filters),
      // Своих отзывов могло не хватить для сравнения, но читать их всё равно полезно.
      latestNegatives({ segment, period: "year", source: "all", hidden: [] }, companySlug),
    ]);
    const reviews = field.reduce((sum, b) => sum + b.reviews, 0);
    const negatives = field.reduce((sum, b) => sum + b.negatives, 0);
    const names = new Set(field.map((b) => b.bankName));
    const largest = [...field]
      .sort((a, b) => b.reviews - a.reviews || a.bankName.localeCompare(b.bankName))
      .slice(0, HEAT_BANKS);
    return {
      segment,
      period,
      companies: field.length,
      reviews,
      negative: reviews ? negatives / reviews : 0,
      dateFrom: dates.from,
      dateTo: dates.to,
      leaders: field
        .filter((b) => b.avgRating !== null)
        .sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0) || a.bankName.localeCompare(b.bankName))
        .slice(0, LEADERS)
        .map((b) => ({
          bankName: b.bankName,
          slug: b.slug,
          rating: b.avgRating ?? 0,
          negative: negativeShare(b),
          reviews: b.reviews,
        })),
      topics: marketTopics(
        counts.filter((c) => names.has(c.bankName)),
        reviews,
      ),
      trend: marketTrend(weekRows.filter((w) => names.has(w.bankName))),
      quotes: own,
      heat: heatmap(counts, largest),
      banks: largest.map((b) => b.bankName),
    };
  }
  return null;
}

function plaqueFrom(
  all: BankStats[],
  companySlug: string,
  segment: Segment,
  period: Period,
): MarketPlaque | null {
  const self = all.find((b) => b.slug === companySlug);
  if (!self || self.avgRating === null) return null;
  const field = comparable(all, MIN_REVIEWS[period]);
  if (!field.some((b) => b.bankName === self.bankName)) return null;
  const rated = field
    .filter((b) => b.avgRating !== null)
    .sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0) || a.bankName.localeCompare(b.bankName));
  // «Вы #1 из 1» — не сравнение: плашку показываем, когда есть с кем мериться.
  if (rated.length < 1) return null;
  const place = rated.findIndex((b) => b.bankName === self.bankName) + 1;
  if (!place) return null;
  const others = field.filter((b) => b.bankName !== self.bankName);
  const marketReviews = others.reduce((sum, b) => sum + b.reviews, 0);
  return {
    segment,
    period,
    bankName: self.bankName,
    banks: rated.length,
    ratingPlace: place,
    negative: negativeShare(self),
    marketNegative: marketReviews ? others.reduce((sum, b) => sum + b.negatives, 0) / marketReviews : 0,
  };
}

/**
 * Сегмент по умолчанию — тот, где у компании больше данных. Данных нет нигде —
 * бизнес: с него начинался блок, и в нём лежит весь список банков.
 */
export async function defaultSegment(companySlug: string): Promise<Segment> {
  const result = await rows<{ segment: string; n: string }>(sql`
    select m.segment as segment, count(*)::text as n
    from market_reviews m
    join companies c on c.id = m.company_id
    where c.slug = ${companySlug}
    group by m.segment`);
  const counts = new Map(result.map((r) => [r.segment, Number(r.n)]));
  let best: Segment = "business";
  for (const segment of SEGMENTS) {
    if ((counts.get(segment) ?? 0) > (counts.get(best) ?? 0)) best = segment;
  }
  return best;
}

// --- Платёжные системы в отзывах -----------------------------------------

export interface CardMentionsView {
  /** Упоминаний у компании всего: 0 — блок не показываем. */
  mentions: number;
  dateFrom: string | null;
  dateTo: string | null;
  systems: CardSystemStats[];
  quotes: MarketQuote[];
}

/**
 * Упоминания Uzcard, Humo и Visa в отзывах о приложении компании. Свои цифры
 * показываем штуками (их единицы), долю негатива — только по рынку.
 */
export async function getCardMentions(companySlug: string): Promise<CardMentionsView> {
  const [own, market, span] = await Promise.all([
    rows<{
      system: string;
      mentions: string;
      negatives: string;
      top_theme: string | null;
    }>(sql`
      select m.system as system,
             count(*)::text as mentions,
             count(*) filter (where m.sentiment = 'negative')::text as negatives,
             mode() within group (order by m.theme) filter (where m.sentiment = 'negative') as top_theme
      from market_card_mentions m
      join companies c on c.id = m.company_id
      where c.slug = ${companySlug} and m.source <> ${SOCIAL_SOURCE}
      group by m.system`),
    rows<{ system: string; mentions: string; negatives: string }>(sql`
      select system, count(*)::text as mentions,
             count(*) filter (where sentiment = 'negative')::text as negatives
      from market_card_mentions
      where source <> ${SOCIAL_SOURCE}
      group by system`),
    rows<{ from: string | null; to: string | null }>(sql`
      select to_char(min(m.reviewed_on), 'YYYY-MM-DD') as from,
             to_char(max(m.reviewed_on), 'YYYY-MM-DD') as to
      from market_card_mentions m
      join companies c on c.id = m.company_id
      where c.slug = ${companySlug} and m.source <> ${SOCIAL_SOURCE}`),
  ]);

  const mentions = own.reduce((sum, r) => sum + Number(r.mentions), 0);
  if (!mentions)
    return {
      mentions: 0,
      dateFrom: null,
      dateTo: null,
      systems: [],
      quotes: [],
    };

  const systems = CARD_SYSTEMS.flatMap<CardSystemStats>((system) => {
    const row = own.find((r) => r.system === system);
    if (!row) return [];
    const all = market.find((r) => r.system === system);
    const total = Number(all?.mentions ?? 0);
    return [
      {
        system,
        mentions: Number(row.mentions),
        negatives: Number(row.negatives),
        topTheme: row.top_theme && isCardTheme(row.top_theme) ? row.top_theme : null,
        marketNegativeShare:
          total >= MIN_CARD_MARKET ? Number(all?.negatives ?? 0) / total : null,
      },
    ];
  }).sort((a, b) => b.mentions - a.mentions);

  return {
    mentions,
    dateFrom: span[0]?.from ?? null,
    dateTo: span[0]?.to ?? null,
    systems,
    quotes: await cardQuotes(companySlug),
  };
}

/** Свежие негативные упоминания с текстом. Только для кабинета, с маской ПДн. */
async function cardQuotes(companySlug: string): Promise<MarketQuote[]> {
  const result = await rows<{
    text: string;
    rating: number | null;
    app_name: string;
    reviewed_on: string;
    url: string | null;
    source: string;
    external_id: string;
  }>(sql`
    select distinct on (m.external_id)
           m.text as text, m.rating as rating, m.app_name as app_name,
           to_char(m.reviewed_on, 'YYYY-MM-DD') as reviewed_on, m.url as url, m.source as source,
           m.external_id as external_id
    from market_card_mentions m
    join companies c on c.id = m.company_id
    where c.slug = ${companySlug}
      and m.source <> ${SOCIAL_SOURCE}
      and m.sentiment = 'negative'
      and length(coalesce(m.text, '')) >= ${SHORT_TEXT}
    -- Отзыв про две системы лежит двумя строками: в цитатах он нужен один раз.
    order by m.external_id, m.reviewed_on desc`);
  result.sort((a, b) => b.reviewed_on.localeCompare(a.reviewed_on));
  result.length = Math.min(result.length, CARD_QUOTES);
  return result.map((r) => ({
    text: shorten(maskPii(r.text).text),
    rating: r.rating,
    bankName: r.app_name,
    reviewedOn: r.reviewed_on,
    url: r.url,
    source: r.source,
  }));
}

/** Отзывы о компании из сторов для вкладки «Отзывы»: свежие сверху, с маской ПДн. */
export async function getStoreReviews(companyId: string, limit = 50): Promise<MarketQuote[]> {
  const result = await rows<{
    text: string;
    rating: number | null;
    bank_name: string;
    reviewed_on: string;
    url: string | null;
    source: string;
  }>(sql`
    select m.text as text, m.rating as rating, m.bank_name as bank_name,
           to_char(m.reviewed_on, 'YYYY-MM-DD') as reviewed_on, m.url as url, m.source as source
    from market_reviews m
    where m.company_id = ${companyId}
      and length(coalesce(m.text, '')) >= ${SHORT_TEXT}
    order by m.reviewed_on desc
    limit ${limit}`);
  return result.map((r) => ({
    text: shorten(maskPii(r.text).text),
    rating: r.rating,
    bankName: r.bank_name,
    reviewedOn: r.reviewed_on,
    url: r.url,
    source: r.source,
  }));
}
