/**
 * Сравнение с рынком по публичным отзывам. Чистые функции: доли, тепловая
 * карта, алерты и цитаты видно целиком и они покрыты тестами. Запросы — в market.ts.
 */

/**
 * Сегмент отзывов: бизнес-приложения банков, розница (физлица), платёжные
 * сервисы и связь. Сравнение строится только внутри сегмента.
 */
export const SEGMENTS = ["business", "retail", "payments", "telecom"] as const;
export type Segment = (typeof SEGMENTS)[number];

/** Период сравнения: последние недели или весь год данных. */
export const PERIODS = ["recent", "year"] as const;
export type Period = (typeof PERIODS)[number];

/** Границы периодов (включительно), по данным выгрузок. */
export const PERIOD_RANGE: Record<Period, { from: string; to: string }> = {
  recent: { from: "2026-11-01", to: "2026-12-20" },
  year: { from: "2025-12-19", to: "2026-12-20" },
};

/** Меньше этого числа отзывов за период — компания в сравнение не идёт. */
export const MIN_REVIEWS: Record<Period, number> = { recent: 10, year: 20 };

/**
 * Период по умолчанию. В рознице отзывов тысячи, и за полтора месяца их хватает.
 * В бизнес-сегменте за тот же срок у банка 10–15 отзывов: доли скачут, поэтому год.
 */
export const DEFAULT_PERIOD: Record<Segment, Period> = {
  business: "year",
  retail: "recent",
  payments: "recent",
  telecom: "recent",
};

/**
 * Какие периоды можно выбрать в сегменте. В платёжных сервисах и связи выгрузка
 * покрывает только последний месяц, поэтому чипа «12 мес» там нет: он показал бы
 * те же цифры под подписью о годе.
 */
export const SEGMENT_PERIODS: Record<Segment, readonly Period[]> = {
  business: PERIODS,
  retail: PERIODS,
  payments: ["recent"],
  telecom: ["recent"],
};

/** Порог по умолчанию: год данных. */
export const MIN_MARKET_REVIEWS = MIN_REVIEWS.year;

/** Площадки, которые можно выбрать отдельным чипом. Пусто — все сразу. */
export const SOURCES = ["all", "gp", "as", "2gis", "threads"] as const;
export type SourceKey = (typeof SOURCES)[number];

/** Названия площадок в выгрузках. */
export const SOURCE_NAMES: Record<Exclude<SourceKey, "all">, string> = {
  gp: "Google Play",
  as: "App Store",
  "2gis": "2ГИС",
  threads: "Threads",
};

/**
 * Соцсети: посты без оценки. В среднюю оценку они не входят (avg по rating их
 * просто не видит), в доли негатива и темы — входят. Отдельная плитка и
 * отдельная подпись: охват и способ сбора у них другие, чем у магазинов.
 */
export const SOCIAL_SOURCE = SOURCE_NAMES.threads;

/**
 * Что это за пост. В магазинах у отзыва есть оценка и он всегда «отзыв»,
 * в соцсети — жалоба, вопрос или мнение, и это разные разговоры.
 */
export const POST_KINDS = ["complaint", "question", "opinion"] as const;
export type PostKind = (typeof POST_KINDS)[number];

export function isPostKind(value: string): value is PostKind {
  return (POST_KINDS as readonly string[]).includes(value);
}

/** Соцсети: счётчики для плитки «Что говорят в соцсетях». */
export interface SocialStats {
  posts: number;
  negatives: number;
  complaints: number;
  questions: number;
}

export function socialNegativeShare(s: SocialStats): number | null {
  return s.posts ? s.negatives / s.posts : null;
}

/** Ответы компании на отзывы считаем только там, где они вообще бывают. */
export const ANSWERS_SOURCE = SOURCE_NAMES.gp;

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
  // Платёжные сервисы и связь.
  "network",
  "plans",
  "sim",
  "offices",
  "charges",
  // Инвестиции и исламские финансы (IMAN Invest).
  "withdrawal",
  "trust",
  "returns",
  "nasiya",
  "other",
] as const;

export type MarketCategory = (typeof MARKET_CATEGORIES)[number];

/** Темы без содержания: в тепловой карте они ничего не объясняют. */
export const VAGUE_CATEGORIES: readonly MarketCategory[] = ["praise", "negative", "other"];

export type Sentiment = "positive" | "negative" | "neutral";

export function isCategory(value: string): value is MarketCategory {
  return (MARKET_CATEGORIES as readonly string[]).includes(value);
}

export interface BankStats {
  slug: string | null;
  bankName: string;
  reviews: number;
  /** Средняя оценка 1–5; null — оценок нет (карты без звёзд). */
  avgRating: number | null;
  negatives: number;
  /** Негативных отзывов в Google Play и сколько из них с ответом компании. */
  negativesGp: number;
  answeredNegativesGp: number;
}

export function negativeShare(bank: BankStats): number {
  return bank.reviews ? bank.negatives / bank.reviews : 0;
}

/** Доля негативных отзывов, на которые компания ответила. Только Google Play. */
export function answeredNegativeShare(bank: BankStats): number | null {
  return bank.negativesGp ? bank.answeredNegativesGp / bank.negativesGp : null;
}

export interface AnsweredMarket {
  /** Ответов на все негативные отзывы конкурентов, вместе взятые. */
  share: number | null;
  /** Сколько конкурентов не ответили ни на один негативный отзыв. */
  silent: number;
  /** Среди скольких конкурентов считали: у кого негатив в Google Play вообще есть. */
  total: number;
}

/**
 * Ответы на негатив по рынку целиком, а не медиана. Медиана здесь обманывает:
 * большинство банков не отвечает вовсе, и она схлопывается в ноль, хотя по
 * сумме отзывов рынок отвечает заметно чаще.
 */
export function answeredMarket(banks: BankStats[]): AnsweredMarket {
  const rated = banks.filter((b) => b.negativesGp > 0);
  const negatives = rated.reduce((sum, b) => sum + b.negativesGp, 0);
  const answered = rated.reduce((sum, b) => sum + b.answeredNegativesGp, 0);
  return {
    share: negatives ? answered / negatives : null,
    silent: rated.filter((b) => b.answeredNegativesGp === 0).length,
    total: rated.length,
  };
}

/** Доля голоса: сколько отзывов сегмента приходится на компанию. */
export function shareOfVoice(bank: BankStats, all: BankStats[]): number {
  const total = all.reduce((sum, b) => sum + b.reviews, 0);
  return total ? bank.reviews / total : 0;
}

/** В сравнение идут только компании, у которых отзывов за период достаточно. */
export function comparable(rows: BankStats[], min = MIN_MARKET_REVIEWS): BankStats[] {
  return rows.filter((r) => r.reviews >= min);
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Больше этого числа конкурентов — под плиткой пишем медиану, а не их список. */
export const DIRECT_COMPARE_MAX = 2;

// --- Тепловая карта -------------------------------------------------------

/** Сколько тем показываем строками. */
export const HEAT_ROWS = 7;
/** Сколько компаний помещается в столбцы: мы и самые крупные конкуренты. */
export const HEAT_BANKS = 6;
/** Меньше этого числа негативных отзывов по теме у всего сегмента — тема не строка. */
export const MIN_HEAT_COUNT = 3;

export interface HeatCell {
  bankName: string;
  /** Доля негативных отзывов компании по теме от всех её отзывов. */
  share: number;
  count: number;
}

export interface HeatRow {
  category: MarketCategory;
  /** Негативных отзывов по теме во всём сегменте — по нему и сортируем строки. */
  total: number;
  cells: HeatCell[];
}

/**
 * Тепловая карта «тема × компания». Ячейка — доля негативных отзывов компании
 * по теме от всех её отзывов: так большая компания не выглядит хуже только
 * потому, что отзывов у неё больше.
 */
export function heatmap(
  counts: { bankName: string; category: string; count: number }[],
  banks: BankStats[],
  rows = HEAT_ROWS,
): HeatRow[] {
  const totals = new Map(banks.map((b) => [b.bankName, b.reviews]));
  const byCategory = new Map<MarketCategory, Map<string, number>>();
  for (const row of counts) {
    if (!isCategory(row.category) || VAGUE_CATEGORIES.includes(row.category)) continue;
    if (!totals.has(row.bankName)) continue;
    const bucket = byCategory.get(row.category) ?? new Map<string, number>();
    bucket.set(row.bankName, (bucket.get(row.bankName) ?? 0) + row.count);
    byCategory.set(row.category, bucket);
  }

  return [...byCategory.entries()]
    .map(([category, bucket]) => ({
      category,
      total: [...bucket.values()].reduce((a, b) => a + b, 0),
      cells: banks.map((bank) => {
        const count = bucket.get(bank.bankName) ?? 0;
        const reviews = totals.get(bank.bankName) ?? 0;
        return { bankName: bank.bankName, count, share: reviews ? count / reviews : 0 };
      }),
    }))
    .filter((row) => row.total >= MIN_HEAT_COUNT)
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category))
    .slice(0, rows);
}

export interface HeatInsight {
  /** Тема, где наша доля выше, чем у всех остальных. */
  worst: { category: MarketCategory; own: number; rival: number } | null;
  /** Тема, где наша доля ниже, чем у всех остальных. */
  best: { category: MarketCategory; own: number; rival: number } | null;
}

/** Где мы хуже всех и где лучше всех. Сравниваем с ближайшим конкурентом по теме. */
export function heatInsight(rows: HeatRow[], bankName: string): HeatInsight {
  let worst: HeatInsight["worst"] = null;
  let best: HeatInsight["best"] = null;
  for (const row of rows) {
    const own = row.cells.find((c) => c.bankName === bankName);
    const others = row.cells.filter((c) => c.bankName !== bankName);
    if (!own || !others.length) continue;
    const shares = others.map((c) => c.share);
    const highest = Math.max(...shares);
    const lowest = Math.min(...shares);
    if (own.share > highest && (!worst || own.share - highest > worst.own - worst.rival)) {
      worst = { category: row.category, own: own.share, rival: highest };
    }
    if (own.share < lowest && (!best || lowest - own.share > best.rival - best.own)) {
      best = { category: row.category, own: own.share, rival: lowest };
    }
  }
  return { worst, best };
}

// --- Алерты ---------------------------------------------------------------

export type AlertKind = "negative_spike" | "five_star_wave";

export interface WeekRow {
  bankName: string;
  /** Понедельник недели, YYYY-MM-DD. */
  week: string;
  reviews: number;
  negatives: number;
  fiveStars: number;
  /** Оценок 5 с текстом короче SHORT_TEXT символов. */
  shortFives: number;
  topCategory: string | null;
  /** Версия приложения, которая чаще всего встречалась на этой неделе. */
  version: string | null;
}

export interface MarketAlert {
  kind: AlertKind;
  bankName: string;
  week: string;
  /** Доля негатива или число оценок 5★ — смотря какой алерт. */
  value: number;
  /** С чем сравниваем: обычный уровень этой же компании. */
  usual: number;
  topCategory: MarketCategory | null;
  version: string | null;
}

/** Текст короче — считаем отзыв без содержания («zo'r», «yaxshi»). */
export const SHORT_TEXT = 16;
/** Неделя с меньшим числом отзывов в статистику не идёт: доля скакала бы. */
export const MIN_WEEK_REVIEWS = 10;
/** Меньше этого числа полных недель — про «обычный уровень» говорить рано. */
export const MIN_WEEKS = 8;
/** Во сколько раз пятёрок больше обычного, чтобы это была волна. */
export const FIVE_STAR_FACTOR = 3;
/** Доля коротких текстов среди пятёрок недели, при которой волна считается аномальной. */
export const SHORT_SHARE = 0.6;
/** Сколько алертов показываем. */
export const MAX_ALERTS = 5;
/** Больше двух алертов от одной компании — остальные вытеснят всех соседей. */
export const MAX_PER_BANK = 2;

function stdev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

/**
 * Недельные аномалии по каждой компании отдельно: сравниваем неделю с обычным
 * уровнем этой же компании, а не с рынком. Формулировки нейтральные — мы
 * показываем, что неделя выбивается, и не судим почему.
 */
export function weeklyAlerts(weeks: WeekRow[], limit = MAX_ALERTS): MarketAlert[] {
  const byBank = new Map<string, WeekRow[]>();
  for (const week of weeks) {
    if (week.reviews < MIN_WEEK_REVIEWS) continue;
    byBank.set(week.bankName, [...(byBank.get(week.bankName) ?? []), week]);
  }

  const out: MarketAlert[] = [];
  for (const [bankName, rows] of byBank) {
    if (rows.length < MIN_WEEKS) continue;
    const shares = rows.map((r) => r.negatives / r.reviews);
    const middle = median(shares) ?? 0;
    const spikeAt = middle + 2 * stdev(shares);
    const usualFives = median(rows.map((r) => r.fiveStars)) ?? 0;

    for (const row of rows) {
      const share = row.negatives / row.reviews;
      if (share > spikeAt && share > middle) {
        out.push({
          kind: "negative_spike",
          bankName,
          week: row.week,
          value: share,
          usual: middle,
          topCategory: row.topCategory && isCategory(row.topCategory) ? row.topCategory : null,
          version: row.version,
        });
      }
      const shortShare = row.fiveStars ? row.shortFives / row.fiveStars : 0;
      if (
        usualFives > 0 &&
        row.fiveStars > usualFives * FIVE_STAR_FACTOR &&
        shortShare >= SHORT_SHARE
      ) {
        out.push({
          kind: "five_star_wave",
          bankName,
          week: row.week,
          value: row.fiveStars,
          usual: usualFives,
          topCategory: null,
          version: row.version,
        });
      }
    }
  }

  const perBank = new Map<string, number>();
  return out
    .sort((a, b) => b.week.localeCompare(a.week))
    .filter((alert) => {
      const seen = perBank.get(alert.bankName) ?? 0;
      if (seen >= MAX_PER_BANK) return false;
      perBank.set(alert.bankName, seen + 1);
      return true;
    })
    .slice(0, limit);
}

// --- Цитаты ---------------------------------------------------------------

/** До скольких символов режем цитату. */
export const QUOTE_LENGTH = 120;

/** Обрезка по границе слова, с многоточием. Маску ПДн накладывают до этого. */
export function shorten(text: string, limit = QUOTE_LENGTH): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Версия приложения из колонки «Продукт»: «Uzum Bank (v2.46.1)» → «2.46.1». */
export function appVersion(product: string | null): string | null {
  return product?.match(/\(v([\d.]+)\)/)?.[1] ?? null;
}

// --- Платёжные системы в отзывах -----------------------------------------

/** Системы, упоминания которых разбираем отдельно. */
export const CARD_SYSTEMS = ["uzcard", "humo", "visa"] as const;
export type CardSystem = (typeof CARD_SYSTEMS)[number];

/** О чём упоминание: слаг хранится в БД, названия — в словарях i18n. */
export const CARD_THEMES = [
  "general",
  "issue",
  "link",
  "failures",
  "transfers",
  "fees",
  "abroad",
] as const;
export type CardTheme = (typeof CARD_THEMES)[number];

export function isCardTheme(value: string): value is CardTheme {
  return (CARD_THEMES as readonly string[]).includes(value);
}

export interface CardSystemStats {
  system: CardSystem;
  mentions: number;
  negatives: number;
  /** Самая частая тема негативных упоминаний. */
  topTheme: CardTheme | null;
  /** Доля негатива по этой системе на всём рынке — для контекста. */
  marketNegativeShare: number | null;
}

/**
 * Упоминаний мало (у банка это единицы за квартал), поэтому свою долю негатива
 * не считаем: показываем штуки, а проценты — только по рынку, где база большая.
 */
export const MIN_CARD_MARKET = 20;

/** Сколько цитат по картам показываем. */
export const CARD_QUOTES = 3;
