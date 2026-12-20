/**
 * Чистые функции кабинета редакции: недельный тренд сегмента против рынка и
 * выбор «молчунов» из живых отзывов fikrhaq. Запросы — в newsroom.ts.
 */

export interface SegmentWeek {
  segment: string;
  /** Понедельник недели, YYYY-MM-DD. */
  week: string;
  reviews: number;
  negatives: number;
}

export interface WeekPoint {
  from: string;
  to: string;
  /** Доля негатива в выбранном сегменте. null — отзывов в неделе мало. */
  own: number | null;
  /** Доля негатива по всем сегментам вместе. */
  market: number | null;
}

/** Сколько недель рисуем. */
export const TREND_WEEKS = 10;
/** Меньше отзывов за неделю — долю не считаем: она скачет от одного отзыва. */
export const MIN_WEEK = 10;

const DAY_MS = 86_400_000;
const plusDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * Последние `count` недель, заканчивая последней неделей, где у сегмента есть
 * данные. Пустые недели не выкидываем: дырка в графике честнее, чем склейка.
 */
export function newsroomWeeks(weeks: SegmentWeek[], segment: string, count = TREND_WEEKS): WeekPoint[] {
  const own = weeks.filter((w) => w.segment === segment && w.reviews > 0);
  const last = own.reduce<string | null>((max, w) => (!max || w.week > max ? w.week : max), null);
  if (!last) return [];
  const points: WeekPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const from = plusDays(last, -7 * i);
    const mine = own.find((w) => w.week === from);
    const all = weeks.filter((w) => w.week === from);
    const reviews = all.reduce((sum, w) => sum + w.reviews, 0);
    const negatives = all.reduce((sum, w) => sum + w.negatives, 0);
    points.push({
      from,
      to: plusDays(from, 6),
      own: mine && mine.reviews >= MIN_WEEK ? mine.negatives / mine.reviews : null,
      market: reviews >= MIN_WEEK ? negatives / reviews : null,
    });
  }
  // Начало без данных не рисуем: график начинается с первой недели, где что-то есть.
  const first = points.findIndex((p) => p.own !== null || p.market !== null);
  return first < 0 ? [] : points.slice(first);
}

export interface LiveBank {
  name: string;
  slug: string;
  open: number;
  oldestOpenAt: string | null;
}

/** Кто молчит прямо сейчас: есть отзывы без ответа, дольше всех ждут — сверху. */
export function silentNow<T extends LiveBank>(banks: T[], limit = 6): T[] {
  return banks
    .filter((b) => b.open > 0 && b.oldestOpenAt)
    .sort(
      (a, b) =>
        Date.parse(a.oldestOpenAt!) - Date.parse(b.oldestOpenAt!) || b.open - a.open || a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}
