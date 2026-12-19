import { smooth, speedScore } from "@/server/ratings/score";

/**
 * Формулы дашборда кабинета. Чистые функции: индекс, уровни, ачивки и тренды
 * видно целиком и они покрыты тестами. Запросы — в dashboard.ts.
 */

/** Меньше этого числа дел за период — долям и медиане не верим, пишем «мало данных». */
export const MIN_PERIOD_CASES = 5;

/** Открытым считается дело старше этого срока — «горит». */
export const OLD_CASE_DAYS = 3;

export function enoughCases(cases: number): boolean {
  return cases >= MIN_PERIOD_CASES;
}

/** Значение показателя: null — данных мало, числом пользоваться нельзя. */
export function shareOf(part: number, whole: number): number | null {
  return enoughCases(whole) ? part / whole : null;
}

export type TrendDirection = "up" | "down" | "flat";

export interface Trend {
  /** Для долей — разница в долях (0.05 = +5 п.п.); для счётчиков — относительный прирост. */
  delta: number;
  direction: TrendDirection;
}

const FLAT = 0.005;

/**
 * Тренд «последние 7 дней к предыдущим 7». null — сравнивать не с чем
 * (нет прошлого периода или в одном из периодов мало данных).
 */
export function trendOf(
  current: number | null | undefined,
  previous: number | null | undefined,
  mode: "share" | "count" = "share",
): Trend | null {
  if (current === null || current === undefined) return null;
  if (previous === null || previous === undefined) return null;
  if (mode === "count" && previous === 0) return null;
  const delta = mode === "count" ? (current - previous) / previous : current - previous;
  if (!Number.isFinite(delta)) return null;
  return { delta, direction: delta > FLAT ? "up" : delta < -FLAT ? "down" : "flat" };
}

export interface IndexInput {
  /** Дел за период: мало — индекс не считаем. */
  cases: number;
  /** Доля дел с ответом компании. */
  answeredShare: number | null;
  /** Доля решённых по словам клиентов среди отвеченных. */
  resolvedShare: number | null;
  /** Медиана часов до первого ответа. */
  medianFirstResponseHours: number | null;
}

/** Средние по отрасли, к которым подтягиваем компанию с малым числом дел. */
export interface IndexMarket {
  answered: number;
  resolved: number;
  speed: number;
}

/**
 * Индекс компании 0..100 = доля с ответом × доля решённых × скорость.
 * Каждый множитель сглажен по Байесу к среднему по отрасли: у компании
 * с двумя делами индекс почти отраслевой, а не 100 и не 0.
 */
export function performanceIndex(row: IndexInput, market: IndexMarket): number {
  const n = row.cases;
  const answered = smooth(row.answeredShare ?? 0, n, market.answered);
  const resolved = smooth(row.resolvedShare ?? 0, n, market.resolved);
  const speed = smooth(speedScore(row.medianFirstResponseHours), n, market.speed);
  return Math.round(1000 * answered * resolved * speed) / 10;
}

/** Средние по отрасли, взвешенные числом дел. */
export function indexMarket(rows: IndexInput[]): IndexMarket {
  const active = rows.filter((r) => r.cases > 0);
  const total = active.reduce((sum, r) => sum + r.cases, 0);
  if (!total) return { answered: 0, resolved: 0, speed: 0 };
  const weighted = (pick: (r: IndexInput) => number) =>
    active.reduce((sum, r) => sum + pick(r) * r.cases, 0) / total;
  return {
    answered: weighted((r) => r.answeredShare ?? 0),
    resolved: weighted((r) => r.resolvedShare ?? 0),
    speed: weighted((r) => speedScore(r.medianFirstResponseHours)),
  };
}

export type LevelKey = "bronze" | "silver" | "gold";

/** Нижние границы индекса. Золото — произведение трёх долей выше 0.5, это сильный результат. */
export const LEVELS: { key: LevelKey; from: number }[] = [
  { key: "bronze", from: 0 },
  { key: "silver", from: 25 },
  { key: "gold", from: 50 },
];

export interface Level {
  key: LevelKey;
  /** 1..3 — для подписи «Уровень 2». */
  step: number;
  /** Доля пути до следующего уровня, 0..1. На золоте — 1. */
  progress: number;
  next: LevelKey | null;
  /** Сколько пунктов индекса не хватает до следующего уровня. null — уровень последний. */
  toNext: number | null;
}

export function levelOf(index: number): Level {
  const i = LEVELS.reduce((best, l, idx) => (index >= l.from ? idx : best), 0);
  const current = LEVELS[i];
  const next = LEVELS[i + 1] ?? null;
  if (!next) return { key: current.key, step: i + 1, progress: 1, next: null, toNext: null };
  const span = next.from - current.from;
  return {
    key: current.key,
    step: i + 1,
    progress: Math.min(1, Math.max(0, (index - current.from) / span)),
    next: next.key,
    toNext: Math.round(10 * (next.from - index)) / 10,
  };
}

export type AchievementKey = "first_reply" | "hour_hero" | "keeps_word" | "zero_old";

/** Счётчики, из которых собираются ачивки. Считаются на лету, своих таблиц нет. */
export interface AchievementCounts {
  /** Публичных ответов компании всего. */
  replies: number;
  /** Дел, где первый ответ пришёл быстрее часа. */
  fastReplies: number;
  /** Обещаний, которые автор подтвердил как выполненные. */
  promisesKept: number;
  /** Открытых дел старше OLD_CASE_DAYS. */
  openOld: number;
  /** Открытых дел всего: без единого дела «Ноль старых» не выдаём. */
  openTotal: number;
}

export interface Achievement {
  key: AchievementKey;
  earned: boolean;
  /** Текущее значение счётчика и цель. Для «Ноль старых» цель 0 — счётчик идёт вниз. */
  value: number;
  target: number;
  /** Сколько не хватает до получения. 0 — уже есть. */
  left: number;
}

export const ACHIEVEMENT_TARGETS = { first_reply: 1, hour_hero: 10, keeps_word: 5 } as const;

export function achievementsOf(counts: AchievementCounts): Achievement[] {
  const counter = (key: AchievementKey, value: number, target: number): Achievement => ({
    key,
    earned: value >= target,
    value,
    target,
    left: Math.max(0, target - value),
  });
  return [
    counter("first_reply", counts.replies, ACHIEVEMENT_TARGETS.first_reply),
    counter("hour_hero", counts.fastReplies, ACHIEVEMENT_TARGETS.hour_hero),
    counter("keeps_word", counts.promisesKept, ACHIEVEMENT_TARGETS.keeps_word),
    {
      key: "zero_old",
      // Пустая очередь — это не достижение: ачивку даём, когда дела есть, а просроченных нет.
      earned: counts.openTotal > 0 && counts.openOld === 0,
      value: counts.openOld,
      target: 0,
      left: counts.openOld,
    },
  ];
}

/** Ближайшая ачивка, до которой меньше всего осталось. null — собраны все. */
export function nextAchievement(list: Achievement[]): Achievement | null {
  const pending = list.filter((a) => !a.earned && a.left > 0);
  if (!pending.length) return null;
  return pending.reduce((best, a) => (a.left < best.left ? a : best));
}
