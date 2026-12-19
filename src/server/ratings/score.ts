/**
 * Рейтинг компаний «кто решает лучше». Чистые функции — формула видна и покрыта тестами.
 *
 * score = 100 · (0.6 · доля решённых + 0.4 · скорость ответа),
 * где обе части сглажены по Байесу к среднему по рынку с весом PRIOR_WEIGHT жалоб:
 * у компании с одной жалобой оценка почти рыночная, а не 100.
 */

/** «Виртуальные» жалобы со средними по рынку показателями, добавляемые каждой компании. */
export const PRIOR_WEIGHT = 5;
/** Меньше этого числа дел — долям верить рано: UI пишет «мало данных», рейтинг уводит компанию в конец. */
export const MIN_CASES_FOR_SHARES = 3;
export const RESOLUTION_WEIGHT = 0.6;
export const SPEED_WEIGHT = 0.4;
/** При таком медианном времени ответа скорость оценивается в 0.5. */
export const SPEED_HALF_LIFE_HOURS = 24;

export interface CompanyCounts {
  /** Публичных жалоб на компанию. */
  complaints: number;
  /** Жалоб, которые автор отметил «решено». */
  resolved: number;
  /**
   * Медиана часов до первого ответа, где для жалоб без ответа берётся время ожидания
   * на текущий момент (молчание тоже считается). null — жалоб нет.
   */
  medianWaitHours: number | null;
}

export interface Market {
  resolutionRate: number;
  speed: number;
}

/** Скорость ответа в [0, 1]: 0 ч → 1, 24 ч → 0.5, 72 ч → 0.25. */
export function speedScore(medianHours: number | null): number {
  if (medianHours === null || !Number.isFinite(medianHours)) return 0;
  return 1 / (1 + Math.max(0, medianHours) / SPEED_HALF_LIFE_HOURS);
}

/** Байесовское среднее: наблюдаемое значение на n жалобах, подтянутое к prior. */
export function smooth(observed: number, n: number, prior: number, weight = PRIOR_WEIGHT): number {
  if (n <= 0) return prior;
  return (observed * n + prior * weight) / (n + weight);
}

/** Средние по рынку, взвешенные числом жалоб. */
export function marketAverages(rows: CompanyCounts[]): Market {
  const active = rows.filter((r) => r.complaints > 0);
  const total = active.reduce((sum, r) => sum + r.complaints, 0);
  if (!total) return { resolutionRate: 0, speed: 0 };
  return {
    resolutionRate: active.reduce((sum, r) => sum + r.resolved, 0) / total,
    speed: active.reduce((sum, r) => sum + speedScore(r.medianWaitHours) * r.complaints, 0) / total,
  };
}

/** Итоговая оценка 0..100 с одним знаком после запятой. */
export function companyScore(row: CompanyCounts, market: Market): number {
  const n = row.complaints;
  const resolution = smooth(n ? row.resolved / n : 0, n, market.resolutionRate);
  const speed = smooth(speedScore(row.medianWaitHours), n, market.speed);
  return Math.round(1000 * (RESOLUTION_WEIGHT * resolution + SPEED_WEIGHT * speed)) / 10;
}

/** Долей ещё не показываем: дел меньше MIN_CASES_FOR_SHARES. */
export function hasEnoughCases(complaints: number): boolean {
  return complaints >= MIN_CASES_FOR_SHARES;
}

/**
 * Сортирует компании по оценке (лучшие сверху). Компании без жалоб в рейтинг не попадают,
 * компании с < MIN_CASES_FOR_SHARES дел идут в конце списка.
 */
export function rankCompanies<T extends CompanyCounts>(rows: T[]): (T & { score: number })[] {
  const active = rows.filter((r) => r.complaints > 0);
  const market = marketAverages(active);
  return active
    .map((r) => ({ ...r, score: companyScore(r, market) }))
    .sort(
      (a, b) =>
        Number(hasEnoughCases(b.complaints)) - Number(hasEnoughCases(a.complaints)) ||
        b.score - a.score ||
        b.complaints - a.complaints,
    );
}
